# Panduan Aset Reusable (`src/`)

Modul visual berikut siap dipakai langsung oleh agen AI dalam kode adegan Remotion (`Film.tsx` / `Story.tsx`). **Gunakan modul ini terlebih dahulu** untuk peta, globe, garis waktu, dan grafik — jangan menulis ulang dari nol.

> Catatan: jangan mengubah berkas di dalam `src/`. Cukup impor dan kirim props sesuai kebutuhan adegan. Tekstur `public/globe/` sudah disalin otomatis ke folder publik proyek oleh pipeline.

---

## 1. `Globe` — Bola Bumi Satelit 3D
Path: `import {Globe} from '../../../src/globe'` *(sesuaikan path relatif ke root repo)*

- Cocok untuk: lokasi global, perbandingan antarnegara, rute antarbenua, transisi luar angkasa.
- Props utama:
  - `tema`: `'satelit'` (siang Blue Marble) | `'malam'` (lampu kota)
  - `mulai` / `tujuan`: `{lat: number, lon: number, zoom?: number}` (zoom `1.6–4.5`, default `2.85`)
  - `wilayah`: array dari `public/globe/wilayah.json` untuk menyorot batas negara 3D
  - `pin`: `[{nama, lat, lon, warna?, mulaiFrame?}]` (label pill otomatis tersembunyi di sisi belakang bumi)
  - `rute`: `[{dari: [lat, lon], ke: [lat, lon], warna?, mulaiFrame?, durasiFrame?}]` (tabung 3D)
  - `atmosfer?`, `bintang?`, `grid?`, `rotasiLambat?`
- Menambah negara/wilayah baru ke katalog bersama:
  ```bash
  node scripts/aset.mjs --project <id> globe-wilayah "Turki"
  ```

```tsx
<Globe
  tema="satelit"
  mulai={{lat: -2.5, lon: 115, zoom: 2.9}}
  tujuan={{lat: 21.4, lon: 39.8, zoom: 2.3}}
  pin={[{nama: 'Jakarta', lat: -6.2, lon: 106.8}, {nama: 'Makkah', lat: 21.4, lon: 39.8, warna: '#fbbf24'}]}
  rute={[{dari: [-6.2, 106.8], ke: [21.4, 39.8], warna: '#fbbf24'}]}
/>
```

---

## 2. `CinematicMap` — Peta & Rute Sinematik (MapLibre GL)
Path: `import {CinematicMap} from '../../../src/maps'`

- Cocok untuk: rute berantai bertahap (*Singapore → Shanghai → London → New York*), zoom dekat level kota dengan bangunan/satelit nyata dan kemiringan 3D (`pitch`/`bearing`).
- Prinsip: selalu definisikan **rute**, **kamera**, dan **timing** (`0..1`).
- Props utama:
  - `tema`: `'satelit'` (Esri) | `'vektor3d'` (OpenFreeMap Liberty) | `'gelap'` (Carto Dark)
  - `proyeksi`: `'globe'` | `'mercator'`
  - `titik`: `[{id, nama, lon, lat, warna?, mulai?}]`
  - `rute`: `[{dari: [lon, lat], ke: [lon, lat], warna?, mulai, selesai}]`
  - `kamera`: `[{saat, lon, lat, zoom, pitch?, bearing?}]`

```tsx
<CinematicMap
  tema="satelit"
  proyeksi="globe"
  titik={[{id: 'sg', nama: 'Singapura', lon: 103.8545, lat: 1.2855, mulai: 0}]}
  rute={[{dari: [103.8545, 1.2855], ke: [121.4737, 31.2304], warna: '#fbbf24', mulai: 0.05, selesai: 0.5}]}
  kamera={[
    {saat: 0, lon: 103.8545, lat: 1.2855, zoom: 4.5, pitch: 25},
    {saat: 1, lon: 121.4737, lat: 31.2304, zoom: 5.5, pitch: 40},
  ]}
/>
```

---

## 3. `Timeline` — Garis Waktu Sinematik
Path: `import {Timeline} from '../../../src/timeline'`

- Cocok untuk: kronologi sejarah, evolusi teknologi, rangkaian peristiwa.
- **Anti-slide:** biarkan `judul`/`subjudul` kosong agar fokus penonton tetap satu (hanya rel, tahun, dan kartu milestone aktif).
- Props utama:
  - `tema`: `'gelap'` | `'hangat'` | `'terang'`
  - `acara`: `[{tahun, judul, deskripsi?, era?, warna?, sorot?, mulaiFrame?}]`
  - `autoPan?`, `fokusIndex?`, `jarak?`

```tsx
<Timeline
  tema="hangat"
  autoPan={true}
  acara={[
    {tahun: '1945', judul: 'Proklamasi Kemerdekaan', era: 'Kemerdekaan', sorot: true},
    {tahun: '2026', judul: 'Era Digital', era: 'Modern'},
  ]}
/>
```

---

## 4. `DataViz` — Grafik, Perbandingan Skala & Counter
Path: `import {DataViz} from '../../../src/dataviz'`

- Cocok untuk: tren angka (`line`), perbandingan ukuran/luas jujur (`skala`), dan angka besar (`counter`).
- Sumbu Y otomatis memakai angka bulat manusiawi + ujung garis hidup dengan badge nilai bergerak.
- Props utama:
  - `mode`: `'line'` | `'skala'` | `'counter'`
  - `tema`: `'gelap'` | `'hangat'` | `'terang'`
  - `titik` (untuk `line`), `skala` + `bentukSkala: 'lingkaran' | 'batang'` (untuk `skala`), `counter` (untuk `counter`)
  - `sumber?`, `satuan?`, `desimal?`

```tsx
<DataViz
  mode="line"
  tema="gelap"
  satuan="jt"
  sumber="APJII"
  titik={[{label: '2020', nilai: 197}, {label: '2026', nilai: 235, sorot: true}]}
/>
```
