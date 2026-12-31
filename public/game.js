'use strict';
/*
 * trainwall: drag anywhere to lay railway track. A town pops up beside it and
 * a train starts running once you let go. Any number of fingers at once.
 *
 * World units: the screen always covers 1,000,000 square units, whatever its
 * shape, so the town holds about as much on a phone as on a projector.
 */
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const TAU = Math.PI * 2;
const STEP = 8;             // distance between track points
const CAR = 38;             // length of one train car including the gap
const MIN_TRACK = 90;       // anything shorter counts as a tap
const MAX_TRACK_TOTAL = 7000;
const MAX_TRACKS = 9;
const MAX_ITEMS = 170;
const FEST_LENGTH = 3600;   // track to lay before the night festival
const FEST_TIME = 17;

const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pop = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; // overshoots, then settles
function mix(a, b, k) {
  const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

/* ---------- look ---------- */
const SEASONS = [
  { grass: '#d3ebb4', dots: '#bfdf9b', leaf: ['#f7a8bd', '#8ccb7a', '#fbc4cf'], pine: '#5fb08a', fall: ['#f7a8bd', '#fbd0da'] },
  { grass: '#bfe6a0', dots: '#a5d784', leaf: ['#5dbb6b', '#7ccc5f', '#46a878'], pine: '#3d9a78', fall: null },
  { grass: '#efdca4', dots: '#e4ca85', leaf: ['#ee8a45', '#e5b23c', '#d9604a'], pine: '#7a9a5c', fall: ['#ee8a45', '#e5b23c', '#d9604a'] },
  { grass: '#edf3f6', dots: '#dbe7ee', leaf: ['#c9dfe6', '#dcebf0', '#b9d5df'], pine: '#7fb3ae', fall: ['#ffffff'] },
];
const WALLS = ['#fff3dc', '#ffd9cf', '#d5ecf2', '#ffe9a8', '#e6dcf5', '#d9f0d2'];
const ROOFS = ['#f2705c', '#2f9c95', '#f0a63a', '#8b6bb8', '#4f8fd0', '#e0668f'];
/* nose: how far the front slopes back. steam: a locomotive pulling coaches. */
const TRAINS = [
  { body: '#e2583e', low: '#f4f1ea', roof: '#d9d5cc', nose: 11 },  // red express
  { body: '#e9edf0', low: '#2f7fd0', roof: '#c3ccd4', nose: 3 },   // silver and blue commuter
  { body: '#2f3b45', low: '#2f3b45', roof: '#4a5661', nose: 0, steam: true, coach: ['#8c4a36', '#e8c98a', '#6d5a50'] },
  { body: '#fbfcfd', low: '#3b62b5', roof: '#e3e9ef', nose: 16 },  // bullet train
  { body: '#f5b92e', low: '#f7f3e6', roof: '#cfc9b8', nose: 3 },   // yellow local
  { body: '#37996f', low: '#f3ead0', roof: '#c9cbb9', nose: 7 },   // green tram-train
];
const INK = '#4a3328';

/* r: footprint, h: height, used to keep things from hiding the track */
const KIND = {
  tree: { r: 14, h: 40 }, pine: { r: 13, h: 44 }, flower: { r: 7, h: 12 },
  house: { r: 25, h: 56 }, shop: { r: 28, h: 50 }, station: { r: 30, h: 46 },
  school: { r: 42, h: 74 }, hotel: { r: 25, h: 100 }, tower: { r: 20, h: 108 },
  bakery: { r: 28, h: 58 }, carousel: { r: 32, h: 62 }, castle: { r: 42, h: 104 },
  windmill: { r: 24, h: 84 }, ferris: { r: 40, h: 112 },
};

/* ---------- state ---------- */
let W = 1000, H = 1000, S = 1, DPR = 1;
let season = 0, now = 0, last = 0, night = 0, festival = 0, laid = 0, idle = 0;
let tracks = [], items = [], parts = [], river = [], hills = [], riverShape, duck, ground, growIn = 2, trainNo = 0;
const strokes = new Map();
const sprites = new Map();

function newRiver() {
  const f = Math.random() < .5;
  riverShape = [[-.05, .80], [.18, .66], [.38, .74], [.58, .86], [.80, .72], [1.05, .80]]
    .map(([x, y]) => [f ? 1 - x : x, y + rnd(-.04, .04)]);
}
function buildRiver() {
  const p = riverShape.map(([x, y]) => ({ x: x * W, y: y * H }));
  river = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
    for (let k = 0; k < 24; k++) {
      const t = k / 24, q = n => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      river.push({ x: q('x'), y: q('y') });
    }
  }
}
/* Mountains sit on top of the track, so anything inside the outline is in a tunnel. */
const HILL = { w: 80, h: 100 };
const hillHalf = up => HILL.w * Math.sqrt(Math.max(0, 1 - (up / HILL.h) ** 1.5));
const inHill = (h, p) => { const up = h.y - p.y; return up >= 0 && up < HILL.h && Math.abs(p.x - h.x) < hillHalf(up); };
function newHills() {
  hills = [];
  for (let i = 0; i < 200 && hills.length < 2; i++) {
    const h = { x: rnd(HILL.w + 10, W - HILL.w - 10), y: rnd(HILL.h + 90, H - 30), wob: -9 };
    if (hills.every(o => Math.hypot(o.x - h.x, o.y - h.y) > 330) && river.every(q => Math.abs(q.x - h.x) > HILL.w + 45 || q.y < h.y - HILL.h - 40 || q.y > h.y + 45)) hills.push(h);
  }
}
const RIVER_R = 25;
const riverDist = p => { let m = 1e9; for (const q of river) m = Math.min(m, dist(p, q)); return m; };

function resize() {
  const w = innerWidth, h = innerHeight, oldW = W, oldH = H;
  if (!w || !h) return;
  DPR = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR);
  S = Math.sqrt(w * h) / 1000; W = w / S; H = h / S;
  const kx = W / oldW, ky = H / oldH;
  for (const it of items) { it.x *= kx; it.y *= ky; it.from = null; }
  for (const h of hills) { h.x = clamp(h.x * kx, HILL.w, W - HILL.w); h.y = Math.max(HILL.h + 10, h.y * ky); }
  for (const id of [...strokes.keys()]) endStroke(id);
  for (const t of tracks) {
    const f = t.train ? t.train.s / trackLen(t) : 0;
    t.pts.forEach(p => { p.x *= kx; p.y *= ky; });
    setPoints(t, t.pts);
    if (t.train) { fitTrain(t); t.train.s = f * trackLen(t); }
  }
  buildRiver(); sprites.clear(); paintGround();
  if (kx !== 1 || ky !== 1) for (const t of tracks) for (const p of t.pts) shove(p);
}

function paintGround() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), pal = SEASONS[season];
  c.width = canvas.width; c.height = canvas.height;
  g.scale(S * DPR, S * DPR);
  g.fillStyle = pal.grass; g.fillRect(0, 0, W, H);
  g.fillStyle = pal.dots;
  for (let i = 0; i < 26; i++) { g.globalAlpha = .35; g.beginPath(); g.ellipse(rnd(W), rnd(H), rnd(40, 120), rnd(18, 50), 0, 0, TAU); g.fill(); }
  g.globalAlpha = 1; g.strokeStyle = pal.dots; g.lineWidth = 2.5; g.lineCap = 'round';
  for (let i = 0; i < 170; i++) {
    const x = rnd(W), y = rnd(H);
    g.beginPath(); g.moveTo(x - 4, y - 5); g.lineTo(x, y); g.lineTo(x + 4, y - 6); g.stroke();
  }
  const line = (w, col) => { g.beginPath(); river.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.lineWidth = w; g.strokeStyle = col; g.lineJoin = 'round'; g.stroke(); };
  line(RIVER_R * 2 + 12, season === 3 ? '#ffffff' : '#f6e6b8');
  line(RIVER_R * 2, '#7fd0dc');
  line(RIVER_R * 1.2, '#94dbe4');
  ground = c;
}

/* ---------- sprites ---------- */
function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }
function poly(g, fill, ...p) {
  g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
  g.fillStyle = g.strokeStyle = fill; g.lineWidth = 2.5; g.lineJoin = 'round'; g.fill(); g.stroke();
}
function face(g, x, y, k = 1) {
  g.fillStyle = INK;
  for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * 6 * k, y, 1.9 * k, 0, TAU); g.fill(); }
  g.beginPath(); g.arc(x, y + 1.500 * k, 2.800 * k, .2, Math.PI - .2); g.lineWidth = 1.400 * k; g.strokeStyle = INK; g.lineCap = 'round'; g.stroke();
  g.fillStyle = '#ff8f8f99';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * 10 * k, y + 4 * k, 2.600 * k, 1.800 * k, 0, 0, TAU); g.fill(); }
}
/* A box with a front, a side and either a gable or a flat roof. */
function block(g, lit, x, w, h, d, wall, roof, gable) {
  const dx = d * .7, dy = -d * .4, r = x + w, a = x + w / 2;
  if (!lit) {
    const roofTop = season === 3 ? mix(roof, '#ffffff', .8) : roof;
    poly(g, mix(wall, '#8a5a6a', .28), [r, 0], [r + dx, dy], [r + dx, dy - h], [r, -h]);
    poly(g, wall, [x, 0], [r, 0], [r, -h], ...(gable ? [[a, -h - gable]] : []), [x, -h]);
    if (gable) {
      poly(g, roofTop, [a, -h - gable - 2], [a + dx, dy - h - gable - 2], [r + dx + 4, dy - h + 3], [r + 4, -h + 3]);
      g.beginPath(); g.moveTo(x - 4, -h + 3); g.lineTo(a, -h - gable - 2); g.lineTo(r + 4, -h + 3);
      g.strokeStyle = mix(roof, '#4a2030', .14); g.lineWidth = 6; g.lineJoin = g.lineCap = 'round'; g.stroke();
    } else {
      poly(g, roofTop, [x - 1, -h], [x + dx, dy - h], [r + dx, dy - h], [r + 1, -h]);
      rr(g, x - 2, -h - 1, w + 4, 6, 3, mix(roof, '#4a2030', .14));
    }
  }
  const n = Math.max(1, Math.round(h / 24)); // windows on the side wall
  for (let i = 0; i < n; i++) {
    const wy = -h + 9 + i * (h - 8) / n, q = [.28, .74].map(k => [r + dx * k, dy * k + wy]);
    g.beginPath(); g.moveTo(...q[0]); g.lineTo(...q[1]); g.lineTo(q[1][0], q[1][1] + 9); g.lineTo(q[0][0], q[0][1] + 9); g.closePath();
    g.fillStyle = lit ? '#ffe27a' : '#6fa9c4'; g.fill();
  }
}
const win = (g, lit, x, y, w = 8, h = 9) => rr(g, x, y, w, h, 2.5, lit ? '#ffe27a' : '#7db8d0');
const door = (g, lit, x, w = 11, h = 16) => rr(g, x - w / 2, -h, w, h, [w / 2, w / 2, 0, 0], lit ? '#ffcf5c' : '#a8644a');

const ART = {
  tree(g, lit, v) {
    if (lit) return;
    const c = SEASONS[season].leaf[v % 3];
    rr(g, -3, -14, 6, 14, 2, '#a8744f');
    g.fillStyle = mix(c, '#50406a', .16); g.beginPath(); g.arc(0, -25, 15, 0, TAU); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(-1.500, -27, 13, 0, TAU); g.fill();
    if (v % 2) face(g, -1, -26, .7);
  },
  pine(g, lit, v) {
    if (lit) return;
    const c = SEASONS[season].pine;
    rr(g, -3, -8, 6, 8, 2, '#a8744f');
    [[14, -7, 17], [11.500, -18, 15], [8, -28, 14]].forEach(([w, y, h], i) => poly(g, mix(c, '#ffffff', i * .14 + (season === 3 ? .25 : 0)), [-w, y], [w, y], [0, y - h]));
  },
  flower(g, lit, v) {
    if (lit) return;
    g.strokeStyle = '#6fb36a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -8); g.stroke();
    g.fillStyle = ROOFS[v % 6];
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(Math.cos(i * TAU / 5) * 3.600, -10 + Math.sin(i * TAU / 5) * 3.600, 2.900, 0, TAU); g.fill(); }
    g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(0, -10, 2.500, 0, TAU); g.fill();
  },
  house(g, lit, v) {
    block(g, lit, -23, 34, 30, 22, WALLS[v % 6], ROOFS[(v * 5 + 1) % 6], 17);
    door(g, lit, -6, 10, 13);
    if (!lit) face(g, -6, -25, .85);
  },
  shop(g, lit, v) {
    const c = ROOFS[v % 6];
    block(g, lit, -28, 42, 34, 20, WALLS[(v + 2) % 6], c);
    win(g, lit, -24, -15, 15, 11); door(g, lit, 5, 11, 15);
    if (lit) return;
    for (let i = 0; i < 6; i++) rr(g, -29 + i * 7.400, -22, 7.400, 8, [0, 0, 4, 4], i % 2 ? '#fffaf0' : c);
    face(g, -7, -28, .7);
  },
  station(g, lit, v) {
    if (!lit) { g.fillStyle = '#d9c7b0'; g.beginPath(); g.roundRect(-36, -7, 72, 11, 5); g.fill(); }
    block(g, lit, -28, 44, 26, 18, '#fff3dc', '#f2705c', 13);
    door(g, lit, -6, 13, 16); win(g, lit, -24, -17); win(g, lit, 4, -17);
    if (lit) return;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-6, -29, 5.500, 0, TAU); g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.500; g.stroke(); g.beginPath(); g.moveTo(-6, -32.500); g.lineTo(-6, -29); g.lineTo(-3.500, -28); g.stroke();
  },
  school(g, lit) {
    block(g, lit, -44, 72, 36, 22, '#ffe9a8', '#2f9c95');
    block(g, lit, -19, 22, 50, 16, '#fff3dc', '#f2705c', 13);
    for (const x of [-39, -28, 9, 18]) for (const y of [-29, -15]) win(g, lit, x, y, 7, 8);
    door(g, lit, -8, 13, 16);
    if (!lit) face(g, -8, -38, .85);
  },
  hotel(g, lit, v) {
    block(g, lit, -23, 32, 84, 22, WALLS[(v + 1) % 6], ROOFS[(v + 3) % 6]);
    for (let y = 0; y < 3; y++) for (const x of [-18, -4]) win(g, lit, x, -56 + y * 14, 9, 8);
    door(g, lit, -7, 12, 12);
    if (!lit) face(g, -7, -70, .95);
  },
  tower(g, lit) {
    block(g, lit, -17, 24, 74, 16, '#ffd9cf', '#8b6bb8', 26);
    door(g, lit, -5, 11, 16);
    g.fillStyle = lit ? '#ffe27a' : '#fffaf0'; g.beginPath(); g.arc(-5, -62, 9, 0, TAU); g.fill();
    if (!lit) { g.strokeStyle = INK; g.lineWidth = 1.800; g.beginPath(); g.moveTo(-5, -68); g.lineTo(-5, -62); g.lineTo(-1, -60); g.stroke(); face(g, -5, -38, .85); }
  },
  bakery(g, lit, v) {
    ART.shop(g, lit, v);
    if (lit) return;
    g.fillStyle = '#c9803f'; g.beginPath(); g.ellipse(-4, -44, 15, 8, -.12, 0, TAU); g.fill();
    g.fillStyle = '#e5a45c'; g.beginPath(); g.ellipse(-4, -46, 14, 7, -.12, 0, TAU); g.fill();
    g.strokeStyle = '#fff0cf'; g.lineWidth = 2; g.lineCap = 'round';
    for (const x of [-11, -4, 3]) { g.beginPath(); g.moveTo(x - 1, -43); g.lineTo(x + 3, -49); g.stroke(); }
  },
  carousel(g, lit) {
    if (lit) { for (let i = -2; i <= 2; i++) { g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(i * 13, -35, 2.8, 0, TAU); g.fill(); } return; }
    g.fillStyle = '#d9c7b0'; g.beginPath(); g.ellipse(0, -3, 34, 8, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff6e3'; g.beginPath(); g.ellipse(0, -6, 32, 7, 0, 0, TAU); g.fill();
    g.strokeStyle = '#f0a63a'; g.lineWidth = 3; for (const x of [-26, 0, 26]) { g.beginPath(); g.moveTo(x, -6); g.lineTo(x, -38); g.stroke(); }
    for (let i = 0; i < 6; i++) poly(g, i % 2 ? '#fffaf0' : '#e0668f', [-33 + i * 11, -36], [-22 + i * 11, -36], [0, -58]);
    g.fillStyle = '#ffd84f'; g.beginPath(); g.arc(0, -60, 4, 0, TAU); g.fill();
  },
  castle(g, lit) {
    const T = (x, w, h, c) => { block(g, lit, x, w, h, 10, '#fff3dc', c, 0); if (!lit) poly(g, c, [x - 3, -h], [x + w + 9, -h - 1], [x + w / 2 + 3, -h - 24]); win(g, lit, x + w / 2 - 3, -h + 9, 7, 10); };
    T(-14, 22, 74, '#8b6bb8');
    block(g, lit, -32, 58, 34, 14, '#ffe6d8', '#e0668f');
    T(-42, 17, 50, '#4f8fd0'); T(22, 17, 50, '#4f8fd0');
    door(g, lit, -3, 15, 18); if (!lit) face(g, -3, -25, .85);
  },
  windmill(g, lit) {
    if (!lit) {
      poly(g, '#fff3dc', [-18, 0], [18, 0], [11, -50], [-11, -50]);
      poly(g, '#dccbb8', [18, 0], [11, -50], [4, -50], [8, 0]);
      poly(g, '#4f8fd0', [-14, -50], [14, -50], [0, -68]);
      face(g, -3, -30, .9);
    }
    door(g, lit, -2, 11, 15);
  },
  ferris(g, lit) {
    if (lit) return;
    g.strokeStyle = '#8b6bb8'; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-26, -2); g.lineTo(0, -60); g.lineTo(26, -2); g.stroke();
    rr(g, -34, -5, 68, 8, 4, '#d9c7b0');
  },
};
const SPR = { w: 130, up: 126, down: 12 };
function sprite(kind, v, lit) {
  const key = kind + v + (lit ? 'L' : '');
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    const k = S * DPR * 1.15, g = c.getContext('2d');
    c.width = Math.ceil(SPR.w * k); c.height = Math.ceil((SPR.up + SPR.down) * k);
    g.scale(k, k); g.translate(SPR.w / 2, SPR.up);
    ART[kind](g, lit, v);
    sprites.set(key, c);
  }
  return c;
}

/* ---------- track geometry ---------- */
const trackLen = t => (t.pts.length - (t.loop ? 0 : 1)) * STEP;
function at(t, s) {
  const n = t.pts.length; let i = s / STEP;
  if (t.loop) i = ((i % n) + n) % n; else i = clamp(i, 0, n - 1.001);
  const k = Math.floor(i), a = t.pts[k], b = t.pts[(k + 1) % n], f = i - k;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
function dirAt(t, s) { const a = at(t, s - 9), b = at(t, s + 9); return Math.atan2(b.y - a.y, b.x - a.x); }

function smooth(p, loop, passes) {
  const n = p.length;
  for (let k = 0; k < passes; k++) {
    p = p.map((q, i) => {
      if (!loop && (i === 0 || i === n - 1)) return q;
      const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
      return { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4, born: q.born };
    });
  }
  return p;
}
/* Evenly spaced points, so distance along the track is just index * STEP. */
function setPoints(t, src) {
  const p = t.loop ? [...src, src[0]] : src;
  let total = 0;
  for (let i = 1; i < p.length; i++) total += dist(p[i - 1], p[i]);
  const n = Math.max(2, Math.round(total / STEP)), gap = total / n, out = [{ ...p[0] }];
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], d = dist(a, b);
    while (d > 0 && acc + d >= gap * out.length - 1e-6 && out.length <= n) {
      const f = (gap * out.length - acc) / d;
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, born: a.born });
    }
    acc += d;
  }
  if (t.loop) out.length = n;
  for (const q of out) q.wet = riverDist(q) < RIVER_R + 5;
  t.pts = out;
}

/* ---------- town ---------- */
function blocks(kind, x, y, p) { // would this thing cover the track point?
  const k = KIND[kind], dx = Math.abs(p.x - x), dy = y - p.y;
  return dx * dx + dy * dy < (k.r + 15) ** 2 || (dx < k.r && dy > 0 && dy < k.h * .8);
}
function free(kind, x, y, self) {
  const k = KIND[kind];
  if (x < k.r + 8 || x > W - k.r - 8 || y < k.h + 6 || y > H - 12) return false;
  for (const it of items) if (it !== self && !it.gone && Math.hypot(it.x - x, (it.y - y) * 1.25) < (KIND[it.kind].r + k.r) * .95) return false;
  for (const q of river) if (Math.hypot(q.x - x, q.y - y) < RIVER_R + k.r * .8) return false;
  for (const h of hills) if (Math.abs(h.x - x) < HILL.w + k.r && y > h.y - HILL.h - 8 && y - k.h * .5 < h.y + 6) return false;
  for (const t of tracks) for (const p of t.pts) if (blocks(kind, x, y, p)) return false;
  return true;
}
function nextKind() {
  const homes = items.filter(i => !i.gone && KIND[i.kind].r > 15).length;
  const has = (k, n = 1) => items.filter(i => !i.gone && i.kind === k).length >= n;
  if (homes > 10 && !has('windmill')) return 'windmill';
  if (homes > 15 && !has('school')) return 'school';
  if (homes > 12 && !has('bakery')) return 'bakery';
  if (homes > 18 && !has('carousel')) return 'carousel';
  if (homes > 24 && !has('castle')) return 'castle';
  if (homes > 21 && !has('ferris')) return 'ferris';
  if (homes > 27 && !has('tower')) return 'tower';
  const bag = ['house', 'house', 'house', 'tree', 'tree', 'pine', 'flower'];
  if (homes > 4) bag.push('shop', 'shop');
  if (homes > 14) bag.push('hotel');
  return pick(bag);
}
function addItem(kind, x, y) {
  const it = { kind, x, y, v: Math.floor(rnd(6)), born: now, wob: -9, spin: rnd(TAU) };
  items.push(it);
  if (items.length > MAX_ITEMS) { const old = items.find(i => !i.gone); if (old) old.gone = now; }
  puff(x, y - 8, 5, ['#fffaf0', '#fff3b0']);
  sfx.pop();
  return it;
}
function growNear(p, kind = nextKind(), tries = 14) {
  const k = KIND[kind];
  for (let i = 0; i < tries; i++) {
    const a = rnd(TAU), d = k.r + 18 + rnd(20 + i * 7), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d + (Math.sin(a) > 0 ? k.h * .7 : 0);
    if (free(kind, x, y)) return addItem(kind, x, y);
  }
  return null;
}
/* Track is coming through: buildings hop out of the way. */
function shove(p) {
  for (const it of items) {
    if (it.gone || !blocks(it.kind, it.x, it.y, p)) continue;
    let ok = false;
    for (let i = 0; i < 24 && !ok; i++) {
      const a = rnd(TAU), d = 25 + i * 6, x = it.x + Math.cos(a) * d, y = it.y + Math.sin(a) * d;
      if (free(it.kind, x, y, it)) { it.from = { x: it.x, y: it.y, t: now }; it.x = x; it.y = y; ok = true; sfx.hop(); }
    }
    if (!ok) { it.gone = now; puff(it.x, it.y - 15, 8, ['#fffaf0', '#fff3b0', '#ffd9cf']); }
  }
}

/* ---------- drawing track ---------- */
function openEnd(p, not) {
  let best = null, bd = 48;
  for (const t of tracks) {
    if (t === not || t.live || t.loop || t.leaving) continue;
    for (const e of [0, 1]) { const q = t.pts[e ? t.pts.length - 1 : 0], d = dist(p, q); if (d < bd) { bd = d; best = { t, e, q }; } }
  }
  return best;
}
function startStroke(id, p) {
  const snap = openEnd(p), s = snap ? snap.q : p;
  const t = { pts: [{ x: s.x, y: s.y, born: now }], live: true, loop: false };
  tracks.push(t);
  strokes.set(id, { t, raw: p, tip: { x: s.x, y: s.y }, len: 0, grow: 40, down: p, far: 0 });
  puff(p.x, p.y, 6); sfx.note(1 - p.y / H);
}
function moveStroke(id, p) {
  const s = strokes.get(id); if (!s) return;
  s.raw = p; s.far = Math.max(s.far, dist(p, s.down));
  pull(s, 12);
}
/* The track tip is towed behind the finger on a short string, which irons out wobbles. */
function pull(s, slack) {
  const pts = s.t.pts;
  for (let guard = 0; guard < 400 && dist(s.tip, s.raw) > slack + STEP; guard++) {
    const a = Math.atan2(s.raw.y - s.tip.y, s.raw.x - s.tip.x);
    s.tip = { x: s.tip.x + Math.cos(a) * STEP, y: s.tip.y + Math.sin(a) * STEP };
    const q = { ...s.tip, born: now }; q.wet = riverDist(q) < RIVER_R + 5;
    pts.push(q); s.len += STEP; s.grow -= STEP;
    if (s.far > 20) shove(q);
    if (s.len === 160) { s.t.train = newTrain(3); s.t.train.s = 3 * CAR / 2; sfx.toot(s.t.train.col, .7); }
    if (pts.length % 3 === 0) puff(q.x, q.y, 1);
    if (pts.length % 7 === 0) sfx.note(1 - q.y / H);
    if (s.grow <= 0 && pts.length > 8) { s.grow = rnd(34, 62); growNear(pts[pts.length - 7]); }
  }
}
const newTrain = n => ({ n, s: 0, dir: 1, v: 0, wait: 0, col: trainNo++ % TRAINS.length, born: now, hop: -9 });
function endStroke(id) {
  const s = strokes.get(id); if (!s) return;
  strokes.delete(id);
  pull(s, 0);
  let t = s.t;
  const a = t.pts[0], z = t.pts[t.pts.length - 1], ja = openEnd(a, t), jz = openEnd(z, t);
  const links = s.far > 22 && ja && jz && ja.q !== jz.q; // a short piece may still close a gap
  if (s.len < MIN_TRACK && !links) {
    tracks.splice(tracks.indexOf(t), 1);
    if (s.far < 22) tap(s.down);
    return;
  }
  t.live = false; laid += s.len;
  let pts = t.pts, train = t.train, where = train && at(t, train.s);
  for (const e of [0, 1]) { // join on to other tracks
    const j = openEnd(pts[e ? pts.length - 1 : 0], t);
    if (!j) continue;
    const other = (e === 0) === (j.e === 1) ? j.t.pts : [...j.t.pts].reverse();
    pts = e ? [...pts, ...other] : [...other, ...pts];
    if (j.t.train) { if (train) puff(where.x, where.y, 14); train = j.t.train; where = at(j.t, train.s); }
    tracks.splice(tracks.indexOf(j.t), 1);
  }
  const total = pts.length * STEP;
  t.loop = total > 260 && dist(pts[0], pts[pts.length - 1]) < 55;
  setPoints(t, smooth(pts, t.loop, 6));
  for (const p of t.pts) shove(p);
  t.train = train || newTrain(1);
  fitTrain(t);
  if (where) t.train.s = t.pts.reduce((b, p, i) => dist(p, where) < dist(t.pts[b], where) ? i : b, 0) * STEP;
  else t.train.s = t.loop ? 0 : t.train.n * CAR / 2 + 4;
  for (const e of t.loop ? [0] : [0, 1]) station(t, e ? trackLen(t) - 30 : 30);
  puff(s.tip.x, s.tip.y, 16); sfx.toot(t.train.col);
  if (!t.loop) { const half = t.train.n * CAR / 2 + 2; t.train.s = clamp(t.train.s, half, trackLen(t) - half); }
  if (t.loop) for (let i = 0; i < 24; i++) { const p = pick(t.pts); puff(p.x, p.y, 1); }
  // Make room: the oldest railway packs up
  const live = () => tracks.filter(x => !x.live && !x.leaving);
  while (live().length > 1 && (live().length > MAX_TRACKS || live().reduce((a, x) => a + trackLen(x), 0) > MAX_TRACK_TOTAL)) live().find(x => x !== t).leaving = now;
  if (laid >= FEST_LENGTH && !festival) startFestival();
}
function station(t, s) {
  const p = at(t, s), a = dirAt(t, s) + Math.PI / 2;
  if (items.some(i => i.kind === 'station' && !i.gone && dist(i, p) < 110)) return;
  for (let d = 46; d < 110; d += 8) for (const k of [-1, 1]) {
    const x = p.x + Math.cos(a) * d * k, y = p.y + Math.sin(a) * d * k + 6;
    if (free('station', x, y)) return addItem('station', x, y);
  }
}
function fitTrain(t) { t.train.n = clamp(Math.floor(trackLen(t) * .42 / CAR), 1, 6); }

/* ---------- touching things ---------- */
function tap(p) {
  if (festival) { firework(p.x, p.y); return; }
  for (const t of tracks) if (t.train) for (const c of cars(t)) if (dist(p, c) < 30) {
    t.train.hop = now; t.train.boost = 2.5; sfx.toot(t.train.col); hearts(c.x, c.y - 20); return;
  }
  if (duck && dist(p, duck.p || p) < 34 && duck.p) { duck.hop = now; sfx.quack(); hearts(duck.p.x, duck.p.y - 14); return; }
  const hit = items.filter(i => !i.gone && Math.abs(i.x - p.x) < KIND[i.kind].r + 6 && p.y < i.y + 10 && p.y > i.y - KIND[i.kind].h - 6).sort((a, b) => b.y - a.y)[0];
  if (hit) { hit.wob = now; hit.boost = now; hearts(hit.x, hit.y - KIND[hit.kind].h); sfx.boing(); return; }
  const hill = hills.find(h => inHill(h, p));
  if (hill) { hill.wob = now; hearts(hill.x, hill.y - HILL.h); sfx.boing(); return; }
  const kind = pick(['tree', 'pine', 'flower', 'flower']);
  if (free(kind, p.x, p.y + 6)) addItem(kind, p.x, p.y + 6);
}

/* ---------- particles ---------- */
const SPARK = ['#ffd84f', '#ff9db0', '#ffffff', '#8fd8f0', '#b9a2ee'];
function puff(x, y, n, cols = SPARK) {
  for (let i = 0; i < n && parts.length < 700; i++) { const a = rnd(TAU), v = rnd(15, 75); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25, g: 60, life: rnd(.5, 1), t: 0, r: rnd(2, 5), c: pick(cols), k: 'star' }); }
}
function hearts(x, y) { for (let i = 0; i < 4; i++) parts.push({ x: x + rnd(-12, 12), y, vx: rnd(-14, 14), vy: rnd(-60, -35), g: 0, life: 1.1, t: 0, r: rnd(5, 8), c: '#ff6f8b', k: 'heart' }); }
function firework(x, y) {
  const c = [pick(SPARK), pick(SPARK)], n = 46, v = rnd(110, 180);
  for (let i = 0; i < n && parts.length < 900; i++) { const a = i / n * TAU, k = i % 2 ? v : v * .6; parts.push({ x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, g: 45, drag: 1.7, life: rnd(1.1, 1.7), t: 0, r: rnd(3, 5), c: c[i % 2], k: 'glow' }); }
  sfx.boom();
}

/* ---------- night festival, then the next season ---------- */
function startFestival() { festival = FEST_TIME; laid = 0; sfx.jingle(); }
function stepFestival(dt) {
  if (!festival) { night = Math.max(0, night - dt / 2); return; }
  const before = festival;
  festival = Math.max(0, festival - dt);
  night = Math.min(1, night + dt / 2);
  if (festival > 2.5 && festival < FEST_TIME - 2 && Math.floor(before / .65) !== Math.floor(festival / .65)) firework(rnd(.1, .9) * W, rnd(.1, .5) * H);
  if (!festival) { season = (season + 1) % 4; sprites.clear(); paintGround(); sfx.jingle(); laid = 0; }
}

/* ---------- update ---------- */
function cars(t) {
  const tr = t.train, out = [];
  for (let i = 0; i < tr.n; i++) {
    const s = tr.s + ((tr.n - 1) / 2 - i) * CAR * tr.dir, p = at(t, s);
    p.a = dirAt(t, s) + (tr.dir < 0 ? Math.PI : 0); p.i = i;
    out.push(p);
  }
  return out;
}
function stepTrain(t, dt) {
  const tr = t.train, len = trackLen(t);
  if (t.live) { // chase the finger, stopping just short of the end
    const left = len - 26 - tr.n * CAR / 2 - tr.s;
    tr.v += (clamp(left * 1.8, 0, 420) - tr.v) * Math.min(1, dt * 5);
    tr.s = Math.min(tr.s + tr.v * dt, Math.max(tr.s, len - tr.n * CAR / 2 - 4));
    smoke(t, dt);
    return;
  }
  if (tr.boost > 0) tr.boost -= dt;
  if (tr.wait > 0) { tr.wait -= dt; tr.v = 0; if (tr.wait <= 0 && Math.random() < .3) sfx.toot(tr.col, .4); return; }
  let target = tr.boost > 0 ? 170 : 78;
  if (!t.loop) {
    const half = tr.n * CAR / 2 + 2, end = tr.dir > 0 ? len - half : half, left = (end - tr.s) * tr.dir;
    target = Math.min(target, 12 + Math.max(0, left) * 1.6);
    if (left <= 1) { tr.s = end; tr.dir *= -1; tr.wait = 1.4; growNear(at(t, tr.dir > 0 ? 0 : len)); return; }
  }
  tr.v += (target - tr.v) * Math.min(1, dt * 3);
  tr.s += tr.v * tr.dir * dt;
  if (t.loop && tr.s >= len) { tr.s -= len; growNear(at(t, 0)); }
  if (t.loop && tr.s < 0) tr.s += len;
  smoke(t, dt);
}
function smoke(t, dt) {
  const tr = t.train;
  if (!TRAINS[tr.col].steam) return;
  tr.puff = (tr.puff || 0) - dt;
  if (tr.puff <= 0) { tr.puff = .3; const c = cars(t)[0]; if (hills.some(h => inHill(h, c))) return; parts.push({ x: c.x + Math.cos(c.a) * 12, y: c.y - 24 + Math.sin(c.a) * 12, vx: rnd(-5, 5), vy: -22, g: 0, life: 1.2, t: 0, r: 5, c: '#ffffff', k: 'smoke' }); }
}
function update(dt) {
  stepFestival(dt);
  for (const t of [...tracks]) {
    if (t.train) stepTrain(t, dt);
    if (t.leaving && now - t.leaving > 1.4) tracks.splice(tracks.indexOf(t), 1);
  }
  items = items.filter(i => !i.gone || now - i.gone < .35);
  growIn -= dt;
  if (growIn <= 0) { growIn = 2.2; const t = pick(tracks.filter(x => x.train && !x.live && !x.leaving)); if (t && items.length < 120) growNear(pick(t.pts)); }
  duck.s = (duck.s + dt * 1.6) % river.length;
  const fall = SEASONS[season].fall;
  if (fall && Math.random() < dt * (season === 3 ? 14 : 5) && parts.length < 300) parts.push({ x: rnd(W), y: -10, vx: rnd(-20, 20), vy: rnd(35, 60), g: 0, life: rnd(8, 14), t: rnd(6), r: rnd(2.5, 4.5), c: pick(fall), k: 'fall' });
  for (const p of parts) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; }
    if (p.k === 'fall') p.x += Math.sin(p.t * 2 + p.r * 9) * 14 * dt;
  }
  parts = parts.filter(p => p.t < p.life + (p.k === 'fall' ? 6 : 0) && p.y < H + 20);
  idle = strokes.size ? 0 : idle + dt;
}

/* ---------- render ---------- */
function drawTrack(t) {
  const n = t.pts.length, gone = t.leaving ? (now - t.leaving) / 1.1 * n : -1;
  const ang = i => { const a = t.pts[t.loop ? (i + n - 1) % n : Math.max(0, i - 1)], b = t.pts[t.loop ? (i + 1) % n : Math.min(n - 1, i + 1)]; return Math.atan2(b.y - a.y, b.x - a.x); };
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i += pass ? 2 : 1) {
    if (i < gone) continue;
    const p = t.pts[i], k = pop((now - p.born) / .3);
    if (k <= 0 || (!pass && !p.wet)) continue;
    const a = ang(i) + Math.PI / 2, l = (pass ? 11 : 16) * k, c = Math.cos(a) * l, s = Math.sin(a) * l;
    ctx.strokeStyle = pass ? '#a8744f' : '#e2b98c'; ctx.lineWidth = pass ? 5 : 11;
    ctx.beginPath(); ctx.moveTo(p.x - c, p.y - s); ctx.lineTo(p.x + c, p.y + s); ctx.stroke();
  }
  ctx.lineWidth = 2.8; ctx.strokeStyle = '#7c8296'; ctx.lineJoin = 'round';
  for (const side of [-6, 6]) {
    ctx.beginPath(); let on = false;
    for (let j = 0; j < n + (t.loop ? 1 : 0); j++) {
      const i = j % n; if (j < gone) continue;
      const p = t.pts[i], a = ang(i) + Math.PI / 2, x = p.x + Math.cos(a) * side, y = p.y + Math.sin(a) * side;
      on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true;
    }
    ctx.stroke();
  }
}
/* Arched bridge sides. side -1 goes behind the train, +1 in front of it. */
function bridges(t) {
  const n = t.pts.length, runs = []; let a = -1;
  for (let i = 0; i <= n; i++) {
    const wet = i < n && t.pts[i].wet && (a < 0 || i - a < 15);
    if (wet && a < 0) a = i;
    if (!wet && a >= 0) { if (i - a > 4) runs.push([a, i - 1]); a = i < n && t.pts[i].wet ? i : -1; }
  }
  return runs;
}
function drawBridge(t, [a, b], front) {
  const p0 = t.pts[a], p1 = t.pts[b], ang = Math.atan2(p1.y - p0.y, p1.x - p0.x) + Math.PI / 2;
  const sg = (Math.sin(ang) >= 0 ? 1 : -1) * (front ? 1 : -1), ox = Math.cos(ang) * 17 * sg, oy = Math.sin(ang) * 17 * sg;
  if (now - p1.born < .3) return;
  ctx.strokeStyle = front ? '#f2705c' : '#d95b50'; ctx.lineCap = ctx.lineJoin = 'round';
  const top = i => ({ x: t.pts[i].x + ox, y: t.pts[i].y + oy - 3 - Math.sin((i - a) / (b - a) * Math.PI) * 24 });
  ctx.lineWidth = 2;
  for (let i = a + 2; i < b - 1; i += 2) { const q = top(i); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(t.pts[i].x + ox, t.pts[i].y + oy); ctx.stroke(); }
  ctx.lineWidth = 4.5; ctx.beginPath(); for (let i = a; i <= b; i++) { const q = top(i); ctx.lineTo(q.x, q.y); } ctx.stroke();
  ctx.beginPath(); for (let i = a; i <= b; i++) ctx.lineTo(t.pts[i].x + ox, t.pts[i].y + oy); ctx.stroke();
}
function drawHill(h) {
  const w = now - h.wob, sq = w < .9 ? Math.sin(w * 22) * .04 * (1 - w / .9) : 0, col = ['#8fce8a', '#6fc07a', '#dba65a', '#cfe0ea'][season];
  ctx.save(); ctx.translate(h.x, h.y); ctx.scale(1 + sq, 1 - sq);
  ctx.fillStyle = '#5a4a7022'; ctx.beginPath(); ctx.ellipse(6, 0, HILL.w + 4, 12, 0, 0, TAU); ctx.fill();
  const shape = (from, k = 1, dx = 0) => { ctx.beginPath(); for (let i = 0; i <= 40; i++) { const u = from + (HILL.h - from) * Math.sin(i / 40 * Math.PI / 2); ctx.lineTo(dx - hillHalf(u) * k, -u); } for (let i = 40; i >= 0; i--) { const u = from + (HILL.h - from) * Math.sin(i / 40 * Math.PI / 2); ctx.lineTo(dx + hillHalf(u) * k, -u); } ctx.closePath(); };
  shape(0); ctx.fillStyle = mix(col, '#50406a', .16); ctx.fill();
  ctx.save(); ctx.clip(); shape(0, .92, -10); ctx.fillStyle = col; ctx.fill(); ctx.restore();
  shape(74); ctx.fillStyle = '#ffffff'; ctx.fill();
  for (const x of [-17, 0, 17]) { ctx.beginPath(); ctx.arc(x, -75, 9, 0, TAU); ctx.fill(); }
  ctx.save(); ctx.translate(-2, -48); face(ctx, 0, 0, 1.7); ctx.restore();
  ctx.restore();
  for (const t of tracks) for (let i = t.loop ? 0 : 1; i < t.pts.length; i++) {
    const p = t.pts[i], q = t.pts[i ? i - 1 : t.pts.length - 1];
    if (inHill(h, p) === inHill(h, q)) continue;
    const m = inHill(h, p) ? p : q, x = m.x + (h.x - m.x) * .06, y = Math.min(h.y, m.y + 9);
    for (const [g, c] of [[5, '#fff3dc'], [0, '#43395c']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x - 16 - g, y - 33 - g, 32 + 2 * g, 33 + g, [16 + g, 16 + g, 3, 3]); ctx.fill(); }
  }
}
function drawItem(it) {
  let k = pop((now - it.born) / .45), x = it.x, y = it.y;
  if (it.gone) k = Math.max(0, 1 - (now - it.gone) / .35);
  if (it.from) {
    const f = (now - it.from.t) / .4;
    if (f >= 1) it.from = null;
    else { x = it.from.x + (x - it.from.x) * f; y = it.from.y + (y - it.from.y) * f - Math.sin(f * Math.PI) * 26; }
  }
  if (k <= 0) return;
  const w = now - it.wob, sq = w < .9 ? Math.sin(w * 22) * .16 * (1 - w / .9) : 0, kd = KIND[it.kind];
  ctx.fillStyle = '#5a4a7022'; ctx.beginPath(); ctx.ellipse(it.x + 4, it.y, kd.r * k, kd.r * .32 * k, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.scale(k * (1 + sq), k * (1 - sq));
  ctx.drawImage(sprite(it.kind, it.v, false), -SPR.w / 2, -SPR.up, SPR.w, SPR.up + SPR.down);
  const spin = it.spin + now * (it.kind === 'ferris' ? .35 : 1) + (now - (it.boost || -99) < 2 ? (now - it.boost) * 5 : 0);
  if (it.kind === 'ferris') {
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -62, 38, 0, TAU); ctx.stroke(); ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = spin + i * TAU / 8, gx = Math.cos(a) * 38, gy = -62 + Math.sin(a) * 38;
      ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(gx, gy); ctx.stroke();
      rr(ctx, gx - 6.5, gy - 3, 13, 12, 5, ROOFS[i % 6]); rr(ctx, gx - 4, gy, 8, 4, 2, '#fff6e3');
    }
    ctx.fillStyle = '#ffd84f'; ctx.beginPath(); ctx.arc(0, -62, 7, 0, TAU); ctx.fill();
  }
  if (it.kind === 'windmill') {
    for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(0, -52); ctx.rotate(spin + i * TAU / 4); rr(ctx, -2, 0, 11, 30, 4, i % 2 ? '#f2705c' : '#ffd84f'); ctx.restore(); }
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(0, -52, 3.5, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
/*
 * Cars are stacked slices, so they look solid from any angle. Each one is drawn
 * once per direction and then reused. part: 0 front car, 1 middle, 2 rear, 3 a
 * single car with a cab at both ends.
 */
const TURNS = 72, CAR_BOX = 64;
function paintCar(g, T, part, a, lit) {
  const l = CAR - 3, w = 20, L = l / 2, B = w / 2;
  const at = (z, fn) => { g.save(); g.translate(0, -z); g.rotate(a); fn(); g.restore(); };
  const box = (x0, x1, half, r, col) => { g.beginPath(); g.roundRect(x0, -half, x1 - x0, half * 2, r); g.fillStyle = col; g.fill(); };
  const glass = lit ? '#ffe27a' : '#33465c';
  if (T.steam && (part === 0 || part === 3)) {
    for (let z = 0; z < 5; z++) at(z, () => box(-L, L, B - 2, 2, '#23262d'));
    at(4, () => box(L - 2, L + 1, B - 1, 1, '#c8402f'));                       // buffer beam
    for (let z = 5; z < 15; z++) { const h = 7 * Math.sqrt(1 - ((z - 9.5) / 6.5) ** 2) + 1; at(z, () => box(-6, L - 2, h, 2, mix('#2c3a44', '#7d92a0', (z - 5) / 16))); }
    at(15, () => { g.fillStyle = '#d9a941'; g.fillRect(2, -5, 2, 10); });       // brass band
    for (let z = 5; z < 17; z++) at(z, () => { box(-L, -5, B, 2, '#2f5f4e'); if (z > 10 && z < 15) box(-L + 3, -8, B + .3, 1, glass); });
    at(17, () => box(-L - 1, -3, B + 1.5, 3, '#23262d'));
    for (let z = 15; z < 22; z++) at(z, () => box(9, z > 19 ? 15.5 : 14.5, z > 19 ? 3.8 : 3, 3, '#1f2228')); // chimney
    at(17, () => box(-1, 4, 2.5, 2.5, '#d9a941'));                             // steam dome
    at(12, () => { g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(L - 1, 0, 2.6, 0, TAU); g.fill(); });
    return;
  }
  const [body, low, roof] = T.steam ? T.coach : [T.body, T.low, T.roof];
  const cab = [part >= 2 && !T.steam, (part === 0 || part === 3) && !T.steam]; // rear end, front end
  const n = T.nose, r = [cab[0] ? 3 + n * .45 : 3, cab[1] ? 3 + n * .45 : 3], corners = [r[0], r[1], r[1], r[0]];
  // e: how much the sloping nose has moved back at this height
  const slab = (z, col, half = B) => { const e = n * (z / 15) ** 1.6; at(z, () => box(-L + (cab[0] ? e : 0), L - (cab[1] ? e : 0), half, corners, col)); };
  for (let z = 0; z < 3; z++) at(z, () => box(-L + 4, L - 4, B - 3, 2, '#3a3f48')); // bogies
  for (let z = 3; z < 15; z++) slab(z, z < 7 ? mix(low, '#3a2a50', .1) : body);
  const slope = n + 3, fits = (x0, x1) => (!cab[0] || x0 > -L + slope) && (!cab[1] || x1 < L - slope);
  // Glass goes over the body; the slabs above then hide all but the outer edge
  for (let z = 8; z < 13; z++) {
    const e = n * (z / 15) ** 1.6;
    at(z, () => {
      g.beginPath(); g.roundRect(-L + (cab[0] ? e : 0), -B, 2 * L - (cab[0] ? e : 0) - (cab[1] ? e : 0), w, corners); g.clip(); // glass stays inside the body
      g.fillStyle = glass;
      for (const x of [-10.5, -3, 4.5]) if (fits(x, x + 5.5)) g.fillRect(x, -B, 5.5, w);
      if (cab[1]) box(L - e - 4, L - e + .3, B - 2.5, 1.5, lit ? '#8a7a4a' : '#26323f');
      if (cab[0]) box(-L + e - .3, -L + e + 4, B - 2.5, 1.5, lit ? '#8a7a4a' : '#26323f');
    });
  }
  for (let z = 13; z < 16; z++) slab(z, z < 15 ? body : roof, z < 15 ? B : B - 1);
  at(16, () => { for (const x of [-10, 3]) if (fits(x, x + 7)) box(x, x + 7, 4, 1.5, mix(roof, '#50586a', .3)); }); // air conditioners
  const lamps = (x, col) => at(6, () => { g.fillStyle = col; for (const y of [-5.5, 5.5]) { g.beginPath(); g.arc(x, y, 1.9, 0, TAU); g.fill(); } });
  const e = n * (6 / 15) ** 1.6;
  if (cab[1] && Math.sin(a) > -.35) lamps(L - e - .4, '#fff2a8');   // only when that end faces us
  if (cab[0] && Math.sin(a) < .35) lamps(-L + e + .4, '#ff4b3e');
}
function carSprite(col, part, a, lit, glow = false) {
  const turn = ((Math.round(a / TAU * TURNS) % TURNS) + TURNS) % TURNS, key = `car${col},${part},${turn},${lit},${glow}`;
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas'); const k = S * DPR * 1.15, g = c.getContext('2d');
    c.width = c.height = Math.ceil(CAR_BOX * k); g.scale(k, k); g.translate(CAR_BOX / 2, CAR_BOX * .62);
    paintCar(g, TRAINS[col], part, turn / TURNS * TAU, lit);
    if (glow) { // keep only the lit windows and lamps
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) if (!(p[i] > 240 && p[i + 1] > 200 && p[i + 2] < 190)) p[i + 3] = 0;
      g.putImageData(d, 0, 0);
    }
    sprites.set(key, c);
  }
  return c;
}
const carPart = (tr, i) => tr.n === 1 ? 3 : i === 0 ? 0 : i === tr.n - 1 ? 2 : 1;
function hopLift(tr, i) { const h = now - tr.hop - i * .08; return h > 0 && h < .4 ? Math.sin(h / .4 * Math.PI) * 14 : 0; }
function drawCar(t, c) {
  const tr = t.train, lift = hopLift(tr, c.i), k = pop((now - tr.born - c.i * .1) / .4), part = carPart(tr, c.i);
  if (k <= 0) return;
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(k, k);
  ctx.save(); ctx.translate(2, 3); ctx.rotate(c.a); ctx.fillStyle = '#4a336033'; ctx.beginPath(); ctx.roundRect(-CAR / 2, -11, CAR, 22, 6); ctx.fill(); ctx.restore();
  ctx.drawImage(carSprite(tr.col, part, c.a, night > .5), -CAR_BOX / 2, -CAR_BOX * .62 - lift, CAR_BOX, CAR_BOX);
  ctx.restore();
}
function drawDuck() {
  const i = Math.floor(duck.s), a = river[i], b = river[(i + 1) % river.length], f = duck.s - i;
  if (dist(a, b) > 200) { duck.p = null; return; }
  const h = now - duck.hop, p = duck.p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f + Math.sin(now * 2) * 1.5 };
  const face = b.x >= a.x ? 1 : -1, up = h < .5 ? Math.sin(h / .5 * Math.PI) * 18 : 0;
  ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, 17 + Math.sin(now * 3) * 2, 6, 0, 0, TAU); ctx.stroke();
  ctx.save(); ctx.translate(p.x, p.y - up); ctx.scale(face, 1);
  ctx.fillStyle = '#ffd84f'; ctx.beginPath(); ctx.ellipse(-1, 0, 13, 8, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(8, -10, 7.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f0932e'; ctx.beginPath(); ctx.ellipse(16, -9, 4.5, 2.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(10, -12, 1.6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f2bf33'; ctx.beginPath(); ctx.ellipse(-4, -1, 7, 4, -.2, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawPart(p) {
  const f = clamp(1 - p.t / p.life, 0, 1), r = p.r;
  ctx.fillStyle = p.c; ctx.globalAlpha = p.k === 'smoke' ? f * .7 : p.k === 'fall' ? .85 : Math.min(1, f * 2);
  ctx.beginPath();
  if (p.k === 'star') { const q = r * (.5 + f), a = p.t * 4; for (let i = 0; i < 8; i++) { const d = i % 2 ? q * .45 : q * 1.3; ctx.lineTo(p.x + Math.cos(a + i * TAU / 8) * d, p.y + Math.sin(a + i * TAU / 8) * d); } }
  else if (p.k === 'heart') { ctx.moveTo(p.x, p.y + r); ctx.bezierCurveTo(p.x - r * 1.8, p.y - r * .4, p.x - r * .7, p.y - r * 1.4, p.x, p.y - r * .4); ctx.bezierCurveTo(p.x + r * .7, p.y - r * 1.4, p.x + r * 1.8, p.y - r * .4, p.x, p.y + r); }
  else if (p.k === 'smoke') ctx.arc(p.x, p.y, r * (1.8 - f), 0, TAU);
  else if (p.k === 'fall') ctx.ellipse(p.x, p.y, r, season === 3 ? r : r * .6, p.t, 0, TAU);
  else ctx.arc(p.x, p.y, r * f, 0, TAU);
  ctx.fill(); ctx.globalAlpha = 1;
}
function drawHint() { // a hand shows what to do until someone joins in
  if (idle < 1.2 || tracks.length) return;
  const f = ((idle - 1.2) % 4.5) / 3.2, at = k => ({ x: W * (.25 + .5 * k), y: H * (.42 + .1 * Math.sin(k * TAU)) });
  const e = Math.min(1, f); ctx.globalAlpha = f > 1 ? Math.max(0, 1 - (f - 1) * 3) : 1;
  ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (let k = 0; k < e; k += .035) { const p = at(k), q = at(k + .01), a = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2; ctx.beginPath(); ctx.moveTo(p.x - Math.cos(a) * 12, p.y - Math.sin(a) * 12); ctx.lineTo(p.x + Math.cos(a) * 12, p.y + Math.sin(a) * 12); ctx.stroke(); }
  const p = at(e);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-.25);
  const hand = (g, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(-8 - g, -6 - g, 16 + 2 * g, 48 + 2 * g, 8 + g); ctx.roundRect(-14 - g, 26 - g, 46 + 2 * g, 36 + 2 * g, 15 + g); ctx.fill(); };
  hand(4, '#6b4a3a'); hand(0, '#fffaf0'); ctx.restore(); ctx.globalAlpha = 1;
}
function drawSun() { // the ring fills up towards the night festival
  const x = W / 2, y = 34, f = festival ? 1 : clamp(laid / FEST_LENGTH, 0, 1);
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.strokeStyle = '#fffaf099'; ctx.beginPath(); ctx.arc(x, y, 20, 0, TAU); ctx.stroke();
  if (f > 0) { ctx.strokeStyle = '#f0932e'; ctx.beginPath(); ctx.arc(x, y, 20, -TAU / 4, -TAU / 4 + TAU * f); ctx.stroke(); }
  ctx.fillStyle = night > .5 ? '#fff3b0' : '#ffd84f'; ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.fill();
  face(ctx, x, y - 2, .8);
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(ground, 0, 0);
  ctx.setTransform(S * DPR, 0, 0, S * DPR, 0, 0);
  drawDuck();
  for (const t of tracks) if (!t.live || t.pts.length > 2) drawTrack(t);
  const list = items.map(i => ({ y: i.y, f: () => drawItem(i) }));
  for (const h of hills) list.push({ y: h.y, f: () => drawHill(h) });
  for (const t of tracks) if (!t.leaving) for (const run of bridges(t)) {
    drawBridge(t, run, false);
    list.push({ y: Math.max(t.pts[run[0]].y, t.pts[run[1]].y) + 9, f: () => drawBridge(t, run, true) });
  }
  for (const t of tracks) if (t.train && !t.leaving) for (const c of cars(t)) list.push({ y: c.y + 6, f: () => drawCar(t, c) });
  list.sort((a, b) => a.y - b.y).forEach(d => d.f());
  const dusk = (festival ? 1 : clamp((laid / FEST_LENGTH - .55) / .4, 0, 1)) * (1 - night); // evening creeps in
  if (dusk > 0) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = mix('#ffffff', '#ffc0a0', dusk); ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
  if (night > 0) {
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = mix('#ffffff', '#6a6cc0', night); ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = night;
    for (const i of items) if (!i.gone && !i.from && now - i.born > .5 && KIND[i.kind].r > 15) ctx.drawImage(sprite(i.kind, i.v, true), i.x - SPR.w / 2, i.y - SPR.up, SPR.w, SPR.up + SPR.down);
    for (const t of tracks) if (t.train && !t.leaving && now - t.train.born > 1.2) cars(t).forEach(c => {
      if (!hills.some(h => inHill(h, c))) ctx.drawImage(carSprite(t.train.col, carPart(t.train, c.i), c.a, true, true), c.x - CAR_BOX / 2, c.y - CAR_BOX * .62 - hopLift(t.train, c.i), CAR_BOX, CAR_BOX);
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    for (const t of tracks) if (t.train && !t.leaving) {
      const c = cars(t)[0]; if (hills.some(h => inHill(h, c))) continue;
      const x = c.x + Math.cos(c.a) * 34, y = c.y - 6 + Math.sin(c.a) * 34, g = ctx.createRadialGradient(x, y, 2, x, y, 42);
      g.addColorStop(0, `rgba(255,220,120,${.6 * night})`); g.addColorStop(1, 'rgba(255,220,120,0)'); ctx.fillStyle = g; ctx.fillRect(x - 42, y - 42, 84, 84);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  parts.forEach(drawPart);
  for (const s of strokes.values()) {
    const g = ctx.createRadialGradient(s.raw.x, s.raw.y, 2, s.raw.x, s.raw.y, 34);
    g.addColorStop(0, '#fff6c0'); g.addColorStop(1, '#fff6c000'); ctx.fillStyle = g; ctx.fillRect(s.raw.x - 34, s.raw.y - 34, 68, 68);
  }
  drawSun(); drawHint();
}
function frame(ms) {
  const t = ms / 1000, dt = Math.min(.05, t - last || 0); last = t; now += dt;
  update(dt); render(); requestAnimationFrame(frame);
}

/* ---------- sound: everything is synthesised ---------- */
const sfx = (() => {
  let ac, out, muted = false; const lastAt = {};
  try { muted = localStorage.getItem('trainwall-muted') === '1'; } catch {}
  const wake = () => {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = new AC(); out = ac.createGain(); out.gain.value = muted ? 0 : .5;
      const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});
  };
  const ok = (k, gap) => { if (!ac || ac.state !== 'running' || muted) return false; if (now - (lastAt[k] ?? -9) < gap) return false; lastAt[k] = now; return true; };
  function tone(f, len, vol, type = 'sine', delay = 0, to) {
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + .02);
  }
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], hz = n => 261.6 * 2 ** (n / 12);
  return {
    wake, get muted() { return muted; },
    toggle() { muted = !muted; wake(); if (out) out.gain.value = muted ? 0 : .5; try { localStorage.setItem('trainwall-muted', muted ? '1' : '0'); } catch {} },
    note(h) { if (ok('note', .07)) { const f = hz(SCALE[clamp(Math.floor(h * SCALE.length), 0, 10)]); tone(f, .5, .16, 'triangle'); tone(f * 2, .3, .05); } },
    pop() { if (ok('pop', .06)) tone(rnd(420, 560), .12, .12, 'sine', 0, 950); },
    hop() { if (ok('hop', .1)) tone(300, .16, .1, 'triangle', 0, 620); },
    boing() { if (ok('boing', .08)) { tone(240, .28, .2, 'triangle', 0, 520); tone(520, .2, .1, 'triangle', .1, 380); } },
    toot(c, v = 1) { if (ok('toot', .25)) for (const [d, l] of [[0, .16], [.2, .42]]) for (const n of [0, 4, 7]) tone(hz(n + [0, 2, -3, 5, 7, -5][c]), l, .09 * v, 'triangle', d); },
    quack() { if (ok('quack', .15)) for (const d of [0, .17]) tone(520, .13, .09, 'sawtooth', d, 300); },
    boom() { if (ok('boom', .12)) { tone(150, .5, .25, 'sine', 0, 45); for (let i = 0; i < 4; i++) tone(rnd(900, 2200), .3, .03, 'triangle', .08 + i * .06); } },
    jingle() { if (ok('jingle', 1)) [0, 4, 7, 12, 9, 12, 16, 19].forEach((n, i) => { tone(hz(n), .6, .16, 'triangle', i * .15); tone(hz(n - 12), .5, .08, 'sine', i * .15); }); },
  };
})();

/* ---------- input ---------- */
const pos = e => ({ x: e.clientX / S, y: e.clientY / S });
canvas.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  e.preventDefault(); sfx.wake(); stayAwake();
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  endStroke(e.pointerId); startStroke(e.pointerId, pos(e));
});
canvas.addEventListener('pointermove', e => {
  if (!strokes.has(e.pointerId)) return;
  const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const q of all.length ? all : [e]) moveStroke(e.pointerId, pos(q));
});
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, e => { sfx.wake(); endStroke(e.pointerId); });
for (const n of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu', 'dblclick']) canvas.addEventListener(n, e => e.preventDefault(), { passive: false });

const $ = id => document.getElementById(id);
$('mute').classList.toggle('off', sfx.muted);
$('mute').onclick = () => { sfx.toggle(); $('mute').classList.toggle('off', sfx.muted); };
if (document.documentElement.requestFullscreen) {
  $('full').hidden = false;
  $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
}
{ // press and hold, so little hands do not wipe the town by accident
  const b = $('reset'); let timer;
  const stop = () => { clearTimeout(timer); b.classList.remove('hold'); };
  const go = () => { stop(); b.classList.add('hold'); timer = setTimeout(() => { stop(); newLand(); }, 1000); };
  b.addEventListener('pointerdown', go);
  for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'keyup']) b.addEventListener(n, stop);
  b.addEventListener('keydown', e => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) go(); });
  b.addEventListener('contextmenu', e => e.preventDefault());
}
let lock;
async function stayAwake() {
  if (lock || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
}

function newLand() {
  strokes.clear(); tracks = []; items = []; parts = []; festival = 0; laid = 0; idle = 0;
  duck = { s: rnd(100), hop: -9 };
  newRiver(); buildRiver(); newHills(); paintGround();
  for (let i = 0; i < 60 && items.length < 14; i++) { const k = pick(['tree', 'pine', 'flower']), x = rnd(W), y = rnd(H); if (free(k, x, y)) items.push({ kind: k, x, y, v: Math.floor(rnd(6)), born: now + rnd(.8), wob: -9, spin: 0 }); }
}
newRiver(); resize(); newLand();
addEventListener('resize', resize);
requestAnimationFrame(frame);
