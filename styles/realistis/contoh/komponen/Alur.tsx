// Animasi penuh yang bisa dipakai ulang: urutan sebab-akibat, tiap langkah muncul saat disebut.
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {HURUF, WARNA, useMuncul} from './gaya';

export type DataAlur = {
  jenis: 'alur'; detik: number; judul: string; catatan?: string;
  langkah: {teks: string; kecil?: string; detik: number}[];
};

export const Alur = ({data}: {data: DataAlur}) => {
  const muncul = useMuncul();
  const {width, height} = useVideoConfig();
  const tegak = height > width;
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 0%, ${WARNA.latar2}, ${WARNA.latar} 70%)`, fontFamily: HURUF, color: WARNA.teks, justifyContent: 'center', alignItems: 'center', padding: 80, opacity: muncul(data.detik)}}>
      <div style={{fontSize: 70, fontWeight: 800, marginBottom: 90, textAlign: 'center'}}>{data.judul}</div>
      <div style={{display: 'flex', flexDirection: tegak ? 'column' : 'row', alignItems: 'center', gap: 20}}>
        {data.langkah.map((l, i) => {
          const m = muncul(l.detik);
          const akhir = i === data.langkah.length - 1;
          return (
            <div key={l.teks} style={{display: 'flex', flexDirection: tegak ? 'column' : 'row', alignItems: 'center', gap: 20}}>
              {i ? <div style={{fontSize: 70, color: WARNA.aksen, opacity: m, transform: tegak ? 'rotate(90deg)' : undefined}}>→</div> : null}
              <div style={{width: tegak ? 600 : 320, minHeight: tegak ? 150 : 300, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', padding: 24, borderRadius: 24, background: WARNA.latar2, border: `5px solid ${akhir ? WARNA.indonesia : WARNA.aksen}`, opacity: m, transform: `scale(${0.7 + 0.3 * m})`}}>
                <div style={{fontSize: 52, fontWeight: 800, lineHeight: 1.15}}>{l.teks}</div>
                {l.kecil ? <div style={{fontSize: 30, color: WARNA.redup, marginTop: 14}}>{l.kecil}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
      {data.catatan ? <div style={{fontSize: 30, color: WARNA.redup, marginTop: 80}}>{data.catatan}</div> : null}
    </AbsoluteFill>
  );
};
