import {AbsoluteFill, useVideoConfig} from 'remotion';
import {Media, type Visual} from './Media';

export const Bingkai = ({visual, teks, mulaiKlip}: {visual: Visual; teks: string; mulaiKlip: number}) => {
  const {width, height} = useVideoConfig();
  const w = width - 160;
  const h = height - 280;
  return (
    <AbsoluteFill style={{background: '#f4ecdc'}}>
      <div style={{position: 'absolute', left: 80, top: 60, width: w, height: h, background: '#fff', borderRadius: 24, boxShadow: '0 24px 60px rgba(0,0,0,.18)'}}>
        <div style={{position: 'absolute', left: 20, top: 20}}>
          <Media visual={visual} fit="contain" lebar={w - 40} tinggi={h - 40} mulaiKlip={mulaiKlip} />
        </div>
      </div>
      {teks ? <div style={{position: 'absolute', left: 80, right: 80, bottom: 90, color: '#2b2118', fontSize: 60, fontWeight: 700, textAlign: 'center'}}>{teks}</div> : null}
    </AbsoluteFill>
  );
};
