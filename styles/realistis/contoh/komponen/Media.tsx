import {Easing, Freeze, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Peta, type Tanda} from './Peta';

export type Kotak = {x: number; y: number; w: number; h: number}; // 0..1 terhadap gambar
export type Visual = {
  file: string;
  media: 'gambar' | 'video' | 'peta';
  lebar: number;
  tinggi: number;
  durasi: number | null;
  kredit: string;
  sorot: Kotak[];
  tataLetak: 'layar_penuh' | 'bingkai' | 'berdampingan';
  gerak: 'diam' | 'zoom' | 'scroll';
  audio: 'mati' | 'kecil' | 'penuh';
  tanda?: Tanda[];
};
type Props = {visual: Visual; fit: 'cover' | 'contain'; lebar: number; tinggi: number; mulaiKlip: number};

const Video = ({visual, fit, mulaiKlip}: Pick<Props, 'visual' | 'fit' | 'mulaiKlip'>) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const style = {width: '100%', height: '100%', objectFit: fit} as const;
  const src = staticFile(visual.file);
  const panjang = Math.max(1, Math.floor((visual.durasi ?? 0) * fps));
  const tahan = (f: number) => <Freeze frame={f}><OffthreadVideo src={src} muted style={style} /></Freeze>;
  if (visual.audio === 'penuh') {
    // Menahan frame pertama selama narasi, lalu memutar cuplikan bersuara.
    if (frame < mulaiKlip) return tahan(0);
    return <Sequence from={mulaiKlip} layout="none"><OffthreadVideo src={src} style={style} /></Sequence>;
  }
  // Video yang habis lebih dulu menahan frame terakhirnya.
  if (frame >= panjang) return tahan(panjang - 1);
  return <OffthreadVideo src={src} muted={visual.audio === 'mati'} volume={0.12} style={style} />;
};

export const Media = ({visual, fit, lebar, tinggi, mulaiKlip}: Props) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const maju = interpolate(frame, [15, Math.max(16, durationInFrames - 15)], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.ease),
  });
  if (visual.media === 'peta') return <Peta visual={visual} lebar={lebar} tinggi={tinggi} tanda={visual.tanda} />;

  // Ukuran dan posisi isi dihitung agar sorotan selalu menempel pada gambar.
  const gulir = visual.gerak === 'scroll' && visual.media === 'gambar';
  const skala = gulir
    ? lebar / visual.lebar
    : (fit === 'cover' ? Math.max : Math.min)(lebar / visual.lebar, tinggi / visual.tinggi);
  const w = visual.lebar * skala;
  const h = visual.tinggi * skala;
  const kiri = (lebar - w) / 2;
  const atas = gulir && h > tinggi ? -(h - tinggi) * maju : (tinggi - h) / 2;
  const target = visual.sorot[0];
  const zoom = visual.gerak === 'zoom' ? 1 + 0.35 * maju : 1;
  const asal = target ? `${(target.x + target.w / 2) * 100}% ${(target.y + target.h / 2) * 100}%` : '50% 50%';
  const sapu = interpolate(frame, [24, 48], [0, 100], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

  return (
    <div style={{position: 'relative', width: lebar, height: tinggi, overflow: 'hidden'}}>
      <div style={{position: 'absolute', left: kiri, top: atas, width: w, height: h, transform: `scale(${zoom})`, transformOrigin: asal}}>
        {visual.media === 'video'
          ? <Video visual={visual} fit="contain" mulaiKlip={mulaiKlip} />
          : <Img src={staticFile(visual.file)} style={{width: '100%', height: '100%'}} />}
        {visual.sorot.map((k, i) => (
          <div key={i} style={{position: 'absolute', left: `${k.x * 100}%`, top: `${k.y * 100}%`, width: `${k.w * sapu}%`, height: `${k.h * 100}%`, background: '#ffe14d', mixBlendMode: 'multiply'}} />
        ))}
      </div>
    </div>
  );
};
