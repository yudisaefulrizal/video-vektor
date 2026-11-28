// Mengambil subtitle YouTube dan menyarankan momen berdasarkan kata yang sama.
// Ini pencocokan kata sederhana, bukan pemahaman makna.
import {readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {denganSementara, jalankan, keDetik, periksaUrl} from './bantu.mjs';

export function bacaVtt(teks) {
  const baris = [];
  let terakhir = '';
  for (const blok of teks.split(/\r?\n\r?\n/)) {
    const larik = blok.split(/\r?\n/);
    const i = larik.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [mulai, selesai] = larik[i].split('-->').map((w) => keDetik(w.trim().split(' ')[0]));
    // Subtitle otomatis mengulang baris sebelumnya; ulangan dibuang.
    for (const isi of larik.slice(i + 1).map((l) => l.replace(/<[^>]*>/g, '').trim()).filter(Boolean)) {
      if (isi === terakhir) continue;
      terakhir = isi;
      baris.push({mulai, selesai, teks: isi});
    }
  }
  return baris;
}

const kata = (t) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

export function saranMomen(baris, cari, {panjang = 8, jumlah = 5} = {}) {
  const dicari = kata(cari);
  const calon = baris.map((b, i) => {
    let j = i;
    while (j + 1 < baris.length && baris[j + 1].selesai - b.mulai <= panjang) j++;
    const isi = baris.slice(i, j + 1).map((x) => x.teks).join(' ');
    const ada = kata(isi);
    return {mulai: b.mulai, selesai: Math.max(baris[j].selesai, b.mulai + 1), teks: isi, nilai: [...dicari].filter((k) => ada.has(k)).length};
  }).filter((c) => c.nilai > 0).sort((a, b) => b.nilai - a.nilai || a.mulai - b.mulai);
  const pilih = [];
  for (const c of calon) {
    if (pilih.length < jumlah && !pilih.some((p) => c.mulai < p.selesai && p.mulai < c.selesai)) pilih.push(c);
  }
  return pilih;
}

export async function transkrip(url, bahasa = 'id') {
  if (!/^[a-z]{2,3}$/.test(bahasa)) throw new Error('Kode bahasa tidak valid.');
  const tautan = periksaUrl(url);
  return denganSementara(async (tmp) => {
    await jalankan('yt-dlp', ['--no-playlist', '--no-warnings', '--skip-download', '--write-subs', '--write-auto-subs',
      '--sub-langs', `${bahasa},${bahasa}-orig`, '--sub-format', 'vtt', '-o', path.join(tmp, 'sub'), '--', tautan]);
    const file = readdirSync(tmp).find((f) => f.endsWith('.vtt'));
    if (!file) throw new Error(`Video ini tidak punya subtitle "${bahasa}".`);
    return bacaVtt(readFileSync(path.join(tmp, file), 'utf8'));
  });
}
