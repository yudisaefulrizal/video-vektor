// Suara latar (opsional) dan efek gaya mode aset dari audio-koleksi/. Hasilnya menggantikan score.wav.
import {existsSync} from 'node:fs';
import path from 'node:path';
import {ROOT, readJson, command} from '../lib/pipeline.mjs';

export const KOLEKSI = path.join(ROOT, 'audio-koleksi');
export const daftarAudio = (koleksi = KOLEKSI) => readJson(path.join(koleksi, 'daftar.json'));
export const daftarSuasana = (koleksi = KOLEKSI) => [...new Set(Object.values(daftarAudio(koleksi)).filter((a) => !a.peran).map((a) => a.suasana))];

// Satu lagu untuk satu video: id yang diminta, atau lagu pertama pada suasana yang dipilih.
export function pilihLatar({suasana, latar} = {}, koleksi = KOLEKSI) {
  const semua = Object.entries(daftarAudio(koleksi)).filter(([, a]) => !a.peran);
  const dipilih = latar ? semua.find(([id]) => id === latar) : semua.find(([, a]) => a.suasana === suasana);
  if (!dipilih) throw new Error(`Suara latar tidak ditemukan. Isi "suasana" dengan salah satu dari ${daftarSuasana(koleksi).join(', ')}, atau "latar" dengan id di audio-koleksi/daftar.json.`);
  return {id: dipilih[0], ...dipilih[1]};
}

// Waktu (detik, dalam film) saat sesuatu muncul di layar dan diberi bunyi kecil.
export function titikMuncul(scenes, fps) {
  return scenes.flatMap((s) => {
    const semua = [
      ...s.lapisan.flatMap((l) => (l.butir ? l.butir.map((b) => b.detik) : [l.detik])),
      ...(s.sisipan?.langkah.map((l) => l.detik) ?? []),
      ...(s.grafik?.data.map((d) => d.detik) ?? []),
      ...s.tanda.map((t) => t.detik),
    ].filter(Number.isFinite).sort((a, b) => a - b);
    return semua.filter((t, i) => t > 0.5 && (i === 0 || t - semua[i - 1] > 0.35)).map((t) => s.dari / fps + t);
  });
}

// assemble.mjs mengalikan score.wav dengan 0.34, jadi tingkat di sini dibagi angka itu.
// Latar maksimal 10%: cukup samar di bawah narasi.
const GAIN = 0.34;
export async function buatSkorRealistis({scenes, fps, frames, rencana, output, signal, env, koleksi = KOLEKSI, pakaiLatar = true}) {
  const total = frames / fps;
  const lagu = pakaiLatar ? pilihLatar(rencana, koleksi) : null;
  const efek = Object.values(daftarAudio(koleksi)).filter((a) => a.peran);
  // Tanpa lagu, dasarnya hening supaya score.wav tetap sepanjang video.
  const masukan = lagu ? ['-stream_loop', '-1', '-i', path.join(koleksi, lagu.file)] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
  const saring = [lagu
    ? `[0:a]atrim=duration=${total},aresample=48000,volume=${(0.1 / GAIN).toFixed(4)},afade=t=in:st=0:d=1,afade=t=out:st=${Math.max(0, total - 2)}:d=2[latar]`
    : `[0:a]atrim=duration=${total}[latar]`];
  const label = ['[latar]'];
  for (const [peran, waktu, volume] of [
    ['transisi', scenes.slice(1).map((s) => s.dari / fps), 0.16],
    ['muncul', titikMuncul(scenes, fps), 0.12],
  ]) {
    const bunyi = efek.find((e) => e.peran === peran);
    if (!bunyi || !waktu.length || !existsSync(path.join(koleksi, bunyi.file))) continue;
    const n = masukan.filter((x) => x === '-i').length;
    masukan.push('-i', path.join(koleksi, bunyi.file));
    saring.push(`[${n}:a]aresample=48000,volume=${(volume / GAIN).toFixed(4)},asplit=${waktu.length}${waktu.map((_, i) => `[${peran}${i}]`).join('')}`);
    waktu.forEach((t, i) => {
      saring.push(`[${peran}${i}]adelay=${Math.round(t * 48000)}S:all=1[${peran}t${i}]`);
      label.push(`[${peran}t${i}]`);
    });
  }
  saring.push(`${label.join('')}amix=inputs=${label.length}:normalize=0:duration=longest:dropout_transition=0,apad,atrim=duration=${total}[keluar]`);
  await command('ffmpeg', ['-v', 'error', '-y', ...masukan, '-filter_complex', saring.join(';'), '-map', '[keluar]', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', output], {signal, env});
  return lagu;
}
