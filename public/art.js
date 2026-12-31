'use strict';
/* How everything looks. game.js holds the world and the rules. */
const TAU = Math.PI * 2;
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

const CAR = 38;             // length of one train car including the gap
/* ---------- look ---------- */
const SEASONS = [
  { grass: '#d3ebb4', dots: '#bfdf9b', leaf: ['#f7a8bd', '#9ad584', '#fbc4cf', '#f7a8bd'], pine: '#5fb08a', fall: ['#f7a8bd', '#fbd0da'] },
  { grass: '#bfe6a0', dots: '#a5d784', leaf: ['#5dbb6b', '#7ccc5f', '#46a878'], pine: '#3d9a78', fall: null },
  { grass: '#efdca4', dots: '#e4ca85', leaf: ['#ee8a45', '#e5b23c', '#d9604a', '#c94f3d', '#f2a24a'], pine: '#7a9a5c', fall: ['#ee8a45', '#e5b23c', '#d9604a'] },
  { grass: '#edf3f6', dots: '#dbe7ee', leaf: ['#c9dfe6', '#dcebf0', '#b9d5df'], pine: '#4f9484', fall: ['#ffffff'] },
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

let S = 1, DPR = 1, season = 0, now = 0;
const sprites = new Map();

/* ---------- sprites ---------- */
function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }
function poly(g, fill, ...p) {
  g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
  g.fillStyle = g.strokeStyle = fill; g.lineWidth = 2.5; g.lineJoin = 'round'; g.fill(); g.stroke();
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
    if (season === 3) { // snow lies on the edge and hangs over a little
      g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.lineCap = g.lineJoin = 'round'; g.beginPath();
      if (gable) { g.moveTo(x - 4, -h + .5); g.lineTo(a, -h - gable - 4.5); g.lineTo(r + 4, -h + .5); } else { g.moveTo(x - 1, -h - 1); g.lineTo(r + 1, -h - 1); } g.stroke();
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
    const c = SEASONS[season].leaf[v % SEASONS[season].leaf.length];
    if (season === 3) { // bare, with snow along the branches
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(0, 1, 12, 4, 0, 0, TAU); g.fill(); g.lineCap = 'round';
      const twigs = [[0, 0, 0, -26, 5], [0, -12, -11, -25, 3], [0, -15, 11, -28, 3], [0, -22, -6, -37, 2.6], [0, -22, 6, -39, 2.6], [-7, -20, -14, -21, 2], [7, -23, 14, -23, 2]];
      for (const [x, y, u, w, l] of twigs) { g.strokeStyle = '#8d6b5a'; g.lineWidth = l; g.beginPath(); g.moveTo(x, y); g.lineTo(u, w); g.stroke(); }
      for (const [x, y, u, w, l] of twigs.slice(1)) { g.strokeStyle = '#ffffff'; g.lineWidth = l; g.beginPath(); g.moveTo(x + (u - x) * .35, y + (w - y) * .35 - 2); g.lineTo(u, w - 2); g.stroke(); }
      return;
    }
    if (season === 2) for (const [x, y, i] of [[-15, 1, 0], [-9, 5, 1], [-3, 3, 2], [5, 5, 0], [11, 2, 1], [16, 4, 2], [-12, -2, 2], [9, -1, 0]]) { g.fillStyle = SEASONS[2].leaf[(i + v) % 5]; g.beginPath(); g.ellipse(x, y, 2.8, 1.6, x, 0, TAU); g.fill(); }
    rr(g, -3, -14, 6, 14, 2, '#a8744f');
    g.fillStyle = mix(c, '#50406a', .16); g.beginPath(); g.arc(0, -25, 15, 0, TAU); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(-1.500, -27, 13, 0, TAU); g.fill();
    g.fillStyle = mix(c, '#ffffff', .22); for (const [x, y, q] of [[-7, -32, 3], [0, -35, 2.2], [-3, -25, 2]]) { g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill(); }
  },
  pine(g, lit, v) {
    if (lit) return;
    const c = SEASONS[season].pine;
    rr(g, -3, -8, 6, 8, 2, '#a8744f');
    [[14, -7, 17], [11.500, -18, 15], [8, -28, 14]].forEach(([w, y, h], i) => poly(g, mix(c, '#ffffff', i * .14), [-w, y], [w, y], [0, y - h]));
    if (season === 3) for (const [w, y, h] of [[14, -7, 17], [11.5, -18, 15], [8, -28, 14]]) poly(g, '#ffffff', [-w * .55, y - h * .5], [-w * .2, y - h * .36], [w * .1, y - h * .52], [w * .5, y - h * .42], [0, y - h]);
  },
  flower(g, lit, v) { // blossom, sunflowers, pumpkins and mushrooms, snowmen
    if (lit) return;
    const dot = (x, y, r, c, ry = r) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill(); };
    if (season === 1 && v % 2) {
      g.strokeStyle = '#4d9a52'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -17); g.stroke(); dot(-4, -6, 4, '#5dbb6b', 2); dot(4, -9, 4, '#5dbb6b', 2);
      for (let i = 0; i < 10; i++) dot(Math.cos(i * TAU / 10) * 6, -19 + Math.sin(i * TAU / 10) * 6, 2.7, i % 2 ? '#ffd84f' : '#f7bd36'); dot(0, -19, 4.2, '#8a5a3c'); return;
    }
    if (season === 2) {
      if (v % 2) { for (const [x, r] of [[-5, 5], [5, 5], [0, 5.5]]) dot(x, -5.5, r, x ? '#e07a2f' : '#f0932e', 6); rr(g, -1.2, -14, 2.6, 4, 1, '#6f8f4a'); }
      else for (const [x, k] of [[-3, 1], [5, .65]]) { rr(g, x - 1.8 * k, -8 * k, 3.6 * k, 8 * k, 1.5, '#fff3dc'); g.fillStyle = '#d9503f'; g.beginPath(); g.arc(x, -7 * k, 6.5 * k, Math.PI, TAU); g.fill(); dot(x - 2.5 * k, -10 * k, 1.2 * k, '#ffffff'); dot(x + 2 * k, -11 * k, 1.3 * k, '#ffffff'); }
      return;
    }
    if (season === 3) {
      if (v % 2) { dot(0, 0, 10, '#dbe7ee', 3); dot(0, -6, 7.5, '#ffffff'); dot(0, -16.5, 5.4, '#ffffff'); dot(2, -5, 1, INK); dot(2.2, -8.5, 1, INK);
        const c = ROOFS[v]; rr(g, -5, -13.6, 10, 2.6, 1.3, c); rr(g, -5, -13, 2.6, 7, 1.2, c); poly(g, '#f0932e', [3.5, -17], [9, -15.8], [3.5, -15.4]); rr(g, -6, -21.5, 12, 2, 1, '#43395c'); rr(g, -3.8, -28, 7.6, 7, 1.2, '#43395c'); }
      else { dot(0, 0, 10, '#dbe7ee', 3); dot(0, -6, 8, '#4f9484', 6.5); dot(-.5, -10.5, 5.5, '#ffffff', 2.4); for (const [x, y] of [[-5, -5], [0, -3], [4.5, -6]]) dot(x, y, 1.5, '#d9503f'); }
      return;
    }
    g.strokeStyle = '#6fb36a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -8); g.stroke();
    g.fillStyle = ROOFS[v % 6];
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(Math.cos(i * TAU / 5) * 3.600, -10 + Math.sin(i * TAU / 5) * 3.600, 2.900, 0, TAU); g.fill(); }
    g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(0, -10, 2.500, 0, TAU); g.fill();
  },
  house(g, lit, v) {
    block(g, lit, -23, 34, 30, 22, WALLS[v % 6], ROOFS[(v * 5 + 1) % 6], 17);
    door(g, lit, -11, 10, 15); win(g, lit, -3, -14, 9, 8); win(g, lit, -10, -32, 8, 9);
  },
  shop(g, lit, v) {
    const c = ROOFS[v % 6];
    block(g, lit, -28, 42, 34, 20, WALLS[(v + 2) % 6], c);
    win(g, lit, -24, -15, 15, 11); door(g, lit, 5, 11, 15);
    if (lit) return;
    for (let i = 0; i < 6; i++) rr(g, -29 + i * 7.400, -22, 7.400, 8, [0, 0, 4, 4], i % 2 ? '#fffaf0' : c);
    rr(g, -19, -31, 24, 6, 3, '#fffaf0'); rr(g, -16, -29, 18, 2, 1, mix(c, '#4a2030', .2)); // sign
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
    win(g, lit, -14, -32, 13, 8);
    if (!lit) { g.fillStyle = '#fff'; g.beginPath(); g.arc(-8, -47, 5.5, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke(); g.beginPath(); g.moveTo(-8, -50.5); g.lineTo(-8, -47); g.lineTo(-5.5, -46); g.stroke(); }
  },
  hotel(g, lit, v) {
    block(g, lit, -23, 32, 84, 22, WALLS[(v + 1) % 6], ROOFS[(v + 3) % 6]);
    for (let y = -1; y < 3; y++) for (const x of [-18, -4]) win(g, lit, x, -56 + y * 14, 9, 8);
    door(g, lit, -7, 12, 12);
  },
  tower(g, lit) {
    block(g, lit, -17, 24, 74, 16, '#ffd9cf', '#8b6bb8', 26);
    door(g, lit, -5, 11, 16);
    g.fillStyle = lit ? '#ffe27a' : '#fffaf0'; g.beginPath(); g.arc(-5, -62, 9, 0, TAU); g.fill();
    if (!lit) { g.strokeStyle = INK; g.lineWidth = 1.800; g.beginPath(); g.moveTo(-5, -68); g.lineTo(-5, -62); g.lineTo(-1, -60); g.stroke(); }
    win(g, lit, -9, -44, 8, 12); win(g, lit, -9, -28, 8, 8);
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
    const T = (x, w, h, c) => { block(g, lit, x, w, h, 10, '#fff3dc', c, 0); if (!lit) { poly(g, c, [x - 3, -h], [x + w + 9, -h - 1], [x + w / 2 + 3, -h - 24]); if (season === 3) poly(g, '#ffffff', [x + w * .2, -h - 10], [x + w * .8 + 6, -h - 10], [x + w / 2 + 3, -h - 24]); } win(g, lit, x + w / 2 - 3, -h + 9, 7, 10); };
    T(-14, 22, 74, '#8b6bb8');
    block(g, lit, -32, 58, 34, 14, '#ffe6d8', '#e0668f');
    T(-42, 17, 50, '#4f8fd0'); T(22, 17, 50, '#4f8fd0');
    door(g, lit, -3, 15, 18); for (const x of [-22, 11]) win(g, lit, x, -25, 6, 11);
  },
  windmill(g, lit) {
    if (!lit) {
      poly(g, '#fff3dc', [-18, 0], [18, 0], [11, -50], [-11, -50]);
      poly(g, '#dccbb8', [18, 0], [11, -50], [4, -50], [8, 0]);
      poly(g, '#4f8fd0', [-14, -50], [14, -50], [0, -68]); if (season === 3) poly(g, '#ffffff', [-7, -59], [7, -59], [0, -68]);
    }
    door(g, lit, -2, 11, 15); win(g, lit, -6, -34, 8, 9);
  },
  ferris(g, lit) {
    if (lit) return;
    g.strokeStyle = '#8b6bb8'; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-26, -2); g.lineTo(0, -60); g.lineTo(26, -2); g.stroke();
    rr(g, -34, -5, 68, 8, 4, '#d9c7b0');
  },
};
// The picture of an item is only as big as the item: empty edges cost as much battery as painted ones
const boxOf = kind => ({ w: 2 * KIND[kind].r + 18, up: Math.max(30, KIND[kind].h + 6), down: 10 });
function sprite(kind, v, lit) {
  const key = season + kind + v + (lit ? 'L' : '');
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    const k = S * DPR * 1.15, g = c.getContext('2d'), SPR = boxOf(kind);
    c.width = Math.ceil(SPR.w * k); c.height = Math.ceil((SPR.up + SPR.down) * k);
    g.scale(k, k); g.translate(SPR.w / 2, SPR.up);
    ART[kind](g, lit, v);
    sprites.set(key, c);
  }
  return c;
}

/*
 * Cars are stacked slices, so they look solid from any angle. Each one is drawn
 * once per direction and then reused. part: 0 front car, 1 middle, 2 rear, 3 a
 * single car with a cab at both ends.
 */
const TURNS = 48, TILTS = 6, MAX_CAR_SPRITES = 420, CAR_BOX = 64;
function paintCar(g, T, part, a, lit, f = 1, bare = false) {
  const l = CAR - 3, w = 20, L = l / 2, B = w / 2;
  const at = (z, fn) => { g.save(); g.translate(0, -z); g.scale(1, f); g.rotate(a); fn(); g.restore(); };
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
  const [body, low, top] = T.steam ? T.coach : [T.body, T.low, T.roof], roof = season === 3 && !bare ? mix(top, '#ffffff', .75) : top; // snow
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
const scratch = document.createElement('canvas'), scr = scratch.getContext('2d', { willReadFrequently: true });
const carSprites = new Map(); // oldest first, so the cache can be trimmed
function carSprite(col, part, a, lit, f, glow = false) {
  const turn = ((Math.round(a / TAU * TURNS) % TURNS) + TURNS) % TURNS, tilt = Math.max(1, Math.round(f * TILTS));
  const key = `${col},${part},${turn},${tilt},${lit},${glow},${season === 3}`;
  let c = carSprites.get(key);
  if (c) { carSprites.delete(key); carSprites.set(key, c); return c; }
  if (carSprites.size >= MAX_CAR_SPRITES) { const old = carSprites.keys().next().value; c = carSprites.get(old); carSprites.delete(old); }
  else c = document.createElement('canvas');
  const k = S * DPR * 1.1, out = c.getContext('2d'), g = glow ? scr : out;
  c.width = c.height = Math.ceil(CAR_BOX * k); if (glow) scratch.width = scratch.height = c.width;
  g.scale(k, k); g.translate(CAR_BOX / 2, CAR_BOX * .62);
  paintCar(g, TRAINS[col], part, turn / TURNS * TAU, lit, tilt / TILTS, glow);
  if (glow) { // keep only the lit windows and lamps
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) if (!(p[i] > 240 && p[i + 1] > 200 && p[i + 2] < 190)) p[i + 3] = 0;
    g.putImageData(d, 0, 0); out.drawImage(scratch, 0, 0);
  }
  carSprites.set(key, c);
  return c;
}
