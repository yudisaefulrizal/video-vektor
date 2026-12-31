#!/usr/bin/env python3
"""Server HTTP REST API ringan untuk NC-TTS (tanpa dependensi framework web ekstra)."""

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from engine import NCTTS

ENGINE: NCTTS | None = None


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, fmt: str, *args) -> None:
        print(f"[NC-TTS] {self.address_string()} - {fmt % args}", flush=True)

    def do_GET(self) -> None:
        assert ENGINE is not None
        path = urlparse(self.path).path
        if path == "/health":
            self._send_json(200, ENGINE.info())
            return
        if path == "/speakers":
            self._send_json(200, {"speakers": ENGINE.speakers})
            return
        self._send_json(404, {"error": f"Endpoint tidak ditemukan: {path}"})

    def do_POST(self) -> None:
        assert ENGINE is not None
        path = urlparse(self.path).path
        if path != "/tts":
            self._send_json(404, {"error": f"Endpoint tidak ditemukan: {path}"})
            return

        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            self._send_json(400, {"error": "Body JSON kosong."})
            return
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception as exc:
            self._send_json(400, {"error": f"JSON tidak valid: {exc}"})
            return

        text = str(body.get("text", "")).strip()
        if not text:
            self._send_json(400, {"error": "Field 'text' wajib diisi."})
            return

        try:
            wav_bytes, meta = ENGINE.synth_wav_bytes(
                text=text,
                speaker=body.get("speaker", "yudi"),
                steps=int(body.get("steps", 8)),
                cfg_scale=float(body.get("cfg_scale", 1.5)),
                pause_ms=float(body.get("pause_ms", 350.0)),
                seed=int(body.get("seed", -1)),
                use_norm=bool(body.get("use_norm", True)),
            )
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})
            return
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})
            return

        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(wav_bytes)))
        self.send_header("X-Audio-Duration", str(meta["duration_sec"]))
        self.send_header("X-Infer-Ms", str(meta["infer_ms"]))
        self.send_header("X-RTF", str(meta["rtf"]))
        self.send_header("X-Sentences", str(meta["sentences"]))
        self.send_header("X-Speaker", str(meta["speaker"]))
        self.end_headers()
        self.wfile.write(wav_bytes)


def main() -> None:
    global ENGINE
    ap = argparse.ArgumentParser(description="HTTP REST API server untuk NC-TTS")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--device", default="auto", help="auto | cpu | cuda")
    args = ap.parse_args()

    print(f"Memuat model NC-TTS (device={args.device})...", flush=True)
    ENGINE = NCTTS(device=args.device)
    info = ENGINE.info()
    print(
        f"Siap di http://{args.host}:{args.port} | model={info['model']} | "
        f"device={info['device']} | speakers={info['speakers']}",
        flush=True,
    )
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.", flush=True)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
