import * as THREE from '/vendor/three/three.module.js';

const RADIUS = 1.0;

function latLonToVec3(lat, lon, r = RADIUS) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

function greatCirclePoints(dari, ke, r = RADIUS, segments = 64) {
  const a = latLonToVec3(dari[0], dari[1], 1).normalize();
  const b = latLonToVec3(ke[0], ke[1], 1).normalize();
  const jarak = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  const puncak = Math.min(0.32, jarak * 0.22);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = new THREE.Vector3().copy(a).lerp(b, t).normalize();
    pts.push(p.multiplyScalar(r + 0.01 + Math.sin(Math.PI * t) * puncak));
  }
  return pts;
}

const DEMO_PINS = [
  {nama: 'Jakarta', lat: -6.2, lon: 106.8, warna: '#ff5b45'},
  {nama: 'Makkah', lat: 21.4, lon: 39.8, warna: '#fbbf24'},
  {nama: 'Tokyo', lat: 35.7, lon: 139.7, warna: '#38bdf8'},
  {nama: 'London', lat: 51.5, lon: -0.1, warna: '#4ade80'},
];

const DEMO_ROUTES = [
  {dari: [-6.2, 106.8], ke: [21.4, 39.8], warna: '#fbbf24'},
  {dari: [-6.2, 106.8], ke: [35.7, 139.7], warna: '#38bdf8'},
  {dari: [-6.2, 106.8], ke: [51.5, -0.1], warna: '#4ade80'},
];

export const GLOBE_PRESETS = {
  indonesia: {label: 'Indonesia', lat: -2.5, lon: 115, zoom: 2.35},
  asean: {label: 'Asia Tenggara', lat: 8, lon: 109, zoom: 2.6},
  timteng: {label: 'Timur Tengah', lat: 24, lon: 45, zoom: 2.5},
  eropa: {label: 'Eropa', lat: 49, lon: 12, zoom: 2.55},
  dunia: {label: 'Global', lat: 12, lon: 105, zoom: 3.15},
};

export function createGlobeViewer(container, onStateChange) {
  const state = {
    tema: 'satelit',
    atmosfer: true,
    grid: false,
    rute: true,
    batas: true,
    activeWilayahId: null,
    autoRotate: false,
    lat: -2.5,
    lon: 115,
    zoom: 2.85,
  };
  let targetLat = state.lat;
  let targetLon = state.lon;
  let targetZoom = state.zoom;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let rafId = 0;
  let disposed = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050b16');

  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 320);
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({antialias: true, alpha: false, powerPreference: 'high-performance'});
  } catch (err) {
    container.innerHTML = `<div class="globe-fallback"><p>WebGL tidak tersedia di browser ini (${err.message}).</p></div>`;
    return {setOptions() {}, focus() {}, getState: () => ({...state}), dispose() {}};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const ambient = new THREE.AmbientLight(0xffffff, 0.72);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff7ec, 2.0);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x78b7ff, 0.45);
  rim.position.set(-4, -2, -3);
  scene.add(rim);

  // Starfield
  const starGeo = new THREE.BufferGeometry();
  const starCount = 900;
  const starPos = new Float32Array(starCount * 3);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < starCount; i++) {
    const r = 10 + rand() * 8;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({color: 0xe8f1ff, size: 0.045, transparent: true, opacity: 0.72}));
  scene.add(stars);

  // Textures
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const loadTex = (url, srgb = false) => {
    const tex = loader.load(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    return tex;
  };
  const texDay = loadTex('/globe/earth-day.jpg', true);
  const texNight = loadTex('/globe/earth-night.jpg', true);
  const texBump = loadTex('/globe/earth-bump.png', false);
  const texSpec = loadTex('/globe/earth-specular.png', false);

  const matDay = new THREE.MeshPhongMaterial({
    map: texDay,
    bumpMap: texBump,
    bumpScale: 0.028,
    specularMap: texSpec,
    specular: new THREE.Color('#2c527a'),
    shininess: 18,
  });
  const matNight = new THREE.MeshStandardMaterial({
    map: texNight,
    emissiveMap: texNight,
    emissive: new THREE.Color('#ffdca8'),
    emissiveIntensity: 1.15,
    roughness: 0.85,
    metalness: 0.05,
  });

  const earth = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 96, 64), matDay);
  scene.add(earth);

  // Atmosphere shader
  const atmoUniforms = {uColor: {value: new THREE.Color('#5fb8ff')}};
  const atmoMat = new THREE.ShaderMaterial({
    uniforms: atmoUniforms,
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
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 64, 48), atmoMat);
  atmo.scale.setScalar(1.14);
  scene.add(atmo);

  // Lat/Lon grid
  const gridVerts = [];
  const gr = RADIUS * 1.003;
  for (let lat = -60; lat <= 60; lat += 30) {
    for (let lon = -180; lon < 180; lon += 6) {
      const a = latLonToVec3(lat, lon, gr);
      const b = latLonToVec3(lat, lon + 6, gr);
      gridVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let lon = -180; lon < 180; lon += 30) {
    for (let lat = -84; lat < 84; lat += 6) {
      const a = latLonToVec3(lat, lon, gr);
      const b = latLonToVec3(lat + 6, lon, gr);
      gridVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
  const gridMat = new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.14});
  const gridMesh = new THREE.LineSegments(gridGeo, gridMat);
  gridMesh.visible = state.grid;
  scene.add(gridMesh);

function makeLabelSprite(text, accent) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const fontSize = 34;
  ctx.font = `900 ${fontSize}px Lato, Arial, sans-serif`;
  const textW = Math.ceil(ctx.measureText(text).width);
  const padX = 22;
  const dotSpace = 20;
  const w = Math.max(88, textW + padX * 2 + dotSpace);
  const h = 62;
  canvas.width = w;
  canvas.height = h;
  ctx.font = `900 ${fontSize}px Lato, Arial, sans-serif`;

  ctx.fillStyle = 'rgba(7, 14, 26, 0.86)';
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, h - 4, h / 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(padX + 5, h / 2, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, padX + dotSpace, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, depthTest: false}));
  const spriteH = 0.092;
  sprite.scale.set(spriteH * (w / h), spriteH, 1);
  return sprite;
}

  // Demo pins & routes group
  const overlayGroup = new THREE.Group();
  const pulseRings = [];
  const labelSprites = [];
  for (const p of DEMO_PINS) {
    const pos = latLonToVec3(p.lat, p.lon, RADIUS * 1.012);
    const normal = pos.clone().normalize();
    const holder = new THREE.Group();
    holder.position.copy(pos);
    holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({color: p.warna}));
    const ringMat = new THREE.MeshBasicMaterial({color: p.warna, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false});
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.024, 0.036, 32), ringMat);
    holder.add(dot, ring);
    overlayGroup.add(holder);
    pulseRings.push({mesh: ring, mat: ringMat, offset: Math.random() * Math.PI * 2});

    const label = makeLabelSprite(p.nama, p.warna);
    label.position.copy(latLonToVec3(p.lat, p.lon, RADIUS * 1.11));
    overlayGroup.add(label);
    labelSprites.push({sprite: label, normal});
  }
  for (const r of DEMO_ROUTES) {
    const pts = greatCirclePoints(r.dari, r.ke, RADIUS, 64);
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.0052, 8, false);
    overlayGroup.add(new THREE.Mesh(tubeGeo, new THREE.MeshBasicMaterial({color: r.warna, transparent: true, opacity: 0.92})));
  }
  scene.add(overlayGroup);

  // Dynamic saved region outlines (from public/globe/wilayah.json)
  const regionGroup = new THREE.Group();
  const regionMap = new Map();
  scene.add(regionGroup);

  function setWilayahData(list = []) {
    while (regionGroup.children.length) regionGroup.remove(regionGroup.children[0]);
    regionMap.clear();
    const r = RADIUS * 1.006;
    for (const w of list) {
      const holder = new THREE.Group();
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(w.warna || '#38bdf8'),
        transparent: true,
        opacity: 0.72,
      });
      for (const ring of w.rings || []) {
        const pts = ring.map(([lat, lon]) => latLonToVec3(lat, lon, r));
        holder.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
      }
      regionGroup.add(holder);
      regionMap.set(w.id, {data: w, mat});
    }
    regionGroup.visible = state.batas;
  }

  function applyTheme() {
    const malam = state.tema === 'malam';
    scene.background.set(malam ? '#040814' : '#050b16');
    earth.material = malam ? matNight : matDay;
    ambient.intensity = malam ? 0.55 : 0.72;
    sun.intensity = malam ? 0.85 : 2.05;
    atmoUniforms.uColor.value.set(malam ? '#3b82f6' : '#5fb8ff');
    gridMat.color.set(malam ? '#60a5fa' : '#ffffff');
    gridMat.opacity = malam ? 0.16 : 0.12;
  }

  function emitChange() {
    if (onStateChange) onStateChange({...state});
  }

  function onPointerDown(e) {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    container.setPointerCapture?.(e.pointerId);
    container.style.cursor = 'grabbing';
  }
  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const sensitivity = 0.22 * (state.zoom / 2.8);
    targetLon -= dx * sensitivity;
    targetLat = THREE.MathUtils.clamp(targetLat + dy * sensitivity, -80, 80);
  }
  function onPointerUp(e) {
    dragging = false;
    container.releasePointerCapture?.(e.pointerId);
    container.style.cursor = 'grab';
    emitChange();
  }
  function onWheel(e) {
    e.preventDefault();
    targetZoom = THREE.MathUtils.clamp(targetZoom + e.deltaY * 0.0018, 1.55, 4.6);
    emitChange();
  }

  container.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, {passive: false});

  const ro = new ResizeObserver(() => {
    if (disposed) return;
    const w = Math.max(container.clientWidth, 240);
    const h = Math.max(container.clientHeight, 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  ro.observe(container);

  let active = true;
  let lastFrameTime = performance.now();
  const startTime = lastFrameTime;
  function shortestLonTarget(currentLon, desiredLon) {
    const diff = ((((desiredLon - currentLon) % 360) + 540) % 360) - 180;
    return currentLon + diff;
  }
  function animate(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    if (!active || container.offsetParent === null) return;
    const elapsed = (now - startTime) / 1000;
    if (state.autoRotate && !dragging) {
      targetLon += dt * 4.5;
    }
    state.lat += (targetLat - state.lat) * 0.12;
    state.lon += (targetLon - state.lon) * 0.12;
    state.zoom += (targetZoom - state.zoom) * 0.12;

    const pos = latLonToVec3(state.lat, state.lon, state.zoom);
    const camDir = pos.clone().normalize();
    camera.position.copy(pos);
    camera.lookAt(0, 0, 0);
    sun.position.set(pos.x * 1.5 + 2.2, pos.y * 0.8 + 1.5, pos.z * 1.4 + 2.0);

    for (const l of labelSprites) {
      l.sprite.visible = l.normal.dot(camDir) > 0.14;
    }

    for (const p of pulseRings) {
      const s = ((elapsed * 0.75 + p.offset) % 1);
      p.mesh.scale.setScalar(1 + s * 1.8);
      p.mat.opacity = (1 - s) * 0.7;
    }
    renderer.render(scene, camera);
  }
  applyTheme();
  rafId = requestAnimationFrame(animate);

  return {
    setOptions(next) {
      Object.assign(state, next);
      atmo.visible = state.atmosfer;
      gridMesh.visible = state.grid;
      overlayGroup.visible = state.rute;
      regionGroup.visible = state.batas;
      applyTheme();
      emitChange();
    },
    setWilayah(list) {
      setWilayahData(list);
    },
    focusWilayah(id) {
      const entry = regionMap.get(id);
      if (!entry) return;
      state.activeWilayahId = id;
      state.batas = true;
      regionGroup.visible = true;
      for (const [k, v] of regionMap.entries()) {
        v.mat.opacity = k === id ? 1.0 : 0.35;
      }
      targetLat = entry.data.pusat[0];
      targetLon = shortestLonTarget(state.lon, entry.data.pusat[1]);
      targetZoom = entry.data.zoom || 2.35;
      emitChange();
    },
    focus(presetKey) {
      const preset = GLOBE_PRESETS[presetKey];
      if (!preset) return;
      state.activeWilayahId = null;
      for (const v of regionMap.values()) v.mat.opacity = 0.72;
      targetLat = preset.lat;
      targetLon = shortestLonTarget(state.lon, preset.lon);
      targetZoom = preset.zoom;
      emitChange();
    },
    setActive(flag) {
      active = Boolean(flag);
      if (active) lastFrameTime = performance.now();
    },
    getState: () => ({...state}),
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.dispose();
    },
  };
}
