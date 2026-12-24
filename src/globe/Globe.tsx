import React, {useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import {Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';

export type Koordinat = {lat: number; lon: number; zoom?: number};
export type GlobePin = {
  nama?: string;
  lat: number;
  lon: number;
  warna?: string;
  /** Frame relatif mulai muncul (default 0) */
  mulaiFrame?: number;
};
export type GlobeRute = {
  dari: [number, number]; // [lat, lon]
  ke: [number, number];   // [lat, lon]
  warna?: string;
  mulaiFrame?: number;
  durasiFrame?: number;
};
export type GlobeWilayah = {
  id: string;
  nama: string;
  warna?: string;
  /** Cincin batas poligon dalam format [[lat, lon], ...] */
  rings: [number, number][][];
  mulaiFrame?: number;
};
export type GlobeTema = 'satelit' | 'malam';

export type GlobeProps = {
  lebar?: number;
  tinggi?: number;
  tema?: GlobeTema;
  /** Posisi awal kamera (lat, lon dalam derajat, zoom = jarak 1.5–4.5, default 2.9) */
  mulai?: Koordinat;
  /** Posisi tujuan kamera; bila diisi, kamera melakukan fly-to halus */
  tujuan?: Koordinat;
  /** Frame mulai dan selesai untuk transisi kamera */
  transisiMulai?: number;
  transisiSelesai?: number;
  /** Putaran lambat tambahan (derajat per detik) */
  rotasiLambat?: number;
  /** Tampilkan halo atmosfer biru */
  atmosfer?: boolean;
  /** Tampilkan titik bintang halus di latar */
  bintang?: boolean;
  /** Tampilkan garis lintang/bujur halus */
  grid?: boolean;
  pin?: GlobePin[];
  rute?: GlobeRute[];
  /** Sorot batas negara/wilayah di permukaan bumi (format dari public/globe/wilayah.json) */
  wilayah?: GlobeWilayah[];
  /** Override path tekstur jika disimpan di lokasi berbeda */
  tekstur?: {
    day?: string;
    night?: string;
    bump?: string;
    specular?: string;
  };
};

const RADIUS = 1.0;

/** Konversi lintang/bujur ke posisi 3D pada bola Three.js (cocok dengan UV SphereGeometry). */
export function latLonToVec3(lat: number, lon: number, radius = RADIUS): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

/** Titik-titik lengkungan great-circle di atas permukaan bumi. */
export function greatCirclePoints(
  dari: [number, number],
  ke: [number, number],
  radius = RADIUS,
  segments = 64,
): THREE.Vector3[] {
  const a = latLonToVec3(dari[0], dari[1], 1).normalize();
  const b = latLonToVec3(ke[0], ke[1], 1).normalize();
  const jarakSudut = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  const puncak = Math.min(0.32, jarakSudut * 0.22);
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = new THREE.Vector3().copy(a).lerp(b, t).normalize();
    const tinggi = radius + 0.008 + Math.sin(Math.PI * t) * puncak;
    out.push(p.multiplyScalar(tinggi));
  }
  return out;
}

const Atmosphere: React.FC<{tema: GlobeTema}> = ({tema}) => {
  const material = useMemo(() => {
    const color = tema === 'malam' ? new THREE.Color('#3b82f6') : new THREE.Color('#5fb8ff');
    return new THREE.ShaderMaterial({
      uniforms: {uColor: {value: color}},
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.6);
          gl_FragColor = vec4(uColor, clamp(intensity, 0.0, 0.85));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
  }, [tema]);

  return (
    <mesh material={material} scale={1.14}>
      <sphereGeometry args={[RADIUS, 64, 48]} />
    </mesh>
  );
};

const Starfield: React.FC = () => {
  const geometry = useMemo(() => {
    const count = 900;
    const pos = new Float32Array(count * 3);
    // Deterministik agar tiap frame render identik.
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      const r = 10 + rand() * 8;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  return (
    <points geometry={geometry}>
      <pointsMaterial color="#e8f1ff" size={0.045} sizeAttenuation transparent opacity={0.75} />
    </points>
  );
};

const LatLonGrid: React.FC<{tema: GlobeTema}> = ({tema}) => {
  const geometry = useMemo(() => {
    const vertices: number[] = [];
    const r = RADIUS * 1.003;
    const addLine = (a: THREE.Vector3, b: THREE.Vector3) => {
      vertices.push(a.x, a.y, a.z, b.x, b.y, b.z);
    };
    for (let lat = -60; lat <= 60; lat += 30) {
      for (let lon = -180; lon < 180; lon += 6) {
        addLine(latLonToVec3(lat, lon, r), latLonToVec3(lat, lon + 6, r));
      }
    }
    for (let lon = -180; lon < 180; lon += 30) {
      for (let lat = -84; lat < 84; lat += 6) {
        addLine(latLonToVec3(lat, lon, r), latLonToVec3(lat + 6, lon, r));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    return g;
  }, []);

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial
        color={tema === 'malam' ? '#60a5fa' : '#ffffff'}
        transparent
        opacity={tema === 'malam' ? 0.16 : 0.12}
      />
    </lineSegments>
  );
};

const PinMarker: React.FC<{pin: GlobePin; frame: number; fps: number}> = ({pin, frame, fps}) => {
  const pos = useMemo(() => latLonToVec3(pin.lat, pin.lon, RADIUS * 1.012), [pin.lat, pin.lon]);
  const warna = pin.warna ?? '#ff5b45';
  const lokal = frame - (pin.mulaiFrame ?? 0);
  if (lokal < 0) return null;
  const masuk = interpolate(lokal, [0, 12], [0, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.4))});
  const siklus = ((lokal / fps) * 0.9) % 1;
  const normal = pos.clone().normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);

  return (
    <group position={pos} quaternion={quat} scale={masuk}>
      <mesh>
        <sphereGeometry args={[0.018, 16, 12]} />
        <meshBasicMaterial color={warna} />
      </mesh>
      <mesh>
        <ringGeometry args={[0.022, 0.036, 32]} />
        <meshBasicMaterial
          color={warna}
          transparent
          opacity={(1 - siklus) * 0.72}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
};

const ArcRoute: React.FC<{rute: GlobeRute; frame: number; fps: number}> = ({rute, frame, fps}) => {
  const lokal = frame - (rute.mulaiFrame ?? 0);
  const durasi = rute.durasiFrame ?? Math.round(fps * 1.8);
  const maju = interpolate(lokal, [0, Math.max(1, durasi)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const allPoints = useMemo(() => greatCirclePoints(rute.dari, rute.ke, RADIUS, 72), [rute.dari, rute.ke]);
  const count = Math.max(2, Math.floor(allPoints.length * maju));
  const slice = useMemo(() => allPoints.slice(0, count), [allPoints, count]);
  const tubeGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(slice);
    return new THREE.TubeGeometry(curve, Math.max(8, slice.length), 0.0055, 8, false);
  }, [slice]);
  const warna = rute.warna ?? '#38bdf8';
  const tip = slice[slice.length - 1];

  if (lokal < 0) return null;
  return (
    <group>
      <mesh geometry={tubeGeo}>
        <meshBasicMaterial color={warna} transparent opacity={0.95} />
      </mesh>
      {maju < 0.99 && tip && (
        <mesh position={tip}>
          <sphereGeometry args={[0.014, 12, 10]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      )}
    </group>
  );
};

const RegionOutline: React.FC<{wilayah: GlobeWilayah; frame: number}> = ({wilayah, frame}) => {
  const lokal = frame - (wilayah.mulaiFrame ?? 0);
  const opacity = interpolate(lokal, [0, 18], [0, 0.95], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const warna = wilayah.warna ?? '#38bdf8';

  const lines = useMemo(() => {
    const r = RADIUS * 1.006;
    const mat = new THREE.LineBasicMaterial({color: warna, transparent: true, opacity: 0.95});
    return wilayah.rings.map((ring) => {
      const pts = ring.map(([lat, lon]) => latLonToVec3(lat, lon, r));
      return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
    });
  }, [wilayah.rings, warna]);

  if (lokal < 0) return null;
  return (
    <group>
      {lines.map((obj, i) => {
        (obj.material as THREE.LineBasicMaterial).opacity = opacity;
        return <primitive key={`${wilayah.id}-${i}`} object={obj} />;
      })}
    </group>
  );
};

const CameraRig: React.FC<{camPos: THREE.Vector3}> = ({camPos}) => {
  const {camera} = useThree();
  camera.position.copy(camPos);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return null;
};

export const Globe: React.FC<GlobeProps> = ({
  lebar = 1920,
  tinggi = 1080,
  tema = 'satelit',
  mulai = {lat: -2, lon: 112, zoom: 2.85},
  tujuan,
  transisiMulai = 0,
  transisiSelesai,
  rotasiLambat = 0,
  atmosfer = true,
  bintang = true,
  grid = false,
  pin = [],
  rute = [],
  wilayah = [],
  tekstur,
}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();

  const textures = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const load = (src: string, srgb = false) => {
      const tex = loader.load(src);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 4;
      return tex;
    };
    const daySrc = tekstur?.day ?? staticFile('globe/earth-day.jpg');
    const nightSrc = tekstur?.night ?? staticFile('globe/earth-night.jpg');
    const bumpSrc = tekstur?.bump ?? staticFile('globe/earth-bump.png');
    const specSrc = tekstur?.specular ?? staticFile('globe/earth-specular.png');
    return {
      day: load(daySrc, true),
      night: load(nightSrc, true),
      bump: load(bumpSrc, false),
      specular: load(specSrc, false),
    };
  }, [tekstur?.day, tekstur?.night, tekstur?.bump, tekstur?.specular]);

  const akhir = tujuan ?? mulai;
  const endFrame = transisiSelesai ?? Math.max(transisiMulai + 1, durationInFrames - 1);
  const t = tujuan
    ? interpolate(frame, [transisiMulai, endFrame], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.inOut(Easing.cubic),
      })
    : 0;

  const lat = mulai.lat + (akhir.lat - mulai.lat) * t;
  const lon = mulai.lon + (akhir.lon - mulai.lon) * t + (frame / fps) * rotasiLambat;
  const zoom = (mulai.zoom ?? 2.85) + ((akhir.zoom ?? mulai.zoom ?? 2.85) - (mulai.zoom ?? 2.85)) * t;
  const camPos = latLonToVec3(lat, lon, zoom);
  const camDir = camPos.clone().normalize();

  // Proyeksi 2D stabil untuk label pin (ukuran konstan di layar, tidak membengkak saat zoom dekat)
  const projectedLabels = useMemo(() => {
    const cam = new THREE.PerspectiveCamera(40, lebar / tinggi, 0.1, 100);
    cam.position.copy(camPos);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();

    return pin
      .map((p, idx) => {
        if (!p.nama) return null;
        const lokal = frame - (p.mulaiFrame ?? 0);
        if (lokal < 0) return null;
        const worldPos = latLonToVec3(p.lat, p.lon, RADIUS * 1.015);
        if (worldPos.clone().normalize().dot(camDir) <= 0.14) return null;
        const ndc = worldPos.clone().project(cam);
        if (ndc.z < -1 || ndc.z > 1) return null;
        const x = (ndc.x * 0.5 + 0.5) * lebar;
        const y = (-ndc.y * 0.5 + 0.5) * tinggi;
        if (x < -40 || x > lebar + 40 || y < -40 || y > tinggi + 40) return null;
        const masuk = interpolate(lokal, [0, 12], [0, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.2))});
        return {
          key: `${p.nama}-${idx}`,
          nama: p.nama,
          warna: p.warna ?? '#ff5b45',
          x: Math.max(96, Math.min(lebar - 96, x)),
          y: Math.max(60, Math.min(tinggi - 28, y)),
          masuk,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, frame, lebar, tinggi, camPos.x, camPos.y, camPos.z]);

  return (
    <div style={{width: lebar, height: tinggi, background: tema === 'malam' ? '#040814' : '#050b16', position: 'relative', overflow: 'hidden'}}>
      <ThreeCanvas
        width={lebar}
        height={tinggi}
        camera={{fov: 40, near: 0.1, far: 100, position: [camPos.x, camPos.y, camPos.z]}}
        gl={{antialias: true, alpha: false}}
      >
        <color attach="background" args={[tema === 'malam' ? '#040814' : '#050b16']} />
        <CameraRig camPos={camPos} />
        <ambientLight intensity={tema === 'malam' ? 0.55 : 0.72} />
        <directionalLight position={[camPos.x * 1.6 + 2.5, camPos.y * 0.8 + 1.8, camPos.z * 1.4 + 2]} intensity={tema === 'malam' ? 0.9 : 2.1} color="#fff7ec" />
        <directionalLight position={[-4, -2, -3]} intensity={0.45} color="#78b7ff" />
        {bintang && <Starfield />}
        <group>
          <mesh>
            <sphereGeometry args={[RADIUS, 96, 64]} />
            {tema === 'malam' ? (
              <meshStandardMaterial
                map={textures.night}
                emissiveMap={textures.night}
                emissive="#ffdca8"
                emissiveIntensity={1.15}
                roughness={0.85}
                metalness={0.05}
              />
            ) : (
              <meshPhongMaterial
                map={textures.day}
                bumpMap={textures.bump}
                bumpScale={0.028}
                specularMap={textures.specular}
                specular={new THREE.Color('#2c527a')}
                shininess={18}
              />
            )}
          </mesh>
          {grid && <LatLonGrid tema={tema} />}
          {atmosfer && <Atmosphere tema={tema} />}
          {wilayah.map((w) => (
            <RegionOutline key={w.id} wilayah={w} frame={frame} />
          ))}
          {pin.map((p, i) => (
            <PinMarker key={`${p.nama ?? 'pin'}-${i}`} pin={p} frame={frame} fps={fps} />
          ))}
          {rute.map((r, i) => (
            <ArcRoute key={`rute-${i}`} rute={r} frame={frame} fps={fps} />
          ))}
        </group>
      </ThreeCanvas>
      {/* Overlay label 2D tajam: ukuran konstan, tidak menutupi titik pin, aman dari tepi layar */}
      <div style={{position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden'}}>
        {projectedLabels.map((lbl) => (
          <div
            key={lbl.key}
            style={{
              position: 'absolute',
              left: lbl.x,
              top: lbl.y,
              transform: `translate(-50%, calc(-100% - 16px)) scale(${lbl.masuk})`,
              transformOrigin: 'center bottom',
              opacity: Math.min(1, lbl.masuk),
              display: 'inline-flex',
              alignItems: 'center',
              gap: 9,
              padding: '6px 15px',
              borderRadius: 999,
              background: 'rgba(7, 14, 26, 0.88)',
              border: `2px solid ${lbl.warna}`,
              color: '#f8fafc',
              fontFamily: 'Lato, Arial, sans-serif',
              fontSize: 22,
              fontWeight: 900,
              letterSpacing: -0.2,
              whiteSpace: 'nowrap',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.42)',
            }}
          >
            <span style={{width: 9, height: 9, borderRadius: '50%', background: lbl.warna, flexShrink: 0}} />
            {lbl.nama}
          </div>
        ))}
      </div>
    </div>
  );
};
