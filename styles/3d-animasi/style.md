---
deskripsi: Animasi 3D bergaya stylized (Three.js): karakter, diorama lingkungan, objek mekanis, dan grafik 3D dengan pencahayaan studio lembut dan kamera sinematik.
---
Dunia **3D Animasi** bergaya *stylized* modern yang dirender dengan Three.js (`@remotion/three`).

- **Bentuk & proporsi 3D bersih:** padukan geometri halus (*rounded*, kapsul, silinder, torus, bidang bersegi bersih) agar setiap objek, bangunan, maupun karakter terasa rapi seperti animasi 3D edukasi modern.
- **Material & warna harmonis:** gunakan `MeshStandardMaterial` dengan variasi `roughness` dan `metalness` yang jelas (permukaan matte hangat, aksen logam halus, kaca semi-transparan untuk *cutaway* mekanis).
- **Karakter 3D ekspresif:** buat karakter 3D yang hidup dengan gerak bernapas, anggukan kepala, gestur tangan, dan pakaian rapi (untuk karakter wanita wajib mengenakan kerudung/hijab yang rapi dan menyatu dengan palet warna).
- **Pencahayaan 3 titik + kedalaman:** padukan *ambient/hemisphere light* lembut, *key light* hangat, *rim light* sejuk untuk memisahkan siluet, serta kabut lembut (`fog`) agar adegan terasa berjarak dan dalam.
- **Beragam jenis adegan 3D:**
  - **Karakter & interaksi** (penjelas, dialog, aksi sebab-akibat)
  - **Diorama lingkungan & alam** (pulau, hutan, ruangan, kota isometrik)
  - **Objek & mekanisme 3D** (*exploded view*, *cutaway* transparan, aliran energi/partikel)
  - **Grafik & visualisasi 3D** (batang 3D, skala, orbit planet/konsep ilmiah)
- **Tipografi bersih tanpa garis aksen:** jika perlu label singkat di layar, gunakan font `Lato` putih/gelap yang kontras dengan bayangan halus — **jangan gunakan garis aksen** di samping atau di bawah teks.
- **Kamera sinematik:** gunakan orbit tenang, *dolly-in*, dan transisi antaradegan yang mengalir mengikuti narasi di `timeline.json`.
