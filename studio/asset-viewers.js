// Pratinjau interaktif CSP-safe (tanpa atribut inline style="") untuk Timeline Sejarah & Data Viz Dinamis.

const THEMES = {
  gelap: {
    bg: '#09111d',
    surface: 'rgba(15,24,38,0.9)',
    border: 'rgba(148,163,184,0.22)',
    ink: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#2fc2a6',
    accent2: '#38bdf8',
    gold: '#fbbf24',
    grid: 'rgba(148,163,184,0.12)',
    series: ['#38bdf8', '#2fc2a6', '#fbbf24', '#f472b6'],
  },
  hangat: {
    bg: '#f6f1e6',
    surface: '#fffdf8',
    border: 'rgba(140,122,98,0.25)',
    ink: '#241e18',
    muted: '#746759',
    accent: '#d96b38',
    accent2: '#007f6b',
    gold: '#b8761c',
    grid: 'rgba(120,104,84,0.14)',
    series: ['#d96b38', '#007f6b', '#d49a2a', '#8b5cf6'],
  },
  terang: {
    bg: '#f8fafc',
    surface: '#ffffff',
    border: '#e2e8f0',
    ink: '#0f172a',
    muted: '#64748b',
    accent: '#0284c7',
    accent2: '#0d9488',
    gold: '#d97706',
    grid: 'rgba(100,116,139,0.15)',
    series: ['#0284c7', '#0d9488', '#d97706', '#7c3aed'],
  },
};

const fmt = (n, d = 0) => n.toLocaleString('id-ID', {minimumFractionDigits: d, maximumFractionDigits: d});
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

function niceAxis(rawMax, intervals = 3) {
  const rough = Math.max(rawMax * 1.1, 1) / intervals;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow;
  let niceFrac = 10;
  if (frac <= 1) niceFrac = 1;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 2.5) niceFrac = 2.5;
  else if (frac <= 5) niceFrac = 5;
  const step = niceFrac * pow;
  return {max: step * intervals, step};
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const TIMELINE_PRESETS = {
  teknologi: {
    label: 'Evolusi Teknologi',
    judul: 'Jejak Revolusi Komputasi',
    subjudul: 'Dari mesin mekanik hingga kecerdasan buatan modern',
    acara: [
      {tahun: '1837', judul: 'Mesin Analitik', deskripsi: 'Charles Babbage merancang konsep komputer terprogram pertama.', era: 'Era Mekanik'},
      {tahun: '1947', judul: 'Transistor Ditemukan', deskripsi: 'Bell Labs menciptakan sakelar mikro yang mengecilkan komputer.', era: 'Elektronik'},
      {tahun: '1969', judul: 'ARPANET Terhubung', deskripsi: 'Pesan pertama dikirim antar universitas, cikal bakal internet.', era: 'Jaringan'},
      {tahun: '2007', judul: 'Era Smartphone', deskripsi: 'Komputer berdaya tinggi masuk ke genggaman miliaran orang.', era: 'Mobile'},
      {tahun: '2026', judul: 'Agen AI Otonom', deskripsi: 'Sistem generatif membantu riset, pemrograman, dan produksi video.', era: 'Era AI', sorot: true},
    ],
  },
  nusantara: {
    label: 'Sejarah Nusantara',
    judul: 'Lintasan Sejarah Nusantara',
    subjudul: 'Dari jalur rempah maritim hingga era digital',
    acara: [
      {tahun: '683', judul: 'Kerajaan Sriwijaya', deskripsi: 'Pusat perdagangan maritim dan ilmu pengetahuan di Asia Tenggara.', era: 'Maritim'},
      {tahun: '1293', judul: 'Berdirinya Majapahit', deskripsi: 'Menyatukan jaringan pelabuhan penting lintas kepulauan.', era: 'Kejayaan'},
      {tahun: '1928', judul: 'Sumpah Pemuda', deskripsi: 'Ikrar satu tanah air, satu bangsa, dan bahasa Indonesia.', era: 'Kebangkitan'},
      {tahun: '1945', judul: 'Proklamasi Kemerdekaan', deskripsi: 'Indonesia memproklamasikan kemerdekaan pada 17 Agustus.', era: 'Kemerdekaan', sorot: true},
      {tahun: '2026', judul: 'Transformasi Digital', deskripsi: 'Ekonomi kreatif dan teknologi tumbuh di seluruh nusantara.', era: 'Modern'},
    ],
  },
};

export function createTimelinePreview(container, onUpdate, onTick) {
  const state = {preset: 'teknologi', tema: 'gelap', progress: 0, playing: true};
  let rafId = 0;
  let lastTime = performance.now();
  let disposed = false;
  let builtPreset = null;
  let refs = null;

  function build() {
    builtPreset = state.preset;
    const data = TIMELINE_PRESETS[state.preset];
    const stage = el('div', `tl-stage theme-${state.tema}`);

    const track = el('div', 'tl-track');
    const rail = el('div', 'tl-rail');
    const railActive = el('div', 'tl-rail-active');
    const playhead = el('div', 'tl-playhead');
    track.append(rail, railActive, playhead);

    const nodes = data.acara.map((ev) => {
      const node = el('div', 'tl-node');
      const dot = el('div', 'tl-dot');
      const stem = el('div', 'tl-stem');
      const year = el('div', 'tl-year', String(ev.tahun));
      const card = el('div', 'tl-card');
      const era = el('div', 'tl-era', ev.era);
      card.append(era, el('div', 'tl-title', ev.judul), el('div', 'tl-desc', ev.deskripsi));
      node.append(dot, stem, year, card);
      track.append(node);
      return {ev, node, dot, stem, year, card, era};
    });

    stage.append(track);
    container.replaceChildren(stage);
    refs = {stage, track, rail, railActive, playhead, nodes};
  }

  function renderFrame() {
    if (!refs || builtPreset !== state.preset) build();
    const p = THEMES[state.tema];
    refs.stage.className = `tl-stage theme-${state.tema}`;

    const data = TIMELINE_PRESETS[state.preset];
    const total = data.acara.length;
    const w = Math.max(container.clientWidth, 420);
    const h = Math.max(container.clientHeight, 400);
    const jarak = Math.max(240, Math.min(310, Math.round(w * 0.36)));
    const trackW = (total - 1) * jarak;
    const eased = easeInOut(Math.min(1, state.progress));
    const headX = eased * trackW;
    const pan = w / 2 - headX;
    const railY = Math.round(h * 0.52);
    const activeIdx = Math.min(total - 1, Math.floor(eased * (total - 1) + 0.15));

    refs.track.style.transform = `translateX(${pan.toFixed(1)}px)`;

    refs.rail.style.top = `${railY - 2}px`;
    refs.rail.style.left = '-240px';
    refs.rail.style.width = `${trackW + 480}px`;

    refs.railActive.style.top = `${railY - 2}px`;
    refs.railActive.style.left = '-240px';
    refs.railActive.style.width = `${Math.max(0, headX + 240).toFixed(1)}px`;

    refs.playhead.style.left = `${headX.toFixed(1)}px`;
    refs.playhead.style.top = `${railY}px`;

    const stemH = 44;
    const cardW = 224;
    refs.nodes.forEach((n, i) => {
      const above = i % 2 === 0;
      const reached = eased >= (total === 1 ? 0 : i / (total - 1)) - 0.04;
      const current = i === activeIdx;
      const color = n.ev.sorot ? p.gold : p.accent;

      n.node.style.left = `${i * jarak}px`;
      n.node.style.top = `${railY}px`;

      n.dot.style.background = reached ? color : p.bg;
      n.dot.style.borderColor = reached ? color : p.border;
      n.dot.style.boxShadow = current ? `0 0 0 7px ${color}33` : 'none';

      n.stem.style.top = `${above ? -stemH : 8}px`;
      n.stem.style.height = `${stemH - 8}px`;
      n.stem.style.background = reached ? `${color}99` : p.border;

      n.year.style.top = `${above ? 18 : -44}px`;
      n.year.style.color = reached ? color : p.muted;
      n.year.style.opacity = reached ? '1' : '0.45';
      n.year.style.fontSize = current ? '21px' : '15px';

      n.card.style.width = `${cardW}px`;
      n.card.style.left = `${-cardW / 2}px`;
      n.card.style.top = above ? 'auto' : `${stemH + 8}px`;
      n.card.style.bottom = above ? `${stemH + 8}px` : 'auto';
      n.card.style.borderColor = current ? color : p.border;
      n.card.style.opacity = reached ? '1' : '0.28';
      n.card.style.transform = `scale(${current ? 1.04 : 0.94})`;
      n.card.style.transformOrigin = above ? 'center bottom' : 'center top';
      n.era.style.color = color;
    });
  }

  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    if (state.playing) {
      state.progress += dt * 0.14;
      if (state.progress > 1.12) state.progress = 0;
      onTick?.(Math.min(1, state.progress), state.playing);
    }
    renderFrame();
  }

  renderFrame();
  rafId = requestAnimationFrame(tick);

  return {
    setOptions(next) {
      Object.assign(state, next);
      renderFrame();
      onUpdate?.({...state});
      onTick?.(Math.min(1, state.progress), state.playing);
    },
    setPlaying(playing) {
      state.playing = playing;
      onTick?.(Math.min(1, state.progress), state.playing);
    },
    seek(val) {
      state.progress = Math.max(0, Math.min(1, val));
      state.playing = false;
      renderFrame();
      onTick?.(state.progress, state.playing);
    },
    replay() {
      state.progress = 0;
      state.playing = true;
      onUpdate?.({...state});
      onTick?.(0, true);
    },
    getState: () => ({...state}),
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
    },
  };
}

export const DATAVIZ_SAMPLES = {
  line: {
    judul: 'Pertumbuhan Pengguna Internet Indonesia',
    subjudul: 'Estimasi jumlah pengguna aktif (juta jiwa)',
    satuan: 'jt',
    desimal: 0,
    sumber: 'APJII (ilustrasi katalog)',
    titik: [
      {label: '2016', nilai: 132},
      {label: '2018', nilai: 171},
      {label: '2020', nilai: 197, sorot: true},
      {label: '2022', nilai: 210},
      {label: '2024', nilai: 221},
      {label: '2026', nilai: 235, sorot: true},
    ],
  },
  skala: {
    judul: 'Perbandingan Skala Luas Wilayah',
    subjudul: 'Luas lingkaran proporsional secara matematis',
    desimal: 2,
    sumber: 'Data geografi dunia',
    skala: [
      {nama: 'Singapura', nilai: 0.73, satuan: 'rb km²', sublabel: 'Negara kota'},
      {nama: 'Pulau Jawa', nilai: 129, satuan: 'rb km²', sublabel: 'Padat penduduk'},
      {nama: 'Indonesia', nilai: 1905, satuan: 'rb km²', sublabel: 'Kepulauan'},
    ],
  },
  counter: {
    judul: 'Skala Bumi dalam Angka',
    subjudul: 'Counter angka besar deterministik untuk narasi fakta',
    sumber: 'NASA Earth Fact Sheet',
    counter: [
      {label: 'Keliling Khatulistiwa', nilai: 40075, satuan: 'km', catatan: 'Setara ~44 jam penerbangan non-stop'},
      {label: 'Usia Bumi', nilai: 4.54, desimal: 2, satuan: 'miliar thn', catatan: 'Terbentuk dari cakram tata surya'},
    ],
  },
};

export function createDataVizPreview(container, onUpdate, onTick) {
  const state = {mode: 'line', tema: 'gelap', bentukSkala: 'lingkaran', progress: 0, playing: true};
  let rafId = 0;
  let lastTime = performance.now();
  let disposed = false;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  function renderFrame() {
    const p = THEMES[state.tema];
    const t = Math.min(1, state.progress);
    const sample = DATAVIZ_SAMPLES[state.mode];

    const stage = el('div', `dv-stage theme-${state.tema}`);
    const body = el('div', 'dv-body');
    const source = el('div', 'dv-source', `Sumber: ${sample.sumber}`);

    if (state.mode === 'line') {
      const pts = sample.titik;
      const w = 660;
      const h = 300;
      const padL = 56, padR = 54, padT = 54, padB = 42;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const yTicks = 3;
      const axis = niceAxis(Math.max(...pts.map((d) => d.nilai)), yTicks);
      const maxVal = axis.max;
      const coords = pts.map((d, i) => ({
        ...d,
        x: padL + (i / (pts.length - 1)) * plotW,
        y: padT + plotH - (d.nilai / maxVal) * plotH,
      }));
      const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
      const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${padT + plotH} L ${coords[0].x.toFixed(1)} ${padT + plotH} Z`;
      const reveal = easeInOut(t);

      // Titik & angka hidup mengikuti ujung garis
      const segPos = reveal * (coords.length - 1);
      const segIdx = Math.min(coords.length - 1, Math.floor(segPos));
      const segNext = Math.min(coords.length - 1, segIdx + 1);
      const segT = segPos - segIdx;
      const tipX = coords[segIdx].x + (coords[segNext].x - coords[segIdx].x) * segT;
      const tipY = coords[segIdx].y + (coords[segNext].y - coords[segIdx].y) * segT;
      const tipVal = coords[segIdx].nilai + (coords[segNext].nilai - coords[segIdx].nilai) * segT;
      const tipText = `${fmt(tipVal)} ${sample.satuan}`;
      const pillW = Math.max(60, tipText.length * 7.6 + 20);
      const pillX = Math.max(padL, Math.min(w - pillW - 8, tipX - pillW / 2));

      const gridLines = Array.from({length: yTicks + 1}).map((_, i) => {
        const val = i * axis.step;
        const y = padT + plotH - (val / maxVal) * plotH;
        return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="${p.grid}" stroke-dasharray="${i === 0 ? '' : '4 5'}"/><text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${p.muted}" font-size="11" font-weight="700">${fmt(val)}</text>`;
      }).join('');

      const xLabels = coords.map((c, i) => {
        const passed = reveal >= i / (coords.length - 1) - 0.01;
        return `<text x="${c.x}" y="${padT + plotH + 24}" text-anchor="middle" fill="${passed ? p.ink : p.muted}" font-size="11.5" font-weight="${passed ? '900' : '700'}" opacity="${passed ? '1' : '0.45'}">${esc(c.label)}</text>${passed && c.sorot && i < coords.length - 1 ? `<circle cx="${c.x}" cy="${c.y}" r="4" fill="${p.bg}" stroke="${p.accent2}" stroke-width="2.2"/>` : ''}`;
      }).join('');

      const liveTip = `<g><circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="10" fill="${p.accent2}" opacity="0.22"/><circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="5.5" fill="${p.bg}" stroke="${p.accent2}" stroke-width="2.8"/><rect x="${pillX.toFixed(1)}" y="${(tipY - 34).toFixed(1)}" width="${pillW.toFixed(1)}" height="23" rx="7" fill="${p.accent2}"/><text x="${(pillX + pillW / 2).toFixed(1)}" y="${(tipY - 19).toFixed(1)}" text-anchor="middle" fill="#06141d" font-size="11.5" font-weight="900">${esc(tipText)}</text></g>`;

      body.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="dv-svg"><defs><linearGradient id="dv-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${p.accent2}" stop-opacity="0.34"/><stop offset="100%" stop-color="${p.accent2}" stop-opacity="0.01"/></linearGradient><clipPath id="dv-clip"><rect x="0" y="0" width="${tipX.toFixed(1)}" height="${h}"/></clipPath></defs>${gridLines}<g clip-path="url(#dv-clip)"><path d="${areaPath}" fill="url(#dv-grad)"/><path d="${linePath}" fill="none" stroke="${p.accent2}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g>${xLabels}${liveTip}</svg>`;
    } else if (state.mode === 'skala') {
      const items = sample.skala;
      const maxVal = Math.max(...items.map((i) => i.nilai));
      const minVal = Math.min(...items.map((i) => i.nilai));
      const ratio = maxVal / minVal;
      const grow = easeOutExpo(t);

      const wrap = el('div', 'dv-skala-wrap');
      const row = el('div', 'dv-skala-row');
      items.forEach((it, idx) => {
        const col = p.series[idx % p.series.length];
        const norm = Math.max(0.05, it.nilai / maxVal);
        const itemEl = el('div', 'dv-skala-item');
        const box = el('div', 'dv-skala-box');
        if (state.bentukSkala === 'lingkaran') {
          const d = Math.max(14, Math.round(Math.sqrt(norm) * 164 * grow));
          const c = el('div', 'dv-circle');
          c.style.width = `${d}px`;
          c.style.height = `${d}px`;
          c.style.background = `radial-gradient(circle at 30% 28%, ${col}, ${col}99)`;
          c.style.borderColor = col;
          box.append(c);
        } else {
          const bh = Math.max(12, Math.round(norm * 168 * grow));
          const b = el('div', 'dv-bar');
          b.style.height = `${bh}px`;
          b.style.background = `linear-gradient(180deg, ${col}, ${col}99)`;
          box.append(b);
        }
        const valEl = el('div', 'dv-skala-val', `${fmt(it.nilai * grow, it.nilai < 10 ? 2 : 0)} ${it.satuan}`);
        valEl.style.color = col;
        itemEl.append(box, valEl, el('div', 'dv-skala-name', it.nama), el('div', 'dv-skala-sub', it.sublabel));
        row.append(itemEl);
      });
      const ratioEl = el('div', 'dv-ratio');
      ratioEl.append('Rasio terbesar vs terkecil: ', el('strong', '', `${fmt(ratio, 0)}×`));
      wrap.append(row, ratioEl);
      body.append(wrap);
    } else {
      const roll = easeOutExpo(t);
      const grid = el('div', 'dv-counter-grid');
      sample.counter.forEach((it, idx) => {
        const col = p.series[idx % p.series.length];
        const card = el('div', 'dv-counter-card');
        const val = el('div', 'dv-counter-val', `${fmt(it.nilai * roll, it.desimal ?? 0)} `);
        val.style.color = col;
        val.append(el('span', '', it.satuan));
        card.append(el('div', 'dv-counter-label', it.label), val, el('div', 'dv-counter-note', it.catatan));
        grid.append(card);
      });
      body.append(grid);
    }

    stage.append(body, source);
    container.replaceChildren(stage);
  }

  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    if (state.playing) {
      state.progress += dt * 0.45;
      if (state.progress > 1.35) state.progress = 0;
      onTick?.(Math.min(1, state.progress), state.playing);
    }
    renderFrame();
  }

  renderFrame();
  rafId = requestAnimationFrame(tick);

  return {
    setOptions(next) {
      Object.assign(state, next);
      state.progress = 0;
      state.playing = true;
      renderFrame();
      onUpdate?.({...state});
      onTick?.(0, true);
    },
    setPlaying(playing) {
      state.playing = playing;
      onTick?.(Math.min(1, state.progress), state.playing);
    },
    seek(val) {
      state.progress = Math.max(0, Math.min(1, val));
      state.playing = false;
      renderFrame();
      onTick?.(state.progress, state.playing);
    },
    replay() {
      state.progress = 0;
      state.playing = true;
      onUpdate?.({...state});
      onTick?.(0, true);
    },
    getState: () => ({...state}),
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
