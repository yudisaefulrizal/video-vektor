// Alat aset untuk agen pada gaya realistis: node scripts/aset.mjs --project <id> <perintah> ...
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {loadEnvironment, projectPaths} from './lib/project.mjs';

const BANTUAN = `Perintah:
  cari-youtube <kata kunci>
  transkrip <url> <kata yang dicari> [--bahasa id]
  youtube <id> <url> <mulai> <selesai>
  gabung <id> '<json [{"url","mulai","selesai","pangkas"}]>'
  cari-foto <kata kunci> [--jenis foto|video]
  stok <id> '<json satu kandidat dari cari-foto>'
  screenshot <id> <url> [--mode layar|penuh|elemen] [--selektor s] [--sorot teks]
  cari-peta <nama wilayah>
  peta <id> <nama wilayah> [--nomor 0]
  globe-wilayah <nama wilayah> [id]  simpan batas wilayah ke katalog globe 3D
  periksa <id>                   membuat lembar frame untuk dilihat
  lolos <id> "<apa yang terlihat>"
  tolak <id>
  audio                          daftar suasana dan lagu
  validasi                       memeriksa visual.json`;

loadEnvironment();
const {values, positionals} = parseArgs({allowPositionals: true, options: {
  project: {type: 'string'}, bahasa: {type: 'string'}, jenis: {type: 'string'}, mode: {type: 'string'},
  selektor: {type: 'string'}, sorot: {type: 'string'}, nomor: {type: 'string'},
}});
const [perintah, a, b, c, d] = positionals;
if (!values.project || !perintah) { console.error(`Berikan --project <id> dan perintah.\n${BANTUAN}`); process.exit(1); }
const p = projectPaths(values.project), dir = p.publicDir;
mkdirSync(dir, {recursive: true});
const tampil = (nilai) => console.log(JSON.stringify(nilai, null, 2));

const {bacaJson, catat, periksaId} = await import('./aset/simpan-aset.mjs');
const catatanAset = (id) => {
  periksaId(id);
  const data = bacaJson(path.join(dir, 'daftar-aset.json'))[id];
  if (!data) throw new Error(`Aset "${id}" belum ada.`);
  return data;
};

const kerja = {
  'cari-youtube': async () => tampil(await (await import('./aset/cari-youtube.mjs')).cariYoutube(a)),
  transkrip: async () => {
    const t = await import('./aset/transkrip.mjs');
    tampil(t.saranMomen(await t.transkrip(a, values.bahasa || 'id'), b));
  },
  youtube: async () => tampil(await (await import('./aset/unduh-video.mjs')).unduhCuplikan(a, b, {mulai: c, selesai: d, dir})),
  gabung: async () => tampil(await (await import('./aset/gabung.mjs')).gabungCuplikan(a, JSON.parse(b), {dir})),
  'cari-foto': async () => tampil(await (await import('./aset/cari-foto.mjs')).cari(a, values.jenis || 'foto')),
  stok: async () => tampil(await (await import('./aset/cari-foto.mjs')).pakaiKandidat(a, JSON.parse(b), {dir})),
  screenshot: async () => tampil(await (await import('./aset/screenshot.mjs')).screenshot(a, b, {mode: values.mode, selektor: values.selektor, sorot: values.sorot, dir})),
  'cari-peta': async () => tampil((await (await import('./aset/peta.mjs')).cariPeta(a)).map(({wilayah, ...r}, nomor) => ({nomor, ...r}))),
  peta: async () => {
    const m = await import('./aset/peta.mjs');
    const pilihan = (await m.cariPeta(b))[Number(values.nomor || 0)];
    if (!pilihan) throw new Error('Wilayah tidak ditemukan.');
    tampil(await m.pakaiPeta(a, pilihan, {dir}));
  },
  'globe-wilayah': async () => {
    const {tambahWilayah} = await import('./aset/globe-wilayah.mjs');
    tampil(await tambahWilayah(a, {id: b, nomor: Number(values.nomor || 0)}));
  },
  periksa: async () => tampil(await (await import('./aset/periksa.mjs')).periksa(a, catatanAset(a), {dir, keluar: path.join(p.cache, 'periksa')})),
  lolos: async () => {
    const data = catatanAset(a);
    if (data.diperiksa !== data.sidik) throw new Error(`Jalankan "periksa ${a}" dan lihat hasilnya terlebih dahulu.`);
    if (!b || b.trim().length < 20) throw new Error('Tulis apa yang benar-benar terlihat pada frame (minimal 20 karakter).');
    catat(a, {...data, disetujui: true, catatanPeriksa: b.trim()}, dir);
    console.log(`Aset "${a}" lolos.`);
  },
  tolak: async () => { catat(a, {...catatanAset(a), disetujui: false}, dir); console.log(`Aset "${a}" ditolak.`); },
  audio: async () => tampil((await import('./aset/audio.mjs')).daftarAudio()),
  validasi: async () => {
    const {galat} = await (await import('./aset/mode.mjs')).bacaRencana(p);
    if (galat.length) throw new Error(galat.join('\n'));
    console.log('Rencana visual lengkap.');
  },
};
try {
  if (!Object.hasOwn(kerja, perintah)) throw new Error(`Perintah tidak dikenal.\n${BANTUAN}`);
  await kerja[perintah]();
} catch (error) {
  // Pesan error dari yt-dlp atau ffmpeg ada di stderr.
  console.error(error.stderr?.trim().split('\n').slice(-4).join('\n') || error.message);
  process.exitCode = 1;
}
