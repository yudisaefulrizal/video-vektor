import type {CSSProperties} from 'react';
import {AbsoluteFill} from 'remotion';
import {HURUF, WARNA, useMaju, useMuncul} from './gaya';

type Butir = {teks: string; kecil?: string; detik: number};
export type DataLapisan = {
  jenis: 'judul' | 'label' | 'daftar_coret' | 'daftar' | 'rumus' | 'pilihan';
  awalan?: string; teks?: string; kecil?: string; butir?: Butir[]; detik: number; detikSampai?: number | null;
};

const panel: CSSProperties = {background: 'rgba(14,22,33,.84)', borderRadius: 14, color: WARNA.teks};

const Satu = ({l}: {l: DataLapisan}) => {
  const maju = useMaju();
  const muncul = useMuncul();
  // Keluar cepat dan sudah hilang sebelum lapisan berikutnya masuk.
  const pergi = l.detikSampai ? maju(Math.max(0, l.detikSampai - 0.3), 0.25) : 0;
  const m = muncul(l.detik);
  const masuk: CSSProperties = {opacity: m * (1 - pergi), transform: `translateY(${(1 - m) * 40}px)`};

  if (l.jenis === 'judul')
    return (
      <div style={{position: 'absolute', left: 100, right: 100, bottom: 110, ...masuk}}>
        <div style={{width: 160 * m, height: 12, background: WARNA.aksen, marginBottom: 24}} />
        <div style={{fontSize: 100, lineHeight: 1.05, fontWeight: 800, color: WARNA.teks, textShadow: '0 4px 28px rgba(0,0,0,.85)'}}>{l.teks}</div>
        {l.kecil ? <div style={{fontSize: 42, color: WARNA.teks, textShadow: '0 2px 16px #000', marginTop: 12}}>{l.kecil}</div> : null}
      </div>
    );
  if (l.jenis === 'label')
    return (
      <div style={{position: 'absolute', left: 100, bottom: 110, maxWidth: '80%', ...masuk}}>
        <div style={{...panel, padding: '22px 36px', borderLeft: `12px solid ${WARNA.aksen}`}}>
          <div style={{fontSize: 56, fontWeight: 800}}>{l.teks}</div>
          {l.kecil ? <div style={{fontSize: 34, color: WARNA.redup, marginTop: 6}}>{l.kecil}</div> : null}
        </div>
      </div>
    );
  if (l.jenis === 'rumus')
    return (
      <div style={{position: 'absolute', top: 130, left: 0, right: 0, display: 'flex', justifyContent: 'center', ...masuk}}>
        <div style={{...panel, padding: '28px 54px', textAlign: 'center', fontSize: 58, fontWeight: 800}}>
          <div style={{paddingBottom: 14}}>{l.butir?.[0]?.teks}</div>
          <div style={{borderTop: `7px solid ${WARNA.aksen}`, paddingTop: 14}}>{l.butir?.[1]?.teks}</div>
        </div>
      </div>
    );
  if (l.jenis === 'daftar')
    return (
      <div style={{position: 'absolute', left: 100, bottom: 110, display: 'flex', flexDirection: 'column', gap: 18, opacity: 1 - pergi}}>
        {l.butir?.map((b) => {
          const p = muncul(b.detik);
          return (
            <div key={b.teks} style={{...panel, padding: '16px 32px', fontSize: 48, fontWeight: 800, display: 'flex', gap: 22, opacity: p, transform: `translateX(${(1 - p) * -60}px)`}}>
              <span style={{color: WARNA.aksen}}>✓</span>{b.teks}
            </div>
          );
        })}
      </div>
    );
  if (l.jenis === 'daftar_coret')
    return (
      <div style={{position: 'absolute', left: 100, bottom: 110, display: 'flex', flexDirection: 'column', gap: 18, opacity: 1 - pergi}}>
        {l.butir?.map((b) => {
          const p = muncul(b.detik);
          return (
            <div key={b.teks} style={{...panel, padding: '16px 32px', fontSize: 48, fontWeight: 800, display: 'flex', gap: 22, opacity: p, transform: `translateX(${(1 - p) * -60}px)`}}>
              <span style={{color: WARNA.indonesia}}>✕</span>
              <span>{l.awalan} <span style={{position: 'relative'}}>{b.teks}
                <span style={{position: 'absolute', left: 0, top: '56%', height: 4, width: `${muncul(b.detik + 0.5) * 100}%`, background: WARNA.indonesia}} />
              </span></span>
            </div>
          );
        })}
      </div>
    );
  return (
    <div style={{position: 'absolute', left: 80, right: 80, top: 250, display: 'flex', gap: 36, justifyContent: 'center', opacity: 1 - pergi}}>
      {l.butir?.map((b) => {
        const p = muncul(b.detik);
        return (
          <div key={b.teks} style={{...panel, flex: 1, maxWidth: 520, textAlign: 'center', padding: '30px 20px', borderTop: `10px solid ${WARNA.aksen}`, opacity: p, transform: `translateY(${(1 - p) * 60}px)`}}>
            <div style={{fontSize: 56, fontWeight: 800}}>{b.teks}</div>
            <div style={{fontSize: 32, color: WARNA.redup, marginTop: 8}}>{b.kecil}</div>
          </div>
        );
      })}
    </div>
  );
};

export const Lapisan = ({daftar}: {daftar: DataLapisan[]}) => (
  <AbsoluteFill style={{fontFamily: HURUF}}>{daftar.map((l, i) => <Satu key={i} l={l} />)}</AbsoluteFill>
);
