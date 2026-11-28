// Mengunduh hanya bagian yang dipilih dari video YouTube memakai yt-dlp.
import {readdirSync} from 'node:fs';
import path from 'node:path';
import {denganSementara, jalankan, periksaUrl, rentang} from './bantu.mjs';
import {potong} from './potong-video.mjs';
import {simpanAset} from './simpan-aset.mjs';

export async function unduhCuplikan(id, url, {mulai, selesai, dir} = {}) {
  const tautan = periksaUrl(url);
  const [a, b] = rentang(mulai, selesai);
  return denganSementara(async (tmp) => {
    const keluaran = await jalankan('yt-dlp', [
      '--no-playlist', '--no-warnings', '-f', 'bv*[height<=1080]+ba/b[height<=1080]',
      '--download-sections', `*${a}-${b}`, '--force-keyframes-at-cuts', '--merge-output-format', 'mp4',
      '--print', 'after_move:%(channel,uploader)s', '--no-simulate', '-o', path.join(tmp, 'unduhan.%(ext)s'), '--', tautan,
    ]);
    const hasil = readdirSync(tmp).find((f) => f.startsWith('unduhan.'));
    if (!hasil) throw new Error('yt-dlp tidak menghasilkan file.');
    const kanal = keluaran.trim().split('\n').pop();
    return simpanAset(id, await potong(path.join(tmp, hasil), path.join(tmp, 'cuplikan.mp4')),
      {sumber: `${tautan} (${a}-${b} dtk)`, kredit: `Cuplikan: ${kanal} / YouTube`, ...(dir && {dir})});
  });
}
