import React from 'react';
import {AbsoluteFill, Audio, Easing, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import timeline from './timeline.json';
// Dua berkas data: visual.json ditulis agen, aset.json dibuat pipeline dari aset yang sudah diperiksa.
import rencana from './visual.json';
import daftar from './aset.json';
import {susunScene} from './lib/susun.mjs';
import {Grafik} from './komponen/Grafik';
import {Lapisan} from './komponen/Lapisan';
import {Alur} from './komponen/Alur';
import {LayarPenuh} from './komponen/LayarPenuh';
import {Bingkai} from './komponen/Bingkai';
import {Berdampingan} from './komponen/Berdampingan';
import {HURUF, WARNA} from './komponen/gaya';

// Lama peralihan antar-scene, dalam frame.
const ALIH = 14;

const Teks = ({teks}: {teks: string}) => (
  <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', textAlign: 'center', padding: 60}}>
    <div style={{color: WARNA.teks, fontSize: 76, fontWeight: 800}}>{teks}</div>
  </AbsoluteFill>
);

const Isi = ({scene}: {scene: any}) => {
  // Kalau ada lapisan animasi, teks kunci tidak ditampilkan.
  const teks = scene.lapisan.length ? '' : scene.teks;
  if (!scene.visual) return <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${WARNA.latar2}, ${WARNA.latar})`}}><Teks teks={teks} /></AbsoluteFill>;
  const visual = {...scene.visual, tanda: scene.tanda};
  if (visual.tataLetak === 'berdampingan') return <Berdampingan visual={visual} mulaiKlip={0}><Teks teks={teks} /></Berdampingan>;
  const Tampilan = visual.tataLetak === 'bingkai' ? Bingkai : LayarPenuh;
  return <Tampilan visual={visual} teks={teks} mulaiKlip={0} />;
};

// Scene baru melebur di atas scene lama sambil sedikit mendekat; peta membuka melingkar.
const Alih = ({lingkar, aktif, children}: {lingkar: boolean; aktif: boolean; children: React.ReactNode}) => {
  const frame = useCurrentFrame();
  const p = aktif ? interpolate(frame, [0, ALIH], [0, 1], {extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)}) : 1;
  return (
    <AbsoluteFill style={lingkar
      ? {clipPath: p >= 1 ? undefined : `circle(${p * 75}% at 50% 50%)`}
      : {opacity: p, transform: p >= 1 ? undefined : `scale(${1.06 - 0.06 * p})`}}>
      {children}
    </AbsoluteFill>
  );
};

const Kredit = ({teks, sampai}: {teks: string; sampai?: number}) => {
  const frame = useCurrentFrame();
  if (sampai !== undefined && frame >= sampai * timeline.fps) return null;
  return <div style={{position: 'absolute', top: 18, right: 24, maxWidth: '70%', fontSize: 24, color: '#fff', background: 'rgba(0,0,0,.6)', padding: '6px 14px', borderRadius: 6}}>{teks}</div>;
};

export const VisualFilm: React.FC = () => {
  const scenes = susunScene(timeline, rencana, daftar);
  return (
    <AbsoluteFill style={{fontFamily: HURUF, background: WARNA.latar}}>
      {scenes.map((scene, i) => (
        <Sequence key={i} from={scene.dari} durationInFrames={scene.lama + (i < scenes.length - 1 ? ALIH : 0)}>
          <Alih lingkar={scene.visual?.media === 'peta'} aktif={i > 0}>
            {scene.grafik ? <Grafik grafik={scene.grafik} /> : <Isi scene={scene} />}
            <Lapisan daftar={scene.lapisan} />
            {scene.sisipan ? <Alur data={scene.sisipan} /> : null}
            {/* Kredit disembunyikan saat animasi penuh menutupi footage. */}
            {scene.visual?.kredit && !scene.grafik ? <Kredit teks={scene.visual.kredit} sampai={scene.sisipan?.detik} /> : null}
          </Alih>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

export const Film: React.FC = () => (
  <AbsoluteFill>
    <VisualFilm />
    {timeline.scenes.map((scene) => (
      <Sequence key={scene.index} from={scene.from + scene.audioLead} durationInFrames={scene.audioTrimEnd - scene.audioTrimStart}>
        <Audio src={staticFile(`audio/scene-${scene.index + 1}.mp3`)} trimBefore={scene.audioTrimStart} durationInFrames={scene.audioTrimEnd - scene.audioTrimStart} />
      </Sequence>
    ))}
    <Audio src={staticFile('audio/score.wav')} volume={0.34} />
  </AbsoluteFill>
);
