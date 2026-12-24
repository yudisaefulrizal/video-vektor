import React from 'react';
import {Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';

export type DataVizTema = 'gelap' | 'hangat' | 'terang';
export type DataVizMode = 'line' | 'skala' | 'counter';

export type LinePoint = {
  label: string;
  nilai: number;
  sorot?: boolean;
};

export type SkalaItem = {
  nama: string;
  nilai: number;
  satuan?: string;
  warna?: string;
  sublabel?: string;
};

export type CounterItem = {
  label: string;
  nilai: number;
  awal?: number;
  awalan?: string;
  satuan?: string;
  desimal?: number;
  catatan?: string;
  warna?: string;
};

export type DataVizProps = {
  lebar?: number;
  tinggi?: number;
  tema?: DataVizTema;
  mode: DataVizMode;
  judul?: string;
  subjudul?: string;
  sumber?: string;
  satuan?: string;
  desimal?: number;
  /** Untuk mode "line" */
  titik?: LinePoint[];
  /** Untuk mode "skala" */
  skala?: SkalaItem[];
  /** Bentuk perbandingan skala: "lingkaran" (luas proporsional) atau "batang" (tinggi proporsional) */
  bentukSkala?: 'lingkaran' | 'batang';
  /** Untuk mode "counter" */
  counter?: CounterItem[];
};

const PALET: Record<DataVizTema, {
  bg: string;
  bgAccent: string;
  surface: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  series: string[];
  grid: string;
}> = {
  gelap: {
    bg: '#09111d',
    bgAccent: 'radial-gradient(circle at 18% 20%, rgba(56,189,248,0.14), transparent 52%), radial-gradient(circle at 82% 78%, rgba(47,194,166,0.12), transparent 50%)',
    surface: 'rgba(15,24,38,0.86)',
    border: 'rgba(148,163,184,0.2)',
    ink: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#38bdf8',
    series: ['#38bdf8', '#2fc2a6', '#fbbf24', '#f472b6', '#a78bfa'],
    grid: 'rgba(148,163,184,0.14)',
  },
  hangat: {
    bg: '#f6f1e6',
    bgAccent: 'radial-gradient(circle at 20% 20%, rgba(232,116,59,0.12), transparent 52%)',
    surface: '#fffdf8',
    border: 'rgba(140,122,98,0.22)',
    ink: '#241e18',
    muted: '#746759',
    accent: '#d96b38',
    series: ['#d96b38', '#007f6b', '#d49a2a', '#8b5cf6', '#e11d48'],
    grid: 'rgba(120,104,84,0.15)',
  },
  terang: {
    bg: '#f8fafc',
    bgAccent: 'radial-gradient(circle at 25% 18%, rgba(2,132,199,0.08), transparent 50%)',
    surface: '#ffffff',
    border: '#e2e8f0',
    ink: '#0f172a',
    muted: '#64748b',
    accent: '#0284c7',
    series: ['#0284c7', '#0d9488', '#d97706', '#7c3aed', '#db2777'],
    grid: 'rgba(100,116,139,0.16)',
  },
};

const fmt = (n: number, desimal = 0) =>
  n.toLocaleString('id-ID', {minimumFractionDigits: desimal, maximumFractionDigits: desimal});

/** Membulatkan batas atas sumbu Y ke angka "manusiawi" (mis. 235 -> 300 dengan tick 0, 100, 200, 300). */
function niceAxis(rawMax: number, intervals = 3): {max: number; step: number} {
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

const LineChartView: React.FC<{
  titik: LinePoint[];
  satuan?: string;
  desimal: number;
  p: (typeof PALET)[DataVizTema];
  width: number;
  height: number;
}> = ({titik, satuan, desimal, p, width, height}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  if (!titik.length) return null;

  const padL = 110;
  const padR = 104;
  const padT = 64;
  const padB = 90;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const values = titik.map((d) => d.nilai);
  const rawMax = Math.max(...values, 1);
  const minVal = Math.min(0, ...values);
  const yTicks = 3;
  const axis = niceAxis(rawMax, yTicks);
  const maxVal = axis.max;
  const span = Math.max(1e-6, maxVal - minVal);

  const coords = titik.map((d, i) => ({
    ...d,
    x: padL + (titik.length === 1 ? plotW / 2 : (i / (titik.length - 1)) * plotW),
    y: padT + plotH - ((d.nilai - minVal) / span) * plotH,
  }));

  const drawProgress = interpolate(
    frame,
    [Math.round(fps * 0.25), Math.max(Math.round(fps * 0.8), durationInFrames - Math.round(fps * 0.7))],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)},
  );

  // Posisi ujung garis & nilai hidup yang mengikuti playhead
  const segPos = drawProgress * Math.max(0, coords.length - 1);
  const segIdx = Math.min(coords.length - 1, Math.floor(segPos));
  const segNext = Math.min(coords.length - 1, segIdx + 1);
  const segT = segPos - segIdx;
  const tipX = coords[segIdx].x + (coords[segNext].x - coords[segIdx].x) * segT;
  const tipY = coords[segIdx].y + (coords[segNext].y - coords[segIdx].y) * segT;
  const tipVal = coords[segIdx].nilai + (coords[segNext].nilai - coords[segIdx].nilai) * segT;
  const tipText = `${fmt(tipVal, desimal)}${satuan ? ` ${satuan}` : ''}`;
  const tipPillW = Math.max(108, tipText.length * 12 + 34);
  const tipPillX = Math.max(padL, Math.min(width - tipPillW - 12, tipX - tipPillW / 2));

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  const clipW = tipX;
  return (
    <svg width={width} height={height} style={{display: 'block'}}>
      <defs>
        <linearGradient id="dv-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.accent} stopOpacity="0.34" />
          <stop offset="100%" stopColor={p.accent} stopOpacity="0.01" />
        </linearGradient>
        <clipPath id="dv-reveal">
          <rect x={0} y={0} width={clipW} height={height} />
        </clipPath>
      </defs>

      {/* Garis bantu horizontal (angka bulat manusiawi) */}
      {Array.from({length: yTicks + 1}).map((_, i) => {
        const val = minVal + i * axis.step;
        const y = padT + plotH - ((val - minVal) / span) * plotH;
        return (
          <g key={i}>
            <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke={p.grid} strokeWidth="1.5" strokeDasharray={i === 0 ? undefined : '6 8'} />
            <text x={padL - 18} y={y + 6} textAnchor="end" fill={p.muted} fontSize="18" fontWeight="700">
              {fmt(val, desimal)}
            </text>
          </g>
        );
      })}

      {/* Area & garis utama */}
      <g clipPath="url(#dv-reveal)">
        <path d={areaPath} fill="url(#dv-area)" />
        <path d={linePath} fill="none" stroke={p.accent} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Label sumbu X & titik milestone yang sudah terlewati */}
      {coords.map((c, i) => {
        const threshold = coords.length === 1 ? 0 : i / (coords.length - 1);
        const passed = drawProgress >= threshold - 0.01;
        return (
          <g key={`${c.label}-${i}`}>
            <text x={c.x} y={padT + plotH + 42} textAnchor="middle" fill={passed ? p.ink : p.muted} fontSize="19" fontWeight={passed ? '900' : '700'} opacity={passed ? 1 : 0.45}>
              {c.label}
            </text>
            {passed && c.sorot && i < coords.length - 1 && (
              <circle cx={c.x} cy={c.y} r={7} fill={p.bg} stroke={p.accent} strokeWidth={4} />
            )}
          </g>
        );
      })}

      {/* Titik hidup + nilai berjalan di ujung garis */}
      <g>
        <circle cx={tipX} cy={tipY} r={16} fill={p.accent} opacity={0.22} />
        <circle cx={tipX} cy={tipY} r={9} fill={p.bg} stroke={p.accent} strokeWidth={5} />
        <rect x={tipPillX} y={tipY - 56} width={tipPillW} height={38} rx={11} fill={p.accent} />
        <text x={tipPillX + tipPillW / 2} y={tipY - 31} textAnchor="middle" fill="#06141d" fontSize="19" fontWeight="900">
          {tipText}
        </text>
      </g>
    </svg>
  );
};

const SkalaView: React.FC<{
  items: SkalaItem[];
  bentuk: 'lingkaran' | 'batang';
  desimal: number;
  p: (typeof PALET)[DataVizTema];
}> = ({items, bentuk, desimal, p}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (!items.length) return null;

  const maxVal = Math.max(...items.map((i) => i.nilai), 1);
  const minVal = Math.min(...items.map((i) => i.nilai), maxVal);
  const ratio = minVal > 0 ? maxVal / minVal : 1;

  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, gap: 42}}>
      <div style={{display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 72, width: '100%'}}>
        {items.map((item, idx) => {
          const warna = item.warna ?? p.series[idx % p.series.length];
          const grow = spring({
            frame: Math.max(0, frame - idx * 10 - 6),
            fps,
            config: {damping: 14, stiffness: 120, mass: 0.9},
          });
          const norm = Math.max(0.06, item.nilai / maxVal);
          // Lingkaran memakai akar kuadrat agar LUAS proporsional secara jujur!
          const diameter = Math.round(Math.sqrt(norm) * 340 * grow);
          const barHeight = Math.round(norm * 360 * grow);

          return (
            <div key={`${item.nama}-${idx}`} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, minWidth: 190}}>
              <div style={{height: 370, display: 'flex', alignItems: 'flex-end', justifyContent: 'center'}}>
                {bentuk === 'lingkaran' ? (
                  <div
                    style={{
                      width: Math.max(18, diameter),
                      height: Math.max(18, diameter),
                      borderRadius: '50%',
                      background: `radial-gradient(circle at 32% 28%, ${warna}ee, ${warna}99)`,
                      border: `3px solid ${warna}`,
                      boxShadow: `0 18px 46px ${warna}33`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 140,
                      height: Math.max(16, barHeight),
                      borderRadius: '18px 18px 6px 6px',
                      background: `linear-gradient(180deg, ${warna}, ${warna}99)`,
                      boxShadow: `0 16px 38px ${warna}30`,
                    }}
                  />
                )}
              </div>
              <div style={{textAlign: 'center'}}>
                <div style={{fontSize: 34, fontWeight: 900, color: warna, letterSpacing: -0.8}}>
                  {fmt(item.nilai * grow, desimal)}{item.satuan ? ` ${item.satuan}` : ''}
                </div>
                <div style={{fontSize: 23, fontWeight: 900, color: p.ink, marginTop: 6}}>{item.nama}</div>
                {item.sublabel && <div style={{fontSize: 16, color: p.muted, marginTop: 4}}>{item.sublabel}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {items.length >= 2 && ratio > 1.05 && (
        <div
          style={{
            padding: '12px 24px',
            borderRadius: 999,
            background: p.surface,
            border: `1.5px solid ${p.border}`,
            fontSize: 20,
            fontWeight: 900,
            color: p.ink,
          }}
        >
          Rasio terbesar vs terkecil: <span style={{color: p.accent}}>{fmt(ratio, ratio < 10 ? 1 : 0)}×</span>
        </div>
      )}
    </div>
  );
};

const CounterView: React.FC<{
  items: CounterItem[];
  p: (typeof PALET)[DataVizTema];
}> = ({items, p}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  if (!items.length) return null;

  return (
    <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 36, flex: 1, flexWrap: 'wrap'}}>
      {items.map((item, idx) => {
        const warna = item.warna ?? p.series[idx % p.series.length];
        const startF = Math.round(fps * 0.2) + idx * 8;
        const endF = Math.max(startF + 15, Math.min(durationInFrames - Math.round(fps * 0.4), startF + Math.round(fps * 1.8)));
        const t = interpolate(frame, [startF, endF], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.out(Easing.exp),
        });
        const current = (item.awal ?? 0) + (item.nilai - (item.awal ?? 0)) * t;
        const cardPop = spring({frame: Math.max(0, frame - idx * 6), fps, config: {damping: 16, stiffness: 130}});

        return (
          <div
            key={`${item.label}-${idx}`}
            style={{
              flex: '1 1 380px',
              maxWidth: items.length === 1 ? 820 : 520,
              padding: '44px 48px',
              borderRadius: 26,
              background: p.surface,
              border: `2px solid ${p.border}`,
              boxShadow: '0 22px 54px rgba(0,0,0,0.18)',
              transform: `scale(${interpolate(cardPop, [0, 1], [0.92, 1])})`,
              opacity: cardPop,
              textAlign: items.length === 1 ? 'center' : 'left',
            }}
          >
            <div style={{fontSize: 20, fontWeight: 900, letterSpacing: 1.2, textTransform: 'uppercase', color: p.muted}}>
              {item.label}
            </div>
            <div
              style={{
                fontSize: items.length === 1 ? 116 : 78,
                fontWeight: 900,
                letterSpacing: -3,
                color: warna,
                marginTop: 18,
                lineHeight: 1.05,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {item.awalan ?? ''}{fmt(current, item.desimal ?? 0)}
              {item.satuan && <span style={{fontSize: items.length === 1 ? 42 : 30, marginLeft: 10, color: p.ink}}>{item.satuan}</span>}
            </div>
            {item.catatan && (
              <div style={{fontSize: 19, color: p.muted, marginTop: 18, lineHeight: 1.5}}>
                {item.catatan}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const DataViz: React.FC<DataVizProps> = ({
  lebar = 1920,
  tinggi = 1080,
  tema = 'gelap',
  mode,
  judul,
  subjudul,
  sumber,
  satuan,
  desimal = 0,
  titik = [],
  skala = [],
  bentukSkala = 'lingkaran',
  counter = [],
}) => {
  const p = PALET[tema];
  return (
    <div
      style={{
        width: lebar,
        height: tinggi,
        background: p.bg,
        backgroundImage: p.bgAccent,
        color: p.ink,
        fontFamily: 'Lato, Arial, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        padding: '64px 86px 52px',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {(judul || subjudul) && (
        <div style={{marginBottom: 28}}>
          {judul && <div style={{fontSize: 44, fontWeight: 900, letterSpacing: -1.1, lineHeight: 1.15}}>{judul}</div>}
          {subjudul && <div style={{fontSize: 21, color: p.muted, marginTop: 8}}>{subjudul}</div>}
        </div>
      )}

      <div style={{flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0}}>
        {mode === 'line' && (
          <LineChartView
            titik={titik}
            satuan={satuan}
            desimal={desimal}
            p={p}
            width={lebar - 172}
            height={tinggi - (judul || subjudul ? 250 : 160)}
          />
        )}
        {mode === 'skala' && <SkalaView items={skala} bentuk={bentukSkala} desimal={desimal} p={p} />}
        {mode === 'counter' && <CounterView items={counter} p={p} />}
      </div>

      {sumber && (
        <div style={{fontSize: 16, color: p.muted, marginTop: 18, textAlign: 'right'}}>
          Sumber: {sumber}
        </div>
      )}
    </div>
  );
};
