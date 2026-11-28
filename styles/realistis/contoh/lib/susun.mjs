// Menggabungkan timeline narasi, rencana visual agen, dan catatan aset.
// Dipakai Node (validasi, audio, laporan) dan Remotion, jadi tidak boleh mengimpor modul Node.
import {isiWaktu} from './waktu.mjs';

export const JENIS = ['video', 'foto', 'screenshot', 'peta'];
export const TATA_LETAK = ['layar_penuh', 'bingkai', 'berdampingan'];
export const GERAK = ['diam', 'zoom', 'scroll'];
export const LAPISAN = ['judul', 'label', 'daftar_coret', 'daftar', 'rumus', 'pilihan'];

const cocok = (jenis, media) =>
  jenis === 'video' ? media === 'video' : jenis === 'peta' ? media === 'peta' || media === 'gambar' : media === 'gambar';

export function susunScene(timeline, visual, daftar) {
  return timeline.scenes.map((scene, i) => {
    const rencana = visual.scenes?.[i] ?? {};
    const kata = (scene.captions ?? []).flatMap((c) => c.words).map((w) => ({teks: w.text, mulai: scene.audioLead / timeline.fps + w.start}));
    const hilang = [];
    const gerak = isiWaktu({grafik: rencana.grafik ?? null, lapisan: rencana.lapisan ?? [], sisipan: rencana.sisipan ?? null, tanda: rencana.tanda ?? []}, kata, hilang);
    const dasar = {teks: rencana.teks ?? '', dari: scene.from, lama: scene.durationInFrames, ...gerak, hilang, cadangan: rencana.cadangan ?? ''};
    const tanpa = (alasan) => ({...dasar, visual: null, alasan});
    const minta = rencana.aset;
    if (!minta) return tanpa('');
    const catatan = daftar[minta.id];
    if (!catatan) return tanpa(`Aset "${minta.id}" belum diambil.`);
    if (!catatan.disetujui) return tanpa(`Aset "${minta.id}" belum lolos pemeriksaan.`);
    if (!cocok(minta.jenis, catatan.media)) return tanpa(`Aset "${minta.id}" tidak cocok dengan jenis ${minta.jenis}.`);
    return {...dasar, alasan: '', visual: {
      sorot: [], kredit: '', ...catatan, audio: 'mati', gerak: minta.gerak ?? 'diam',
      tataLetak: minta.tata_letak ?? (minta.jenis === 'screenshot' || minta.jenis === 'peta' ? 'bingkai' : 'layar_penuh'),
    }};
  });
}

// Daftar masalah yang membuat rencana visual belum boleh dirender.
export function periksaRencana(timeline, visual, daftar) {
  if (!Array.isArray(visual?.scenes) || visual.scenes.length !== timeline.scenes.length)
    return [`visual.json harus punya ${timeline.scenes.length} elemen di "scenes", satu untuk tiap kalimat naskah.`];
  const galat = [];
  visual.scenes.forEach((r, i) => {
    const di = `Scene ${i + 1}`;
    const a = r?.aset;
    if (a) {
      if (!JENIS.includes(a.jenis)) galat.push(`${di}: aset.jenis harus salah satu dari ${JENIS.join(', ')}.`);
      if (a.tata_letak && !TATA_LETAK.includes(a.tata_letak)) galat.push(`${di}: tata_letak harus salah satu dari ${TATA_LETAK.join(', ')}.`);
      if (a.gerak && !GERAK.includes(a.gerak)) galat.push(`${di}: gerak harus salah satu dari ${GERAK.join(', ')}.`);
    }
    for (const l of r?.lapisan ?? [])
      if (!LAPISAN.includes(l.jenis)) galat.push(`${di}: lapisan harus salah satu dari ${LAPISAN.join(', ')}.`);
    if (r?.sisipan && (r.sisipan.jenis !== 'alur' || !Array.isArray(r.sisipan.langkah))) galat.push(`${di}: sisipan hanya mendukung "alur" dengan daftar langkah.`);
    if (r?.grafik && !(r.grafik.sumber && r.grafik.data?.length && r.grafik.data.every((d) => d.nama && d.nilai > 0)))
      galat.push(`${di}: grafik butuh sumber, serta data dengan nama dan nilai lebih dari 0.`);
    if (!a && !r?.grafik && !r?.sisipan && !r?.lapisan?.length && !r?.teks) galat.push(`${di}: layar akan kosong; beri aset, grafik, sisipan, lapisan, atau teks.`);
  });
  if (galat.length) return galat;
  susunScene(timeline, visual, daftar).forEach((s, i) => {
    if (s.alasan) galat.push(`Scene ${i + 1}: ${s.alasan}`);
    if (s.hilang.length) galat.push(`Scene ${i + 1}: frasa "saat" tidak ada dalam narasi: ${s.hilang.join('; ')}`);
  });
  return galat;
}
