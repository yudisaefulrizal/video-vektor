const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawBadge() {}

/* ==================== animasi-sederhana ==================== */
function drawAnimasiSederhana(ctx, w, h, t) {
  const drift = Math.sin(t * 0.55) * 14;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#f8e5c4');
  sky.addColorStop(0.65, '#f2cfa1');
  sky.addColorStop(1, '#e8b584');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.arc(w * 0.76 - drift * 0.3, h * 0.28, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3d4';
  ctx.fill();

  ctx.fillStyle = 'rgba(255,250,240,0.75)';
  const drawCloud = (cx, cy, s) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 10 * s, 0, Math.PI * 2);
    ctx.arc(cx + 10 * s, cy - 4 * s, 12 * s, 0, Math.PI * 2);
    ctx.arc(cx + 22 * s, cy, 9 * s, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(((t * 14) % (w + 70)) - 35, h * 0.2, 1.0);
  drawCloud(((t * 9 + 150) % (w + 70)) - 35, h * 0.34, 0.75);

  ctx.fillStyle = '#92b494';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.68);
  ctx.quadraticCurveTo(w * 0.28 + drift, h * 0.5, w * 0.62, h * 0.66);
  ctx.quadraticCurveTo(w * 0.85, h * 0.56, w, h * 0.64);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();

  ctx.fillStyle = '#6c9170';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.78);
  ctx.quadraticCurveTo(w * 0.45 - drift * 0.8, h * 0.66, w, h * 0.8);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();

  const hx = w * 0.22 - drift * 0.4, hy = h * 0.56;
  ctx.fillStyle = '#f5e6d0';
  ctx.fillRect(hx, hy + 14, 38, 28);
  ctx.fillStyle = '#c86446';
  ctx.beginPath();
  ctx.moveTo(hx - 6, hy + 16); ctx.lineTo(hx + 19, hy - 2); ctx.lineTo(hx + 44, hy + 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7d27a';
  ctx.fillRect(hx + 12, hy + 23, 12, 10);

  const cx = w * 0.63 + drift * 0.2, cy = h * 0.78;
  ctx.strokeStyle = '#d9783e';
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 12, cy);
  ctx.quadraticCurveTo(cx + 26, cy - 10 + Math.sin(t * 3.6) * 8, cx + 22, cy - 22);
  ctx.stroke();
  ctx.fillStyle = '#e5894f';
  ctx.beginPath(); ctx.ellipse(cx, cy - 6, 15, 13, 0, 0, Math.PI * 2); ctx.fill();
  const bob = Math.sin(t * 2.2) * 1.5;
  ctx.beginPath(); ctx.arc(cx, cy - 22 + bob, 11, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy - 28 + bob); ctx.lineTo(cx - 12, cy - 39 + bob); ctx.lineTo(cx - 2, cy - 31 + bob);
  ctx.moveTo(cx + 9, cy - 28 + bob); ctx.lineTo(cx + 12, cy - 39 + bob); ctx.lineTo(cx + 2, cy - 31 + bob);
  ctx.fill();
  const blink = Math.sin(t * 1.3) > 0.96;
  ctx.fillStyle = '#241e18';
  if (blink) {
    ctx.fillRect(cx - 5, cy - 23 + bob, 3, 1.5);
    ctx.fillRect(cx + 2, cy - 23 + bob, 3, 1.5);
  } else {
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 23 + bob, 1.8, 0, Math.PI * 2);
    ctx.arc(cx + 4, cy - 23 + bob, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  drawBadge(ctx, 'VEKTOR HANGAT 2D', 10, 10, 'rgba(36,30,24,0.72)', '#fff5e6');
}

function drawAnimasiMejaHangat(ctx, w, h, t) {
  ctx.fillStyle = '#f5ead6';
  ctx.fillRect(0, 0, w, h);
  // Warm lamp light cone
  const lampX = w * 0.34, lampY = h * 0.22;
  const cone = ctx.createRadialGradient(lampX, lampY + 35, 8, lampX, lampY + 80, h * 0.72);
  cone.addColorStop(0, 'rgba(251,191,36,0.34)');
  cone.addColorStop(1, 'rgba(251,191,36,0)');
  ctx.fillStyle = cone;
  ctx.fillRect(0, 0, w, h);

  // Desk
  ctx.fillStyle = '#c28e62';
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
  ctx.fillStyle = '#a97449';
  ctx.fillRect(0, h * 0.72, w, 5);

  // Lamp
  ctx.strokeStyle = '#3b4a42'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(w * 0.2, h * 0.72); ctx.lineTo(w * 0.24, h * 0.36); ctx.lineTo(lampX, lampY); ctx.stroke();
  ctx.fillStyle = '#007f6b';
  ctx.beginPath(); ctx.arc(lampX, lampY + 4, 16, Math.PI, 0); ctx.fill();

  // Warm mug + animated steam
  const mx = w * 0.62, my = h * 0.56;
  ctx.fillStyle = '#d96b38';
  roundRect(ctx, mx, my, 34, 34, 7);
  ctx.fill();
  ctx.strokeStyle = '#d96b38'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(mx + 34, my + 16, 8, -Math.PI / 2, Math.PI / 2); ctx.stroke();

  ctx.strokeStyle = 'rgba(120,90,60,0.4)'; ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.6 + i * 0.33) % 1;
    const sx = mx + 8 + i * 9 + Math.sin(t * 3 + i) * 3;
    const sy = my - 4 - p * 36;
    ctx.globalAlpha = 1 - p;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + 4, sy - 6, sx - 2, sy - 12); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Wall clock ticking
  const clX = w * 0.76, clY = h * 0.28;
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = '#6c9170'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(clX, clY, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const ang = t * 1.4;
  ctx.strokeStyle = '#241e18'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(clX, clY); ctx.lineTo(clX + Math.sin(ang) * 14, clY - Math.cos(ang) * 14); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(clX, clY); ctx.lineTo(clX + Math.sin(ang * 0.2) * 9, clY - Math.cos(ang * 0.2) * 9); ctx.stroke();

  drawBadge(ctx, 'SEBAB-AKIBAT', 10, 10, 'rgba(36,30,24,0.72)', '#fff5e6');
}

function drawAnimasiTransisiJudul(ctx, w, h, t) {
  const p = (t * 0.35) % 1;
  const wipe = ease(clamp(p < 0.5 ? p * 2 : (1 - p) * 2, 0, 1));
  ctx.fillStyle = '#f6e7cf';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#007f6b';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, wipe * Math.hypot(w, h) * 0.58, 0, Math.PI * 2);
  ctx.fill();

  const onDark = wipe > 0.45;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = onDark ? '#fffaf0' : '#241e18';
  ctx.font = '900 18px Lato, Arial, sans-serif';
  ctx.fillText('Judul Babak Baru', w / 2, h / 2 - 6 + (1 - wipe) * 6);
  ctx.font = '700 10px Lato, Arial, sans-serif';
  ctx.fillStyle = onDark ? '#c6efe5' : '#746759';
  ctx.fillText('Transisi lingkaran lembut', w / 2, h / 2 + 16);
  ctx.textAlign = 'left';

  drawBadge(ctx, 'TRANSISI & JUDUL', 10, 10, 'rgba(36,30,24,0.68)', '#fff5e6');
}

/* ==================== hibrid-realistis ==================== */
function drawHibridRealistis(ctx, w, h, t) {
  const phase = (t * 0.4) % 1;
  const split = w * (0.5 + Math.sin(t * 0.8) * 0.05);

  ctx.fillStyle = '#0c1824';
  ctx.fillRect(0, 0, split, h);
  ctx.strokeStyle = 'rgba(56,189,248,0.16)';
  ctx.lineWidth = 1;
  const gx = (t * 16) % 24;
  for (let x = -24 + gx; x < split; x += 24) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = 0; y < h; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(split, y); ctx.stroke();
  }
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(18, h * 0.72);
  ctx.quadraticCurveTo(split * 0.45, h * 0.28, split - 18, h * 0.42);
  ctx.stroke();
  const px = (1 - phase) ** 2 * 18 + 2 * (1 - phase) * phase * (split * 0.45) + phase ** 2 * (split - 18);
  const py = (1 - phase) ** 2 * (h * 0.72) + 2 * (1 - phase) * phase * (h * 0.28) + phase ** 2 * (h * 0.42);
  ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fillStyle = '#fbbf24'; ctx.fill();
  ctx.fillStyle = 'rgba(251,191,36,0.25)';
  ctx.beginPath(); ctx.arc(px, py, 10 + Math.sin(t * 6) * 3, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = '#f5ecd9';
  ctx.fillRect(split, 0, w - split, h);
  const rw = w - split;
  const barP = ease(clamp(Math.sin(t * 1.4) * 0.5 + 0.5, 0, 1));
  [0.38, 0.72, 0.56].forEach((b, i) => {
    const bw = Math.min(20, (rw - 44) / 3);
    const bx = split + 18 + i * (bw + 8);
    const bh = h * 0.44 * b * (0.4 + 0.6 * barP);
    ctx.fillStyle = i === 1 ? '#007f6b' : i === 2 ? '#d96b38' : '#7ea89a';
    roundRect(ctx, bx, h * 0.76 - bh, bw, bh, 4);
    ctx.fill();
  });

  ctx.fillStyle = '#2fc2a6';
  ctx.fillRect(split - 1.5, 0, 3, h);

  const pop = ease(clamp((Math.sin(t * 1.1) + 0.6) / 1.2, 0, 1));
  ctx.save();
  ctx.globalAlpha = 0.25 + 0.75 * pop;
  roundRect(ctx, 12, h - 42, Math.min(180, w * 0.55), 28, 7);
  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 9px Lato, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('FOOTAGE + VEKTOR · NO BGM', 22, h - 28);
  ctx.restore();

  drawBadge(ctx, 'HIBRID', 10, 10, '#2fc2a6', '#06231d');
}

function drawHibridKartuFakta(ctx, w, h, t) {
  const zoom = 1 + (Math.sin(t * 0.55) * 0.5 + 0.5) * 0.08;
  ctx.save();
  ctx.translate(w / 2, h / 2); ctx.scale(zoom, zoom); ctx.translate(-w / 2, -h / 2);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#122230'); bg.addColorStop(1, '#1d3c46');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath(); ctx.arc(i * 48, h * 0.75 + Math.sin(i) * 14, 34, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Clean translucent fact card (no accent lines!)
  const pop = ease(clamp(Math.sin(t * 1.1) * 0.5 + 0.65, 0, 1));
  const cw = Math.min(220, w - 40), ch = 78;
  const cx = (w - cw) / 2, cy = (h - ch) / 2 + (1 - pop) * 10;
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.65 * pop;
  roundRect(ctx, cx, cy, cw, ch, 12);
  ctx.fillStyle = 'rgba(15,23,42,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 8px Lato, Arial, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('FAKTA TERKINI', cx + 16, cy + 16);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 18px Lato, Arial, sans-serif';
  const num = Math.round(40 + pop * 32);
  ctx.fillText(`${num}% Lebih Hemat`, cx + 16, cy + 32);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 9px Lato, Arial, sans-serif';
  ctx.fillText('Tanpa garis aksen di samping teks', cx + 16, cy + 56);
  ctx.restore();

  drawBadge(ctx, 'KARTU FAKTA', 10, 10, 'rgba(255,255,255,0.9)', '#0f172a');
}

function drawHibridLowerThird(ctx, w, h, t) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#102030'); bg.addColorStop(0.6, '#1f3644'); bg.addColorStop(1, '#0b141c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#091119';
  for (let i = 0; i < 14; i++) {
    const bw = w / 12;
    const bh = 22 + ((i * 29) % 44);
    ctx.fillRect(i * (bw - 2), h * 0.72 - bh, bw, bh + 60);
  }

  // Clean white text with soft drop shadow only (no accent bar!)
  const enter = ease(clamp(Math.sin(t * 0.9) * 0.7 + 0.65, 0, 1));
  ctx.save();
  ctx.globalAlpha = 0.2 + 0.8 * enter;
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 16px Lato, Arial, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Jakarta, Indonesia', 18 + (1 - enter) * -10, h - 30);
  ctx.font = '400 10px Lato, Arial, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('Teks bersih dengan bayangan halus', 18 + (1 - enter) * -10, h - 16);
  ctx.restore();

  // SFX pulse ring
  const pulse = (t * 0.8) % 1;
  ctx.strokeStyle = `rgba(251,191,36,${1 - pulse})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(w - 30, h - 28, 5 + pulse * 14, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath(); ctx.arc(w - 30, h - 28, 3.5, 0, Math.PI * 2); ctx.fill();

  drawBadge(ctx, 'TEKS BERSIH · SFX', 10, 10, '#fbbf24', '#08121c');
}

function drawHibridTimeline(ctx, w, h, t) {
  ctx.fillStyle = '#0f1c28'; ctx.fillRect(0, 0, w, h);
  const p = (t * 0.35) % 1;
  const y = h * 0.56;
  ctx.strokeStyle = 'rgba(148,163,184,0.3)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(w - 24, y); ctx.stroke();
  const activeW = (w - 48) * p;
  ctx.strokeStyle = '#2fc2a6'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(24 + activeW, y); ctx.stroke();

  const pts = [{x: 0.15, yr: '1998'}, {x: 0.5, yr: '2012'}, {x: 0.85, yr: '2026'}];
  pts.forEach((pt) => {
    const px = 24 + (w - 48) * pt.x;
    const hit = p >= pt.x - 0.04;
    ctx.beginPath(); ctx.arc(px, y, hit ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = hit ? '#2fc2a6' : '#334155'; ctx.fill();
    ctx.fillStyle = hit ? '#f8fafc' : '#94a3b8';
    ctx.font = '900 11px Lato, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(pt.yr, px, y - 14);
  });
  ctx.textAlign = 'left';
  drawBadge(ctx, 'TIMELINE DOKUMENTER', 10, 10, 'rgba(47,194,166,0.9)', '#06231d');
}

function drawHibridPerbandingan(ctx, w, h, t) {
  ctx.fillStyle = '#f5ecd9'; ctx.fillRect(0, 0, w, h);
  const p = ease(clamp(Math.sin(t * 1.1) * 0.5 + 0.65, 0, 1));
  const cy = h * 0.56;
  // Left small circle
  ctx.beginPath(); ctx.arc(w * 0.3, cy, 18 + p * 4, 0, Math.PI * 2);
  ctx.fillStyle = '#7ea89a'; ctx.fill();
  // Right larger circle
  ctx.beginPath(); ctx.arc(w * 0.66, cy, 24 + p * 26, 0, Math.PI * 2);
  ctx.fillStyle = '#d96b38'; ctx.fill();

  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillStyle = '#241e18'; ctx.font = '900 12px Lato, Arial, sans-serif';
  ctx.fillText('1×', w * 0.3, cy + 32);
  ctx.fillText(`${(1 + p * 4).toFixed(1)}×`, w * 0.66, cy + 56);
  ctx.textAlign = 'left';
  drawBadge(ctx, 'SKALA PERBANDINGAN', 10, 10, 'rgba(36,30,24,0.72)', '#fff5e6');
}

function drawHibridKutipan(ctx, w, h, t) {
  ctx.fillStyle = '#111d29'; ctx.fillRect(0, 0, w, h);
  const pop = ease(clamp(Math.sin(t * 1.0) * 0.6 + 0.65, 0, 1));
  const cw = Math.min(240, w - 40), ch = 84;
  const cx = (w - cw) / 2, cy = (h - ch) / 2 + (1 - pop) * 8;
  ctx.save(); ctx.globalAlpha = 0.25 + 0.75 * pop;
  roundRect(ctx, cx, cy, cw, ch, 12);
  ctx.fillStyle = '#1e2f3f'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#f8fafc'; ctx.font = '900 12px Lato, Arial, sans-serif'; ctx.textBaseline = 'top';
  ctx.fillText('“Sumber resmi terverifikasi”', cx + 16, cy + 18);
  ctx.fillStyle = '#94a3b8'; ctx.font = '400 9px Lato, Arial, sans-serif';
  ctx.fillText('Kartu kutipan/postingan bersih', cx + 16, cy + 40);
  ctx.fillText('@akunresmi · Baru saja', cx + 16, cy + 56);
  ctx.restore();
  drawBadge(ctx, 'KUTIPAN / POSTINGAN', 10, 10, '#38bdf8', '#08121c');
}

/* ==================== lowpoly-3d-terang ==================== */
function drawLowPoly3D(ctx, w, h, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#8dd4f7'); sky.addColorStop(0.65, '#cdeeff'); sky.addColorStop(1, '#eef9ff');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#b9dcef';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72); ctx.lineTo(w * 0.22, h * 0.42); ctx.lineTo(w * 0.46, h * 0.72);
  ctx.lineTo(w * 0.7, h * 0.36); ctx.lineTo(w, h * 0.72); ctx.lineTo(w, h); ctx.lineTo(0, h);
  ctx.fill();

  const cx = w * 0.5, cy = h * 0.52 + Math.sin(t * 2) * 5;
  const rx = 56, ry = 22, topY = -44, botY = 38;
  const verts = [];
  for (let i = 0; i < 6; i++) {
    const a = t * 0.85 + (i * Math.PI * 2) / 6;
    verts.push({x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, z: Math.sin(a)});
  }
  ctx.fillStyle = 'rgba(15,60,90,0.12)';
  ctx.beginPath(); ctx.ellipse(cx, h * 0.85, 48, 10, 0, 0, Math.PI * 2); ctx.fill();

  const faces = [];
  for (let i = 0; i < 6; i++) {
    const a = verts[i], b = verts[(i + 1) % 6];
    const zMid = (a.z + b.z) / 2;
    const shade = Math.round(zMid * 28);
    faces.push({z: zMid, pts: [[cx, cy + topY], [a.x, a.y], [b.x, b.y]], color: `rgb(${clamp(56 + shade, 20, 140)}, ${clamp(184 + shade, 120, 235)}, ${clamp(146 + shade, 90, 210)})`});
    faces.push({z: zMid - 0.01, pts: [[cx, cy + botY], [a.x, a.y], [b.x, b.y]], color: `rgb(${clamp(165 + shade, 110, 220)}, ${clamp(132 + shade, 85, 190)}, ${clamp(98 + shade, 60, 150)})`});
  }
  faces.sort((f1, f2) => f1.z - f2.z);
  for (const f of faces) {
    ctx.fillStyle = f.color; ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(f.pts[0][0], f.pts[0][1]); ctx.lineTo(f.pts[1][0], f.pts[1][1]); ctx.lineTo(f.pts[2][0], f.pts[2][1]);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  drawBadge(ctx, 'PULAU KRISTAL 3D', 10, 10, 'rgba(15,23,42,0.72)', '#eef9ff');
}

function drawLowPolyHutan(ctx, w, h, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#78c9f5'); sky.addColorStop(1, '#e8f7ff');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

  // Distant foggy range
  ctx.fillStyle = '#c2e1f2';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72); ctx.lineTo(w * 0.3, h * 0.38); ctx.lineTo(w * 0.58, h * 0.72);
  ctx.lineTo(w * 0.82, h * 0.44); ctx.lineTo(w, h * 0.72); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();

  // Faceted ground
  ctx.fillStyle = '#80c678';
  ctx.beginPath(); ctx.moveTo(0, h * 0.7); ctx.lineTo(w * 0.5, h * 0.62); ctx.lineTo(w, h * 0.74); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
  ctx.fillStyle = '#63ad60';
  ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.lineTo(w * 0.5, h * 0.62); ctx.lineTo(w, h * 0.82); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();

  const drawTree = (tx, ty, s, phase) => {
    const sway = Math.sin(t * 1.8 + phase) * 3 * s;
    ctx.fillStyle = '#8b5e3c';
    ctx.fillRect(tx - 3 * s, ty - 14 * s, 6 * s, 16 * s);
    // Light facet
    ctx.fillStyle = '#2d8a68';
    ctx.beginPath(); ctx.moveTo(tx + sway, ty - 52 * s); ctx.lineTo(tx, ty - 12 * s); ctx.lineTo(tx - 18 * s, ty - 12 * s); ctx.closePath(); ctx.fill();
    // Dark facet
    ctx.fillStyle = '#1f6e52';
    ctx.beginPath(); ctx.moveTo(tx + sway, ty - 52 * s); ctx.lineTo(tx + 18 * s, ty - 12 * s); ctx.lineTo(tx, ty - 12 * s); ctx.closePath(); ctx.fill();
  };
  drawTree(w * 0.24, h * 0.77, 1.0, 0);
  drawTree(w * 0.42, h * 0.74, 1.25, 1.2);
  drawTree(w * 0.68, h * 0.78, 0.95, 2.4);
  drawTree(w * 0.8, h * 0.82, 0.78, 3.1);

  drawBadge(ctx, 'HUTAN BERKABUT', 10, 10, 'rgba(15,23,42,0.72)', '#eef9ff');
}

function drawLowPolyBlok(ctx, w, h, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#9bd8f9'); sky.addColorStop(1, '#f0faff');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

  const drawIsoBox = (bx, by, bw, bh, cTop, cLeft, cRight) => {
    ctx.fillStyle = cTop;
    ctx.beginPath();
    ctx.moveTo(bx, by - bh);
    ctx.lineTo(bx + bw, by - bh - bw * 0.48);
    ctx.lineTo(bx, by - bh - bw * 0.96);
    ctx.lineTo(bx - bw, by - bh - bw * 0.48);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = cLeft;
    ctx.beginPath();
    ctx.moveTo(bx - bw, by - bh - bw * 0.48);
    ctx.lineTo(bx, by - bh); ctx.lineTo(bx, by); ctx.lineTo(bx - bw, by - bw * 0.48);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = cRight;
    ctx.beginPath();
    ctx.moveTo(bx + bw, by - bh - bw * 0.48);
    ctx.lineTo(bx, by - bh); ctx.lineTo(bx, by); ctx.lineTo(bx + bw, by - bw * 0.48);
    ctx.closePath(); ctx.fill();
  };

  const b1 = 36 + Math.sin(t * 2) * 10;
  const b2 = 62 + Math.sin(t * 2 + 1.5) * 12;
  const b3 = 48 + Math.sin(t * 2 + 3.0) * 10;
  drawIsoBox(w * 0.34, h * 0.78, 22, b1, '#ffd485', '#f59e0b', '#d97706');
  drawIsoBox(w * 0.5, h * 0.72, 24, b2, '#7ce0cb', '#2fc2a6', '#0d9488');
  drawIsoBox(w * 0.66, h * 0.78, 22, b3, '#93c5fd', '#3b82f6', '#2563eb');

  drawBadge(ctx, 'BLOK ISOMETRIK', 10, 10, 'rgba(15,23,42,0.72)', '#eef9ff');
}

/* ==================== stickman-cerita-hangat ==================== */
function drawStickmanBase(ctx, sx, headY, t, {wave = false, stride = 0} = {}) {
  ctx.strokeStyle = '#2e241d'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx, headY + 18); ctx.lineTo(sx, headY + 52); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx, headY + 52); ctx.lineTo(sx - 10 + stride, headY + 78);
  ctx.moveTo(sx, headY + 52); ctx.lineTo(sx + 10 - stride, headY + 78);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx, headY + 26); ctx.lineTo(sx - 16, headY + 42);
  ctx.moveTo(sx, headY + 26);
  ctx.lineTo(sx + 16, wave ? headY + 16 + Math.sin(t * 5.2) * 8 : headY + 42);
  ctx.stroke();
  ctx.fillStyle = '#fffdf9'; ctx.strokeStyle = '#2e241d'; ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.arc(sx, headY, 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const blink = Math.sin(t * 1.6) > 0.96;
  ctx.fillStyle = '#2e241d';
  if (blink) {
    ctx.fillRect(sx - 7, headY - 2, 4, 1.5); ctx.fillRect(sx + 3, headY - 2, 4, 1.5);
  } else {
    ctx.beginPath(); ctx.arc(sx - 5, headY - 2, 2, 0, Math.PI * 2); ctx.arc(sx + 5, headY - 2, 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#2e241d'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(sx, headY + 3, 5, 0.2, Math.PI - 0.2); ctx.stroke();
}

function drawStickmanHangat(ctx, w, h, t) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#f7e4d0'); bg.addColorStop(0.7, '#eed1b6'); bg.addColorStop(1, '#dcba9c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,250,235,0.55)';
  roundRect(ctx, w * 0.12, h * 0.16, 62, 72, 10); ctx.fill();
  ctx.strokeStyle = '#c9a385'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(w * 0.12 + 31, h * 0.16); ctx.lineTo(w * 0.12 + 31, h * 0.16 + 72); ctx.moveTo(w * 0.12, h * 0.16 + 36); ctx.lineTo(w * 0.12 + 62, h * 0.16 + 36); ctx.stroke();

  ctx.fillStyle = '#c99f7d'; ctx.fillRect(0, h * 0.78, w, h * 0.22);
  const sx = w * 0.56, bounce = Math.abs(Math.sin(t * 2.8)) * 4;
  const headY = h * 0.42 - bounce;
  drawStickmanBase(ctx, sx, headY, t, {wave: true, stride: Math.sin(t * 2.8) * 6});

  const pop = ease(clamp(Math.sin(t * 1.4) * 0.6 + 0.6, 0, 1));
  ctx.save(); ctx.globalAlpha = pop;
  roundRect(ctx, sx + 22, headY - 34, 48, 22, 8);
  ctx.fillStyle = '#fffdf9'; ctx.fill(); ctx.strokeStyle = '#c9a385'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#d96b38';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(sx + 36 + i * 10, headY - 23 + Math.sin(t * 5 + i) * 1.5, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  drawBadge(ctx, 'SAPAAN DI KAFE', 10, 10, 'rgba(46,36,29,0.72)', '#fff8ee');
}

function drawStickmanIde(ctx, w, h, t) {
  ctx.fillStyle = '#f3e5d8'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d4b299'; ctx.fillRect(0, h * 0.8, w, h * 0.2);

  const sx = w * 0.25 + ((t * 28) % (w * 0.5));
  const bounce = Math.abs(Math.sin(t * 5)) * 5;
  const headY = h * 0.44 - bounce;
  drawStickmanBase(ctx, sx, headY, t, {stride: Math.sin(t * 5) * 9});

  // Glowing lightbulb idea above head
  const glow = 0.55 + Math.sin(t * 4) * 0.3;
  ctx.save();
  ctx.fillStyle = `rgba(251,191,36,${glow * 0.45})`;
  ctx.beginPath(); ctx.arc(sx, headY - 34, 18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath(); ctx.arc(sx, headY - 34, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b5344';
  ctx.fillRect(sx - 4, headY - 25, 8, 5);
  ctx.restore();

  drawBadge(ctx, 'JALAN & IDE', 10, 10, 'rgba(46,36,29,0.72)', '#fff8ee');
}

function drawStickmanDialog(ctx, w, h, t) {
  ctx.fillStyle = '#f7e9dc'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#cfa98b'; ctx.fillRect(0, h * 0.8, w, h * 0.2);

  const leftTalk = Math.sin(t * 1.4) >= 0;
  const lY = h * 0.44 - (leftTalk ? Math.abs(Math.sin(t * 4)) * 3 : 0);
  const rY = h * 0.44 - (!leftTalk ? Math.abs(Math.sin(t * 4)) * 3 : 0);
  drawStickmanBase(ctx, w * 0.32, lY, t, {wave: leftTalk});
  drawStickmanBase(ctx, w * 0.68, rY, t + 1.2, {wave: !leftTalk});

  const bx = leftTalk ? w * 0.34 : w * 0.5;
  roundRect(ctx, bx, h * 0.16, 56, 24, 9);
  ctx.fillStyle = '#fffdf9'; ctx.fill(); ctx.strokeStyle = '#c9a385'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = leftTalk ? '#007f6b' : '#d96b38';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(bx + 17 + i * 11, h * 0.16 + 12, 2.3, 0, Math.PI * 2); ctx.fill();
  }
  drawBadge(ctx, 'DIALOG DUA KARAKTER', 10, 10, 'rgba(46,36,29,0.72)', '#fff8ee');
}

function drawGeneric(ctx, w, h, t, styleId) {
  ctx.fillStyle = '#121d1a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(47,194,166,0.22)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const r = 18 + ((t * 20 + i * 28) % 90);
    ctx.beginPath(); ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#e6ece8';
  ctx.font = '900 13px Lato, Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(styleId, w / 2, h / 2);
  ctx.textAlign = 'left';
}

export const STYLE_EXAMPLES = {
  'animasi-sederhana': [
    {id: 'scene-1', title: 'Pemandangan & Karakter', desc: 'Awan bergerak, bukit paralaks, rumah, dan karakter kucing ekspresif.', draw: drawAnimasiSederhana},
    {id: 'scene-2', title: 'Adegan Sebab-Akibat', desc: 'Pencahayaan lampu hangat, uap cangkir, dan jam dinding berdetak.', draw: drawAnimasiMejaHangat},
    {id: 'scene-3', title: 'Transisi & Judul', desc: 'Transisi lingkaran lembut antarbabak dengan tipografi bersih.', draw: drawAnimasiTransisiJudul},
  ],
  'hibrid-realistis': [
    {id: 'scene-1', title: 'Split Footage + Vektor', desc: 'Gabungan layar peta/footage gelap dan grafik vektor hangat tanpa BGM.', draw: drawHibridRealistis},
    {id: 'scene-2', title: 'Kartu Fakta Modern', desc: 'Panel fakta semi-transparan di atas latar dokumenter tanpa garis aksen.', draw: drawHibridKartuFakta},
    {id: 'scene-3', title: 'Lower-Third Bersih & SFX', desc: 'Teks putih tajam dengan bayangan halus dan indikator pulsa SFX.', draw: drawHibridLowerThird},
    {id: 'scene-4', title: 'Timeline Dokumenter', desc: 'Garis waktu kronologis progresif di atas latar dokumenter gelap.', draw: drawHibridTimeline},
    {id: 'scene-5', title: 'Skala Perbandingan', desc: 'Perbandingan proporsi lingkaran hangat yang bergerak halus.', draw: drawHibridPerbandingan},
    {id: 'scene-6', title: 'Kartu Kutipan / Postingan', desc: 'Tampilan kutipan berita atau unggahan resmi bersih tanpa garis aksen.', draw: drawHibridKutipan},
  ],
  '3d-animasi': [
    {id: 'scene-1', title: 'Pulau Kristal 3D', desc: 'Bidang bersegi flat-shading berputar dengan pencahayaan cerah.', draw: drawLowPoly3D},
    {id: 'scene-2', title: 'Hutan & Bukit Berkabut', desc: 'Pohon 3D bergoyang lembut dengan kedalaman kabut.', draw: drawLowPolyHutan},
    {id: 'scene-3', title: 'Blok Isometrik', desc: 'Komposisi geometris cerah dengan kontras sisi terang dan gelap.', draw: drawLowPolyBlok},
  ],
  'stickman-cerita-hangat': [
    {id: 'scene-1', title: 'Sapaan di Kafe', desc: 'Stickman kepala bulat putih melambai di latar kafe pastel hangat.', draw: drawStickmanHangat},
    {id: 'scene-2', title: 'Jalan Santai & Ide', desc: 'Gerak jalan memantul lembut dengan bola lampu ide muncul.', draw: drawStickmanIde},
    {id: 'scene-3', title: 'Dialog Dua Karakter', desc: 'Dua stickman berinteraksi dengan gelembung bicara bergantian.', draw: drawStickmanDialog},
  ],
};

const RENDERERS = {
  'animasi-sederhana': drawAnimasiSederhana,
  'hibrid-realistis': drawHibridRealistis,
  'hibrid-timeline': drawHibridTimeline,
  'hibrid-perbandingan': drawHibridPerbandingan,
  'hibrid-kutipan': drawHibridKutipan,
  '3d-animasi': drawLowPoly3D,
  'stickman-cerita-hangat': drawStickmanHangat,
};

function startCanvasLoop(entries) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let rafId = 0;
  let active = true;
  const start = performance.now();

  function renderAll(now) {
    const t = reduced ? 1.4 : (now - start) / 1000;
    for (const item of entries) {
      const rect = item.canvas.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 320));
      const h = Math.max(135, Math.round(rect.height || 180));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (item.canvas.width !== Math.round(w * dpr) || item.canvas.height !== Math.round(h * dpr)) {
        item.canvas.width = Math.round(w * dpr);
        item.canvas.height = Math.round(h * dpr);
      }
      item.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      item.draw(item.ctx, w, h, t);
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
    },
  };
}

export function createStylePreviews(container) {
  const entries = [];
  for (const canvas of container.querySelectorAll('canvas[data-style-preview]')) {
    const id = canvas.dataset.stylePreview;
    const draw = RENDERERS[id] ?? ((ctx, w, h, t) => drawGeneric(ctx, w, h, t, id));
    const ctx = canvas.getContext('2d');
    if (ctx) entries.push({canvas, ctx, draw});
  }
  return startCanvasLoop(entries);
}

export function createStyleExamples(container, styleId) {
  const defs = STYLE_EXAMPLES[styleId] ?? [{id: 'default', title: styleId, desc: 'Pratinjau dasar gaya ini.', draw: (ctx, w, h, t) => drawGeneric(ctx, w, h, t, styleId)}];
  container.innerHTML = '';
  const entries = [];
  for (const ex of defs) {
    const card = document.createElement('article');
    card.className = 'gaya-ex-card';
    const wrap = document.createElement('div');
    wrap.className = 'style-preview-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'style-preview-canvas';
    canvas.setAttribute('aria-label', `${styleId} — ${ex.title}`);
    wrap.append(canvas);
    const body = document.createElement('div');
    body.className = 'gaya-ex-body';
    const title = document.createElement('h3');
    title.textContent = ex.title;
    const desc = document.createElement('p');
    desc.textContent = ex.desc;
    body.append(title, desc);
    card.append(wrap, body);
    container.append(card);
    const ctx = canvas.getContext('2d');
    if (ctx) entries.push({canvas, ctx, draw: ex.draw});
  }
  return startCanvasLoop(entries);
}
