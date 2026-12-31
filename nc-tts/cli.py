#!/usr/bin/env python3
"""CLI inferensi mandiri NC-TTS."""

import argparse
import sys
from pathlib import Path

from engine import NCTTS


def main() -> int:
    ap = argparse.ArgumentParser(description="Sintesis suara Bahasa Indonesia + kata sisipan Inggris (NC-TTS)")
    ap.add_argument("--teks", default="", help="Teks langsung yang akan disintesis")
    ap.add_argument("--file", default="", help="File .txt sumber teks")
    ap.add_argument("--speaker", default="yudi", help="Nama speaker (yudi/id2/id3) atau ID (0/1/2)")
    ap.add_argument("--steps", type=int, default=8, help="Jumlah ODE steps Flow Matching (default: 8)")
    ap.add_argument("--cfg-scale", type=float, default=1.5, help="CFG scale (1.0=normal, 1.5-2.0=tegas)")
    ap.add_argument("--jeda-ms", type=float, default=350.0, help="Jeda hening antar kalimat dalam ms")
    ap.add_argument("--seed", type=int, default=-1, help="Seed RNG (-1 = acak)")
    ap.add_argument("--tanpa-norm", action="store_true", help="Nonaktifkan normalisasi angka/Romawi/singkatan")
    ap.add_argument("--device", default="auto", help="auto | cpu | cuda")
    ap.add_argument("--out", default="hasil.wav", help="Path file WAV keluaran (24 kHz mono PCM_16)")
    args = ap.parse_args()

    if args.teks.strip():
        teks = args.teks.strip()
    elif args.file:
        p = Path(args.file)
        if not p.is_file():
            print(f"ERROR: file tidak ditemukan: {p}", file=sys.stderr)
            return 1
        teks = p.read_text(encoding="utf-8").strip()
    else:
        print("ERROR: isi --teks atau --file.", file=sys.stderr)
        return 1

    tts = NCTTS(device=args.device)
    meta = tts.synth_to_file(
        text=teks,
        out_path=args.out,
        speaker=args.speaker,
        steps=args.steps,
        cfg_scale=args.cfg_scale,
        pause_ms=args.jeda_ms,
        seed=args.seed,
        use_norm=not args.tanpa_norm,
    )
    print(
        f"OK: {meta['out_path']} | speaker={meta['speaker']} ({meta['speaker_id']}) | "
        f"{meta['duration_sec']:.2f}s ({meta['sentences']} kalimat) | "
        f"{meta['infer_ms']:.1f} ms | RTF={meta['rtf']:.3f}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
