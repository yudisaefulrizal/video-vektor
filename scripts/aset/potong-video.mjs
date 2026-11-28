import path from 'node:path';
import {denganSementara, jalankan, rentang} from './bantu.mjs';
import {simpanAset} from './simpan-aset.mjs';

// Memotong dan mengubah ke mp4 H.264 yang pasti bisa dibaca Remotion.
export async function potong(masuk, keluar, waktu) {
  const potongan = waktu ? ['-ss', String(waktu[0]), '-t', String(waktu[1] - waktu[0])] : [];
  await jalankan('ffmpeg', ['-v', 'error', '-y', ...potongan, '-i', path.resolve(masuk),
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-movflags', '+faststart', keluar]);
  return keluar;
}

export async function potongAset(id, file, {mulai, selesai, sumber = '', kredit = '', dir} = {}) {
  const waktu = mulai || selesai ? rentang(mulai, selesai) : undefined;
  return denganSementara(async (tmp) =>
    simpanAset(id, await potong(file, path.join(tmp, 'potongan.mp4'), waktu), {sumber, kredit, ...(dir && {dir})}));
}
