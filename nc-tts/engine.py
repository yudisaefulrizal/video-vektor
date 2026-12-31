"""API inferensi mandiri untuk NC-TTS (Bahasa Indonesia + kata sisipan Inggris via IPA)."""

from __future__ import annotations

import io
import json
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
import torch
from vocos import Vocos

from g2p_ipa import text_to_ipa
from model import TTS
from normalisasi_angka import pecah_kalimat

ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL_PATH = ROOT / "models" / "nctts_best_ema.pt"
DEFAULT_VOCOS_DIR = ROOT / "models" / "vocos"
DEFAULT_VOCAB_PATH = ROOT / "assets" / "ipa_vocab.json"
DEFAULT_SPEAKERS_PATH = ROOT / "assets" / "speakers.json"
SAMPLE_RATE = 24000


def _trim_silence_and_fade(
    wav: np.ndarray,
    sr: int = SAMPLE_RATE,
    thresh: float = 1e-3,
    margin_ms: float = 30.0,
    fade_ms: float = 10.0,
    trim: bool = True,
) -> np.ndarray:
    x = np.asarray(wav, dtype=np.float32).copy()
    if x.size == 0:
        return x
    if trim:
        idx = np.flatnonzero(np.abs(x) > thresh)
        if idx.size > 0:
            margin = int(sr * margin_ms / 1000.0)
            s = max(0, int(idx[0]) - margin)
            e = min(x.size, int(idx[-1]) + 1 + margin)
            x = x[s:e]
    fade = min(int(sr * fade_ms / 1000.0), x.size // 2)
    if fade > 0:
        ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
        x[:fade] *= ramp
        x[-fade:] *= ramp[::-1]
    return x


def gabung_audio(
    chunks: list[tuple[np.ndarray, bool]],
    sr: int = SAMPLE_RATE,
    pause_ms: float = 350.0,
    fade_ms: float = 10.0,
) -> np.ndarray:
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    if len(chunks) == 1:
        out = _trim_silence_and_fade(chunks[0][0], sr=sr, fade_ms=fade_ms, trim=False)
    else:
        parts: list[np.ndarray] = []
        sent_gap = int(sr * max(0.0, float(pause_ms)) / 1000.0)
        para_gap = int(sr * max(float(pause_ms) * 1.7, 600.0) / 1000.0) if pause_ms > 0 else 0
        for i, (w, is_para_end) in enumerate(chunks):
            parts.append(_trim_silence_and_fade(w, sr=sr, fade_ms=fade_ms, trim=True))
            if i < len(chunks) - 1:
                gap = para_gap if is_para_end else sent_gap
                if gap > 0:
                    parts.append(np.zeros(gap, dtype=np.float32))
        out = np.concatenate(parts, axis=0)
    peak = float(np.max(np.abs(out))) if out.size else 0.0
    if peak > 0.99:
        out = out * (0.95 / peak)
    return out


class NCTTS:
    """Engine inferensi offline NC-TTS berbasis IPA + Vocos 24 kHz."""

    def __init__(
        self,
        model_path: str | Path = DEFAULT_MODEL_PATH,
        vocos_dir: str | Path = DEFAULT_VOCOS_DIR,
        vocab_path: str | Path = DEFAULT_VOCAB_PATH,
        speakers_path: str | Path = DEFAULT_SPEAKERS_PATH,
        device: str = "auto",
    ) -> None:
        self.model_path = Path(model_path)
        self.vocos_dir = Path(vocos_dir)
        self.vocab_path = Path(vocab_path)
        self.speakers_path = Path(speakers_path)

        if device == "auto":
            self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        else:
            self.device = torch.device(device)

        if not self.model_path.is_file():
            raise FileNotFoundError(f"Model tidak ditemukan: {self.model_path}")
        if not self.vocab_path.is_file():
            raise FileNotFoundError(f"Vocab IPA tidak ditemukan: {self.vocab_path}")

        self.vocab_list: list[str] = json.loads(self.vocab_path.read_text(encoding="utf-8"))
        self.stoi: dict[str, int] = {c: i for i, c in enumerate(self.vocab_list)}

        if self.speakers_path.is_file():
            raw_spk = json.loads(self.speakers_path.read_text(encoding="utf-8"))
            self.speakers: dict[str, int] = {str(k): int(v) for k, v in raw_spk.items()}
        else:
            self.speakers = {"yudi": 0}
        self._id_to_speaker: dict[int, str] = {v: k for k, v in self.speakers.items()}

        st = torch.load(str(self.model_path), map_location=self.device, weights_only=False)
        sd = st["model"] if isinstance(st, dict) and "model" in st else st
        self.vocab_size = int(sd["enc.emb.weight"].shape[0])
        self.n_spk = int(sd["enc.spk.weight"].shape[0])

        self.model = TTS(vocab=self.vocab_size, n_spk=self.n_spk, n_mel=100)
        self.model.load_state_dict(sd)
        self.model.to(self.device).eval()

        cfg = self.vocos_dir / "config.yaml"
        weights = self.vocos_dir / "pytorch_model.bin"
        if not (cfg.is_file() and weights.is_file()):
            raise FileNotFoundError(f"Bobot Vocos lokal tidak lengkap di: {self.vocos_dir}")
        vocos = Vocos.from_hparams(str(cfg))
        vocos.load_state_dict(torch.load(str(weights), map_location=self.device, weights_only=True))
        self.vocos = vocos.to(self.device).eval()

        self.params_m = self.model.infer_params() / 1e6
        self._lock = threading.Lock()

    def resolve_speaker(self, speaker: str | int = 0) -> tuple[int, str]:
        if isinstance(speaker, str):
            key = speaker.strip()
            if key in self.speakers:
                idx = self.speakers[key]
                return idx, key
            if key.isdigit():
                idx = int(key)
            else:
                valid = ", ".join(f"{k} ({v})" for k, v in sorted(self.speakers.items(), key=lambda x: x[1]))
                raise ValueError(f"Speaker '{speaker}' tidak dikenal. Pilihan: {valid}")
        else:
            idx = int(speaker)
        if idx < 0 or idx >= self.n_spk:
            raise ValueError(f"Speaker ID {idx} di luar rentang 0..{self.n_spk - 1}")
        return idx, self._id_to_speaker.get(idx, str(idx))

    def info(self) -> dict[str, Any]:
        return {
            "status": "ok",
            "model": self.model_path.name,
            "device": str(self.device),
            "sample_rate": SAMPLE_RATE,
            "params_m": round(self.params_m, 3),
            "vocab_size": self.vocab_size,
            "n_spk": self.n_spk,
            "speakers": self.speakers,
        }

    def synth(
        self,
        text: str,
        speaker: str | int = "yudi",
        steps: int = 8,
        cfg_scale: float = 1.5,
        pause_ms: float = 350.0,
        seed: int = -1,
        use_norm: bool = True,
    ) -> tuple[np.ndarray, int, dict[str, Any]]:
        teks = (text or "").strip()
        if not teks:
            raise ValueError("Teks tidak boleh kosong.")

        spk_idx, spk_name = self.resolve_speaker(speaker)
        sentences = pecah_kalimat(teks)
        if not sentences:
            raise ValueError("Tidak ada kalimat yang dapat diproses.")

        steps_i = max(1, int(steps))
        cfg_f = max(0.0, float(cfg_scale))
        pause_f = max(0.0, float(pause_ms))
        seed_i = int(seed)

        chunks: list[tuple[np.ndarray, bool]] = []
        ipa_lines: list[str] = []
        total_infer_s = 0.0

        with self._lock:
            spk_t = torch.tensor([spk_idx], dtype=torch.long, device=self.device)
            for idx, (sent, is_para_end) in enumerate(sentences):
                sent_ipa = text_to_ipa(sent, use_norm=use_norm)
                ids = [self.stoi[c] for c in sent_ipa if c in self.stoi and self.stoi[c] < self.vocab_size]
                if not ids:
                    continue
                if seed_i >= 0:
                    torch.manual_seed(seed_i + idx)
                    if self.device.type == "cuda":
                        torch.cuda.manual_seed_all(seed_i + idx)
                tokens = torch.tensor([ids], dtype=torch.long, device=self.device)
                t0 = time.perf_counter()
                with torch.no_grad():
                    mel = self.model.synth(tokens, spk_t, steps=steps_i, cfg_scale=cfg_f).transpose(1, 2)
                    wav_seg = self.vocos.decode(mel).squeeze().cpu().numpy().astype(np.float32)
                total_infer_s += time.perf_counter() - t0
                if not np.isfinite(wav_seg).all() or wav_seg.size == 0:
                    raise RuntimeError(f"Output audio tidak valid pada kalimat ke-{idx + 1}.")
                chunks.append((wav_seg, is_para_end))
                ipa_lines.append(sent_ipa)

        if not chunks:
            raise ValueError("Tidak ada simbol teks yang cocok dengan ipa_vocab.json.")

        wav = gabung_audio(chunks, sr=SAMPLE_RATE, pause_ms=pause_f, fade_ms=10.0)
        dur = len(wav) / SAMPLE_RATE
        meta = {
            "speaker": spk_name,
            "speaker_id": spk_idx,
            "sample_rate": SAMPLE_RATE,
            "duration_sec": round(dur, 4),
            "infer_ms": round(total_infer_s * 1000.0, 2),
            "rtf": round(total_infer_s / max(dur, 1e-6), 4),
            "sentences": len(chunks),
            "ipa": "\n".join(ipa_lines),
        }
        return wav, SAMPLE_RATE, meta

    def synth_to_file(
        self,
        text: str,
        out_path: str | Path,
        speaker: str | int = "yudi",
        steps: int = 8,
        cfg_scale: float = 1.5,
        pause_ms: float = 350.0,
        seed: int = -1,
        use_norm: bool = True,
    ) -> dict[str, Any]:
        wav, sr, meta = self.synth(
            text=text,
            speaker=speaker,
            steps=steps,
            cfg_scale=cfg_scale,
            pause_ms=pause_ms,
            seed=seed,
            use_norm=use_norm,
        )
        dst = Path(out_path)
        dst.parent.mkdir(parents=True, exist_ok=True)
        sf.write(str(dst), wav, sr, subtype="PCM_16")
        meta["out_path"] = str(dst.resolve())
        return meta

    def synth_wav_bytes(
        self,
        text: str,
        speaker: str | int = "yudi",
        steps: int = 8,
        cfg_scale: float = 1.5,
        pause_ms: float = 350.0,
        seed: int = -1,
        use_norm: bool = True,
    ) -> tuple[bytes, dict[str, Any]]:
        wav, sr, meta = self.synth(
            text=text,
            speaker=speaker,
            steps=steps,
            cfg_scale=cfg_scale,
            pause_ms=pause_ms,
            seed=seed,
            use_norm=use_norm,
        )
        buf = io.BytesIO()
        sf.write(buf, wav, sr, format="WAV", subtype="PCM_16")
        return buf.getvalue(), meta
