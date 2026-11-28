import {Easing, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// Satu gaya untuk semua grafis: latar gelap, satu warna aksen, Indonesia merah.
export const WARNA = {latar: '#0e1621', latar2: '#17263a', teks: '#f5f7fa', redup: '#93a4ba', aksen: '#ffb627', indonesia: '#ff5a5f', netral: '#3d5573'};
export const HURUF = 'LatoProto, sans-serif';

const tunggu = delayRender('memuat huruf');
Promise.all(
  [[staticFile('fonts/Lato-Regular.ttf'), '400'], [staticFile('fonts/Lato-Heavy.ttf'), '800']].map(async ([url, weight]) => {
    document.fonts.add(await new FontFace('LatoProto', `url(${url})`, {weight}).load());
  }),
).then(() => continueRender(tunggu));

// 0 sampai 1 dengan pegas halus, mulai pada detik tertentu.
export const useMuncul = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (detik: number) => spring({frame: frame - Math.round(detik * fps), fps, config: {damping: 200}, durationInFrames: 18});
};
export const useMaju = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (mulai: number, lama: number) =>
    interpolate(frame, [mulai * fps, (mulai + lama) * fps], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
};
