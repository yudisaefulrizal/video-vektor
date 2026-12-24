// Pustaka wilayah Globe Satelit 3D yang terus berkembang (disimpan di public/globe/wilayah.json).
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const NEGARA_PATH = path.join(ROOT, '.cache/video-pipeline/peta/negara.geojson');
export const WILAYAH_PATH = path.join(ROOT, 'public/globe/wilayah.json');

const PALET = ['#38bdf8', '#fbbf24', '#4ade80', '#f472b6', '#a78bfa', '#fb923c', '#2dd4bf', '#f87171'];

const slug = (teks) =>
  String(teks || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

function jarakSq(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

/** Sederhanakan cincin [lon, lat] menjadi [[lat, lon], ...] agar ringan di WebGL 3D. */
export function ringkasCincin(cincin, minStepDeg = 0.25, maxTitik = 140) {
  if (!Array.isArray(cincin) || cincin.length < 4) return null;
  const hasil = [];
  let terakhir = null;
  const stepSq = minStepDeg * minStepDeg;
  for (const titik of cincin) {
    if (!terakhir || jarakSq(titik, terakhir) >= stepSq) {
      hasil.push([Number(titik[1].toFixed(2)), Number(titik[0].toFixed(2))]); // [lat, lon]
      terakhir = titik;
    }
  }
  if (hasil.length < 4) return null;
  // Tutup cincin
  const awal = hasil[0];
  const akhir = hasil[hasil.length - 1];
  if (awal[0] !== akhir[0] || awal[1] !== akhir[1]) hasil.push([awal[0], awal[1]]);
  // Turunkan kepadatan jika masih sangat panjang
  if (hasil.length > maxTitik) {
    const lompat = Math.ceil(hasil.length / maxTitik);
    const turun = hasil.filter((_, i) => i % lompat === 0);
    if (turun[turun.length - 1][0] !== awal[0] || turun[turun.length - 1][1] !== awal[1]) {
      turun.push([awal[0], awal[1]]);
    }
    return turun.length >= 4 ? turun : null;
  }
  return hasil;
}

function ekstrakRings(geo, {minStepDeg = 0.28, maxRings = 16, minTitik = 5} = {}) {
  const poligon = geo?.type === 'Polygon' ? [geo.coordinates] : geo?.type === 'MultiPolygon' ? geo.coordinates : [];
  const kandidat = [];
  for (const poli of poligon) {
    const luar = poli?.[0];
    if (!luar || luar.length < minTitik) continue;
    kandidat.push({len: luar.length, luar});
  }
  // Ambil daratan terbesar lebih dulu
  kandidat.sort((a, b) => b.len - a.len);
  const rings = [];
  for (const k of kandidat) {
    if (rings.length >= maxRings) break;
    const r = ringkasCincin(k.luar, minStepDeg);
    if (r) rings.push(r);
  }
  return rings;
}

function hitungBbox(rings) {
  let b = 180, s = 90, t = -180, u = -90;
  for (const ring of rings) {
    for (const [lat, lon] of ring) {
      if (lon < b) b = lon;
      if (lon > t) t = lon;
      if (lat < s) s = lat;
      if (lat > u) u = lat;
    }
  }
  return [Number(b.toFixed(2)), Number(s.toFixed(2)), Number(t.toFixed(2)), Number(u.toFixed(2))];
}

function hitungZoom(bbox) {
  const bentang = Math.max(bbox[2] - bbox[0], (bbox[3] - bbox[1]) * 1.4, 2);
  if (bentang > 70) return 3.05;
  if (bentang > 40) return 2.55;
  if (bentang > 20) return 2.28;
  if (bentang > 10) return 2.02;
  return 1.82;
}

export function bacaKatalogWilayah() {
  if (!existsSync(WILAYAH_PATH)) return {updatedAt: new Date().toISOString(), wilayah: []};
  return JSON.parse(readFileSync(WILAYAH_PATH, 'utf8'));
}

export function simpanKatalogWilayah(katalog) {
  mkdirSync(path.dirname(WILAYAH_PATH), {recursive: true});
  katalog.updatedAt = new Date().toISOString();
  writeFileSync(WILAYAH_PATH, JSON.stringify(katalog));
  return katalog;
}

export function cariNegaraLokal(nama) {
  if (!existsSync(NEGARA_PATH)) throw new Error('Cache Natural Earth belum tersedia (.cache/video-pipeline/peta/negara.geojson).');
  const q = String(nama || '').trim().toLowerCase();
  if (!q) throw new Error('Nama wilayah kosong.');
  const data = JSON.parse(readFileSync(NEGARA_PATH, 'utf8'));
  const matchKeys = (p, keys) => keys.some((k) => p[k] && String(p[k]).toLowerCase() === q);
  return (
    data.features.find((f) => matchKeys(f.properties ?? {}, ['NAME_ID', 'NAME', 'ADMIN', 'ISO_A2', 'ADM0_A3'])) ??
    data.features.find((f) => matchKeys(f.properties ?? {}, ['NAME_LONG', 'SOVEREIGNT'])) ??
    null
  );
}

/** Tambah atau perbarui satu entri wilayah di public/globe/wilayah.json dari fitur GeoJSON. */
export function tambahWilayahDariGeo({nama, kode = '', sumber = 'Natural Earth', geojson, warna, pusat, zoom, id, bbox: bboxOverride}) {
  const katalog = bacaKatalogWilayah();
  const rings = ekstrakRings(geojson);
  if (!rings.length) throw new Error(`Geometri untuk "${nama}" kosong atau terlalu kecil.`);
  const bbox = bboxOverride ?? hitungBbox(rings);
  const entriId = id ? slug(id) : slug(nama);
  const existingIdx = katalog.wilayah.findIndex((w) => w.id === entriId);
  const entri = {
    id: entriId,
    nama,
    kode: kode ? String(kode).toUpperCase() : '',
    sumber,
    pusat: pusat ?? [Number(((bbox[1] + bbox[3]) / 2).toFixed(2)), Number(((bbox[0] + bbox[2]) / 2).toFixed(2))],
    zoom: zoom ?? hitungZoom(bbox),
    warna: warna ?? PALET[(existingIdx >= 0 ? existingIdx : katalog.wilayah.length) % PALET.length],
    bbox,
    rings,
  };
  if (existingIdx >= 0) katalog.wilayah[existingIdx] = entri;
  else katalog.wilayah.push(entri);
  simpanKatalogWilayah(katalog);
  return entri;
}

export async function tambahWilayah(nama, opsi = {}) {
  const lokal = cariNegaraLokal(nama);
  if (lokal) {
    const p = lokal.properties ?? {};
    const displayName = opsi.nama ?? p.NAME_ID ?? p.NAME ?? nama;
    return tambahWilayahDariGeo({
      id: opsi.id ?? slug(displayName),
      nama: displayName,
      kode: p.ISO_A2 && p.ISO_A2 !== '-99' ? p.ISO_A2 : p.ADM0_A3 ?? '',
      sumber: 'Natural Earth',
      geojson: lokal.geometry,
      warna: opsi.warna,
      pusat: opsi.pusat,
      zoom: opsi.zoom,
    });
  }
  const {cariPeta} = await import('./peta.mjs');
  const hasil = (await cariPeta(nama))[Number(opsi.nomor || 0)];
  if (!hasil?.wilayah) throw new Error(`Wilayah "${nama}" tidak ditemukan di Natural Earth maupun OpenStreetMap.`);
  return tambahWilayahDariGeo({
    id: opsi.id ?? slug(opsi.nama ?? hasil.nama),
    nama: opsi.nama ?? hasil.nama,
    kode: hasil.kodeNegara ?? '',
    sumber: `OpenStreetMap: ${hasil.nama}`,
    geojson: hasil.wilayah,
    bbox: hasil.bbox.map((v) => Number(v.toFixed(2))),
    pusat: [Number(hasil.titik[1].toFixed(2)), Number(hasil.titik[0].toFixed(2))],
    warna: opsi.warna,
    zoom: opsi.zoom,
  });
}

// Jalankan langsung lewat CLI: node scripts/aset/globe-wilayah.mjs <nama> [id]
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [nama, id] = process.argv.slice(2);
  if (!nama) {
    console.error('Pakai: node scripts/aset/globe-wilayah.mjs "<nama wilayah>" [id]');
    process.exit(1);
  }
  tambahWilayah(nama, {id})
    .then((w) => console.log(`Tersimpan: ${w.nama} (${w.id}) — ${w.rings.length} poligon, warna ${w.warna}`))
    .catch((err) => { console.error(err.message); process.exit(1); });
}
