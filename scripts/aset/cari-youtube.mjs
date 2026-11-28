// Mencari kandidat video di YouTube memakai yt-dlp. Pengguna yang memilih.
import {jalankan} from './bantu.mjs';

export async function cariYoutube(kata, jumlah = 8) {
  if (!kata?.trim()) throw new Error('Kata kunci kosong.');
  const keluaran = await jalankan('yt-dlp', ['--flat-playlist', '--no-warnings', '--dump-json', '--', `ytsearch${jumlah}:${kata.trim()}`]);
  return keluaran.trim().split('\n').filter(Boolean).map((baris) => {
    const v = JSON.parse(baris);
    return {
      judul: v.title, kanal: v.channel ?? v.uploader ?? '', durasi: v.duration ?? null,
      url: `https://www.youtube.com/watch?v=${v.id}`, pratinjau: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
    };
  });
}
