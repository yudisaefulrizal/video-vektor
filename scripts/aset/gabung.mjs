// Menyusun beberapa potongan YouTube menjadi satu aset video untuk satu scene.
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import {denganSementara, jalankan} from './bantu.mjs';
import {unduhCuplikan} from './unduh-video.mjs';
import {bacaJson, simpanAset} from './simpan-aset.mjs';

// potongan: [{url, mulai, selesai, pangkas}] ; pangkas = bagian atas dan bawah yang dibuang (0 sampai 0.3)
export async function gabungCuplikan(id, potongan, {dir} = {}) {
  if (!potongan?.length) throw new Error('Daftar potongan kosong.');
  return denganSementara(async (tmp) => {
    const berkas = [];
    const kredit = new Set();
    const sumber = [];
    for (const [i, p] of potongan.entries()) {
      const nama = `bagian-${i}`;
      await unduhCuplikan(nama, p.url, {mulai: String(p.mulai), selesai: String(p.selesai), dir: tmp});
      const data = bacaJson(path.join(tmp, 'daftar-aset.json'))[nama];
      kredit.add(data.kredit.replace(/^Cuplikan: | \/ YouTube$/g, ''));
      sumber.push(data.sumber);
      const keluar = path.join(tmp, `rata-${i}.mp4`);
      const pangkas = p.pangkas ? `crop=iw:ih*${(1 - 2 * p.pangkas).toFixed(3)},` : '';
      // Semua potongan disamakan: 1920x1080 penuh, 30 fps, tanpa suara.
      await jalankan('ffmpeg', ['-v', 'error', '-y', '-i', path.join(tmp, data.file), '-vf',
        `${pangkas}scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,setsar=1`,
        '-an', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', keluar]);
      berkas.push(keluar);
    }
    const daftar = path.join(tmp, 'daftar.txt');
    writeFileSync(daftar, berkas.map((f) => `file '${f}'`).join('\n'));
    const hasil = path.join(tmp, 'gabungan.mp4');
    await jalankan('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', daftar, '-c', 'copy', '-movflags', '+faststart', hasil]);
    return simpanAset(id, hasil, {sumber: sumber.join('; '), kredit: `Cuplikan: ${[...kredit].join(', ')} / YouTube`, ...(dir && {dir})});
  });
}
