// Menyimpan aset dan mencatat datanya di daftar-aset.json pada folder publik proyek.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';

// Folder publik proyek aktif, diisi pipeline.
export const KERJA = process.env.PIPELINE_PUBLIC_DIR;
const GAMBAR = ['.jpg', '.jpeg', '.png', '.webp'];
const VIDEO = ['.mp4', '.webm', '.mov'];

export function bacaJson(file, kosong = {}) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : kosong;
}

export function periksaId(id) {
  if (!/^[a-z0-9-]+$/.test(id ?? '')) throw new Error('id hanya boleh huruf kecil, angka, dan "-".');
}

export function catat(id, data, dir = KERJA) {
  const file = path.join(dir, 'daftar-aset.json');
  const daftar = bacaJson(file);
  daftar[id] = data;
  writeFileSync(file, JSON.stringify(daftar, null, 2) + '\n');
}

export function simpanAset(id, file, {sumber = '', kredit = '', disetujui = false, sorot = [], dir = KERJA} = {}) {
  periksaId(id);
  const ext = path.extname(file).toLowerCase();
  const media = GAMBAR.includes(ext) ? 'gambar' : VIDEO.includes(ext) ? 'video' : null;
  if (!media) throw new Error(`Format ${ext || '(tanpa ekstensi)'} tidak didukung.`);

  const info = JSON.parse(execFileSync('ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path.resolve(file)], {encoding: 'utf8'}));
  const gambar = info.streams.find((s) => s.codec_type === 'video');
  if (!gambar?.width) throw new Error('File tidak berisi gambar yang bisa dibaca.');
  const durasi = media === 'video' ? Number(info.format.duration) : null;
  if (media === 'video' && !(durasi > 0)) throw new Error('Durasi video tidak terbaca.');

  const relatif = `aset/${id}${ext}`;
  const tujuan = path.join(dir, relatif);
  mkdirSync(path.dirname(tujuan), {recursive: true});
  if (path.resolve(file) !== path.resolve(tujuan)) copyFileSync(file, tujuan);

  const adaAudio = media === 'video' && info.streams.some((s) => s.codec_type === 'audio');
  // Sidik isi file: aset yang diganti harus diperiksa ulang dan memicu render ulang.
  const sidik = createHash('sha256').update(readFileSync(tujuan)).digest('hex').slice(0, 16);
  const data = {file: relatif, sidik, media, lebar: gambar.width, tinggi: gambar.height, durasi, adaAudio, sumber, kredit, disetujui, sorot};
  catat(id, data, dir);

  const peringatan = Math.min(gambar.width, gambar.height) < 720
    ? `Resolusi ${gambar.width}x${gambar.height} di bawah 720 px.` : '';
  return {...data, peringatan};
}
