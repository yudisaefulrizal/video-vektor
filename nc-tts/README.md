# NC-TTS Deploy — Paket Inferensi Mandiri

Paket inferensi **offline & mandiri** untuk **NC-TTS** (Text-to-Speech Bahasa Indonesia + kata sisipan Inggris berbasis fonem **IPA** + Flow Matching + **Vocos 24 kHz**). Seluruh bobot model, kamus IPA, vocab, dan kode sudah dibundel tanpa *hardcoded path* sehingga folder ini dapat langsung disalin ke server atau aplikasi lain.

## Spesifikasi Model
- **Arsitektur:** `TextEncoder` + `DurationPredictor` + `FlowDecoder` (Flow Matching, **`14,20M` parameter inferensi**)
- **Vocoder:** Vocos `24 kHz` mono (`PCM_16`) — dibundel lokal di `models/vocos/`
- **Representasi teks:** **62 simbol IPA murni** (`assets/ipa_vocab.json`)
- **Speaker tersedia** (`assets/speakers.json`):
  - `yudi` (`0`) — gaya `[playful]`
  - `id2` (`1`) — gaya netral
  - `id3` (`2`) — suara ke-3
- **Fitur bawaan:**
  - Normalisasi angka, Rupiah, jam, desimal, persen, dan **angka Romawi** (`II`, `IV`, `Bab I`, `Perang Dunia II`).
  - Pengejaan otomatis **singkatan kapital** (`KPK`, `ASN`, `API`, `GPU`) langsung ke IPA dengan `/e/` taling.
  - Deteksi **kata sisipan Inggris** via `assets/en_ipa_dict.json` (`116.401` entri CMUdict terfilter bentrok Indonesia).
  - **Pemecahan kalimat otomatis** (`pecah_kalimat` + `gabung_audio`) dengan *trim* hening tepi, *micro-fade* `10 ms` anti-klik, jeda kalimat (`350 ms`), dan jeda paragraf (`≥ 600 ms`).
- **Kinerja CPU:** `RTF ~0,35–0,55` (sekitar 2–3× lebih cepat dari *real-time*).

## Struktur Folder
```text
nc-tts-deploy/
├── README.md                 # Dokumentasi integrasi
├── requirements.txt          # Dependensi Python minimal
├── model.py                  # Arsitektur neural network TTS
├── normalisasi_angka.py      # Normalisasi angka, Romawi, singkatan, & pecah kalimat
├── g2p_ipa.py                # Frontend G2P (Indonesia + Inggris -> IPA)
├── engine.py                 # API Python (kelas NCTTS, thread-safe)
├── cli.py                    # Antarmuka baris perintah (CLI)
├── server.py                 # HTTP REST API ringan (stdlib http.server)
├── assets/
│   ├── ipa_vocab.json        # 62 token IPA kanonis
│   ├── speakers.json         # Peta nama speaker -> ID
│   └── en_ipa_dict.json      # Kamus pelafalan IPA Inggris
└── models/
    ├── nctts_best_ema.pt     # Checkpoint NC-TTS terbaik (EMA)
    └── vocos/
        ├── config.yaml
        └── pytorch_model.bin
```

## Instalasi
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```
*(Untuk server tanpa GPU, bisa pasang `torch` versi CPU agar ukuran instalasi jauh lebih kecil.)*

## 1. Pakai sebagai Library Python
```python
from engine import NCTTS

tts = NCTTS()  # otomatis pilih CUDA jika ada, selain itu CPU
meta = tts.synth_to_file(
    text="Tim KPK dan ASN memanfaatkan machine learning pada tahun 2026.",
    out_path="output.wav",
    speaker="yudi",   # atau "id2", "id3", atau integer 0 / 1 / 2
    steps=8,
    cfg_scale=1.5,
    pause_ms=350,
    seed=42,
)
print(meta)
```
Metode lain:
- `wav, sr, meta = tts.synth(...)` — mengembalikan array `np.ndarray` (`float32`, `24000 Hz`)
- `wav_bytes, meta = tts.synth_wav_bytes(...)` — mengembalikan byte WAV `PCM_16` langsung di memori

## 2. Pakai lewat CLI
```bash
python3 cli.py \
  --teks "Selamat datang. Model ini membaca cloud server dan Rp 150.000 dengan natural." \
  --speaker id2 \
  --steps 8 \
  --cfg-scale 1.5 \
  --jeda-ms 350 \
  --out hasil.wav
```
Dari file teks panjang:
```bash
python3 cli.py --file naskah.txt --speaker id3 --out narasi.wav
```

## 3. Pakai sebagai HTTP REST API
Jalankan server (tanpa FastAPI/Flask ekstra — murni Python stdlib):
```bash
python3 server.py --host 127.0.0.1 --port 8000
```

### Endpoint
- `GET /health` → info status, device, sample rate, params, dan daftar speaker
- `GET /speakers` → `{"speakers": {"yudi": 0, "id2": 1, "id3": 2}}`
- `POST /tts` → mengembalikan audio biner **`audio/wav`** (`24 kHz` mono `PCM_16`)

### Contoh `curl`
```bash
curl -s http://127.0.0.1:8000/health

curl -s -X POST http://127.0.0.1:8000/tts \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Tim KPK dan ASN memanfaatkan machine learning di cloud server.",
    "speaker": "yudi",
    "steps": 8,
    "cfg_scale": 1.5,
    "pause_ms": 350,
    "seed": 42
  }' \
  --output hasil.wav
```
Header respons `POST /tts`: `X-Audio-Duration`, `X-Infer-Ms`, `X-RTF`, `X-Sentences`, `X-Speaker`.

### Contoh Node.js (`fetch`)
```js
import fs from "node:fs";

const res = await fetch("http://127.0.0.1:8000/tts", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    text: "Halo dunia, ini narasi dari NC-TTS.",
    speaker: "id2",
    steps: 8,
    cfg_scale: 1.5,
  }),
});
if (!res.ok) throw new Error(await res.text());
fs.writeFileSync("hasil.wav", Buffer.from(await res.arrayBuffer()));
```

## Catatan Parameter
| Parameter | Default | Penjelasan |
|---|---|---|
| `speaker` | `"yudi"` | `"yudi"` (`0`), `"id2"` (`1`), atau `"id3"` (`2`) |
| `steps` | `8` | Jumlah langkah ODE (`6–12` seimbang cepat & jernih) |
| `cfg_scale` | `1.5` | `1.0` = natural, `1.5–2.0` = artikulasi & karakter speaker lebih tegas |
| `pause_ms` | `350` | Jeda antar kalimat dalam ms (pergantian paragraf otomatis `≥ 600 ms`) |
| `seed` | `-1` | `-1` = acak, `≥ 0` = konsisten (`seed + i` per kalimat) |
| `use_norm` | `true` | Aktifkan normalisasi angka, Romawi, singkatan, dan ejaan Indonesia |

## Memperbarui Model
Untuk mengganti checkpoint di kemudian hari dengan hasil pelatihan baru **yang memakai `ipa_vocab.json` sama (62 token)**:
1. Salin file `best_ema.pt` baru ke `models/nctts_best_ema.pt`.
2. Jika daftar speaker bertambah, perbarui `assets/speakers.json`.
3. Restart `server.py` (jika dipakai).
