'use strict';
/* Lakes, forests, and what every season brings: ducks and blossom, sailing boats and fireflies, leaves and geese, ice and skaters. */
const LOOK = [ // spring, summer, autumn, winter
  { deep: '#86d0db', light: '#a3dfe5', shore: '#e9e3b4', rim: 7, cap: 74, sky: ['#a6d8ee', '#fbeef2'], bits: ['#ffffff', '#f7a8bd', '#ffe27a'], reed: '#6fae62' },
  { deep: '#46bcd6', light: '#6fd2e2', shore: '#fae6ae', rim: 15, cap: 0, sky: ['#5fbdec', '#d9f3f7'], bits: ['#fffaf0', '#ffd84f', '#8fcf6e'], reed: '#4d9a52' },
  { deep: '#6fa9b8', light: '#8cc0c8', shore: '#d9b878', rim: 7, cap: 76, sky: ['#a9cbdc', '#fde6c4'], bits: ['#ee8a45', '#d9604a', '#e5b23c'], reed: '#b98a4a' },
  { deep: '#bfe0ee', light: '#d9eff7', shore: '#ffffff', rim: 11, cap: 44, sky: ['#b9d2e4', '#f3f7fb'], bits: ['#ffffff', '#ffffff', '#cfe0ea'], reed: '#c3b08c' },
];
const SPRING = 0, SUMMER = 1, AUTUMN = 2, WINTER = 3;
let lakes = [], nextLake = 0, nextWood = 0;

/* ---------- laying out the land ---------- */
/* A lake is an ellipse with a wobbly edge: bulge(a) says how far out the shore is in that direction. */
const bulge = (l, a) => 1 + .11 * Math.cos(2 * a + l.a) + .08 * Math.cos(3 * a + l.b);
function shoreDist(l, p) { // about how far p is from the shore, negative in the water
  const dx = p.x - l.x, dy = p.y - l.y, u = dx / l.rx, v = dy / l.ry, r = Math.hypot(u, v);
  return r < .05 ? -l.ry : (1 - bulge(l, Math.atan2(v, u)) / r) * Math.hypot(dx, dy);
}
const lakeDist = p => lakes.reduce((m, l) => Math.abs(p.y - l.y) > l.ry * 1.2 + 150 ? m : Math.min(m, shoreDist(l, p)), 1e9);
function addLake(y) {
  const rx = Math.min(rnd(150, 235), W * .31), ry = rnd(66, 84), x = rnd(.08, .92) * W;
  if (rivers.some(r => r.pts.some(q => Math.abs(q.x - x) < rx * 1.2 + 50 && Math.abs(q.y - y) < ry * 1.2 + 45))) return false;
  if (hills.some(h => Math.abs(h.x - x) < rx * 1.2 + HILL.w && h.y > y - ry * 1.2 - 12 && h.y - HILL.h < y + ry * 1.2)) return false;
  lakes.push({ x, y, rx, ry, a: rnd(TAU), b: rnd(TAU), crew: [], of: -1,
    bits: Array.from({ length: 15 }, () => { const a = rnd(TAU), r = Math.sqrt(rnd(.72)); return { u: Math.cos(a) * r, v: Math.sin(a) * r, t: rnd(TAU), r: rnd(.7, 1.3) }; }),
    reeds: Array.from({ length: 13 }, () => rnd(TAU)), shades: [rnd(3.5, 4.3), rnd(5, 5.9)] });
  return true;
}
/* A forest: a wide patch of trees, thick in the middle */
function addWood(y, plant) {
  const cx = rnd(-.1, 1.1) * W, rx = rnd(130, 230), ry = rnd(60, 100), mostly = pick(['tree', 'tree', 'pine']);
  for (let i = 0; i < 95; i++) {
    const a = rnd(TAU), r = Math.sqrt(Math.random()); plant(Math.random() < .8 ? mostly : mostly === 'tree' ? 'pine' : 'tree', cx + Math.cos(a) * r * rx, y + Math.sin(a) * r * ry);
  }
}

/* ---------- who is on the water ---------- */
function newCrew(l) {
  const one = (kind, i, n, v) => ({ kind, t: i / n * TAU + rnd(.6), way: 1, r: .52, v, face: 1, hop: -9, no: i, born: now });
  if (l.crew.length) l.was = l.crew;
  l.of = season;
  if (season === SPRING) { const t = rnd(TAU); l.crew = [0, 1, 2, 3].map(i => ({ ...one('duck', 0, 1, 11), t: t - i * .2, small: i > 0 })); }
  if (season === SUMMER) l.crew = [0, 1].map(i => ({ ...one('sail', i, 2, 17), paint: pick(ROOFS) }));
  if (season === AUTUMN) l.crew = [{ ...one('row', 0, 1, 12), paint: pick(['#a8644a', '#2f9c95', '#4f8fd0']), top: pick(ROOFS), skin: pick(SKIN), hair: pick(HAIR) }];
  if (season === WINTER) l.crew = Array.from({ length: Math.round(l.rx / 42) }, (_, i, a) => ({ ...one('skate', i, 5, rnd(26, 46)), way: i % 4 === 3 ? -1 : 1, r: rnd(.3, .68), kid: Math.random() < .4, top: pick(ROOFS), legs: pick(['#4a5a78', '#6b4f45', '#5a4a70']), skin: pick(SKIN), hair: pick(HAIR), paint: pick(ROOFS), step: rnd(TAU), gone: 0 }));
  for (const c of l.crew) Object.assign(c, crewSpot(l, c, c.t));
}
const crewSpot = (l, c, t) => { const r = c.r + (c.kind === 'skate' ? .1 * Math.sin(t * 2.3 + c.no) : 0); return { x: l.x + Math.cos(t) * l.rx * r, y: l.y + Math.sin(t) * l.ry * r }; };
function stepNature(dt) {
  for (const l of lakes) {
    if (l.of !== season) newCrew(l);
    if (cam - l.y > EDGE() * 1.1) continue;
    const near = tracks.flatMap(t => t.pts.filter(p => p.wet && Math.abs(p.y - l.y) < l.ry * 1.3 && Math.abs(p.x - l.x) < l.rx * 1.3));
    const off = p => near.reduce((m, q) => Math.min(m, dist(p, q)), 99);
    for (const c of l.crew) {
      const t = c.t + c.way * c.v * dt / ((l.rx + l.ry) / 2 * c.r), to = crewSpot(l, c, t), d = off(to);
      if (d < 30 && d < off(c)) { // a bridge ahead: turn round, the whole family together
        if (c.kind === 'duck') { if (!c.small) l.crew.forEach(o => { o.way *= -1; o.t = 2 * c.t - o.t; }); } else c.way *= -1;
        continue;
      }
      if (Math.abs(to.x - c.x) > .02) c.face = Math.sign(to.x - c.x);
      if (c.step !== undefined) c.step += dt * 4;
      c.t = t; c.x = to.x; c.y = to.y;
    }
  }
}
function tapCrew(p) {
  for (const l of lakes) for (const c of l.crew) {
    const q = proj(c.x, c.y), tall = c.kind === 'sail' ? 20 : 9;
    if (q.d > EDGE() || q.d < 0 || Math.hypot(p.x - q.x, p.y - q.y + tall * q.k) > (tall + 11) * Math.max(q.k, .7)) continue;
    c.hop = now; sparks({ x: q.x, y: q.y - 20 * q.k, k: q.k }, 7);
    if (c.kind === 'duck') sfx.quack(); else if (c.kind === 'skate') sfx.hop(); else { sfx.note(.8); setTimeout(() => sfx.note(.95), 140); }
    return true;
  }
  return false;
}

/* ---------- drawing water ---------- */
function drawWater() { // rivers and lakes, flat on the land
  const L = LOOK[season], ice = season === WINTER;
  const rims = [[L.rim, L.shore], [0, L.deep], [null, L.light]];
  for (const [i, [out, col]] of rims.entries()) {
    ctx.fillStyle = col;
    for (const r of rivers) {
      const half = i === 2 ? RIVER_R * .6 : RIVER_R + (out ? 6 : 0), n = r.pts.length;
      const side = sg => r.pts.map((p, i) => { const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(n - 1, i + 1)], l = dist(a, b) || 1; return edgeProj(p.x - (b.y - a.y) / l * half * sg, p.y + (b.x - a.x) / l * half * sg); });
      ctx.beginPath(); for (const p of [...side(1), ...side(-1).reverse()]) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.fill();
    }
    for (const l of lakes) {
      if (cam - l.y - l.ry * 1.3 > EDGE()) continue;
      ctx.beginPath();
      for (let k = 0; k < 56; k++) { const a = k / 56 * TAU, b = bulge(l, a) * (i === 2 ? .78 : 1), p = edgeProj(l.x + Math.cos(a) * (l.rx * b + (out || 0)), l.y + Math.sin(a) * (l.ry * b + (out || 0))); ctx.lineTo(p.x, p.y); }
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.lineCap = 'round';
  for (const r of rivers) for (let i = 4; i < r.pts.length - 4; i += 9) { // ripples, or scratches in the ice
    const p = r.pts[i], q = proj(p.x, p.y + (i * 7 % 23) - 11); if (q.d > EDGE() || q.d < -20) continue;
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = ice ? .8 : .35 + .25 * Math.sin(now * 1.5 + i); ctx.lineWidth = 1.8 * q.k;
    ctx.beginPath(); ctx.moveTo(q.x - 8 * q.k, q.y); ctx.lineTo(q.x + 8 * q.k, q.y - (ice ? 5 * q.k * q.f : 0)); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const l of lakes) if (cam - l.y - l.ry < EDGE()) drawLake(l, L);
}
function drawLake(l, L) {
  l.bits.forEach((b, i) => {
    const p = proj(l.x + b.u * l.rx, l.y + b.v * l.ry), k = p.k * b.r; if (p.d > EDGE() * .98) return;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(k, k * p.f);
    if (season === WINTER) { // skate marks and drifts of snow
      if (i % 4 === 0) { ctx.fillStyle = '#ffffffc0'; ctx.beginPath(); ctx.ellipse(0, 0, 21, 8, 0, 0, TAU); ctx.ellipse(13, 5, 13, 5, 0, 0, TAU); ctx.fill(); }
      else { ctx.strokeStyle = i % 2 ? '#ffffff' : '#9fcbe0'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 24, b.t, b.t + 1.5); ctx.stroke(); ctx.beginPath(); ctx.arc(4, 3, 24, b.t + .2, b.t + 1.2); ctx.stroke(); }
    } else if (season === SPRING && i % 2) { // water lilies
      ctx.fillStyle = '#6fb878'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 8, b.t, b.t + 5.6); ctx.fill();
      ctx.fillStyle = '#7fc787'; ctx.beginPath(); ctx.arc(12, 4, 5, 0, TAU); ctx.fill();
      if (i % 4 === 1) { ctx.fillStyle = '#fbd0da'; for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.arc(Math.cos(j * TAU / 5) * 2.6, Math.sin(j * TAU / 5) * 2.6 - 1, 2.3, 0, TAU); ctx.fill(); } ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(0, -1, 1.6, 0, TAU); ctx.fill(); }
    } else if (season === AUTUMN && i % 3) { // leaves adrift
      const x = Math.sin(now * .3 + b.t) * 9; for (const [dx, dy, c] of [[0, 0, 0], [9, 5, 1], [-7, 7, 2]]) { ctx.fillStyle = L.bits[(c + i) % 3]; ctx.beginPath(); ctx.ellipse(x + dx, dy, 3.6, 2, b.t + c, 0, TAU); ctx.fill(); }
    } else { // light on the water
      const a = Math.sin(now * (season === SUMMER ? 2.2 : 1) + b.t); if (a > -.3) { ctx.globalAlpha = (a + .3) * (season === SUMMER ? .75 : .45); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(-2, 5); ctx.lineTo(13, 5); ctx.stroke(); }
    }
    ctx.restore();
  });
  l.reeds.forEach((a, i) => {
    const b = bulge(l, a), p = proj(l.x + Math.cos(a) * (l.rx * b + 1), l.y + Math.sin(a) * (l.ry * b + 1)), k = p.k; if (p.d > EDGE() * .98 || (season === SUMMER && i % 2)) return;
    ctx.strokeStyle = L.reed; ctx.lineWidth = 1.8 * k; ctx.beginPath();
    for (const [dx, h] of [[-4, 11], [0, 16], [4, 12]]) { ctx.moveTo(p.x + dx * .5 * k, p.y); ctx.lineTo(p.x + (dx + Math.sin(now + a * 5) * 1.2) * k, p.y - h * k); } ctx.stroke();
    if (i % 2) { ctx.strokeStyle = season === WINTER ? '#ffffff' : '#8a5a3c'; ctx.lineWidth = 3.4 * k; ctx.beginPath(); ctx.moveTo(p.x, p.y - 12 * k); ctx.lineTo(p.x, p.y - 16 * k); ctx.stroke(); }
  });
}
/* Everything that stands up on a lake goes into the list that is drawn from back to front. */
function listNature(list) {
  for (const l of lakes) {
    if (cam - l.y > EDGE() + l.ry) continue;
    for (const c of l.of === season ? l.crew : l.was || []) if (cam - c.y < EDGE()) list.push({ y: c.y, f: () => drawCrew(c) });
    if (season === SUMMER) l.shades.forEach((a, i) => { const b = bulge(l, a), x = l.x + Math.cos(a) * (l.rx * b + 8), y = l.y + Math.sin(a) * (l.ry * b + 8); if (cam - y < EDGE() && !tracks.some(t => t.pts.some(p => Math.abs(p.x - x) < 26 && Math.abs(p.y - y) < 26))) list.push({ y, f: () => drawShade(x, y, ROOFS[(i * 2 + Math.floor(l.a * 3)) % 6]) }); });
  }
}
function drawShade(x, y, col) { // parasol and towel on the beach
  const p = proj(x, y); ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.k, p.k);
  poly(ctx, '#fffaf0', [6, 1], [19, 1], [23, 7], [10, 7]); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(11, 1); ctx.lineTo(15, 7); ctx.moveTo(16, 1); ctx.lineTo(20, 7); ctx.stroke();
  rr(ctx, -1, -22, 2, 24, 1, '#c9905c'); ctx.translate(0, -20); ctx.rotate(-.13);
  for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#fffaf0' : col; ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(-15 + i * 6, -9, -16 + i * 6.4, 1); ctx.lineTo(-16 + (i + 1) * 6.4, 1); ctx.quadraticCurveTo(-15 + (i + 1) * 6, -9, 0, -11); ctx.fill(); }
  ctx.restore();
}
function drawCrew(c) {
  if (c.kind === 'skate') { drawFolk(c); return; }
  const q = proj(c.x, c.y), h = now - c.hop, up = h < .5 ? Math.sin(h / .5 * Math.PI) * 14 : 0, k = q.k * pop((now - c.born) / .4), sway = Math.sin(now * 1.6 + c.no * 2) * .04;
  if (k <= 0) return;
  if (c.kind === 'duck') { drawDuckAt({ ...q, k: k * (c.small ? .5 : .9) }, c.face, up); return; }
  ctx.save(); ctx.translate(q.x, q.y); ctx.scale(k, k);
  ctx.strokeStyle = '#ffffff99'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 2, 24 + Math.sin(now * 2) * 2, 6, 0, 0, TAU); ctx.stroke();
  ctx.translate(0, -up); ctx.scale(c.face, 1); ctx.rotate(sway);
  if (c.kind === 'sail') {
    rr(ctx, -1, -44, 2.2, 42, 1, '#8a5a3c');
    ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.moveTo(-2, -43); ctx.quadraticCurveTo(-7, -20, -20, -9); ctx.lineTo(-2, -9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.paint; ctx.beginPath(); ctx.moveTo(3, -40); ctx.quadraticCurveTo(12, -24, 18, -9); ctx.lineTo(3, -9); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-19, -5); ctx.lineTo(21, -5); ctx.quadraticCurveTo(15, 4, 8, 4); ctx.lineTo(-12, 4); ctx.quadraticCurveTo(-18, 3, -19, -5); ctx.closePath(); ctx.fill(); rr(ctx, -20, -6.500, 42, 2.800, 1.400, '#fffaf0');
  } else { // rowing boat
    const o = Math.sin(now * 2.2);
    rr(ctx, -5, -15, 7, 11, 3, c.top); ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(-1.500, -18.500, 3.900, 0, TAU); ctx.fill(); ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(-1.500, -19.300, 4.100, Math.PI * .95, TAU); ctx.fill();
    poly(ctx, c.paint, [-19, -6], [20, -6], [13, 2], [-13, 2]); rr(ctx, -21, -7.500, 43, 2.800, 1.400, '#e8c98a');
    ctx.strokeStyle = '#c9905c'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(1, -11); ctx.lineTo(5 + o * 9, 4 - Math.max(0, Math.cos(now * 2.2)) * 5); ctx.stroke();
  }
  ctx.restore();
}

/* ---------- in the air ---------- */
function drawSeasonSky(top) {
  if (season === SPRING) { // a rainbow that comes and goes
    const a = clamp(Math.sin(now * .09 + 1) * 1.6, 0, 1) * .42 * (1 - night); if (a <= 0) return;
    ctx.lineWidth = 5; ctx.globalAlpha = a;
    ['#f28a86', '#f7b56b', '#fbe58a', '#9ad79a', '#86c5ee', '#b9a2ee'].forEach((c, i) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(W * .77, top + 40, 128 - i * 5, Math.PI, TAU); ctx.stroke(); });
    ctx.globalAlpha = 1;
  }
  if (season === AUTUMN) { // geese on their way south
    const x = (now * 30) % (W + 500) - 160, y = 58 + Math.sin(now * .4) * 7; ctx.strokeStyle = '#6b5a5a'; ctx.lineWidth = 2; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath();
    for (let i = -3; i <= 3; i++) { const gx = x - Math.abs(i) * 15, gy = y + i * 6, f = Math.sin(now * 7 + i * 1.3) * 3.500; ctx.moveTo(gx - 6, gy - f); ctx.lineTo(gx, gy); ctx.lineTo(gx + 6, gy - f); }
    ctx.stroke();
  }
}
function drawButterflies() {
  if (season !== SPRING || night > .3) return;
  for (const i of items) {
    if (i.kind !== 'flower' || i.v % 2 || i.gone) continue;
    const t = now * .8 + i.v + i.x, p = proj(i.x + Math.sin(t) * 24, i.y + 4), k = p.k; if (p.d > EDGE() * .8 || p.d < 0) continue;
    const flap = .25 + .75 * Math.abs(Math.sin(now * 11 + i.x)), y = p.y - (20 + Math.sin(t * 2.3) * 8) * k;
    ctx.save(); ctx.translate(p.x, y); ctx.scale(k, k); ctx.rotate(Math.cos(t) * .4); ctx.fillStyle = ['#f0a63a', '', '#ffffff', '', '#8b6bb8'][i.v] || '#f0a63a';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 3.600 * flap, -1.500, 3.800 * flap, 4, 0, 0, TAU); ctx.ellipse(s * 2.800 * flap, 3, 2.800 * flap, 2.800, 0, 0, TAU); ctx.fill(); }
    rr(ctx, -.8, -4, 1.600, 8, .8, '#4a3328'); ctx.restore();
  }
}
/* After dark: fireflies in summer, fairy lights on the firs in winter. Called while light is being added up. */
function natureLights() {
  if (season !== SUMMER && season !== WINTER) return;
  for (const i of items) {
    if (i.gone || i.from || (season === SUMMER ? KIND[i.kind].r > 15 || i.v % 3 : i.kind !== 'pine' || i.v % 3)) continue;
    const p = proj(i.x, i.y), k = p.k; if (p.d > EDGE() * .9 || p.x < -20 || p.x > W + 20 || hills.some(h => hides(h, p))) continue;
    if (season === WINTER) for (let j = 0; j < 7; j++) { const u = j / 6, x = Math.sin(j * 2.4) * (3 + 9 * u); glow(p.x + x * k, p.y - (38 - 29 * u) * k, 7 * k, 7 * k, BULBS[(j + i.v) % 6], (.55 + .3 * Math.sin(now * 2 + j * 2 + i.x)) * night); }
    else { const t = now * .7 + i.x; glow(p.x + Math.sin(t) * 26 * k, p.y - (18 + Math.sin(t * 1.7) * 14) * k, 9 * k, 9 * k, '210,255,120', Math.max(0, Math.sin(now * 1.9 + i.x * 3)) * .85 * night); }
  }
}

/* The old season melts into the new one */
let fadeFrom = -1, fadeAt = 0;
const oldLook = document.createElement('canvas');
function drawScene() { // while the season changes, the same moment is painted in both seasons, so everything lines up
  const a = 1 - (now - fadeAt) / 1.4;
  if (a <= 0 && fadeFrom >= 0) { // done: the pictures of the other seasons can go
    fadeFrom = -1; oldLook.width = oldLook.height = 0;
    for (const k of sprites.keys()) if (k[0] !== String(season)) sprites.delete(k);
    for (const l of lakes) l.was = null;
  }
  if (fadeFrom < 0) { drawWorld(); return; }
  const next = season; season = fadeFrom; drawWorld(); season = next;
  if (oldLook.width !== canvas.width || oldLook.height !== canvas.height) { oldLook.width = canvas.width; oldLook.height = canvas.height; }
  oldLook.getContext('2d').drawImage(canvas, 0, 0);
  drawWorld();
  ctx.globalAlpha = a; ctx.drawImage(oldLook, 0, 0, W, H); ctx.globalAlpha = 1;
}
