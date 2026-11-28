// Data peta dari OpenStreetMap (Nominatim). Pencarian dua langkah: kandidat, lalu pilihan.
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {ambil, unduh} from './bantu.mjs';
import {KERJA, catat, periksaId} from './simpan-aset.mjs';

// Batas OSM mencakup perairan, jadi daratan dan batas negara diambil dari Natural Earth (domain publik).
const DARATAN = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson';
const SIMPANAN = fileURLToPath(new URL('../../.cache/video-pipeline/peta/negara.geojson', import.meta.url));

async function daratan([barat, selatan, timur, utara]) {
  if (!existsSync(SIMPANAN)) {
    mkdirSync(path.dirname(SIMPANAN), {recursive: true});
    await unduh(DARATAN, `${SIMPANAN}.bagian`);
    renameSync(`${SIMPANAN}.bagian`, SIMPANAN);
  }
  // Hanya poligon yang bersinggungan dengan area tampilan, diberi jarak agar tepi layar tetap terisi.
  const x = (timur - barat) * 0.5 + 1;
  const y = (utara - selatan) * 0.5 + 1;
  const poligon = JSON.parse(readFileSync(SIMPANAN, 'utf8')).features
    .flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates))
    .filter(([luar]) => {
      let b = 180, s = 90, t = -180, u = -90;
      for (const [px, py] of luar) { b = Math.min(b, px); t = Math.max(t, px); s = Math.min(s, py); u = Math.max(u, py); }
      return t >= barat - x && b <= timur + x && u >= selatan - y && s <= utara + y;
    });
  return {type: 'MultiPolygon', coordinates: poligon};
}

let antrean = Promise.resolve();
// Nominatim membatasi satu permintaan per detik.
function nominatim(parameter) {
  const q = new URLSearchParams({format: 'jsonv2', polygon_geojson: '1', addressdetails: '1', 'accept-language': 'id', ...parameter});
  const hasil = antrean.then(async () => (await ambil(`https://nominatim.openstreetmap.org/search?${q}`)).json());
  antrean = hasil.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1100)));
  return hasil;
}
// [selatan, utara, barat, timur] menjadi [barat, selatan, timur, utara]
const bbox = ([s, u, b, t]) => [b, s, t, u].map(Number);

export async function cariPeta(nama) {
  if (!nama?.trim()) throw new Error('Nama wilayah kosong.');
  const data = await nominatim({q: nama, limit: '5', polygon_threshold: '0.002'});
  return data.map((d) => ({
    nama: d.name || d.display_name.split(',')[0], lengkap: d.display_name, kodeNegara: d.address?.country_code ?? '',
    titik: [Number(d.lon), Number(d.lat)], bbox: bbox(d.boundingbox), wilayah: d.geojson,
  }));
}

export async function pakaiPeta(id, pilihan, {dir = KERJA} = {}) {
  periksaId(id);
  let latarBbox = pilihan.bbox;
  if (pilihan.kodeNegara) {
    const [negara] = await nominatim({country: pilihan.kodeNegara, limit: '1', polygon_threshold: '0.1'});
    if (negara) latarBbox = bbox(negara.boundingbox);
  }
  // Kalau wilayahnya negara itu sendiri, pandangan awal diperlebar agar posisinya terlihat.
  const [b, sl, t, u] = pilihan.bbox;
  if (latarBbox[2] - latarBbox[0] < (t - b) * 3) {
    const r = Math.max((t - b) * 4, (u - sl) * 4, 12);
    latarBbox = [(b + t) / 2 - r, (sl + u) / 2 - r / 2, (b + t) / 2 + r, (sl + u) / 2 + r / 2];
  }
  const latar = await daratan(latarBbox);
  const relatif = `aset/${id}.json`;
  const sidik = createHash('sha256').update(JSON.stringify(pilihan)).digest('hex').slice(0, 16);
  mkdirSync(path.join(dir, 'aset'), {recursive: true});
  writeFileSync(path.join(dir, relatif), JSON.stringify({nama: pilihan.nama, titik: pilihan.titik, bbox: pilihan.bbox, wilayah: pilihan.wilayah, latar, latarBbox}));
  const data = {file: relatif, sidik, media: 'peta', lebar: 1920, tinggi: 1080, durasi: null, adaAudio: false,
    sumber: `OpenStreetMap: ${pilihan.lengkap}`, kredit: '© kontributor OpenStreetMap', disetujui: false, sorot: []};
  catat(id, data, dir);
  return {...data, peringatan: ''};
}
