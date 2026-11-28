// Mengelola koleksi suara di audio-koleksi/.
import {execFile} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {jalankan} from './bantu.mjs';
import {bacaJson} from './simpan-aset.mjs';

export const KOLEKSI = fileURLToPath(new URL('../../audio-koleksi/', import.meta.url));

export const SUASANA = ['segar-tenang', 'kota', 'alam', 'haru', 'sepi-tegang'];

// Efek pendek. `peran` menentukan kapan dipakai; transisi dan muncul dipakai otomatis saat render.
export const PERAN = {transisi: 0.9, muncul: 0.35, ketik: 3, lonceng: 3};

export async function tambahEfek(file, peran, {judul, sumber = 'YouTube Audio Library', kredit = '', koleksi = KOLEKSI} = {}) {
  if (!Object.hasOwn(PERAN, peran)) throw new Error(`Peran harus salah satu dari ${Object.keys(PERAN).join(', ')}.`);
  const nama = (judul || path.basename(file, path.extname(file))).trim();
  const slug = nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const id = `efek-${peran}--${slug}`;
  mkdirSync(koleksi, {recursive: true});
  const tujuan = path.join(koleksi, `${id}.wav`);
  const lama = PERAN[peran];
  // Buang hening di awal, potong, pudarkan ujungnya, lalu samakan puncaknya ke -3 dB.
  const saring = `silenceremove=start_periods=1:start_threshold=-45dB,atrim=0:${lama},afade=t=out:st=${lama - 0.1}:d=0.1`;
  const {stderr} = await promisify(execFile)('ffmpeg', ['-hide_banner', '-i', path.resolve(file), '-af', `${saring},volumedetect`, '-f', 'null', '-'], {encoding: 'utf8'});
  const puncak = Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1]);
  if (!Number.isFinite(puncak)) throw new Error('Suara tidak terbaca atau hening.');
  await jalankan('ffmpeg', ['-v', 'error', '-y', '-i', path.resolve(file), '-af', `${saring},volume=${(-3 - puncak).toFixed(1)}dB`, '-ar', '48000', '-ac', '2', tujuan]);
  const durasi = Number(await jalankan('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tujuan]));
  const data = {file: `${id}.wav`, judul: nama, suasana: `efek-${peran}`, peran, durasi, kredit, sumber};
  writeFileSync(path.join(koleksi, 'daftar.json'), JSON.stringify({...daftarLatar(koleksi), [id]: data}, null, 2) + '\n');
  return {id, ...data};
}

export const daftarLatar = (koleksi = KOLEKSI) => bacaJson(path.join(koleksi, 'daftar.json'));

export async function tambahLatar(file, suasana, {judul, kredit = '', sumber = 'YouTube Audio Library', koleksi = KOLEKSI} = {}) {
  if (!SUASANA.includes(suasana)) throw new Error(`Suasana harus salah satu dari ${SUASANA.join(', ')}.`);
  const nama = (judul || path.basename(file, path.extname(file))).trim();
  const slug = nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  if (!slug) throw new Error('Judul tidak boleh kosong.');
  const id = `${suasana}--${slug}`;
  const daftar = daftarLatar(koleksi);
  if (daftar[id]) throw new Error(`"${nama}" sudah ada di koleksi.`);
  mkdirSync(koleksi, {recursive: true});
  const tujuan = path.join(koleksi, `${id}.mp3`);
  // Volume semua file disamakan agar batas 10% berlaku konsisten.
  await jalankan('ffmpeg', ['-v', 'error', '-y', '-i', path.resolve(file), '-vn', '-af', 'loudnorm=I=-20:TP=-2:LRA=11', '-ar', '48000', '-ac', '2', '-b:a', '192k', tujuan]);
  const durasi = Number(await jalankan('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tujuan]));
  const data = {file: `${id}.mp3`, judul: nama, suasana, durasi, kredit, sumber};
  writeFileSync(path.join(koleksi, 'daftar.json'), JSON.stringify({...daftarLatar(koleksi), [id]: data}, null, 2) + '\n');
  const peringatan = durasi < 30 ? `Durasi hanya ${durasi.toFixed(0)} detik; akan sering diulang.` : '';
  return {id, ...data, peringatan};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {values, positionals: [aksi, a, b]} = (await import('node:util')).parseArgs({allowPositionals: true, options: {judul: {type: 'string'}, kredit: {type: 'string'}}});
  if (aksi === 'tambah' && a && b) console.log(await tambahLatar(a, b, values));
  else if (aksi === 'efek' && a && b) console.log(await tambahEfek(a, b, values));
  else if (aksi === 'daftar') console.log(daftarLatar());
  else { console.error('Pakai: koleksi.mjs tambah <file> <suasana> | efek <file> <peran> | daftar'); process.exit(1); }
}
