// Menyiapkan gambar yang harus dilihat agen sebelum sebuah aset boleh dipakai.
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {jalankan} from './bantu.mjs';
import {catat} from './simpan-aset.mjs';

export async function periksa(id, data, {dir, keluar}) {
  const asal = path.join(dir, data.file);
  let lihat = asal;
  if (data.media === 'video') {
    mkdirSync(keluar, {recursive: true});
    lihat = path.join(keluar, `${id}.jpg`);
    // Sembilan frame merata sepanjang cuplikan dalam satu lembar.
    await jalankan('ffmpeg', ['-v', 'error', '-y', '-i', asal, '-vf', `fps=9/${data.durasi},scale=640:-2,tile=3x3:padding=6`, '-frames:v', '1', '-q:v', '3', lihat]);
  }
  catat(id, {...data, diperiksa: data.sidik}, dir);
  return {
    id, lihat: data.media === 'peta' ? null : lihat, media: data.media, lebar: data.lebar, tinggi: data.tinggi, durasi: data.durasi, sumber: data.sumber,
    wajib: data.media === 'peta' ? 'Pastikan nama dan sumber wilayah benar.' : 'Buka berkas "lihat" dengan alat baca gambar, lalu nilai: relevan, subjek benar, tanpa watermark, tidak tertutup teks, tidak ada wanita tanpa kerudung (kalau ada orang, cek juga satu frame per detik).',
  };
}
