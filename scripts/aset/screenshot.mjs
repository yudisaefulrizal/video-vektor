// Screenshot halaman web memakai Google Chrome headless lewat DevTools Protocol.
import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import {denganSementara, periksaUrl} from './bantu.mjs';
import {simpanAset} from './simpan-aset.mjs';

const CHROME = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
export const PERANGKAT = {
  desktop: {width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false},
  hp: {width: 390, height: 844, deviceScaleFactor: 3, mobile: true},
};
const SEMBUNYIKAN = '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[aria-modal="true"]';
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

async function denganChrome(kerja) {
  return denganSementara(async (profil) => {
    const proses = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profil}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe'], detached: true});
    const selesai = new Promise((r) => proses.once('exit', r));
    let ws;
    try {
      const alamat = await new Promise((resolve, reject) => {
        let log = '';
        const batas = setTimeout(() => reject(new Error('Chrome tidak merespons.')), 20e3);
        proses.on('error', reject);
        proses.stderr.on('data', (d) => {
          log += d;
          const m = /DevTools listening on (ws:\S+)/.exec(log);
          if (m) { clearTimeout(batas); resolve(m[1]); }
        });
      });
      ws = new WebSocket(alamat, {maxPayload: 256e6});
      await new Promise((resolve, reject) => ws.once('open', resolve).once('error', reject));
      let id = 0;
      const tunggu = new Map();
      ws.on('message', (data) => {
        const pesan = JSON.parse(data);
        const janji = tunggu.get(pesan.id);
        if (!janji) return;
        tunggu.delete(pesan.id);
        pesan.error ? janji.reject(new Error(pesan.error.message)) : janji.resolve(pesan.result);
      });
      const kirim = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const nomor = ++id;
        const batas = setTimeout(() => reject(new Error(`Chrome terlalu lama: ${method}`)), 45e3);
        tunggu.set(nomor, {resolve: (v) => { clearTimeout(batas); resolve(v); }, reject: (e) => { clearTimeout(batas); reject(e); }});
        ws.send(JSON.stringify({id: nomor, method, params, sessionId}));
      });
      const {targetId} = await kirim('Target.createTarget', {url: 'about:blank'});
      const {sessionId} = await kirim('Target.attachToTarget', {targetId, flatten: true});
      return await kerja((method, params) => kirim(method, params, sessionId));
    } finally {
      ws?.close();
      // Mematikan seluruh grup proses, termasuk proses anak Chrome.
      try { process.kill(-proses.pid, 'SIGKILL'); } catch {}
      await selesai;
    }
  });
}

// Dijalankan di halaman: tentukan area potret dan posisi teks yang disorot.
function ukur({mode, selektor, sorot, sembunyikan}) {
  if (sembunyikan) document.querySelectorAll(sembunyikan).forEach((el) => {
    if (el !== document.body && el !== document.documentElement) el.style.setProperty('display', 'none', 'important');
  });
  let area = {x: 0, y: 0, width: innerWidth, height: innerHeight};
  if (mode === 'penuh') area.height = Math.min(Math.max(document.documentElement.scrollHeight, innerHeight), 8000);
  if (mode === 'elemen') {
    const el = document.querySelector(selektor);
    if (!el) return {galat: 'Elemen dengan selektor itu tidak ditemukan.'};
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return {galat: 'Elemen itu tidak terlihat.'};
    area = {x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: Math.min(r.height, 8000)};
  }
  const kotak = [];
  if (sorot) {
    const cari = sorot.toLowerCase();
    // Isi utama halaman didahulukan daripada menu dan sidebar.
    const akar = [...document.querySelectorAll('article p, main p, p'), document.body];
    const simpul = function* () {
      for (const a of akar) {
        const jalan = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
        for (let n; (n = jalan.nextNode());) yield n;
      }
    };
    for (const n of simpul()) {
      if (kotak.length) break;
      const i = n.textContent.toLowerCase().indexOf(cari);
      if (i < 0) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + cari.length);
      for (const r of range.getClientRects()) {
        const k = {x: (r.x + scrollX - area.x) / area.width, y: (r.y + scrollY - area.y) / area.height, w: r.width / area.width, h: r.height / area.height};
        if (r.width && k.x >= 0 && k.y >= 0 && k.x + k.w <= 1.001 && k.y + k.h <= 1.001) kotak.push(k);
      }
    }
  }
  return {area, kotak};
}

export async function screenshot(id, url, {perangkat = 'desktop', mode = 'layar', selektor = '', sorot = '', sembunyikan = true, dir} = {}) {
  const ukuran = PERANGKAT[perangkat];
  if (!ukuran) throw new Error('Perangkat harus desktop atau hp.');
  if (!['layar', 'penuh', 'elemen'].includes(mode)) throw new Error('Mode harus layar, penuh, atau elemen.');
  const tujuan = periksaUrl(url);
  return denganChrome(async (kirim) => {
    await kirim('Emulation.setDeviceMetricsOverride', ukuran);
    await kirim('Page.enable');
    const nav = await kirim('Page.navigate', {url: tujuan});
    if (nav.errorText) throw new Error(`Halaman gagal dibuka: ${nav.errorText}`);
    const nilai = async (expression) => (await kirim('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})).result.value;
    for (let i = 0; i < 60; i++) {
      await tidur(250);
      if (await nilai('document.readyState === "complete"')) break;
    }
    await tidur(1500);
    const hasil = await nilai(`(${ukur})(${JSON.stringify({mode, selektor, sorot, sembunyikan: sembunyikan ? SEMBUNYIKAN : ''})})`);
    if (!hasil) throw new Error('Halaman tidak bisa dibaca.');
    if (hasil.galat) throw new Error(hasil.galat);
    const {data} = await kirim('Page.captureScreenshot', {format: 'png', captureBeyondViewport: true, clip: {...hasil.area, scale: 1}});
    return denganSementara(async (tmp) => {
      const file = path.join(tmp, 'layar.png');
      writeFileSync(file, Buffer.from(data, 'base64'));
      const aset = simpanAset(id, file, {sumber: tujuan, kredit: `Sumber: ${new URL(tujuan).host}`, sorot: hasil.kotak, ...(dir && {dir})});
      if (sorot && !hasil.kotak.length) aset.peringatan = `${aset.peringatan} Teks "${sorot}" tidak ditemukan.`.trim();
      return aset;
    });
  });
}
