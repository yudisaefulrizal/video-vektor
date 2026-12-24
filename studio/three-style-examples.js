import * as THREE from '/vendor/three/three.module.js';

function addStudioLights(scene, {bg = 0xf5efe4, fog = true, warm = 1.6, cool = 0.75} = {}) {
  scene.background = new THREE.Color(bg);
  if (fog) scene.fog = new THREE.Fog(bg, 10, 26);
  const hemi = new THREE.HemisphereLight(0xfff7ed, 0x94a3b8, 0.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff1d6, warm);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7dd3fc, cool);
  rim.position.set(-6, 4, -5);
  scene.add(rim);
}

function mat(color, roughness = 0.55, metalness = 0.08, extra = {}) {
  return new THREE.MeshStandardMaterial({color, roughness, metalness, ...extra});
}

/* 1. Karakter 3D Stylized (Pria & Wanita Berkerudung) */
function buildCharactersScene(scene, camera) {
  addStudioLights(scene, {bg: 0xf7efe2, fog: true, warm: 1.55, cool: 0.7});
  camera.position.set(0, 1.55, 5.1);
  camera.lookAt(0, 1.05, 0);

  const floor = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.5, 0.18, 48), mat(0xebd8be, 0.88, 0));
  floor.position.y = -0.09;
  scene.add(floor);

  const shadowMat = new THREE.MeshBasicMaterial({color: 0x202846, transparent: true, opacity: 0.12});

  const makePerson = ({x, shirt, shirtAccent, pants, shoeColor = 0x202846, skin = 0xe5b195, hijab = false, hijabColor = 0xd96a32, hairColor = 0x202846}) => {
    const root = new THREE.Group();
    root.position.set(x, 0, 0);

    // Contact shadow
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.58, 32), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    root.add(shadow);

    // Legs & rounded shoes (grounded at y = 0)
    const shoeGeo = new THREE.CapsuleGeometry(0.11, 0.14, 8, 12);
    const legGeo = new THREE.CapsuleGeometry(0.11, 0.42, 8, 14);
    for (const side of [-1, 1]) {
      const shoe = new THREE.Mesh(shoeGeo, mat(shoeColor, 0.55));
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(side * 0.17, 0.11, 0.05);
      const leg = new THREE.Mesh(legGeo, mat(pants, 0.72));
      leg.position.set(side * 0.17, 0.42, 0);
      root.add(shoe, leg);
    }

    // Upper body group (for smooth breathing)
    const upper = new THREE.Group();
    upper.position.y = 0.72;
    root.add(upper);

    // Pelvis / shirt hem + tapered torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.72, 24), mat(shirt, 0.62));
    torso.position.y = 0.36;
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat(shirt, 0.62));
    shoulderCap.position.y = 0.72;
    shoulderCap.scale.set(1.18, 0.55, 0.88);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.04, 10, 28), mat(shirtAccent, 0.65));
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.03;
    upper.add(torso, shoulderCap, hem);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.18, 16), mat(skin, 0.55));
    neck.position.y = 0.84;
    upper.add(neck);

    // Left arm (relaxed at side, pivoted at shoulder)
    const leftPivot = new THREE.Group();
    leftPivot.position.set(-0.34, 0.68, 0);
    const armMeshL = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.36, 8, 12), mat(shirt, 0.62));
    armMeshL.position.y = -0.22;
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), mat(skin, 0.55));
    handL.position.y = -0.45;
    leftPivot.add(armMeshL, handL);
    leftPivot.rotation.z = -0.18;
    upper.add(leftPivot);

    // Right arm (gesture/waving, pivoted cleanly at shoulder)
    const rightPivot = new THREE.Group();
    rightPivot.position.set(0.34, 0.68, 0);
    const armMeshR = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.36, 8, 12), mat(shirt, 0.62));
    armMeshR.position.y = -0.22;
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), mat(skin, 0.55));
    handR.position.y = -0.45;
    rightPivot.add(armMeshR, handR);
    upper.add(rightPivot);

    // Head group
    const head = new THREE.Group();
    head.position.y = 1.18;
    upper.add(head);

    // Sculpted face (slightly oval)
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.32, 28, 22), mat(skin, 0.52));
    face.scale.set(0.96, 1.04, 0.94);
    head.add(face);

    // Eyes with specular catchlights (in a group for blinking)
    const eyesGroup = new THREE.Group();
    head.add(eyesGroup);
    const eyeMat = mat(0x202846, 0.15, 0.1);
    const shineMat = new THREE.MeshBasicMaterial({color: 0xffffff});
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 12), eyeMat);
      eye.scale.set(0.9, 1.15, 0.7);
      eye.position.set(side * 0.11, 0.02, 0.275);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), shineMat);
      shine.position.set(side * 0.11 + 0.014, 0.04, 0.305);
      eyesGroup.add(eye, shine);

      // Soft eyebrow
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.06, 6, 8), mat(0x202846, 0.6));
      brow.rotation.z = Math.PI / 2 + side * -0.1;
      brow.position.set(side * 0.11, 0.11, 0.28);
      head.add(brow);

      // Soft rosy cheek
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), mat(0xee8f9d, 0.85, 0, {transparent: true, opacity: 0.38}));
      cheek.scale.set(1.2, 0.7, 0.35);
      cheek.position.set(side * 0.17, -0.05, 0.255);
      head.add(cheek);
    }

    // Warm smile
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.015, 8, 18, Math.PI * 0.82), mat(0x8c4a46, 0.5));
    smile.rotation.z = Math.PI * 1.09;
    smile.position.set(0, -0.075, 0.285);
    head.add(smile);

    if (hijab) {
      // Smooth sculpted hijab: outer wrap framing the face + soft curved chin wrap + draped chest cover
      const wrapMat = mat(hijabColor, 0.68, 0.02);
      const wrapBack = new THREE.Mesh(new THREE.SphereGeometry(0.365, 28, 22), wrapMat);
      wrapBack.scale.set(1.02, 1.06, 1.04);
      wrapBack.position.set(0, 0.02, -0.065);
      const faceFrame = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.068, 14, 32), wrapMat);
      faceFrame.position.set(0, -0.01, 0.13);
      faceFrame.scale.set(0.98, 1.06, 1.0);
      const neckWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.38, 24), wrapMat);
      neckWrap.position.set(0, -0.34, -0.01);
      const chestDrape = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), wrapMat);
      chestDrape.scale.set(1.06, 0.85, 0.92);
      chestDrape.position.set(0, -0.58, 0.02);
      head.add(wrapBack, faceFrame, neckWrap, chestDrape);
    } else {
      // Ears
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), mat(skin, 0.55));
        ear.scale.set(0.65, 1.0, 0.8);
        ear.position.set(side * 0.3, -0.01, -0.01);
        head.add(ear);
      }
      // Sculpted stylized hair (back crown + front sweep + side volume)
      const hMat = mat(hairColor, 0.58, 0.05);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.345, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), hMat);
      crown.position.set(0, 0.04, -0.03);
      const bang = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.26, 8, 14), hMat);
      bang.rotation.z = Math.PI / 2 - 0.18;
      bang.position.set(-0.04, 0.26, 0.19);
      const sideSweep = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), hMat);
      sideSweep.scale.set(1.2, 0.85, 0.9);
      sideSweep.position.set(0.18, 0.22, 0.14);
      head.add(crown, bang, sideSweep);
    }

    scene.add(root);
    return {root, upper, head, eyesGroup, leftPivot, rightPivot};
  };

  const man = makePerson({x: -0.92, shirt: 0x258f89, shirtAccent: 0x76c6ab, pants: 0x293d66, hijab: false});
  const woman = makePerson({x: 0.92, shirt: 0xf39643, shirtAccent: 0xffc16a, pants: 0x293d66, hijab: true, hijabColor: 0xd96a32});
  man.root.rotation.y = 0.34;
  woman.root.rotation.y = -0.34;

  // Floating warm star/sparkle accent between them
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 1), mat(0xe9b655, 0.22, 0.3, {emissive: 0xe9b655, emissiveIntensity: 0.3}));
  orb.position.set(0, 2.38, 0);
  scene.add(orb);

  return (t) => {
    // Gentle breathing
    man.upper.position.y = 0.72 + Math.sin(t * 2.1) * 0.022;
    woman.upper.position.y = 0.72 + Math.sin(t * 2.1 + 1.4) * 0.022;
    // Expressive head nod & turn
    man.head.rotation.y = Math.sin(t * 1.2) * 0.14;
    man.head.rotation.x = Math.sin(t * 2.4) * 0.05;
    woman.head.rotation.y = Math.sin(t * 1.2 + 2.1) * 0.14;
    woman.head.rotation.x = Math.sin(t * 2.4 + 1.1) * 0.05;
    // Natural blink every ~4s
    const blinkM = (t % 4.1) > 3.92 ? 0.1 : 1;
    const blinkW = ((t + 1.9) % 4.3) > 4.12 ? 0.1 : 1;
    man.eyesGroup.scale.y = blinkM;
    woman.eyesGroup.scale.y = blinkW;
    // Smooth shoulder-pivoted explaining gestures
    man.rightPivot.rotation.z = 0.75 + Math.sin(t * 3.0) * 0.22;
    man.rightPivot.rotation.x = -0.35;
    woman.leftPivot.rotation.z = -0.65 + Math.sin(t * 2.6 + 1.2) * 0.18;
    woman.leftPivot.rotation.x = -0.3;
    woman.rightPivot.rotation.z = 0.18;

    orb.position.y = 2.38 + Math.sin(t * 2.4) * 0.08;
    orb.rotation.y = t * 1.2;
    camera.position.x = Math.sin(t * 0.32) * 0.75;
    camera.lookAt(0, 1.12, 0);
  };
}

/* 2. Diorama Lingkungan & Alam 3D */
function buildDioramaScene(scene, camera) {
  addStudioLights(scene, {bg: 0xd8effc, fog: true});
  camera.position.set(4.8, 3.6, 5.4);
  camera.lookAt(0, 0.5, 0);

  const world = new THREE.Group();
  scene.add(world);

  // Floating island base
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.3, 0.45, 7), mat(0x76c6ab, 0.75, 0, {flatShading: true}));
  top.position.y = 0;
  const rock = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.8, 7), mat(0xc89b72, 0.85, 0, {flatShading: true}));
  rock.rotation.x = Math.PI;
  rock.position.y = -1.12;
  world.add(top, rock);

  // Cozy 3D house
  const house = new THREE.Group();
  house.position.set(-0.6, 0.65, 0.2);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 0.95), mat(0xfff1d6, 0.65));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.92, 0.65, 4), mat(0xd96a32, 0.6, 0, {flatShading: true}));
  roof.position.y = 0.72;
  roof.rotation.y = Math.PI / 4;
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.06), mat(0xffc16a, 0.2, 0.1, {emissive: 0xf39643, emissiveIntensity: 0.45}));
  win.position.set(0, 0.02, 0.48);
  house.add(body, roof, win);
  world.add(house);

  // Stylized pine trees
  const addTree = (x, z, s) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(x, 0.22, z);
    tGroup.scale.setScalar(s);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.45, 8), mat(0x8b5e3c, 0.85));
    trunk.position.y = 0.22;
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.95, 7), mat(0x258f89, 0.7, 0, {flatShading: true}));
    c1.position.y = 0.85;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.75, 7), mat(0x3ba896, 0.7, 0, {flatShading: true}));
    c2.position.y = 1.35;
    tGroup.add(trunk, c1, c2);
    world.add(tGroup);
  };
  addTree(0.95, 0.45, 1.0);
  addTree(1.25, -0.55, 0.78);
  addTree(-1.3, -0.85, 0.85);
  addTree(0.2, -1.1, 0.92);

  // Cloud
  const cloud = new THREE.Group();
  cloud.position.set(0.8, 2.5, -0.6);
  for (const [cx, cy, r] of [[0, 0, 0.34], [0.32, -0.05, 0.26], [-0.3, -0.06, 0.24]]) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 14), mat(0xffffff, 0.9));
    puff.position.set(cx, cy, 0);
    cloud.add(puff);
  }
  scene.add(cloud);

  return (t) => {
    world.rotation.y = t * 0.35;
    world.position.y = Math.sin(t * 1.4) * 0.12;
    cloud.position.x = Math.sin(t * 0.6) * 1.1;
  };
}

/* 3. Objek & Mekanisme 3D (Exploded / Cutaway) */
function buildMechanismScene(scene, camera) {
  addStudioLights(scene, {bg: 0x101c2c, fog: true, warm: 1.9, cool: 1.1});
  camera.position.set(0, 1.9, 6.4);
  camera.lookAt(0, 0, 0);

  const grid = new THREE.GridHelper(16, 16, 0x334155, 0x1e293b);
  grid.position.y = -2.0;
  scene.add(grid);

  const asm = new THREE.Group();
  asm.rotation.x = 0.22;
  scene.add(asm);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.2, 28), mat(0x94a3b8, 0.28, 0.82));
  shaft.rotation.z = Math.PI / 2;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 18), mat(0x38bdf8, 0.3, 0.35, {emissive: 0x0284c7, emissiveIntensity: 0.35}));
  core.rotation.z = Math.PI / 2;
  const ringL = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 16, 36), mat(0xf39643, 0.3, 0.65));
  ringL.rotation.y = Math.PI / 2;
  const ringR = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 16, 36), mat(0xe2e8f0, 0.25, 0.78));
  ringR.rotation.y = Math.PI / 2;
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.36, 1.36, 2.2, 32, 1, true),
    new THREE.MeshStandardMaterial({color: 0xe2e8f0, transparent: true, opacity: 0.22, roughness: 0.18, metalness: 0.2, side: THREE.DoubleSide}),
  );
  shell.rotation.z = Math.PI / 2;
  asm.add(shaft, core, ringL, ringR, shell);

  return (t) => {
    const explode = Math.sin(t * 1.1) * 0.5 + 0.5;
    asm.rotation.y = Math.sin(t * 0.45) * 0.65;
    core.rotation.x = t * 1.8;
    ringL.position.x = -0.95 - explode * 0.95;
    ringR.position.x = 0.95 + explode * 0.95;
    ringL.rotation.z = t * 1.1;
    ringR.rotation.z = -t * 1.1;
    shell.position.y = explode * 0.85;
  };
}

/* 4. Kota Isometrik 3D */
function buildCityScene(scene, camera) {
  addStudioLights(scene, {bg: 0xf4ece0, fog: true});
  camera.position.set(5.5, 4.8, 5.5);
  camera.lookAt(0, 0.7, 0);

  const city = new THREE.Group();
  scene.add(city);

  const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.25, 4.6), mat(0xe3d5c0, 0.85));
  base.position.y = -0.125;
  city.add(base);

  const specs = [
    [-1.2, -1.0, 0.9, 1.5, 0.9, 0x76c6ab],
    [0.0, -1.1, 1.0, 2.4, 1.0, 0x258f89],
    [1.2, -0.9, 0.85, 1.8, 0.85, 0x293d66],
    [-1.1, 0.6, 1.0, 2.1, 0.95, 0xf39643],
    [0.2, 0.5, 1.1, 2.9, 1.1, 0xd96a32],
    [1.3, 0.8, 0.8, 1.3, 0.8, 0xe9b655],
  ];
  const towers = specs.map(([x, z, bw, bh, bd, col], i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat(col, 0.55, 0.1));
    m.position.set(x, bh / 2, z);
    city.add(m);
    return {m, bh, i};
  });

  return (t) => {
    city.rotation.y = t * 0.25;
    for (const item of towers) {
      const s = 0.85 + (Math.sin(t * 1.5 + item.i * 0.7) * 0.5 + 0.5) * 0.22;
      item.m.scale.y = s;
      item.m.position.y = (item.bh * s) / 2;
    }
  };
}

/* 5. Grafik & Data 3D */
function buildChart3DScene(scene, camera) {
  addStudioLights(scene, {bg: 0x13202c, fog: true, warm: 1.7, cool: 0.9});
  camera.position.set(4.2, 3.2, 5.2);
  camera.lookAt(0, 0.9, 0);

  const stage = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.2, 2.6), mat(0x1f3040, 0.75));
  stage.position.y = -0.1;
  scene.add(stage);

  const data = [
    {h: 1.1, col: 0x76c6ab},
    {h: 1.8, col: 0x258f89},
    {h: 2.6, col: 0xf39643},
    {h: 2.1, col: 0xe9b655},
    {h: 3.1, col: 0x38bdf8},
  ];
  const bars = data.map((d, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, d.h, 0.62), mat(d.col, 0.32, 0.22));
    m.position.set((i - 2) * 0.92, d.h / 2, 0);
    scene.add(m);
    return {m, h: d.h, i};
  });

  return (t) => {
    camera.position.x = Math.sin(t * 0.4) * 2.4;
    camera.lookAt(0, 1.1, 0);
    for (const b of bars) {
      const pulse = 0.7 + (Math.sin(t * 1.8 - b.i * 0.5) * 0.5 + 0.5) * 0.4;
      b.m.scale.y = pulse;
      b.m.position.y = (b.h * pulse) / 2;
    }
  };
}

/* 6. Planet & Orbit 3D */
function buildPlanetScene(scene, camera) {
  addStudioLights(scene, {bg: 0x0b1322, fog: false, warm: 2.0, cool: 0.8});
  camera.position.set(0, 1.5, 5.6);
  camera.lookAt(0, 0, 0);

  const planet = new THREE.Mesh(new THREE.SphereGeometry(1.15, 32, 28), mat(0x258f89, 0.55, 0.12));
  scene.add(planet);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.85, 0.14, 14, 64),
    mat(0xe9b655, 0.35, 0.4),
  );
  ring.rotation.x = Math.PI * 0.42;
  ring.rotation.y = 0.25;
  scene.add(ring);

  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 16), mat(0xfff1d6, 0.7));
  scene.add(moon);

  // Subtle stars
  const starPos = [];
  for (let i = 0; i < 120; i++) {
    starPos.push((Math.sin(i * 12.9898) * 18) % 14, (Math.cos(i * 78.233) * 10) % 8, -4 - (i % 6));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({color: 0xffffff, size: 0.08, transparent: true, opacity: 0.75}));
  scene.add(stars);

  return (t) => {
    planet.rotation.y = t * 0.45;
    ring.rotation.z = t * 0.25;
    moon.position.set(Math.cos(t * 1.1) * 2.4, Math.sin(t * 1.1) * 0.55, Math.sin(t * 1.1) * 2.1);
  };
}

export const THREE_3D_EXAMPLES = [
  {title: 'Karakter 3D Stylized', desc: 'Karakter pria & wanita berkerudung 3D dengan gerak bernapas, gestur tangan, dan pencahayaan studio lembut.', build: buildCharactersScene},
  {title: 'Diorama Lingkungan 3D', desc: 'Pulau melayang dengan rumah hangat, pohon berlapis, awan bergerak, dan orbit kamera tenang.', build: buildDioramaScene},
  {title: 'Mekanisme & Cutaway 3D', desc: 'Unit mekanis exploded view dengan poros logam, cincin berputar, dan casing kaca semi-transparan.', build: buildMechanismScene},
  {title: 'Kota Isometrik 3D', desc: 'Blok bangunan 3D berwarna hangat-sejuk dengan animasi pertumbuhan dan sudut pandang isometrik.', build: buildCityScene},
  {title: 'Grafik & Data 3D', desc: 'Visualisasi batang 3D di atas panggung studio dengan pencahayaan kontras dan paralaks kamera.', build: buildChart3DScene},
  {title: 'Planet & Orbit 3D', desc: 'Bola planet bercincin dan satelit mengorbit untuk ilustrasi sains, astronomi, atau skala besar.', build: buildPlanetScene},
];

export function createThreeStyleExamples(container) {
  container.innerHTML = '';
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const items = [];
  let rafId = 0;
  let active = true;
  const start = performance.now();

  for (const def of THREE_3D_EXAMPLES) {
    const card = document.createElement('article');
    card.className = 'gaya-ex-card';
    const wrap = document.createElement('div');
    wrap.className = 'style-preview-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'style-preview-canvas';
    canvas.setAttribute('aria-label', `3d-animasi — ${def.title}`);
    wrap.append(canvas);
    const body = document.createElement('div');
    body.className = 'gaya-ex-body';
    const h3 = document.createElement('h3');
    h3.textContent = def.title;
    const p = document.createElement('p');
    p.textContent = def.desc;
    body.append(h3, p);
    card.append(wrap, body);
    container.append(card);

    try {
      const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'low-power'});
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
      const update = def.build(scene, camera);
      items.push({canvas, renderer, scene, camera, update});
    } catch {
      wrap.innerHTML = '<div class="globe-fallback">WebGL tidak tersedia.</div>';
    }
  }

  function renderAll(now) {
    const t = reduced ? 1.2 : (now - start) / 1000;
    for (const item of items) {
      const rect = item.canvas.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 320));
      const h = Math.max(135, Math.round(rect.height || 180));
      if (item.canvas.width !== Math.round(w * item.renderer.getPixelRatio()) || item.canvas.height !== Math.round(h * item.renderer.getPixelRatio())) {
        item.renderer.setSize(w, h, false);
        item.camera.aspect = w / h;
        item.camera.updateProjectionMatrix();
      }
      item.update(t);
      item.renderer.render(item.scene, item.camera);
    }
  }

  function loop(now) {
    if (!active) return;
    renderAll(now);
    if (!reduced) rafId = requestAnimationFrame(loop);
  }

  renderAll(performance.now());
  if (!reduced) rafId = requestAnimationFrame(loop);

  return {
    setActive(on) {
      active = Boolean(on);
      if (active) {
        if (!rafId && !reduced) rafId = requestAnimationFrame(loop);
        else renderAll(performance.now());
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    dispose() {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      for (const item of items) {
        item.scene.traverse((obj) => {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
          else obj.material?.dispose?.();
        });
        item.renderer.dispose();
      }
      items.length = 0;
    },
  };
}
