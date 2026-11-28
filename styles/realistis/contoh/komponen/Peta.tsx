import {useEffect, useState} from 'react';
import {Easing, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Visual} from './Media';
import {HURUF, useMuncul} from './gaya';

export type Tanda = {nama: string; titik: [number, number]; detik: number};

type Geo = {type: string; coordinates: any};
type DataPeta = {nama: string; titik: [number, number]; bbox: [number, number, number, number]; wilayah: Geo; latar: Geo; latarBbox: [number, number, number, number]};

// Proyeksi sederhana: bujur ke x, lintang dibalik ke y (cukup untuk wilayah dekat khatulistiwa).
const jalur = (geo: Geo): string => {
  const poligon: number[][][][] = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
  return poligon.flat().map((cincin) => 'M' + cincin.map(([x, y]) => `${x},${-y}`).join('L') + 'Z').join('');
};

export const Peta = ({visual, lebar, tinggi, tanda = []}: {visual: Visual; lebar: number; tinggi: number; tanda?: Tanda[]}) => {
  const muncul = useMuncul();
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const [data, setData] = useState<DataPeta | null>(null);
  const [tunggu] = useState(() => delayRender('memuat peta'));
  useEffect(() => {
    fetch(staticFile(visual.file)).then((r) => r.json()).then((d) => { setData(d); continueRender(tunggu); }).catch(cancelRender);
  }, [visual.file, tunggu]);
  if (!data) return null;
  const id = 'daratan';

  const t = interpolate(frame, [10, 10 + 2 * fps], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
  // bbox: [barat, selatan, timur, utara]
  const kotak = ([b, s, tm, u]: number[], ruang: number) => {
    const w = Math.max(tm - b, 0.05) * ruang;
    const h = Math.max(u - s, 0.05) * ruang;
    const skala = Math.max(w / lebar, h / tinggi);
    return {cx: (b + tm) / 2, cy: -(s + u) / 2, skala};
  };
  const awal = kotak(data.latarBbox, 1.1);
  const akhir = kotak(data.bbox, 2.2);
  const skala = awal.skala * Math.pow(akhir.skala / awal.skala, t); // satuan derajat per piksel
  const geser = awal.skala === akhir.skala ? t : (awal.skala - skala) / (awal.skala - akhir.skala);
  const cx = awal.cx + (akhir.cx - awal.cx) * geser;
  const cy = awal.cy + (akhir.cy - awal.cy) * geser;
  const darat = jalur(data.latar);
  const w = lebar * skala;
  const h = tinggi * skala;

  return (
    <svg width={lebar} height={tinggi} viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`} style={{background: '#cfe3ec'}}>
      <path d={darat} fill="#e9dfc6" stroke="#a8997a" strokeWidth={skala * 1.5} />
      <clipPath id={id}><path d={darat} /></clipPath>
      {/* Wilayah dipotong ke daratan; batas aslinya ikut mencakup perairan. */}
      <path d={jalur(data.wilayah)} fill="#e8743b" fillOpacity={0.85} stroke="#8a3c14" strokeWidth={skala * 3} clipPath={`url(#${id})`} />
      {tanda.map((x) => (
        <text key={x.nama} x={x.titik[0]} y={-x.titik[1]} textAnchor="middle" fontFamily={HURUF} fontSize={skala * 46 * (0.7 + 0.3 * muncul(x.detik))} fontWeight={800} fill="#3a2f1d" stroke="#fff" strokeWidth={skala * 7} paintOrder="stroke" opacity={muncul(x.detik)}>{x.nama}</text>
      ))}
      <circle cx={data.titik[0]} cy={-data.titik[1]} r={skala * 14} fill="#c1121f" stroke="#fff" strokeWidth={skala * 4} />
      <text x={data.titik[0]} y={-data.titik[1] - skala * 30} textAnchor="middle" fontSize={skala * 52} fontWeight={700} fill="#1d1d1d" stroke="#fff" strokeWidth={skala * 8} paintOrder="stroke" opacity={t}>{data.nama}</text>
    </svg>
  );
};
