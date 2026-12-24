---
deskripsi: Gabungan animasi sederhana (vektor datar hangat independen) dan footage video realistis (klip YouTube, peta, grafik, screenshot berita/X/Threads) tanpa backsound.
hibrid: ya
latar: tidak
---
## Layer Pemilihan Visual (`rencana-visual.json`)

Setelah tahap `audio` selesai, baca `timeline.json` dan tentukan jenis visual setiap scene secara eksplisit di `rencana-visual.json` sebelum mulai menulis kode adegan:

1. **`video`** — kejadian nyata, lokasi, atau objek dunia nyata yang memang terekam kamera (cari klip YouTube terlebih dahulu lewat alat aset; cadangan video stok). Hindari memakai lebih dari 2 segmen dari satu video YouTube yang sama.
2. **`screenshot`** — **khusus untuk fakta terkini** (berita, unggahan/status **X** atau **Threads** orang terkenal/akun resmi, halaman web resmi terbaru, laporan, atau pengumuman). Jangan dipakai sebagai pengganti B-roll benda fisik atau artikel Wikipedia umum.
3. **`animasi`** — konsep abstrak, proses/mekanisme yang tidak terlihat kamera, perbandingan skala, rekonstruksi sejarah, alur sebab-akibat, atau ilustrasi karakter penuh.
4. **`gabungan`** — memadukan footage/screenshot nyata **dan** animasi vektor datar hangat dalam **satu scene**. Pilih salah satu `bentuk_gabungan`:
   - `overlay`: rekaman/screenshot nyata sebagai latar, lalu animasi/diagram/ikon/karakter bergerak muncul di atasnya.
   - `berdampingan`: layar terbagi (*split-screen*) — satu sisi footage/screenshot nyata, sisi lain animasi yang menjelaskan mekanismenya.
   - `berurutan`: buka scene dengan footage nyata untuk konteks, lalu *dissolve/zoom* ke animasi untuk membedah cara kerjanya.

Format `rencana-visual.json`:
```json
{
  "scenes": [
    {"index": 1, "jenis": "video", "kata_kunci": "...", "alasan": "..."},
    {"index": 2, "jenis": "gabungan", "bentuk_gabungan": "overlay", "kata_kunci": "...", "alasan": "..."},
    {"index": 3, "jenis": "animasi", "alasan": "..."}
  ]
}
```
Jika unduhan atau pemeriksaan footage untuk `video`, `screenshot`, atau `gabungan` gagal/tidak lolos filter, otomatis ubah scene itu menjadi `animasi` dan catat alasannya di `rencana-visual.json`. Jangan memakai foto umum sebagai pengganti video.

## Konsep Visual

Gaya ini menggabungkan **dua dunia visual** dalam satu video secara halus dan menyatu:

1. **Animasi sederhana (vektor datar hangat):**
   - Dipakai untuk menjelaskan **konsep abstrak, proses/mekanisme, perbandingan skala, rekonstruksi sejarah, dan alur sebab-akibat**.
   - **Acuan utama ada di folder `contoh/` milik gaya ini sendiri** (`contoh/components/Illustrations.tsx`, palet hangat `C`, cara menggambar bentuk membulat, bayangan lembut, karakter ekspresif yang bernapas/berkedip, dan gerak sekunder). Tiru kualitas visual, warna hangat, dan kelancaran geraknya — bukan layar hitam kosong atau grafik garis polos.
   - **Sesuaikan dengan tema video:** jangan menyisakan karakter atau cerita kucing pada tema lain.
   - **Independen:** seluruh kode yang dipakai proyek ini berasal dari salinan lokalnya sendiri, jangan mengimpor atau menautkan langsung ke `styles/animasi-sederhana/`.

2. **Footage & bukti realistis:**
   - Dipakai untuk **kejadian nyata, lokasi, data, dan fakta terkini**.
   - **Klip video asli (YouTube / video stok):** letakkan aset video yang dibutuhkan di folder `aset/` proyek (`hasil/<id>/aset/`, sudah tertaut ke `public/aset/`), lalu tampilkan lewat `<OffthreadVideo src={staticFile('aset/...')} muted />`. Hindari memakai lebih dari 2 segmen dari satu video YouTube yang sama.
   - **Screenshot web:** **khusus untuk fakta terkini** (berita, unggahan/status **X** atau **Threads** orang terkenal/akun resmi, halaman web resmi terbaru, laporan, atau pengumuman). Jangan dipakai sebagai jalan pintas pengganti B-roll benda fisik atau artikel Wikipedia umum.
   - **Jangan memakai foto umum** sebagai pengganti video; jika tidak ada klip video yang cocok dan bersih, langsung beralih ke **animasi sederhana**!

## Pemeriksaan Footage Wajib

Untuk setiap footage/screenshot yang dipakai, pastikan:
- Relevan dengan kalimat narasi dan subjeknya benar (tidak salah tempat/orang/peristiwa).
- Resolusi minimal `720px` pada sisi terpendek, tanpa watermark atau subtitle tertanam.
- Tidak menampilkan wanita tanpa kerudung (termasuk di latar belakang, poster, atau layar di dalam gambar). Jika ragu, buang dan ganti dengan klip lain atau **animasi sederhana**.

## Menjaga Kesatuan Visual (Agar Tidak Terasa Tempelan)

- **Satu tipografi:** gunakan font `Lato` (400 dan 800) secara konsisten di animasi maupun overlay footage.
- **Satu palet hangat & aksen konsisten:** gunakan palet hangat seperti konstanta `C` di `contoh/components/Illustrations.tsx` (oranye, krem, teal, mint, navy lembut, ungu, merah muda, emas) — hindari latar hitam pekat kosong untuk adegan animasi maupun grafik polos tanpa konteks visual.
- **Hindari gaya slide PowerPoint:** jangan memasang kotak judul/label pengantar di pojok layar yang mengulang apa yang sudah dijelaskan narasi atau sudah jelas dari visualnya (mis. *"Perbandingan waktu cuci / Satu sesi makan yang sama"*). Biarkan narasi dan animasi yang bercerita; teks hanya boleh muncul bila benar-benar menambah informasi (angka kunci, istilah penting, rumus, atau label singkat langsung pada objek yang dibahas).
- **Label/lower-third seperlunya & modern:** hindari kotak gelap tebal dan **jangan gunakan garis aksen** (vertikal di samping kiri/kanan maupun garis bawah/atas) pada teks, judul, atau *lower-third*. Jika memang perlu label singkat, gunakan teks putih tajam bersih dengan bayangan halus (*drop shadow*) atau panel tipis semi-transparan polos tanpa garis aksen.
- **Transisi halus:** gunakan *cross-dissolve* atau *zoom* ringan (`12–16` frame) saat berpindah antara footage nyata dan animasi sederhana.
- **Tanpa kredit di layar video:** simpan sumber/atribusi footage secara rapi di catatan proyek (`laporan-aset.txt` jika ada) tanpa menempel kotak kredit di pojok layar video.

## Audio

Tanpa musik latar dan tanpa efek suara (`score.wav` dibiarkan hening / tidak mendominasi) — hanya narasi bersih.
