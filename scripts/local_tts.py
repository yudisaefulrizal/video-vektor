"""Batch local TTS inference using best-destilasi-f5tts.pt and local Vocos.

Reads a JSON array of jobs from stdin:
  [{"text": "...", "wav": "/path/to/out.wav", "timing": "/path/to/out.json"}, ...]

Writes 24kHz PCM_16 WAV files and word-boundary timing JSON derived directly
from the model's DurationPredictor output.
"""
import json
import math
import os
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
import torch.nn as nn
import torch.nn.functional as F
from vocos import Vocos

DEFAULT_MODEL_ROOT = Path(os.environ.get('LOCAL_TTS_ROOT', '/home/nuscode/nuscode/model-suara'))
MODEL_PATH = Path(os.environ.get('LOCAL_TTS_MODEL', str(DEFAULT_MODEL_ROOT / 'model' / 'best-destilasi-f5tts.pt')))
VOCAB_JSON = Path(os.environ.get('LOCAL_TTS_VOCAB', str(DEFAULT_MODEL_ROOT / 'model' / 'char_vocab.json')))
VOCOS_DIR = Path(os.environ.get('LOCAL_TTS_VOCOS', str(DEFAULT_MODEL_ROOT / 'model' / 'vocos')))
NORM_DIR = DEFAULT_MODEL_ROOT / 'uji' / 'uji-model'

SAMPLE_RATE = 24000
HOP_LENGTH = 256
FRAME_SECONDS = HOP_LENGTH / SAMPLE_RATE

if NORM_DIR.is_dir():
    sys.path.insert(0, str(NORM_DIR))
try:
    from normalisasi_angka import normalisasi_angka
except Exception:
    def normalisasi_angka(text):
        return text


class SepConv1d(nn.Module):
    def __init__(self, d, k=3):
        super().__init__()
        self.dw = nn.Conv1d(d, d, k, padding=k // 2, groups=d)
        self.pw = nn.Conv1d(d, d, 1)

    def forward(self, x):
        return self.pw(self.dw(x.transpose(1, 2))).transpose(1, 2)


class ConvNeXtBlock(nn.Module):
    def __init__(self, d, r=3, k=7):
        super().__init__()
        self.dw = nn.Conv1d(d, d, k, padding=k // 2, groups=d)
        self.norm = nn.LayerNorm(d)
        self.pw1 = nn.Linear(d, r * d)
        self.pw2 = nn.Linear(r * d, d)

    def forward(self, x):
        y = self.dw(x.transpose(1, 2)).transpose(1, 2)
        return x + self.pw2(F.gelu(self.pw1(self.norm(y))))


def rotary(x, pos):
    d = x.shape[-1]
    inv = 1.0 / (10000 ** (torch.arange(0, d, 2, device=x.device).float() / d))
    ang = pos[:, None].float() * inv[None]
    cos, sin = ang.cos(), ang.sin()
    x1, x2 = x[..., 0::2], x[..., 1::2]
    return torch.stack([x1 * cos - x2 * sin, x1 * sin + x2 * cos], -1).flatten(-2)


class Block(nn.Module):
    def __init__(self, d, heads, ff, ada=False, rope=False, sep_k=0):
        super().__init__()
        self.h, self.rope = heads, rope
        self.n1 = nn.LayerNorm(d, elementwise_affine=not ada)
        self.n2 = nn.LayerNorm(d, elementwise_affine=not ada)
        self.qkv = nn.Linear(d, 3 * d)
        self.o = nn.Linear(d, d)
        self.f1, self.f2 = nn.Linear(d, ff), nn.Linear(ff, d)
        self.ada = nn.Linear(d, 6 * d) if ada else None
        self.sep = SepConv1d(d, sep_k) if sep_k > 0 else None

    def forward(self, x, mask=None, t=None):
        B, T, D = x.shape
        if self.ada is not None:
            s1, b1, g1, s2, b2, g2 = self.ada(F.silu(t))[:, None].chunk(6, -1)
        else:
            s1 = b1 = s2 = b2 = 0
            g1 = g2 = 1
        h = self.n1(x) * (1 + s1) + b1
        if self.sep is not None:
            h = h + self.sep(h)
        q, k, v = self.qkv(h).view(B, T, 3, self.h, D // self.h).permute(2, 0, 3, 1, 4)
        if self.rope:
            pos = torch.arange(T, device=x.device)
            q, k = rotary(q, pos), rotary(k, pos)
        am = None if mask is None else mask[:, None, None, :]
        a = F.scaled_dot_product_attention(q, k, v, attn_mask=am)
        x = x + g1 * self.o(a.transpose(1, 2).reshape(B, T, D))
        h = self.n2(x) * (1 + s2) + b2
        return x + g2 * self.f2(F.gelu(self.f1(h)))


class TextEncoder(nn.Module):
    def __init__(self, vocab=100, d=256, n_spk=4):
        super().__init__()
        self.emb = nn.Embedding(vocab, d)
        self.spk = nn.Embedding(n_spk, d)
        self.conv = nn.ModuleList(ConvNeXtBlock(d) for _ in range(4))
        self.tr = nn.ModuleList(Block(d, 4, 1024) for _ in range(2))
        self.out = nn.Linear(d, d)

    def forward(self, txt, spk, mask):
        x = self.emb(txt) + self.spk(spk)[:, None]
        for b in self.conv:
            x = b(x)
        for b in self.tr:
            x = b(x, mask)
        return self.out(x)


class DurationPredictor(nn.Module):
    def __init__(self, d=256):
        super().__init__()
        self.c1 = SepConv1d(d, k=3)
        self.c2 = SepConv1d(d, k=3)
        self.n1, self.n2 = nn.LayerNorm(d), nn.LayerNorm(d)
        self.out = nn.Linear(d, 1)

    def forward(self, x):
        x = self.n1(F.relu(self.c1(x)))
        x = self.n2(F.relu(self.c2(x)))
        return self.out(x).squeeze(-1)


def length_regulate(h, dur):
    outs = [torch.repeat_interleave(h[b], dur[b], dim=0) for b in range(h.shape[0])]
    return nn.utils.rnn.pad_sequence(outs, batch_first=True)


class FlowDecoder(nn.Module):
    def __init__(self, n_mel=100, d_cond=256, d=320, layers=6, heads=4):
        super().__init__()
        self.tmlp = nn.Sequential(nn.Linear(256, d), nn.SiLU(), nn.Linear(d, d))
        self.inp = nn.Linear(n_mel + d_cond, d)
        self.blocks = nn.ModuleList(
            Block(d, heads, 3 * d, ada=True, rope=True, sep_k=5) for _ in range(layers)
        )
        self.nf = nn.LayerNorm(d)
        self.out = nn.Linear(d, n_mel)

    def temb(self, t):
        f = torch.exp(-math.log(10000) * torch.arange(128, device=t.device) / 128)
        a = 1000 * t[:, None] * f[None]
        return self.tmlp(torch.cat([a.sin(), a.cos()], -1))

    def forward(self, x, t, cond, mask=None):
        te = self.temb(t)
        h = self.inp(torch.cat([x, cond], -1))
        for b in self.blocks:
            h = b(h, mask, te)
        return self.out(self.nf(h))


class TTS(nn.Module):
    def __init__(self, vocab=100, n_spk=4, n_mel=100):
        super().__init__()
        self.enc = TextEncoder(vocab, 256, n_spk)
        self.dur = DurationPredictor(256)
        self.proj = nn.Linear(256, n_mel)
        self.dec = FlowDecoder(n_mel)

    @torch.no_grad()
    def synth_with_dur(self, txt, spk, steps=8):
        mask = torch.ones_like(txt, dtype=torch.bool)
        h = self.enc(txt, spk, mask)
        dur = self.dur(h).exp().round().clamp(min=1).long()
        cond = length_regulate(h, dur)
        x = torch.randn(cond.shape[0], cond.shape[1], 100, device=cond.device)
        for i in range(steps):
            t = torch.full((x.shape[0],), i / steps, device=x.device)
            x = x + self.dec(x, t, cond) / steps
        return x, dur[0].cpu().tolist()


def build_word_timings(kept_chars, durs):
    """Group character tokens and predicted frame durations into word boundaries."""
    words = []
    cur_chars = []
    cur_start = None
    cur_end = None
    frame = 0
    for ch, d in zip(kept_chars, durs):
        start_f = frame
        end_f = frame + int(d)
        frame = end_f
        if ch.isspace():
            if cur_chars:
                words.append({
                    'text': ''.join(cur_chars),
                    'start': round(cur_start * FRAME_SECONDS, 4),
                    'end': round(cur_end * FRAME_SECONDS, 4),
                })
                cur_chars = []
                cur_start = None
                cur_end = None
        else:
            if cur_start is None:
                cur_start = start_f
            cur_chars.append(ch)
            cur_end = end_f
    if cur_chars:
        words.append({
            'text': ''.join(cur_chars),
            'start': round(cur_start * FRAME_SECONDS, 4),
            'end': round(cur_end * FRAME_SECONDS, 4),
        })
    return words


def load_model(device):
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f'Model tidak ditemukan: {MODEL_PATH}')
    if not VOCAB_JSON.is_file():
        raise FileNotFoundError(f'Vocab tidak ditemukan: {VOCAB_JSON}')

    st = torch.load(MODEL_PATH, map_location=device, weights_only=False)
    sd = st['model'] if isinstance(st, dict) and 'model' in st else st
    n_vocab = int(sd['enc.emb.weight'].shape[0])
    n_spk = int(sd['enc.spk.weight'].shape[0])
    n_mel = int(sd['dec.out.weight'].shape[0])

    # Pilih vocab tepat per checkpoint agar indeks karakter tidak bergeser (105 vs 106).
    # best-destilasi-f5tts.pt (105 token) tidak memuat '/' (indeks 10 pada char_vocab.json).
    full_vocab = json.loads(VOCAB_JSON.read_text(encoding='utf-8'))
    per_ckpt_vocab = MODEL_PATH.parent / f'{MODEL_PATH.stem}_vocab.json'
    if per_ckpt_vocab.is_file():
        vocab_list = json.loads(per_ckpt_vocab.read_text(encoding='utf-8'))
    elif n_vocab == len(full_vocab) - 1 and '/' in full_vocab:
        vocab_list = [c for c in full_vocab if c != '/']
    else:
        vocab_list = full_vocab
    stoi = {c: i for i, c in enumerate(vocab_list) if i < n_vocab}

    model = TTS(vocab=n_vocab, n_spk=n_spk, n_mel=n_mel)
    model.load_state_dict(sd)
    model.to(device).eval()

    if (VOCOS_DIR / 'config.yaml').is_file() and (VOCOS_DIR / 'pytorch_model.bin').is_file():
        vocos = Vocos.from_hparams(str(VOCOS_DIR / 'config.yaml'))
        vocos.load_state_dict(torch.load(VOCOS_DIR / 'pytorch_model.bin', map_location=device, weights_only=True))
        vocos = vocos.to(device).eval()
    else:
        vocos = Vocos.from_pretrained('charactr/vocos-mel-24khz').to(device).eval()

    return model, vocos, stoi, n_spk


def main():
    jobs = json.loads(sys.stdin.read())
    if not jobs:
        return

    spk_val = int(os.environ.get('LOCAL_TTS_SPK', '0'))
    steps = int(os.environ.get('LOCAL_TTS_STEPS', '8'))
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')

    t_load = time.perf_counter()
    model, vocos, stoi, n_spk = load_model(device)
    if not (0 <= spk_val < n_spk):
        raise ValueError(f'LOCAL_TTS_SPK harus di rentang 0..{n_spk - 1}, dapat {spk_val}')
    spk_id = torch.tensor([spk_val], dtype=torch.long, device=device)
    print(f'[local_tts] Model dimuat ({device}, spk={spk_val}, steps={steps}) dalam {(time.perf_counter() - t_load):.2f}s', flush=True)

    for idx, job in enumerate(jobs):
        raw_text = job['text'].strip()
        text = normalisasi_angka(raw_text)
        kept_chars = [c for c in text if c in stoi]
        if not kept_chars:
            raise RuntimeError(f'Tidak ada karakter valid untuk disintesis pada kalimat {idx + 1}: {raw_text!r}')
        tokens = torch.tensor([[stoi[c] for c in kept_chars]], dtype=torch.long, device=device)
        t0 = time.perf_counter()
        with torch.no_grad():
            mel, durs = model.synth_with_dur(tokens, spk_id, steps=steps)
            wav = vocos.decode(mel.transpose(1, 2)).squeeze().cpu().numpy()
        dt = time.perf_counter() - t0
        dur_s = len(wav) / SAMPLE_RATE
        words = build_word_timings(kept_chars, durs)
        if not words:
            words = [{'text': raw_text, 'start': 0.0, 'end': round(dur_s, 4)}]

        wav_path = Path(job['wav'])
        timing_path = Path(job['timing'])
        wav_path.parent.mkdir(parents=True, exist_ok=True)
        timing_path.parent.mkdir(parents=True, exist_ok=True)
        sf.write(str(wav_path), wav, SAMPLE_RATE, subtype='PCM_16')
        timing_path.write_text(json.dumps(words, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f'[local_tts] {idx + 1}/{len(jobs)}: {dur_s:.2f}s audio, {len(words)} kata ({dt:.2f}s, RTF={dt / max(dur_s, 1e-6):.2f})', flush=True)


if __name__ == '__main__':
    main()
