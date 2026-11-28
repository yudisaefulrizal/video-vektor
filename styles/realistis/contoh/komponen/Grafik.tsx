import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {HURUF, WARNA, useMaju, useMuncul} from './gaya';

type Baris = {peringkat?: number; nama: string; nilai: number; detik?: number};
export type DataGrafik = {judul: string; satuan: string; sumber?: string; desimal?: number; data: Baris[]};

export const Grafik = ({grafik}: {grafik: DataGrafik}) => {
  const muncul = useMuncul();
  const maju = useMaju();
  const detik = useCurrentFrame() / useVideoConfig().fps;
  const {width, height} = useVideoConfig();
  const tegak = height > width;
  const maks = Math.max(...grafik.data.map((d) => d.nilai));
  // Baris yang sedang dibicarakan adalah yang waktunya paling akhir sudah lewat.
  const aktif = grafik.data.filter((d) => d.detik !== undefined && detik >= d.detik).sort((a, b) => b.detik! - a.detik!)[0];
  const lebarNama = tegak ? 300 : 470;
  const lebarBatang = width - 220 - lebarNama - (tegak ? 190 : 300);

  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 20% 0%, ${WARNA.latar2}, ${WARNA.latar} 70%)`, fontFamily: HURUF, color: WARNA.teks, padding: '90px 110px', justifyContent: 'center'}}>
      <div style={{fontSize: tegak ? 56 : 72, fontWeight: 800, opacity: muncul(0), transform: `translateY(${(1 - muncul(0)) * 30}px)`}}>{grafik.judul}</div>
      <div style={{fontSize: 34, color: WARNA.redup, marginBottom: 50, opacity: muncul(0.2)}}>{grafik.satuan}</div>
      {grafik.data.map((d, i) => {
        // Baris dengan `saat` baru terisi ketika disebut; yang lain tumbuh di awal.
        const mulai = d.detik ?? 0.35 + i * 0.12;
        const isi = maju(mulai, 1);
        const masuk = muncul(0.25 + i * 0.1);
        const ina = d.nama === 'Indonesia';
        const sorot = aktif === d ? muncul(d.detik!) : 0;
        const warna = ina ? WARNA.indonesia : aktif === d ? WARNA.aksen : WARNA.netral;
        return (
          <div key={d.nama} style={{display: 'flex', alignItems: 'center', height: 100, marginTop: ina ? 24 : 0, borderTop: ina ? `2px dashed ${WARNA.netral}` : 'none', opacity: masuk * (aktif && aktif !== d ? 0.55 : 1), transform: `translateX(${(1 - masuk) * -50 + sorot * 14}px)`}}>
            <div style={{width: lebarNama, fontSize: tegak ? 32 : 42, fontWeight: 800}}>
              {d.peringkat ? <span style={{color: WARNA.redup, display: 'inline-block', width: tegak ? 90 : 125}}>#{d.peringkat}</span> : null}{d.nama}
            </div>
            <div style={{width: Math.max(8, (d.nilai / maks) * lebarBatang * isi), height: 56 + sorot * 10, borderRadius: 8, background: warna}} />
            <div style={{marginLeft: 24, fontSize: tegak ? 32 : 42, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: aktif === d || ina ? warna : WARNA.teks, opacity: isi > 0 ? 1 : 0}}>
              {(d.nilai * isi).toLocaleString('id-ID', {minimumFractionDigits: grafik.desimal ?? 0, maximumFractionDigits: grafik.desimal ?? 0})}
            </div>
          </div>
        );
      })}
      {grafik.sumber ? <div style={{fontSize: 26, color: WARNA.redup, marginTop: 44}}>{grafik.sumber}</div> : null}
    </AbsoluteFill>
  );
};
