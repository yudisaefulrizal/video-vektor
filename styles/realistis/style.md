---
deskripsi: Cuplikan video asli (YouTube didahulukan) dengan peta, grafik, dan animasi penjelas.
mode: aset
---
## Urutan memilih visual untuk tiap kalimat

1. Cuplikan video YouTube. Coba beberapa kata kunci (termasuk bahasa Inggris) dan beberapa kanal. Hindari memakai lebih dari 2 segmen dari satu video YouTube yang sama agar visual tidak monoton.
2. Video stok (`cari-foto --jenis video`).
3. Animasi independen bergaya **animasi sederhana** (ilustrasi vektor datar berwarna hangat sebagai *referensi visual saja* — buat secara mandiri di komponen/visual proyek ini, jangan menyalin atau mengimpor langsung dari folder `styles/animasi-sederhana/`).

Jangan memakai `foto` sebagai pengganti video umum. Aturan khusus gambar diam:
- `screenshot`: **khusus untuk fakta terkini** (mis. berita, unggahan/status X atau Threads orang terkenal/akun resmi, halaman web resmi terbaru, laporan, atau pengumuman yang memang perlu bukti tampilan web) — jangan dipakai sebagai jalan pintas pengganti B-roll benda fisik atau artikel Wikipedia umum.
- `peta`: untuk letak wilayah.
- `grafik`: untuk angka atau perbandingan.

Untuk 2–3 sebagai pengganti video YouTube, isi `cadangan` pada scene itu dengan alasannya.

## Pemeriksaan wajib

Tidak ada manusia yang memeriksa sebelum render. Untuk setiap aset jalankan `periksa`, buka gambarnya, dan lihat sendiri. Loloskan hanya kalau semuanya terpenuhi:

- Relevan dengan kalimat narasi.
- Subjek benar: spesies, orang, tempat, atau peristiwa yang dimaksud, bukan yang mirip. Pastikan juga dari judul, kanal, dan sumbernya.
- Sisi terpendek minimal 720 px.
- Tanpa watermark, subtitle tertanam, atau elemen yang menutupi subjek.
- Masih berlaku untuk waktu kejadian yang dibahas.
- Tidak menampilkan wanita tanpa kerudung, termasuk di latar belakang, sekilas, atau di layar, poster, dan foto di dalam gambar. Ini berlaku untuk video, foto, dan screenshot. Kalau ada, `tolak` dan cari footage lain; boleh juga memotong rentang waktu lain yang bersih, lalu periksa ulang. Pada cuplikan berisi orang, 9 frame bisa melewatkan sebagian: ekstrak juga satu frame per detik dengan ffmpeg ke folder lembar periksa dan lihat semuanya. Kalau tidak terlihat jelas, anggap tidak lolos. Kalau tidak ada pengganti yang bersih, ikuti urutan cadangan.

Kalau ragu, `tolak` dan cari yang lain. Jangan menampilkan cuplikan suatu tempat atau peristiwa seolah-olah tempat atau peristiwa lain, termasuk saat label nama tampil di layar. Jangan membuat angka, kutipan, atau sumber karangan.

## Pemotongan

Ambil 3–15 detik per cuplikan. Cuplikan yang lebih pendek dari scene akan menahan frame terakhirnya, jadi sesuaikan panjangnya dengan durasi scene di timeline. Scene panjang lebih hidup dengan beberapa potongan (`gabung`). Suara asli cuplikan tidak dipakai.

## visual.json

`{"suasana": "...", "latar": "", "scenes": [...]}`. `scenes` satu elemen per kalimat naskah, urutannya sama. Semua properti scene opsional, tetapi layar tidak boleh kosong:

- `aset`: `{"id", "jenis": video|foto|screenshot|peta, "tata_letak": layar_penuh|bingkai|berdampingan, "gerak": diam|zoom|scroll}`.
- `cadangan`: alasan tidak memakai video YouTube.
- `teks`: teks kunci singkat (tidak tampil kalau ada `lapisan`).
- `grafik`: `{"judul", "satuan", "sumber", "desimal", "data": [{"peringkat", "nama", "nilai", "saat"}]}`; menggantikan aset.
- `lapisan`: daftar animasi di atas footage; bentuk tiap jenis ada di `komponen/Lapisan.tsx`.
- `tanda`: nama wilayah pada peta, `[{"nama", "titik": [bujur, lintang], "saat"}]`.
- `sisipan`: diagram sebab-akibat `alur`; bentuknya ada di `komponen/Alur.tsx`.

`saat` dan `sampai` berisi frasa yang persis ada pada `audio_text` kalimat itu; animasi muncul ketika frasa diucapkan. Gunakan animasi seperlunya: label, angka, dan diagram yang membantu pemahaman, bukan salinan narasi.

**Hindari gaya slide PowerPoint:** jangan memasang kotak judul/label pengantar (seperti `jenis: 'label'`) yang sekadar mengulang apa yang sudah dijelaskan narasi atau sudah jelas dari visualnya. Biarkan narasi, footage, dan animasi yang bercerita; tampilkan teks hanya untuk angka kunci, nama istilah penting, rumus, atau penekanan singkat yang benar-benar diperlukan.

## Audio

`suasana` dipilih menurut suasana cerita, bukan judul lagu; lihat daftar dari perintah `audio`. `latar` boleh diisi id lagu tertentu. Volume dan efek diatur pipeline. Jangan mengunduh audio baru.
