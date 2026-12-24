import * as maplibregl from '/vendor/maplibre/maplibre-gl.mjs';

if (typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl('/vendor/maplibre/maplibre-gl-worker.mjs');
}

export const MAP_PRESETS = {
  global: {
    label: 'Rute Global',
    titik: [
      {id: 'sg', nama: 'Singapura', lon: 103.8545, lat: 1.2855, warna: '#fbbf24', mulai: 0.0},
      {id: 'sh', nama: 'Shanghai', lon: 121.4737, lat: 31.2304, warna: '#38bdf8', mulai: 0.25},
      {id: 'ldn', nama: 'London', lon: -0.1276, lat: 51.5072, warna: '#4ade80', mulai: 0.56},
      {id: 'nyc', nama: 'New York', lon: -74.006, lat: 40.7128, warna: '#f472b6', mulai: 0.82},
    ],
    rute: [
      {dari: [103.8545, 1.2855], ke: [121.4737, 31.2304], warna: '#fbbf24', mulai: 0.04, selesai: 0.28},
      {dari: [121.4737, 31.2304], ke: [-0.1276, 51.5072], warna: '#38bdf8', mulai: 0.30, selesai: 0.58},
      {dari: [-0.1276, 51.5072], ke: [-74.006, 40.7128], warna: '#4ade80', mulai: 0.62, selesai: 0.86},
    ],
    kamera: [
      {saat: 0.0, lon: 103.8545, lat: 1.2855, zoom: 4.5, pitch: 25, bearing: 0},
      {saat: 0.28, lon: 114.0, lat: 18.0, zoom: 3.1, pitch: 22, bearing: 5},
      {saat: 0.58, lon: 55.0, lat: 44.0, zoom: 2.05, pitch: 18, bearing: -4},
      {saat: 0.86, lon: -32.0, lat: 48.0, zoom: 2.25, pitch: 20, bearing: -6},
      {saat: 1.0, lon: -74.006, lat: 40.7128, zoom: 5.2, pitch: 38, bearing: -10},
    ],
  },
  singapura: {
    label: 'Zoom Singapura 3D',
    titik: [
      {id: 'mbs', nama: 'Marina Bay', lon: 103.8607, lat: 1.2834, warna: '#fbbf24', mulai: 0.15},
      {id: 'merlion', nama: 'Merlion Park', lon: 103.8545, lat: 1.2868, warna: '#38bdf8', mulai: 0.45},
    ],
    rute: [
      {dari: [103.8545, 1.2868], ke: [103.8607, 1.2834], warna: '#fbbf24', mulai: 0.35, selesai: 0.65},
    ],
    kamera: [
      {saat: 0.0, lon: 103.85, lat: 1.29, zoom: 4.2, pitch: 0, bearing: 0},
      {saat: 0.45, lon: 103.856, lat: 1.285, zoom: 12.6, pitch: 45, bearing: -22},
      {saat: 1.0, lon: 103.858, lat: 1.284, zoom: 15.1, pitch: 60, bearing: 32},
    ],
  },
};

function styleFor() {
  return {
    version: 8,
    sources: {
      esri: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Esri, Maxar',
      },
    },
    layers: [{id: 'esri-sat', type: 'raster', source: 'esri'}],
  };
}

function greatCircle(dari, ke, segments = 64) {
  const r = Math.PI / 180;
  const d = 180 / Math.PI;
  const [lon1, lat1] = [dari[0] * r, dari[1] * r];
  const [lon2, lat2] = [ke[0] * r, ke[1] * r];
  const x1 = Math.cos(lat1) * Math.cos(lon1), y1 = Math.cos(lat1) * Math.sin(lon1), z1 = Math.sin(lat1);
  const x2 = Math.cos(lat2) * Math.cos(lon2), y2 = Math.cos(lat2) * Math.sin(lon2), z2 = Math.sin(lat2);
  const ang = Math.acos(Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2)));
  if (ang < 1e-5) return [dari, ke];
  const out = [];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const A = Math.sin((1 - f) * ang) / Math.sin(ang);
    const B = Math.sin(f * ang) / Math.sin(ang);
    const x = A * x1 + B * x2, y = A * y1 + B * y2, z = A * z1 + B * z2;
    out.push([Math.atan2(y, x) * d, Math.atan2(z, Math.hypot(x, y)) * d]);
  }
  return out;
}

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function lerpCam(keys, p) {
  if (p <= keys[0].saat) return {pitch: 0, bearing: 0, ...keys[0]};
  const last = keys[keys.length - 1];
  if (p >= last.saat) return {pitch: 0, bearing: 0, ...last};
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (p >= a.saat && p <= b.saat) {
      const t = easeInOutCubic((p - a.saat) / Math.max(1e-6, b.saat - a.saat));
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

export function createMapLibrePreview(container, onUpdate, onTick) {
  const state = {preset: 'global', tema: 'satelit', batas: true, wilayahAktif: null, progress: 0, playing: false};
  let map = null;
  let ready = false;
  let rafId = 0;
  let lastTime = performance.now();
  let disposed = false;
  let curves = [];
  let wilayahList = [];
  let focusingWilayah = true;
  const mapHost = document.createElement('div');
  mapHost.className = 'ml-host';
  const overlayHost = document.createElement('div');
  overlayHost.className = 'ml-overlay';
  container.replaceChildren(mapHost, overlayHost);

  const markerEls = new Map();

  function rebuildCurves() {
    curves = MAP_PRESETS[state.preset].rute.map((seg) => ({seg, coords: greatCircle(seg.dari, seg.ke, 64)}));
    overlayHost.replaceChildren();
    markerEls.clear();
    for (const t of MAP_PRESETS[state.preset].titik) {
      const m = document.createElement('div');
      m.className = 'ml-marker';
      const dot = document.createElement('span');
      dot.className = 'ml-marker-dot';
      dot.style.background = t.warna || '#fbbf24';
      dot.style.boxShadow = `0 0 12px ${t.warna || '#fbbf24'}`;
      const lbl = document.createElement('span');
      lbl.className = 'ml-marker-label';
      lbl.style.borderColor = t.warna || '#fbbf24';
      lbl.textContent = t.nama;
      m.append(dot, lbl);
      overlayHost.append(m);
      markerEls.set(t.id, {el: m, data: t});
    }
  }

  function wilayahToGeoJSON() {
    const features = [];
    for (const w of wilayahList) {
      if (!Array.isArray(w.rings) || !w.rings.length) continue;
      if (state.wilayahAktif && w.id !== state.wilayahAktif) continue;
      const polygons = w.rings.map((ring) => {
        const coords = ring.map(([lat, lon]) => [lon, lat]);
        if (coords.length && (coords[0][0] !== coords[coords.length - 1][0] || coords[0][1] !== coords[coords.length - 1][1])) {
          coords.push([...coords[0]]);
        }
        return [coords];
      });
      features.push({
        type: 'Feature',
        properties: {id: w.id, nama: w.nama, color: w.warna || '#38bdf8'},
        geometry: {type: 'MultiPolygon', coordinates: polygons},
      });
    }
    return {type: 'FeatureCollection', features};
  }

  function updateWilayahSource() {
    if (!map) return;
    const src = map.getSource('cm-wilayah');
    if (src) src.setData(state.batas ? wilayahToGeoJSON() : {type: 'FeatureCollection', features: []});
  }

  function ensureRouteLayers() {
    if (!map) return;
    try { map.setProjection({type: 'globe'}); } catch {}
    if (!map.getSource('cm-wilayah')) {
      map.addSource('cm-wilayah', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
      map.addLayer({
        id: 'cm-wilayah-fill',
        type: 'fill',
        source: 'cm-wilayah',
        paint: {'fill-color': ['get', 'color'], 'fill-opacity': 0.2},
      });
      map.addLayer({
        id: 'cm-wilayah-line',
        type: 'line',
        source: 'cm-wilayah',
        paint: {'line-color': ['get', 'color'], 'line-width': 2.6, 'line-opacity': 0.95},
        layout: {'line-cap': 'round', 'line-join': 'round'},
      });
    }
    if (!map.getSource('cm-routes')) {
      map.addSource('cm-routes', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
      map.addLayer({
        id: 'cm-routes-glow',
        type: 'line',
        source: 'cm-routes',
        paint: {'line-color': ['get', 'color'], 'line-width': 9, 'line-opacity': 0.28, 'line-blur': 3},
        layout: {'line-cap': 'round', 'line-join': 'round'},
      });
      map.addLayer({
        id: 'cm-routes-line',
        type: 'line',
        source: 'cm-routes',
        paint: {'line-color': ['get', 'color'], 'line-width': 3.5, 'line-opacity': 0.96},
        layout: {'line-cap': 'round', 'line-join': 'round'},
      });
    }
    ready = true;
    updateWilayahSource();
  }

  function renderFrame({moveCamera = true} = {}) {
    if (!map || !ready) return;
    const p = Math.min(1, state.progress);
    const preset = MAP_PRESETS[state.preset];
    if (moveCamera && !focusingWilayah) {
      const cam = lerpCam(preset.kamera, p);
      map.jumpTo({center: [cam.lon, cam.lat], zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing});
    }

    const src = map.getSource('cm-routes');
    if (src) {
      const features = curves
        .map(({seg, coords}) => {
          if (p <= seg.mulai) return null;
          const local = Math.min(1, (p - seg.mulai) / Math.max(1e-6, seg.selesai - seg.mulai));
          const count = Math.max(2, Math.floor(coords.length * local));
          return {
            type: 'Feature',
            properties: {color: seg.warna || '#38bdf8'},
            geometry: {type: 'LineString', coordinates: coords.slice(0, count)},
          };
        })
        .filter(Boolean);
      src.setData({type: 'FeatureCollection', features});
    }

    const w = container.clientWidth || 600;
    const h = container.clientHeight || 460;
    for (const {el, data} of markerEls.values()) {
      if (p < (data.mulai ?? 0)) {
        el.style.opacity = '0';
        continue;
      }
      const pt = map.project([data.lon, data.lat]);
      if (pt.x < -60 || pt.y < -60 || pt.x > w + 60 || pt.y > h + 60) {
        el.style.opacity = '0';
      } else {
        el.style.opacity = '1';
        el.style.left = `${pt.x.toFixed(1)}px`;
        el.style.top = `${pt.y.toFixed(1)}px`;
      }
    }
  }

  function initMap() {
    map = new maplibregl.Map({
      container: mapHost,
      style: styleFor(state.tema),
      center: [115, -2],
      zoom: 1.55,
      pitch: 0,
      bearing: 0,
      attributionControl: false,
      fadeDuration: 0,
    });
    map.on('style.load', () => {
      ensureRouteLayers();
      renderFrame({moveCamera: false});
    });
  }

  rebuildCurves();
  initMap();

  const ro = new ResizeObserver(() => map?.resize());
  ro.observe(container);

  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    if (ready && state.playing) {
      state.progress += dt * 0.1;
      if (state.progress > 1.15) state.progress = 0;
      onTick?.(Math.min(1, state.progress), state.playing);
      renderFrame();
    }
  }
  rafId = requestAnimationFrame(tick);

  return {
    setOptions(next) {
      const temaChanged = next.tema && next.tema !== state.tema;
      const presetChanged = next.preset && next.preset !== state.preset;
      const batasChanged = typeof next.batas === 'boolean' && next.batas !== state.batas;
      Object.assign(state, next);
      if (presetChanged) {
        state.progress = 0;
        state.playing = true;
        state.wilayahAktif = null;
        focusingWilayah = false;
        rebuildCurves();
        updateWilayahSource();
      } else if (batasChanged) {
        updateWilayahSource();
      }
      if (temaChanged && map) {
        ready = false;
        map.setStyle(styleFor(state.tema));
      } else {
        renderFrame({moveCamera: !focusingWilayah});
      }
      onUpdate?.({...state});
      onTick?.(Math.min(1, state.progress), state.playing);
    },
    setWilayah(list) {
      wilayahList = Array.isArray(list) ? list : [];
      updateWilayahSource();
    },
    focusWilayah(id) {
      const w = wilayahList.find((x) => x.id === id);
      if (!w || !map) return;
      state.playing = false;
      state.batas = true;
      state.wilayahAktif = state.wilayahAktif === id ? null : id;
      focusingWilayah = true;
      updateWilayahSource();
      if (state.wilayahAktif && Array.isArray(w.bbox) && w.bbox.length === 4) {
        const [minLon, minLat, maxLon, maxLat] = w.bbox;
        map.fitBounds([[minLon, minLat], [maxLon, maxLat]], {padding: 60, duration: 1100, pitch: 25, bearing: 0});
      } else {
        focusingWilayah = false;
        renderFrame({moveCamera: true});
      }
      onUpdate?.({...state});
      onTick?.(Math.min(1, state.progress), false);
    },
    setPlaying(playing) {
      state.playing = playing;
      if (playing) {
        focusingWilayah = false;
        state.wilayahAktif = null;
        updateWilayahSource();
      }
      onTick?.(Math.min(1, state.progress), state.playing);
    },
    seek(val) {
      state.progress = Math.max(0, Math.min(1, val));
      state.playing = false;
      focusingWilayah = false;
      renderFrame({moveCamera: true});
      onTick?.(state.progress, state.playing);
    },
    replay() {
      state.progress = 0;
      state.playing = true;
      state.wilayahAktif = null;
      focusingWilayah = false;
      updateWilayahSource();
      renderFrame({moveCamera: true});
      onUpdate?.({...state});
      onTick?.(0, true);
    },
    getState: () => ({...state}),
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      map?.remove();
    },
  };
}
