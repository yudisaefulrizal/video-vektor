// Langkah pipeline khusus gaya bermode "aset": validasi rencana, data render, audio, dan laporan.
import path from 'node:path';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readJson, writeJson} from '../lib/pipeline.mjs';
import {bacaJson} from './simpan-aset.mjs';
import {buatSkorRealistis, pilihLatar} from './audio.mjs';
import {loadStyle, DEFAULT_STYLE} from '../lib/styles.mjs';

export const LAPORAN = 'laporan-aset.txt';

const pakaiLatar = (p) => loadStyle(readJson(p.metadata).style ?? DEFAULT_STYLE).latar;

export async function bacaRencana(p) {
  // Modul penyusun diambil dari kode proyek agar validasi sama dengan yang dirender.
  const {susunScene, periksaRencana} = await import(pathToFileURL(path.join(p.source, 'lib/susun.mjs')));
  const timeline = readJson(p.timeline), visual = readJson(path.join(p.source, 'visual.json'));
  const daftar = bacaJson(path.join(p.publicDir, 'daftar-aset.json'));
  const galat = periksaRencana(timeline, visual, daftar);
  if (!galat.length && pakaiLatar(p)) try { pilihLatar(visual); } catch (error) { galat.push(error.message); }
  return {timeline, visual, daftar, galat, scenes: galat.length ? [] : susunScene(timeline, visual, daftar)};
}

export async function siapkanRender(p, {signal, env} = {}) {
  const data = await bacaRencana(p);
  if (data.galat.length) throw new Error(`Rencana visual belum lengkap:\n${data.galat.join('\n')}`);
  const dipakai = new Set(data.visual.scenes.map((s) => s.aset?.id).filter(Boolean));
  writeJson(path.join(p.source, 'aset.json'), Object.fromEntries(Object.entries(data.daftar).filter(([id]) => dipakai.has(id))));
  await buatSkorRealistis({scenes: data.scenes, fps: data.timeline.fps, frames: data.timeline.durationInFrames, rencana: data.visual, output: path.join(p.publicDir, 'audio/score.wav'), signal, env, pakaiLatar: pakaiLatar(p)});
}

export function isiLaporan(scenes, lagu) {
  const baris = ['LAPORAN ASET', '', 'Pemeriksaan footage dilakukan otomatis oleh agen. Periksa kembali sebelum tayang.', ''];
  const kredit = new Set();
  scenes.forEach((s, i) => {
    const v = s.visual;
    const isi = s.grafik ? `grafik (sumber: ${s.grafik.sumber})` : v ? `${v.media}: ${v.sumber || '-'}` : 'animasi';
    baris.push(`Scene ${i + 1}: ${isi}`);
    if (v?.catatanPeriksa) baris.push(`  Hasil periksa: ${v.catatanPeriksa}`);
    if (s.cadangan) baris.push(`  CADANGAN: ${s.cadangan}`);
    if (s.grafik) kredit.add(s.grafik.sumber);
    else if (v) kredit.add([v.kredit, v.sumber].filter(Boolean).join(' — '));
  });
  if (lagu) kredit.add([lagu.kredit, `Suara latar: ${lagu.judul} (${lagu.sumber})`].filter(Boolean).join(' — '));
  return [...baris, '', 'KREDIT', ...[...kredit].filter(Boolean)].join('\n') + '\n';
}

export async function tulisLaporan(p, file) {
  const data = await bacaRencana(p);
  if (data.galat.length) throw new Error(data.galat.join('\n'));
  writeFileSync(file, isiLaporan(data.scenes, pakaiLatar(p) ? pilihLatar(data.visual) : null));
}
