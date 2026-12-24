import React from 'react';
import {Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';

export type TimelineTema = 'gelap' | 'hangat' | 'terang';

export type TimelineEvent = {
  /** Label tahun atau waktu, mis. "10.000 SM", "1945", "2026" */
  tahun: string | number;
  /** Judul singkat peristiwa */
  judul: string;
  /** Penjelasan singkat opsional (1–2 baris) */
  deskripsi?: string;
  /** Label era opsional, mis. "Era Agraria", "Revolusi Industri" */
  era?: string;
  /** Warna aksen kustom untuk titik & garis peristiwa */
  warna?: string;
  /** Tandai sebagai momen utama/puncak */
  sorot?: boolean;
  /** Frame spesifik saat peristiwa aktif (opsional; otomatis dibagi merata bila kosong) */
  mulaiFrame?: number;
};

export type TimelineProps = {
  lebar?: number;
  tinggi?: number;
  tema?: TimelineTema;
  judul?: string;
  subjudul?: string;
  acara: TimelineEvent[];
  /** Jika diisi, kamera fokus ke index peristiwa tertentu; jika tidak, kamera menyapu mulus dari awal ke akhir */
  fokusIndex?: number;
  /** Aktifkan kamera pan horizontal otomatis mengikuti playhead */
  autoPan?: boolean;
  /** Jarak antar milestone dalam piksel (default 460) */
  jarak?: number;
};

const PALET: Record<TimelineTema, {
  bg: string;
  bgAccent: string;
  rail: string;
  railActive: string;
  cardBg: string;
  cardBorder: string;
  cardActiveBorder: string;
  ink: string;
  muted: string;
  accent: string;
  gold: string;
  grid: string;
}> = {
  gelap: {
    bg: '#09111d',
    bgAccent: 'radial-gradient(circle at 22% 18%, rgba(47,194,166,0.16), transparent 52%), radial-gradient(circle at 82% 80%, rgba(56,189,248,0.12), transparent 50%)',
    rail: 'rgba(148,163,184,0.28)',
    railActive: '#2fc2a6',
    cardBg: 'rgba(15,24,38,0.88)',
    cardBorder: 'rgba(148,163,184,0.22)',
    cardActiveBorder: '#2fc2a6',
    ink: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#2fc2a6',
    gold: '#fbbf24',
    grid: 'rgba(148,163,184,0.06)',
  },
  hangat: {
    bg: '#f6f1e6',
    bgAccent: 'radial-gradient(circle at 20% 20%, rgba(232,116,59,0.12), transparent 52%), radial-gradient(circle at 80% 80%, rgba(0,127,107,0.10), transparent 50%)',
    rail: 'rgba(120,104,84,0.25)',
    railActive: '#d96b38',
    cardBg: '#fffdf8',
    cardBorder: 'rgba(140,122,98,0.24)',
    cardActiveBorder: '#d96b38',
    ink: '#241e18',
    muted: '#746759',
    accent: '#d96b38',
    gold: '#b8761c',
    grid: 'rgba(120,104,84,0.07)',
  },
  terang: {
    bg: '#f8fafc',
    bgAccent: 'radial-gradient(circle at 25% 15%, rgba(14,165,233,0.09), transparent 50%)',
    rail: 'rgba(100,116,139,0.25)',
    railActive: '#0284c7',
    cardBg: '#ffffff',
    cardBorder: '#e2e8f0',
    cardActiveBorder: '#0284c7',
    ink: '#0f172a',
    muted: '#64748b',
    accent: '#0284c7',
    gold: '#d97706',
    grid: 'rgba(100,116,139,0.07)',
  },
};

export const Timeline: React.FC<TimelineProps> = ({
  lebar = 1920,
  tinggi = 1080,
  tema = 'gelap',
  judul,
  subjudul,
  acara,
  fokusIndex,
  autoPan = true,
  jarak = 460,
}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const p = PALET[tema];
  const total = Math.max(1, acara.length);

  // Tentukan waktu aktif tiap peristiwa (detik/frame)
  const marginAwal = Math.round(fps * 0.4);
  const marginAkhir = Math.round(fps * 0.6);
  const rentang = Math.max(1, durationInFrames - marginAwal - marginAkhir);
  const triggerFrames = acara.map((ev, i) =>
    ev.mulaiFrame !== undefined
      ? ev.mulaiFrame
      : marginAwal + (total === 1 ? 0 : Math.round((i / (total - 1)) * rentang)),
  );

  // Progress garis utama (0..1)
  const progress =
    fokusIndex !== undefined
      ? interpolate(frame, [0, Math.min(durationInFrames - 1, Math.round(fps * 1.2))], [0, total === 1 ? 1 : fokusIndex / (total - 1)], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.out(Easing.cubic),
        })
      : interpolate(frame, [marginAwal, Math.max(marginAwal + 1, durationInFrames - marginAkhir)], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.sin),
        });

  const trackWidth = Math.max(0, (total - 1) * jarak);
  const centerX = lebar / 2;
  const railY = tinggi * 0.52;
  const headX = progress * trackWidth;

  // Posisi kamera horizontal agar playhead tetap nyaman di tengah layar
  const panOffset = autoPan
    ? centerX - headX
    : centerX - trackWidth / 2;

  // Cari peristiwa yang sedang paling dekat / aktif
  let activeIdx = 0;
  for (let i = 0; i < total; i++) {
    if (frame >= triggerFrames[i] - 4) activeIdx = i;
  }
  if (fokusIndex !== undefined) activeIdx = Math.max(0, Math.min(total - 1, fokusIndex));

  const activeEvent = acara[activeIdx];

  return (
    <div
      style={{
        width: lebar,
        height: tinggi,
        position: 'relative',
        overflow: 'hidden',
        background: p.bg,
        backgroundImage: p.bgAccent,
        color: p.ink,
        fontFamily: 'Lato, Arial, sans-serif',
      }}
    >
      {/* Grid latar halus */}
      <svg width={lebar} height={tinggi} style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
        <defs>
          <pattern id="tl-grid" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M 80 0 L 0 0 0 80" fill="none" stroke={p.grid} strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={lebar} height={tinggi} fill="url(#tl-grid)" />
      </svg>

      {/* Header hanya tampil bila judul atau subjudul memang diberikan secara eksplisit */}
      {(judul || subjudul) && (
        <div
          style={{
            position: 'absolute',
            top: 56,
            left: 84,
            right: 84,
            zIndex: 4,
          }}
        >
          {judul && (
            <div style={{fontSize: 38, fontWeight: 900, letterSpacing: -1, lineHeight: 1.15}}>
              {judul}
            </div>
          )}
          {subjudul && (
            <div style={{fontSize: 19, color: p.muted, marginTop: 8}}>{subjudul}</div>
          )}
        </div>
      )}

      {/* Trek Timeline Bergerak */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translateX(${panOffset}px)`,
        }}
      >
        {/* Garis dasar */}
        <div
          style={{
            position: 'absolute',
            left: -400,
            top: railY - 3,
            width: trackWidth + 800,
            height: 6,
            borderRadius: 3,
            background: p.rail,
          }}
        />
        {/* Garis aktif */}
        <div
          style={{
            position: 'absolute',
            left: -400,
            top: railY - 3,
            width: Math.max(0, headX + 400),
            height: 6,
            borderRadius: 3,
            background: `linear-gradient(90deg, ${p.railActive}88, ${p.railActive})`,
            boxShadow: `0 0 22px ${p.railActive}66`,
          }}
        />
        {/* Titik playhead bercahaya */}
        <div
          style={{
            position: 'absolute',
            left: headX - 11,
            top: railY - 11,
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: p.railActive,
            boxShadow: `0 0 0 8px ${p.railActive}33, 0 0 28px ${p.railActive}`,
            zIndex: 3,
          }}
        />

        {/* Milestone Cards */}
        {acara.map((ev, i) => {
          const x = i * jarak;
          const above = i % 2 === 0;
          const warna = ev.warna ?? (ev.sorot ? p.gold : p.accent);
          const reached = frame >= triggerFrames[i] - 6;
          const isCurrent = i === activeIdx;
          const pop = spring({
            frame: Math.max(0, frame - triggerFrames[i] + 6),
            fps,
            config: {damping: 15, stiffness: 140, mass: 0.8},
          });
          const opacity = reached ? interpolate(pop, [0, 1], [0.25, 1]) : 0.25;
          const scale = reached ? interpolate(pop, [0, 1], [0.9, isCurrent ? 1.04 : 0.96]) : 0.9;
          const stemH = 74;

          return (
            <div key={`${ev.tahun}-${i}`} style={{position: 'absolute', left: x, top: railY}}>
              {/* Titik milestone di rel */}
              <div
                style={{
                  position: 'absolute',
                  left: -12,
                  top: -12,
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: reached ? warna : p.bg,
                  border: `4px solid ${reached ? warna : p.rail}`,
                  boxShadow: isCurrent ? `0 0 0 10px ${warna}33` : 'none',
                  zIndex: 2,
                }}
              />
              {/* Tangkai penghubung */}
              <div
                style={{
                  position: 'absolute',
                  left: -1.5,
                  top: above ? -stemH : 12,
                  width: 3,
                  height: stemH - 12,
                  background: reached ? `${warna}aa` : p.rail,
                }}
              />
              {/* Label tahun besar di sisi berlawanan */}
              <div
                style={{
                  position: 'absolute',
                  left: -140,
                  width: 280,
                  textAlign: 'center',
                  top: above ? 30 : -72,
                  fontSize: isCurrent ? 34 : 26,
                  fontWeight: 900,
                  letterSpacing: -0.6,
                  color: reached ? warna : p.muted,
                  opacity: reached ? 1 : 0.45,
                }}
              >
                {ev.tahun}
              </div>
              {/* Kartu peristiwa — kartu atas di-anchor dari bawah agar tidak pernah menabrak tangkai */}
              <div
                style={{
                  position: 'absolute',
                  left: -190,
                  width: 380,
                  ...(above ? {bottom: stemH + 10} : {top: stemH + 10}),
                  padding: '22px 26px',
                  borderRadius: 18,
                  background: p.cardBg,
                  border: `2px solid ${isCurrent ? warna : p.cardBorder}`,
                  boxShadow: isCurrent
                    ? `0 18px 46px rgba(0,0,0,0.28), 0 0 0 1px ${warna}44`
                    : '0 10px 28px rgba(0,0,0,0.14)',
                  opacity,
                  transform: `scale(${scale})`,
                  transformOrigin: above ? 'center bottom' : 'center top',
                }}
              >
                {ev.era && (
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 900,
                      letterSpacing: 1.4,
                      textTransform: 'uppercase',
                      color: warna,
                      marginBottom: 8,
                    }}
                  >
                    {ev.era}
                  </div>
                )}
                <div style={{fontSize: 24, fontWeight: 900, lineHeight: 1.25, color: p.ink}}>
                  {ev.judul}
                </div>
                {ev.deskripsi && (
                  <div style={{fontSize: 16, lineHeight: 1.5, color: p.muted, marginTop: 10}}>
                    {ev.deskripsi}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
