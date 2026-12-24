import React, {useEffect, useMemo, useRef} from 'react';
import {continueRender, delayRender, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import * as maplibregl from 'maplibre-gl';
import type {Map as MapLibreMap, StyleSpecification} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export type MapTema = 'satelit' | 'vektor3d' | 'gelap';

export type MapTitik = {
  id: string;
  nama: string;
  lon: number;
  lat: number;
  warna?: string;
  /** Frame mulai muncul (0..1 atau frame absolut) */
  mulai?: number;
};

export type MapRuteSegmen = {
  dari: [number, number]; // [lon, lat]
  ke: [number, number];   // [lon, lat]
  warna?: string;
  mulai: number;          // progres 0..1
  selesai: number;        // progres 0..1
};

export type MapKameraKey = {
  saat: number; // progres 0..1
  lon: number;
  lat: number;
  zoom: number;
  pitch?: number;
  bearing?: number;
};

export type CinematicMapProps = {
  lebar?: number;
  tinggi?: number;
  tema?: MapTema;
  titik?: MapTitik[];
  rute?: MapRuteSegmen[];
  kamera: MapKameraKey[];
  /** Tampilkan globe 3D pada MapLibre v5 saat zoom jauh */
  proyeksi?: 'globe' | 'mercator';
};

export function styleMapLibre(tema: MapTema): string | StyleSpecification {
  if (tema === 'vektor3d') return 'https://tiles.openfreemap.org/styles/liberty';
  if (tema === 'gelap') return 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
  return {
    version: 8,
    sources: {
      esri: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Esri, Maxar, Earthstar Geographics',
      },
    },
    layers: [{id: 'esri-sat', type: 'raster', source: 'esri'}],
  };
}

/** Menghasilkan titik lengkungan great-circle dalam format [lon, lat] GeoJSON. */
export function hitungGreatCircle(
  dari: [number, number],
  ke: [number, number],
  segments = 64,
): [number, number][] {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const lon1 = dari[0] * toRad;
  const lat1 = dari[1] * toRad;
  const lon2 = ke[0] * toRad;
  const lat2 = ke[1] * toRad;

  const x1 = Math.cos(lat1) * Math.cos(lon1);
  const y1 = Math.cos(lat1) * Math.sin(lon1);
  const z1 = Math.sin(lat1);
  const x2 = Math.cos(lat2) * Math.cos(lon2);
  const y2 = Math.cos(lat2) * Math.sin(lon2);
  const z2 = Math.sin(lat2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const d = Math.acos(dot);
  if (d < 1e-5) return [dari, ke];

  const out: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * x1 + B * x2;
    const y = A * y1 + B * y2;
    const z = A * z1 + B * z2;
    out.push([Math.atan2(y, x) * toDeg, Math.atan2(z, Math.sqrt(x * x + y * y)) * toDeg]);
  }
  return out;
}

function interpolasiKamera(keys: MapKameraKey[], p: number) {
  if (!keys.length) return {lon: 103.8545, lat: 1.2855, zoom: 12, pitch: 45, bearing: 0};
  const sorted = [...keys].sort((a, b) => a.saat - b.saat);
  if (p <= sorted[0].saat) return {pitch: 0, bearing: 0, ...sorted[0]};
  const last = sorted[sorted.length - 1];
  if (p >= last.saat) return {pitch: 0, bearing: 0, ...last};

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.saat && p <= b.saat) {
      const local = (p - a.saat) / Math.max(1e-6, b.saat - a.saat);
      const t = Easing.inOut(Easing.cubic)(local);
      return {
        lon: a.lon + (b.lon - a.lon) * t,
        lat: a.lat + (b.lat - a.lat) * t,
        zoom: a.zoom + (b.zoom - a.zoom) * t,
        pitch: (a.pitch ?? 0) + ((b.pitch ?? 0) - (a.pitch ?? 0)) * t,
        bearing: (a.bearing ?? 0) + ((b.bearing ?? 0) - (a.bearing ?? 0)) * t,
      };
    }
  }
  return {pitch: 0, bearing: 0, ...last};
}

export const CinematicMap: React.FC<CinematicMapProps> = ({
  lebar = 1920,
  tinggi = 1080,
  tema = 'satelit',
  titik = [],
  rute = [],
  kamera,
  proyeksi = 'globe',
}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const readyRef = useRef(false);

  const progress = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const routeCurves = useMemo(
    () => rute.map((seg) => ({seg, coords: hitungGreatCircle(seg.dari, seg.ke, 72)})),
    [rute],
  );

  // Inisialisasi MapLibre sekali per tema/proyeksi
  useEffect(() => {
    if (!containerRef.current) return;
    const handle = delayRender('memuat peta maplibre');
    const initCam = interpolasiKamera(kamera, progress);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleMapLibre(tema),
      center: [initCam.lon, initCam.lat],
      zoom: initCam.zoom,
      pitch: initCam.pitch,
      bearing: initCam.bearing,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      canvasContextAttributes: {preserveDrawingBuffer: true},
    });
    mapRef.current = map;

    map.on('style.load', () => {
      try {
        map.setProjection({type: proyeksi});
      } catch {
        // Fallback mercator jika versi style tidak mendukung globe
      }
      if (!map.getSource('cm-routes')) {
        map.addSource('cm-routes', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
        map.addLayer({
          id: 'cm-routes-glow',
          type: 'line',
          source: 'cm-routes',
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 10,
            'line-opacity': 0.28,
            'line-blur': 4,
          },
          layout: {'line-cap': 'round', 'line-join': 'round'},
        });
        map.addLayer({
          id: 'cm-routes-line',
          type: 'line',
          source: 'cm-routes',
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 4,
            'line-opacity': 0.96,
          },
          layout: {'line-cap': 'round', 'line-join': 'round'},
        });
      }
      readyRef.current = true;
    });

    map.once('idle', () => continueRender(handle));
    return () => {
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tema, proyeksi]);

  // Sinkronkan kamera & rute sesuai frame Remotion
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const cam = interpolasiKamera(kamera, progress);
    map.jumpTo({
      center: [cam.lon, cam.lat],
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
    });

    const src = map.getSource('cm-routes') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      const features = routeCurves
        .map(({seg, coords}) => {
          if (progress <= seg.mulai) return null;
          const local = Math.min(1, (progress - seg.mulai) / Math.max(1e-6, seg.selesai - seg.mulai));
          const count = Math.max(2, Math.floor(coords.length * local));
          return {
            type: 'Feature' as const,
            properties: {color: seg.warna ?? '#38bdf8'},
            geometry: {type: 'LineString' as const, coordinates: coords.slice(0, count)},
          };
        })
        .filter((f): f is NonNullable<typeof f> => f !== null);
      src.setData({type: 'FeatureCollection', features});
    }
  }, [frame, kamera, progress, routeCurves]);

  // Proyeksikan marker kota ke koordinat layar
  const map = mapRef.current;
  const markers = readyRef.current && map
    ? titik
        .filter((t) => progress >= (t.mulai ?? 0))
        .map((t) => {
          const pt = map.project([t.lon, t.lat]);
          if (pt.x < -80 || pt.y < -80 || pt.x > lebar + 80 || pt.y > tinggi + 80) return null;
          return {...t, x: pt.x, y: pt.y};
        })
        .filter((m): m is NonNullable<typeof m> => m !== null)
    : [];

  return (
    <div style={{position: 'relative', width: lebar, height: tinggi, overflow: 'hidden', background: '#050b16'}}>
      <div ref={containerRef} style={{position: 'absolute', inset: 0}} />
      {markers.map((m) => (
        <div
          key={m.id}
          style={{
            position: 'absolute',
            left: m.x,
            top: m.y,
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span
            style={{
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: m.warna ?? '#fbbf24',
              border: '3px solid #fff',
              boxShadow: `0 0 16px ${m.warna ?? '#fbbf24'}`,
            }}
          />
          <span
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: 'rgba(6, 12, 24, 0.86)',
              border: `2px solid ${m.warna ?? '#fbbf24'}`,
              color: '#f8fafc',
              fontFamily: 'Lato, Arial, sans-serif',
              fontSize: 20,
              fontWeight: 900,
              whiteSpace: 'nowrap',
            }}
          >
            {m.nama}
          </span>
        </div>
      ))}
    </div>
  );
};
