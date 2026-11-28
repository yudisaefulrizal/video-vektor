import {AbsoluteFill, useVideoConfig} from 'remotion';
import {Media, type Visual} from './Media';

export const LayarPenuh = ({visual, teks, mulaiKlip}: {visual: Visual; teks: string; mulaiKlip: number}) => {
  const {width, height} = useVideoConfig();
  // Rasio aset yang jauh dari rasio layar ditampilkan utuh agar subjek tidak terpotong.
  const beda = visual.lebar / visual.tinggi / (width / height);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <Media visual={visual} fit={beda > 0.7 && beda < 1.4 ? 'cover' : 'contain'} lebar={width} tinggi={height} mulaiKlip={mulaiKlip} />
      {teks ? (
        <div style={{position: 'absolute', bottom: 80, left: 80, right: 80, textAlign: 'center'}}>
          <span style={{background: 'rgba(0,0,0,.72)', color: '#fff', fontSize: 64, fontWeight: 700, padding: '16px 32px', borderRadius: 12}}>{teks}</span>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
