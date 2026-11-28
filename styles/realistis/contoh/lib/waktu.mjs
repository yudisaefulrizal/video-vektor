// Menentukan kapan sebuah frasa diucapkan. Dipakai Node dan Remotion.
const rapikan = (t) => String(t).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function cariWaktu(kata, frasa) {
  const dicari = rapikan(frasa);
  if (!dicari.length) return null;
  const semua = kata.flatMap((k) => rapikan(k.teks).map((t) => ({t, mulai: k.mulai})));
  const i = semua.findIndex((_, n) => dicari.every((t, j) => semua[n + j]?.t === t));
  return i < 0 ? null : semua[i].mulai;
}

// Tanpa rekaman, waktu diperkirakan dari posisi kata dalam kalimat.
export const kataPerkiraan = (teks, durasi) => {
  const semua = teks.trim().split(/\s+/);
  return semua.map((t, i) => ({teks: t, mulai: (i / semua.length) * durasi}));
};

// Mengisi `detik` pada setiap objek yang punya `saat`, di kedalaman mana pun.
export function isiWaktu(nilai, kata, hilang) {
  if (Array.isArray(nilai)) return nilai.map((v) => isiWaktu(v, kata, hilang));
  if (!nilai || typeof nilai !== 'object') return nilai;
  const hasil = Object.fromEntries(Object.entries(nilai).map(([k, v]) => [k, isiWaktu(v, kata, hilang)]));
  for (const [asal, tujuan] of [['saat', 'detik'], ['sampai', 'detikSampai']]) {
    if (typeof nilai[asal] !== 'string') continue;
    const w = cariWaktu(kata, nilai[asal]);
    if (w === null) hilang.push(nilai[asal]);
    hasil[tujuan] = w ?? (asal === 'saat' ? 0 : null);
  }
  return hasil;
}
