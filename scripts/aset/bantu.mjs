import {execFile} from 'node:child_process';
import {createWriteStream, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';

const exec = promisify(execFile);
export const jalankan = async (perintah, argumen, opsi = {}) =>
  (await exec(perintah, argumen, {encoding: 'utf8', maxBuffer: 32e6, timeout: 600e3, ...opsi})).stdout;

export async function denganSementara(kerja) {
  const dir = mkdtempSync(path.join(tmpdir(), 'aset-'));
  try { return await kerja(dir); } finally { rmSync(dir, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); }
}

export function periksaUrl(url) {
  const hasil = new URL(url);
  if (!['http:', 'https:'].includes(hasil.protocol)) throw new Error('URL harus diawali http atau https.');
  return hasil.href;
}

// Identitas generik; tidak memuat data pribadi.
const AGEN = 'video-vektor-aset/1.0';
export async function ambil(url, headers = {}) {
  const res = await fetch(url, {headers: {'User-Agent': AGEN, ...headers}, signal: AbortSignal.timeout(120e3)});
  if (!res.ok) throw new Error(`Permintaan ke ${new URL(url).host} gagal (${res.status}).`);
  return res;
}
export const unduh = async (url, tujuan) => pipeline(Readable.fromWeb((await ambil(periksaUrl(url))).body), createWriteStream(tujuan));

// "1:05", "65", atau "1:02:03" menjadi detik.
export function keDetik(nilai) {
  const bagian = String(nilai).trim().split(':').map(Number);
  if (bagian.length > 3 || bagian.some((n) => !Number.isFinite(n) || n < 0) || String(nilai).trim() === '')
    throw new Error(`Waktu "${nilai}" tidak valid. Contoh: 2:10`);
  return bagian.reduce((total, n) => total * 60 + n, 0);
}
export function rentang(mulai, selesai) {
  const a = keDetik(mulai);
  const b = keDetik(selesai);
  if (b - a < 0.5) throw new Error('Waktu selesai harus setelah waktu mulai.');
  if (b - a > 120) throw new Error('Cuplikan maksimal 120 detik.');
  return [a, b];
}
