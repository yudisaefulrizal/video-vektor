"""Batch local TTS inference using bundled NC-TTS (IPA + Flow Matching + Vocos).

Reads a JSON array of jobs from stdin:
  [{"text": "...", "wav": "/path/to/out.wav", "timing": "/path/to/out.json"}, ...]

Writes 24kHz PCM_16 WAV files and word-boundary timing JSON aligned to each
synthesized sentence chunk and pause.
"""
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
NC_TTS_ROOT = Path(os.environ.get('NC_TTS_ROOT', str(ROOT / 'nc-tts')))
if not NC_TTS_ROOT.is_dir():
    raise FileNotFoundError(f'Folder NC-TTS tidak ditemukan: {NC_TTS_ROOT}')
sys.path.insert(0, str(NC_TTS_ROOT))

from engine import NCTTS, SAMPLE_RATE, _trim_silence_and_fade  # noqa: E402
from g2p_ipa import text_to_ipa  # noqa: E402
from normalisasi_angka import pecah_kalimat  # noqa: E402


def _word_weight(word, use_norm=True):
    try:
        ipa = text_to_ipa(word, use_norm=use_norm)
        cleaned = ''.join(ch for ch in ipa if not ch.isspace())
        if cleaned:
            return max(1, len(cleaned))
    except Exception:
        pass
    return max(1, len(word.strip()))


def _allocate_words(sent_text, start_s, end_s, use_norm=True):
    words = [w for w in sent_text.split() if w.strip()]
    if not words:
        return []
    weights = [_word_weight(w, use_norm=use_norm) for w in words]
    total_w = sum(weights)
    dur = max(0.0, end_s - start_s)
    cursor = start_s
    result = []
    for idx, (word, w) in enumerate(zip(words, weights)):
        next_cursor = end_s if idx == len(words) - 1 else cursor + dur * (w / total_w)
        result.append({
            'text': word,
            'start': round(cursor, 4),
            'end': round(max(cursor, next_cursor), 4),
        })
        cursor = next_cursor
    return result


def main():
    jobs = json.loads(sys.stdin.read())
    if not jobs:
        return

    speaker = os.environ.get('NC_TTS_SPEAKER', '0').strip() or '0'
    steps = int(os.environ.get('NC_TTS_STEPS', '8'))
    cfg_scale = float(os.environ.get('NC_TTS_CFG_SCALE', '2.0'))
    pause_ms = float(os.environ.get('NC_TTS_PAUSE_MS', '350'))
    seed = int(os.environ.get('NC_TTS_SEED', '-1'))
    device = os.environ.get('NC_TTS_DEVICE', 'auto').strip() or 'auto'
    use_norm = os.environ.get('NC_TTS_USE_NORM', 'true').strip().lower() not in ('0', 'false', 'no')

    t_load = time.perf_counter()
    tts = NCTTS(
        model_path=NC_TTS_ROOT / 'models' / 'nctts_best_ema.pt',
        vocos_dir=NC_TTS_ROOT / 'models' / 'vocos',
        vocab_path=NC_TTS_ROOT / 'assets' / 'ipa_vocab.json',
        speakers_path=NC_TTS_ROOT / 'assets' / 'speakers.json',
        device=device,
    )
    spk_idx, spk_name = tts.resolve_speaker(speaker)
    print(
        f'[nc_tts] Model dimuat ({tts.device}, speaker={spk_name} ({spk_idx}), '
        f'steps={steps}, cfg={cfg_scale}) dalam {(time.perf_counter() - t_load):.2f}s',
        flush=True,
    )

    for idx, job in enumerate(jobs):
        raw_text = job['text'].strip()
        sentences = pecah_kalimat(raw_text)
        if not sentences:
            raise RuntimeError(f'Tidak ada kalimat valid pada kalimat {idx + 1}: {raw_text!r}')

        t0 = time.perf_counter()
        raw_chunks = []
        for s_idx, (sent, is_para_end) in enumerate(sentences):
            sent_seed = (seed + s_idx) if seed >= 0 else -1
            wav_seg, sr, _ = tts.synth(
                text=sent,
                speaker=spk_idx,
                steps=steps,
                cfg_scale=cfg_scale,
                pause_ms=0.0,
                seed=sent_seed,
                use_norm=use_norm,
            )
            if sr != SAMPLE_RATE:
                raise RuntimeError(f'Sample rate tidak sesuai: {sr} != {SAMPLE_RATE}')
            raw_chunks.append((sent, wav_seg, is_para_end))

        parts = []
        words = []
        cursor_samples = 0
        single = len(raw_chunks) == 1
        sent_gap = int(SAMPLE_RATE * max(0.0, pause_ms) / 1000.0)
        para_gap = int(SAMPLE_RATE * max(pause_ms * 1.7, 600.0) / 1000.0) if pause_ms > 0 else 0

        for c_idx, (sent, wav_seg, is_para_end) in enumerate(raw_chunks):
            chunk = _trim_silence_and_fade(wav_seg, sr=SAMPLE_RATE, fade_ms=10.0, trim=not single)
            chunk_start_s = cursor_samples / SAMPLE_RATE
            chunk_end_s = (cursor_samples + chunk.size) / SAMPLE_RATE
            words.extend(_allocate_words(sent, chunk_start_s, chunk_end_s, use_norm=use_norm))
            parts.append(chunk)
            cursor_samples += chunk.size
            if c_idx < len(raw_chunks) - 1:
                gap = para_gap if is_para_end else sent_gap
                if gap > 0:
                    parts.append(np.zeros(gap, dtype=np.float32))
                    cursor_samples += gap

        wav = np.concatenate(parts, axis=0) if parts else np.zeros(0, dtype=np.float32)
        peak = float(np.max(np.abs(wav))) if wav.size else 0.0
        if peak > 0.99:
            wav = wav * (0.95 / peak)

        dt = time.perf_counter() - t0
        dur_s = len(wav) / SAMPLE_RATE
        if not words:
            words = [{'text': raw_text, 'start': 0.0, 'end': round(dur_s, 4)}]

        wav_path = Path(job['wav'])
        timing_path = Path(job['timing'])
        wav_path.parent.mkdir(parents=True, exist_ok=True)
        timing_path.parent.mkdir(parents=True, exist_ok=True)
        sf.write(str(wav_path), wav, SAMPLE_RATE, subtype='PCM_16')
        timing_path.write_text(json.dumps(words, ensure_ascii=False, indent=2), encoding='utf-8')
        print(
            f'[nc_tts] {idx + 1}/{len(jobs)}: {dur_s:.2f}s audio, {len(words)} kata '
            f'({dt:.2f}s, RTF={dt / max(dur_s, 1e-6):.2f})',
            flush=True,
        )


if __name__ == '__main__':
    main()
