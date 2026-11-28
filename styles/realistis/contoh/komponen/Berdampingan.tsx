import type {ReactNode} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {Media, type Visual} from './Media';

export const Berdampingan = ({visual, mulaiKlip, children}: {visual: Visual; mulaiKlip: number; children: ReactNode}) => {
  const {width, height} = useVideoConfig();
  const tegak = height > width; // video vertikal: aset di atas, teks di bawah
  const w = tegak ? width - 120 : Math.round(width * 0.55);
  const h = tegak ? Math.round(height * 0.55) : height - 160;
  return (
    <AbsoluteFill style={{background: '#f4ecdc'}}>
      <div style={{position: 'absolute', left: tegak ? 60 : 80, top: 80}}>
        <Media visual={visual} fit="contain" lebar={w} tinggi={h} mulaiKlip={mulaiKlip} />
      </div>
      <div style={{position: 'absolute', left: tegak ? 0 : w + 120, top: tegak ? h + 100 : 0, right: 0, bottom: 0}}>{children}</div>
    </AbsoluteFill>
  );
};
