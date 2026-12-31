'use strict';
/*
 * trainwall: drag anywhere to lay railway track. A train follows your finger and
 * a town pops up beside it. Any number of fingers at once.
 *
 * The land is endless and rolls away from the viewer like a huge drum: new land
 * comes in at the bottom, moves up, slows down and shrinks, then sinks behind
 * the horizon. World positions are flat (x, y); proj() bends them on to the
 * drum and unproj() turns a touch back into a place on the land.
 *
 * Units: the screen always covers 1,000,000 square units, whatever its shape,
 * so the town holds about as much on a phone as on a projector.
 */
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const STEP = 8;             // distance between track points
const MIN_TRACK = 90;       // anything shorter counts as a tap
const MAX_TRACK_TOTAL = 9000;
const MAX_TRACKS = 12;
const MAX_ITEMS = 260;
const ROLL = .021;          // screen heights the land rolls per second
const FEST_LENGTH = 10000;  // track to lay before the night festival
const DAY_TIME = 100;       // a day lasts at least this many seconds, however fast they draw
const FEST_TIME = 55;       // seconds of night
const NIGHTFALL = 9;        // seconds for night to fall, and to lift again
const EVENING = 14;         // seconds for the evening light to come or go

/* ---------- state ---------- */
let W = 1000, H = 1000, HZ = 880; // HZ: height of the horizon above the bottom edge, also the drum's radius
let last = 0, night = 0, evening = 0, day = 0, festival = 0, laid = 0, idle = 0, cam = 0, landY = 0, nextRiver = 0, nextHill = 0;
let tracks = [], items = [], parts = [], rivers = [], hills = [], decor = [], growIn = 2, trainNo = 0;
const strokes = new Map();

/* ---------- the rolling land ---------- */
const BOW = .035, SHRINK = .75;     // how round the horizon is, how much smaller things get up there
const EDGE = () => HZ * Math.PI / 2; // distance along the ground to the horizon
const shrink = th => 1 / (1 + SHRINK * (1 - Math.cos(th)));
/* cam is the world y at the bottom edge; d is the distance along the ground from there. */
function proj(x, y) {
  const d = cam - y, th = Math.max(0, d / HZ), k = shrink(th), sx = W / 2 + (x - W / 2) * k, q = (sx - W / 2) / (W / 2);
  return { x: sx, y: H - (d < 0 ? d : HZ * Math.sin(th)) * (1 - BOW * q * q), k, f: Math.max(.12, Math.cos(th)), d };
}
function unproj(p) {
  const q = (p.x - W / 2) / (W / 2), up = Math.min((H - p.y) / (1 - BOW * q * q), HZ * .95);
  const d = up < 0 ? up : HZ * Math.asin(up / HZ);
  return { x: W / 2 + (p.x - W / 2) / shrink(Math.max(0, d / HZ)), y: cam - d };
}

/* Mountains sit on top of the track, so track that enters the outline is in a tunnel. */
const HILL = { w: 80, h: 100 };
const hillHalf = up => HILL.w * Math.sqrt(Math.max(0, 1 - (up / HILL.h) ** 1.5));
const inHill = (h, p) => { const up = h.y - p.y; return up >= 0 && up < HILL.h && Math.abs(p.x - h.x) < hillHalf(up); };
const hides = (h, s) => { const b = proj(h.x, h.y), up = (b.y - s.y) / b.k; return s.d >= b.d && up >= 0 && up < HILL.h && Math.abs(s.x - b.x) / b.k < hillHalf(up); };

const RIVER_R = 25;
function addRiver(y) {
  const flip = Math.random() < .5, p = [];
  for (let i = 0; i <= 9; i++) p.push({ x: (flip ? 1.5 - i * .222 : -.5 + i * .222) * W, y: y + rnd(-85, 85) });
  const pts = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
    for (let k = 0; k < 14; k++) {
      const t = k / 14, q = n => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      pts.push({ x: q('x'), y: q('y') });
    }
  }
  rivers.push({ y, pts, duck: { s: rnd(35, 80), hop: -9 } });
}
function riverDist(p) {
  let m = 1e9;
  for (const r of rivers) if (Math.abs(r.y - p.y) < 210) for (const q of r.pts) m = Math.min(m, dist(p, q));
  return m;
}
/* Lay out more land below the bottom edge. */
function makeLand() {
  while (landY < cam + 330) {
    const y0 = landY, y1 = landY += 110, x = () => rnd(-.45, 1.45) * W;
    if (y1 >= nextRiver) { addRiver(y1 + 200); nextRiver = y1 + rnd(.95, 1.35) * Math.max(H, 800); }
    for (let i = 0; i < 4; i++) decor.push({ x: x(), y: rnd(y0, y1), rx: rnd(40, 120), ry: rnd(18, 45) });
    for (let i = 0; i < 26; i++) decor.push({ x: x(), y: rnd(y0, y1) });
    if (y1 >= nextHill) {
      for (let i = 0; i < 12; i++) {
        const h = { x: rnd(-.1, 1.1) * W, y: rnd(y0, y1), wob: -9 };
        if (hills.every(o => Math.hypot(o.x - h.x, o.y - h.y) > 260) && rivers.every(r => r.pts.every(q => Math.abs(q.x - h.x) > HILL.w + 45 || q.y < h.y - HILL.h - 40 || q.y > h.y + 45))) { hills.push(h); nextHill = y1 + rnd(260, 460); break; }
      }
    }
    const plant = (kind, px, py) => { if (free(kind, px, py, null, true)) items.push({ kind, x: px, y: py, v: Math.floor(rnd(6)), born: now - 9, wob: -9, spin: 0, wild: true }); };
    for (let i = 0; i < 4; i++) plant(pick(['tree', 'pine', 'flower']), x(), rnd(y0, y1));
    if (Math.random() < .3) { const cx = x(), kind = pick(['pine', 'pine', 'tree']); for (let i = 0; i < 14; i++) plant(kind, cx + rnd(-110, 110), rnd(y0, y1)); } // a little wood
  }
}
/* Forget what has sunk behind the horizon. */
function dropLand() {
  const far = cam - EDGE() * 1.32;
  items = items.filter(i => i.y > far && (!i.gone || now - i.gone < .35));
  decor = decor.filter(d => d.y > far); hills = hills.filter(h => h.y > far); rivers = rivers.filter(r => r.y > far - 150);
  for (const t of [...tracks]) {
    if (t.live) continue;
    const p = t.pts;
    if (t.loop) { if (p.every(q => q.y < far)) tracks.splice(tracks.indexOf(t), 1); continue; }
    let a = 0, b = p.length;
    while (a < b && p[a].y < far) a++;
    while (b > a && p[b - 1].y < far) b--;
    if (a === 0 && b === p.length) continue;
    if ((b - a) * STEP < MIN_TRACK) { tracks.splice(tracks.indexOf(t), 1); continue; }
    t.pts = p.slice(a, b);
    if (t.train) { fitTrain(t); const half = t.train.n * CAR / 2 + 2; t.train.s = clamp(t.train.s - a * STEP, half, trackLen(t) - half); }
  }
}

function resize() {
  const w = innerWidth, h = innerHeight, oldW = W, oldH = H;
  if (!w || !h) return;
  DPR = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR);
  S = Math.sqrt(w * h) / 1000; W = w / S; H = h / S; HZ = H - clamp(H * .13, 90, 150);
  sprites.clear(); carSprites.clear();
  if (W === oldW && H === oldH) return;
  const kx = W / oldW, ky = H / oldH, fit = p => { p.x *= kx; p.y = cam + (p.y - cam) * ky; };
  for (const id of [...strokes.keys()]) endStroke(id);
  items.forEach(i => { fit(i); i.from = null; }); hills.forEach(fit); decor.forEach(fit);
  rivers.forEach(r => { r.y = cam + (r.y - cam) * ky; r.pts.forEach(fit); });
  landY = cam + (landY - cam) * ky; nextRiver = cam + (nextRiver - cam) * ky; nextHill = cam + (nextHill - cam) * ky;
  for (const t of tracks) {
    const f = t.train ? t.train.s / trackLen(t) : 0;
    t.pts.forEach(fit); setPoints(t, t.pts);
    if (t.train) { fitTrain(t); t.train.s = f * trackLen(t); }
  }
  for (const t of tracks) for (const p of t.pts) shove(p);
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
function free(kind, x, y, self, wild) {
  const k = KIND[kind];
  if (!wild && (x < k.r + 8 - W * .12 || x > W * 1.12 - k.r - 8 || y > cam - 8 || y < cam - EDGE() * .93)) return false;
  for (const it of items) if (it !== self && !it.gone && Math.hypot(it.x - x, (it.y - y) * 1.25) < (KIND[it.kind].r + k.r) * .95) return false;
  if (riverDist({ x, y }) < RIVER_R + k.r * .8) return false;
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
  if (items.length > MAX_ITEMS) { const old = items.filter(i => !i.gone).reduce((a, b) => b.y < a.y ? b : a); old.gone = now; }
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
function startStroke(id, sp) {
  const p = unproj(sp);
  const snap = openEnd(p), s = snap ? snap.q : p;
  const t = { pts: [{ x: s.x, y: s.y, born: now }], live: true, loop: false };
  tracks.push(t);
  strokes.set(id, { t, at: sp, raw: p, tip: { x: s.x, y: s.y }, len: 0, grow: 40, down: sp, far: 0 });
  puff(p.x, p.y, 6); sfx.note(1 - sp.y / H);
}
function moveStroke(id, sp) {
  const s = strokes.get(id); if (!s) return;
  s.at = sp; s.raw = unproj(sp); s.far = Math.max(s.far, dist(sp, s.down));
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
    if (pts.length % 7 === 0) sfx.note(1 - s.at.y / H);
    if (s.grow <= 0 && pts.length > 8) { s.grow = rnd(34, 62); growNear(pts[pts.length - 7]); }
  }
}
const newTrain = n => ({ n, s: 0, dir: 1, v: 0, wait: 0, col: trainNo++ % TRAINS.length, born: now, hop: -9 });
function endStroke(id) {
  const s = strokes.get(id); if (!s) return;
  strokes.delete(id);
  s.raw = unproj(s.at); pull(s, 0);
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
function tap(p) { // p is a point on the screen
  for (const t of tracks) if (t.train) for (const c of cars(t)) if (c.p.d < EDGE() && dist(p, c.p) < 30) {
    t.train.hop = now; t.train.boost = 2.5; sfx.toot(t.train.col); puff(c.x, c.y, 9); return;
  }
  for (const r of rivers) if (r.duck.p && dist(p, r.duck.p) < 34) { r.duck.hop = now; sfx.quack(); sparks(r.duck.p, 9); return; }
  const hit = items.filter(i => !i.gone).map(i => ({ i, q: proj(i.x, i.y), k: KIND[i.kind] }))
    .filter(({ q, k }) => q.d < EDGE() && Math.abs(q.x - p.x) < (k.r + 6) * q.k && p.y < q.y + 10 && p.y > q.y - (k.h + 6) * q.k).sort((a, b) => b.q.y - a.q.y)[0];
  if (hit) { hit.i.wob = hit.i.boost = now; sparks({ x: hit.q.x, y: hit.q.y - hit.k.h * hit.q.k, k: hit.q.k }, 9); sfx.boing(); return; }
  if (festival) { firework(p.x, p.y); return; }
  const w = unproj(p), hill = hills.find(h => hides(h, proj(w.x, w.y)));
  if (hill) { const q = proj(hill.x, hill.y); hill.wob = now; sparks({ x: q.x, y: q.y - HILL.h * q.k, k: q.k }, 9); sfx.boing(); return; }
  const kind = pick(['tree', 'pine', 'flower', 'flower']);
  if (free(kind, w.x, w.y + 6)) addItem(kind, w.x, w.y + 6);
}

/* ---------- particles ---------- */
const SPARK = ['#ffd84f', '#ff9db0', '#ffffff', '#8fd8f0', '#b9a2ee'];
const puff = (x, y, n, cols) => sparks(proj(x, y), n, cols); // from a place on the land
function sparks(p, n, cols = SPARK) {
  const k = p.k || 1;
  for (let i = 0; i < n && parts.length < 700; i++) { const a = rnd(TAU), v = rnd(15, 75) * k; parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25 * k, g: 60, life: rnd(.5, 1), t: 0, r: rnd(2, 5) * k, c: pick(cols), k: 'star' }); }
}
function firework(x, y) {
  const c = [pick(SPARK), pick(SPARK)], n = 46, v = rnd(110, 180);
  for (let i = 0; i < n && parts.length < 900; i++) { const a = i / n * TAU, k = i % 2 ? v : v * .6; parts.push({ x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, g: 45, drag: 1.7, life: rnd(1.1, 1.7), t: 0, r: rnd(3, 5), c: c[i % 2], k: 'glow' }); }
  sfx.boom();
}

/* ---------- night festival, then the next season ---------- */
const dayDone = () => festival ? 1 : clamp(Math.min(laid / FEST_LENGTH, day / DAY_TIME), 0, 1);
function startFestival() { festival = FEST_TIME; laid = 0; sfx.jingle(); }
function stepFestival(dt) {
  day += dt;
  if (!festival && dayDone() >= 1 && !strokes.size) startFestival();
  const dusk = clamp((dayDone() - .6) / .35, 0, 1);
  evening += clamp(dusk - evening, -dt / EVENING, dt / EVENING);
  if (!festival) { night = Math.max(0, night - dt / NIGHTFALL); return; }
  const before = festival;
  festival = Math.max(0, festival - dt);
  night = Math.min(1, night + dt / NIGHTFALL);
  if (festival > 3 && festival < FEST_TIME - NIGHTFALL && Math.floor(before / 1.6) !== Math.floor(festival / 1.6)) firework(rnd(.1, .9) * W, rnd(.08, .4) * H);
  if (!festival) { season = (season + 1) % 4; sprites.clear(); sfx.jingle(); laid = day = 0; }
}

/* ---------- update ---------- */
function cars(t) {
  const tr = t.train, out = [];
  for (let i = 0; i < tr.n; i++) {
    const s = tr.s + ((tr.n - 1) / 2 - i) * CAR * tr.dir, p = at(t, s);
    p.a = dirAt(t, s) + (tr.dir < 0 ? Math.PI : 0); p.i = i; p.p = proj(p.x, p.y);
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
  if (tr.puff <= 0) { tr.puff = .3; const c = cars(t)[0], q = c.p; if (q.d > EDGE() || hills.some(h => hides(h, q))) return; parts.push({ x: q.x + Math.cos(c.a) * 12 * q.k, y: q.y - 24 * q.k + Math.sin(c.a) * 12 * q.k * q.f, vx: rnd(-5, 5), vy: -22 * q.k, g: 0, life: 1.2, t: 0, r: 5 * q.k, c: '#ffffff', k: 'smoke' }); }
}
function update(dt) {
  cam += H * ROLL * dt;
  makeLand(); dropLand();
  for (const s of strokes.values()) { s.raw = unproj(s.at); pull(s, 12); } // a still finger keeps laying track as the land rolls
  stepFestival(dt);
  for (const t of [...tracks]) {
    if (t.train) stepTrain(t, dt);
    if (t.leaving && now - t.leaving > 1.4) tracks.splice(tracks.indexOf(t), 1);
  }
  growIn -= dt;
  if (growIn <= 0) { growIn = 2.2; const t = pick(tracks.filter(x => x.train && !x.live && !x.leaving)); const seen = t ? t.pts.filter(p => cam - p.y < EDGE() * .7) : []; if (seen.length) growNear(pick(seen)); }
  for (const r of rivers) r.duck.s = (r.duck.s + dt * 1.4) % (r.pts.length - 1);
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
function drawLand() {
  const pal = SEASONS[season], edge = EDGE(), shape = () => { ctx.beginPath(); ctx.moveTo(0, H + 5); for (let i = 0; i <= 24; i++) { const q = i / 12 - 1; ctx.lineTo(W * i / 24, H - HZ * (1 - BOW * q * q)); } ctx.lineTo(W, H + 5); ctx.closePath(); };
  shape(); ctx.fillStyle = pal.grass; ctx.fill();
  ctx.save(); ctx.clip();
  const seen = decor.filter(d => cam - d.y < edge);
  ctx.fillStyle = pal.dots; ctx.globalAlpha = .35;
  for (const d of seen) if (d.rx) { const p = proj(d.x, d.y); ctx.beginPath(); ctx.ellipse(p.x, p.y, d.rx * p.k, d.ry * p.k * p.f, 0, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.strokeStyle = pal.dots; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath();
  for (const d of seen) if (!d.rx) { const p = proj(d.x, d.y), k = p.k; if (p.x < -5 || p.x > W + 5) continue; ctx.moveTo(p.x - 4 * k, p.y - 5 * k); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + 4 * k, p.y - 6 * k); }
  ctx.stroke();
  for (const r of rivers) for (const [half, col] of [[RIVER_R + 6, season === 3 ? '#ffffff' : '#f6e6b8'], [RIVER_R, '#7fd0dc'], [RIVER_R * .6, '#94dbe4']]) {
    const n = r.pts.length, side = sg => r.pts.map((p, i) => { const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(n - 1, i + 1)], l = dist(a, b) || 1; return edgeProj(p.x - (b.y - a.y) / l * half * sg, p.y + (b.x - a.x) / l * half * sg); });
    ctx.beginPath(); for (const p of [...side(1), ...side(-1).reverse()]) ctx.lineTo(p.x, p.y);
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  }
  ctx.restore();
}
/* Land beyond the horizon is folded on to it, so that shapes crossing it stay closed. */
const edgeProj = (x, y) => proj(x, Math.max(y, cam - EDGE()));
function drawHaze() {
  const top = H - HZ, g = ctx.createLinearGradient(0, top, 0, top + HZ * .3);
  g.addColorStop(0, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, top, W, HZ * .3);
}
function drawSky() {
  const top = H - HZ + 12, g = ctx.createLinearGradient(0, 0, 0, top);
  g.addColorStop(0, '#9fd6ec'); g.addColorStop(1, '#e6f5f4'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, top + 40);
  ctx.fillStyle = '#ffffffd0';
  for (let i = 0; i < 5; i++) {
    const x = ((i * .23 + .06) * W * 1.3 + now * (3 + i)) % (W * 1.3) - W * .15, y = 30 + (i * 37 % 50), r = 11 + i % 3 * 3;
    ctx.beginPath(); ctx.roundRect(x - r * 2.2, y, r * 4.4, r * 1.1, r * .55); ctx.arc(x - r * .6, y, r, 0, TAU); ctx.moveTo(x + r * 1.6, y); ctx.arc(x + r * .8, y + 1, r * .75, 0, TAU); ctx.fill();
  }
}
function drawTrack(t) {
  const n = t.pts.length, gone = t.leaving ? (now - t.leaving) / 1.1 * n : -1, edge = EDGE();
  const hid = p => cam - p.y > edge || p.y > cam + 60;
  const ang = i => { const a = t.pts[t.loop ? (i + n - 1) % n : Math.max(0, i - 1)], b = t.pts[t.loop ? (i + 1) % n : Math.min(n - 1, i + 1)]; return Math.atan2(b.y - a.y, b.x - a.x); };
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i += pass ? 2 : 1) {
    const p = t.pts[i]; if (i < gone || (!pass && !p.wet) || hid(p)) continue;
    const k = pop((now - p.born) / .3); if (k <= 0) continue;
    const a = ang(i) + Math.PI / 2, l = (pass ? 11 : 16) * k, c = Math.cos(a) * l, s = Math.sin(a) * l, u = proj(p.x - c, p.y - s), v = proj(p.x + c, p.y + s);
    ctx.strokeStyle = pass ? '#a8744f' : '#e2b98c'; ctx.lineWidth = (pass ? 5 : 11) * u.k * (Math.abs(c) > Math.abs(s) ? .4 + .6 * u.f : 1);
    ctx.beginPath(); ctx.moveTo(u.x, u.y); ctx.lineTo(v.x, v.y); ctx.stroke();
  }
  ctx.strokeStyle = '#7c8296'; ctx.lineJoin = 'round'; ctx.lineWidth = 2.8 * proj(0, t.pts[n >> 1].y).k;
  for (const side of [-6, 6]) {
    ctx.beginPath(); let on = false;
    for (let j = 0; j < n + (t.loop ? 1 : 0); j++) {
      const i = j % n, p = t.pts[i]; if (j < gone) continue;
      if (hid(p)) { on = false; continue; }
      const a = ang(i) + Math.PI / 2, q = proj(p.x + Math.cos(a) * side, p.y + Math.sin(a) * side);
      on ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); on = true;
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
  if (cam - Math.min(p0.y, p1.y) > EDGE()) return;
  const low = i => proj(t.pts[i].x + ox, t.pts[i].y + oy), top = i => { const q = low(i); q.y -= (3 + Math.sin((i - a) / (b - a) * Math.PI) * 24) * q.k; return q; }, k = low(a).k;
  ctx.lineWidth = 2 * k;
  for (let i = a + 2; i < b - 1; i += 2) { const q = top(i); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(low(i).x, low(i).y); ctx.stroke(); }
  ctx.lineWidth = 4.5 * k; ctx.beginPath(); for (let i = a; i <= b; i++) { const q = top(i); ctx.lineTo(q.x, q.y); } ctx.stroke();
  ctx.beginPath(); for (let i = a; i <= b; i++) { const q = low(i); ctx.lineTo(q.x, q.y); } ctx.stroke();
}
function drawHill(h) {
  const w = now - h.wob, sq = w < .9 ? Math.sin(w * 22) * .04 * (1 - w / .9) : 0, col = ['#8fce8a', '#6fc07a', '#dba65a', '#cfe0ea'][season];
  const base = proj(h.x, h.y);
  ctx.save(); ctx.translate(base.x, base.y); ctx.scale(base.k * (1 + sq), base.k * (1 - sq));
  ctx.fillStyle = '#5a4a7022'; ctx.beginPath(); ctx.ellipse(6, 0, HILL.w + 4, 12, 0, 0, TAU); ctx.fill();
  const shape = (from, k = 1, dx = 0) => { ctx.beginPath(); for (let i = 0; i <= 40; i++) { const u = from + (HILL.h - from) * Math.sin(i / 40 * Math.PI / 2); ctx.lineTo(dx - hillHalf(u) * k, -u); } for (let i = 40; i >= 0; i--) { const u = from + (HILL.h - from) * Math.sin(i / 40 * Math.PI / 2); ctx.lineTo(dx + hillHalf(u) * k, -u); } ctx.closePath(); };
  shape(0); ctx.fillStyle = mix(col, '#50406a', .16); ctx.fill();
  ctx.save(); ctx.clip(); shape(0, .92, -10); ctx.fillStyle = col; ctx.fill(); ctx.restore();
  shape(74); ctx.fillStyle = '#ffffff'; ctx.fill();
  for (const x of [-17, 0, 17]) { ctx.beginPath(); ctx.arc(x, -75, 9, 0, TAU); ctx.fill(); }
  for (const [x, y] of [[-42, -26], [-30, -36], [-10, -22], [6, -30], [24, -20], [-26, -14], [38, -34]]) { // woods on the slope
    ctx.fillStyle = mix(SEASONS[season].pine, '#ffffff', season === 3 ? .3 : .08); ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x, y - 17); ctx.lineTo(x + 7, y); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  if (base.d > EDGE()) return;
  for (const t of tracks) for (let i = t.loop ? 0 : 1, n = t.pts.length; i < n; i++) {
    let a = i, b = i ? i - 1 : n - 1; // a inside, b outside
    if (inHill(h, t.pts[a]) === inHill(h, t.pts[b])) continue;
    const step = inHill(h, t.pts[a]) ? -1 : 1;
    if (step > 0) [a, b] = [b, a];
    const up = h.y - t.pts[a].y, away = t.pts[a].y - t.pts[b].y > STEP * .6;
    if (up > 68 || (away && up > 22)) continue; // leaves over the back, out of sight
    // The land tilts as it rolls, so slide the mouth along to where the track meets the outline now
    let q = proj(t.pts[a].x, t.pts[a].y);
    for (let j = 0; j < 14; j++) { const c = t.loop ? (b + step * j + n * 2) % n : b + step * j; if (c < 0 || c >= n) break; const e = proj(t.pts[c].x, t.pts[c].y); if (!hides(h, e)) break; q = e; }
    const k = base.k, x = q.x + (base.x - q.x) * .06, y = Math.min(base.y, q.y + 9 * k);
    for (const [g, c] of [[5, '#fff3dc'], [0, '#43395c']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x - (16 + g) * k, y - (33 + g) * k, (32 + 2 * g) * k, (33 + g) * k, [(16 + g) * k, (16 + g) * k, 3 * k, 3 * k]); ctx.fill(); }
  }
}
function drawItem(it) {
  let k = pop((now - it.born) / .45), x = it.x, y = it.y, up = 0;
  if (it.gone) k = Math.max(0, 1 - (now - it.gone) / .35);
  if (it.from) {
    const f = (now - it.from.t) / .4;
    if (f >= 1) it.from = null;
    else { x = it.from.x + (x - it.from.x) * f; y = it.from.y + (y - it.from.y) * f; up = Math.sin(f * Math.PI) * 26; }
  }
  if (k <= 0) return;
  const p = proj(x, y); if (p.x < -90 || p.x > W + 90) return;
  const w = now - it.wob, sq = w < .9 ? Math.sin(w * 22) * .16 * (1 - w / .9) : 0, kd = KIND[it.kind];
  ctx.fillStyle = '#5a4a7022'; ctx.beginPath(); ctx.ellipse(p.x + 4 * p.k, p.y, kd.r * k * p.k, kd.r * .32 * k * p.k, 0, 0, TAU); ctx.fill();
  k *= p.k;
  ctx.save(); ctx.translate(p.x, p.y - up * p.k); ctx.scale(k * (1 + sq), k * (1 - sq));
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
const carPart = (tr, i) => tr.n === 1 ? 3 : i === 0 ? 0 : i === tr.n - 1 ? 2 : 1;
function hopLift(tr, i) { const h = now - tr.hop - i * .08; return h > 0 && h < .4 ? Math.sin(h / .4 * Math.PI) * 14 : 0; }
function drawCar(t, c) {
  const tr = t.train, lift = hopLift(tr, c.i), k = pop((now - tr.born - c.i * .1) / .4), part = carPart(tr, c.i);
  if (k <= 0) return;
  const q = c.p; if (q.x < -60 || q.x > W + 60) return;
  ctx.save(); ctx.translate(q.x, q.y); ctx.scale(k * q.k, k * q.k);
  ctx.save(); ctx.translate(2, 3); ctx.scale(1, q.f); ctx.rotate(c.a); ctx.fillStyle = '#4a336033'; ctx.beginPath(); ctx.roundRect(-CAR / 2, -11, CAR, 22, 6); ctx.fill(); ctx.restore();
  ctx.drawImage(carSprite(tr.col, part, c.a, night > .5, q.f), -CAR_BOX / 2, -CAR_BOX * .62 - lift, CAR_BOX, CAR_BOX);
  ctx.restore();
}
function drawDuck(r) {
  const duck = r.duck, i = Math.floor(duck.s), a = r.pts[i], b = r.pts[i + 1], f = duck.s - i, q = proj(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
  if (q.d > EDGE() * .97 || q.d < -30) { duck.p = null; return; }
  const h = now - duck.hop, p = duck.p = { x: q.x, y: q.y + Math.sin(now * 2) * 1.5, k: q.k };
  const way = b.x >= a.x ? 1 : -1, up = h < .5 ? Math.sin(h / .5 * Math.PI) * 18 : 0;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.k, p.k);
  ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 6, 17 + Math.sin(now * 3) * 2, 6, 0, 0, TAU); ctx.stroke();
  ctx.translate(0, -up); ctx.scale(way, 1);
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
  const x = W / 2, y = 34, f = dayDone();
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.strokeStyle = '#fffaf099'; ctx.beginPath(); ctx.arc(x, y, 20, 0, TAU); ctx.stroke();
  if (f > 0) { ctx.strokeStyle = '#f0932e'; ctx.beginPath(); ctx.arc(x, y, 20, -TAU / 4, -TAU / 4 + TAU * f); ctx.stroke(); }
  ctx.fillStyle = night > .5 ? '#fff3b0' : '#ffd84f'; ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.fill();
}
/* ---------- lights at night ---------- */
function shade(c) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
const glows = new Map();
function glow(x, y, rx, ry, rgb, a) { // a soft pool of light
  let c = glows.get(rgb);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), l = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, v] of [[0, 1], [.2, .62], [.45, .25], [.7, .07], [1, 0]]) l.addColorStop(at, `rgba(${rgb},${v})`);
    g.fillStyle = l; g.fillRect(0, 0, 128, 128); glows.set(rgb, c);
  }
  ctx.globalAlpha = clamp(a, 0, 1); ctx.drawImage(c, x - rx, y - ry, 2 * rx, 2 * ry);
}
const AMBER = '255,176,72', BULBS = ['255,110,90', '90,230,200', '255,200,80', '190,140,255', '110,180,255', '255,120,180'];
const lamps = document.createElement('canvas'), lit = lamps.getContext('2d');
function drawLights(list) {
  // Lit windows go on a layer of their own, back to front, so whatever stands in front covers them
  if (lamps.width !== canvas.width || lamps.height !== canvas.height) { lamps.width = canvas.width; lamps.height = canvas.height; }
  lit.setTransform(1, 0, 0, 1, 0, 0); lit.clearRect(0, 0, lamps.width, lamps.height); lit.setTransform(S * DPR, 0, 0, S * DPR, 0, 0);
  const put = (img, x, y, w, h, op) => { lit.globalCompositeOperation = op; lit.drawImage(img, x, y, w, h); }, halos = [], edge = EDGE();
  for (const { item, hill, t, c } of list) {
    if (item) {
      const p = proj(item.x, item.y), k = p.k; if (p.d > edge || item.gone || item.from || now - item.born < .5 || p.x < -90 || p.x > W + 90) continue;
      const box = [p.x - SPR.w / 2 * k, p.y - SPR.up * k, SPR.w * k, (SPR.up + SPR.down) * k];
      put(sprite(item.kind, item.v, false), ...box, 'destination-out');
      if (KIND[item.kind].r > 15) { put(sprite(item.kind, item.v, true), ...box, 'source-over'); halos.push({ p, item }); }
    } else if (hill) {
      const p = proj(hill.x, hill.y); if (p.d > edge) continue;
      lit.globalCompositeOperation = 'destination-out'; lit.beginPath();
      for (let i = -20; i <= 20; i++) { const h = HILL.h * (1 - Math.abs(i) / 20); lit.lineTo(p.x + Math.sign(i) * hillHalf(h) * p.k, p.y - h * p.k); }
      lit.fill();
    } else if (c && t.train && now - t.train.born > 1.2) {
      const p = c.p, k = p.k; if (p.d > edge || hills.some(h => hides(h, p))) continue;
      const box = [p.x - CAR_BOX / 2 * k, p.y - (CAR_BOX * .62 + hopLift(t.train, c.i)) * k, CAR_BOX * k, CAR_BOX * k], part = carPart(t.train, c.i);
      put(carSprite(t.train.col, part, c.a, true, p.f), ...box, 'destination-out');
      put(carSprite(t.train.col, part, c.a, true, p.f, true), ...box, 'source-over'); halos.push({ p, c });
    }
  }
  ctx.globalAlpha = night; ctx.drawImage(lamps, 0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  for (const { p, item, c } of halos) {
    const k = p.k, far = night * (.45 + .55 * p.f); // a crowded horizon should not burn out
    if (c) {
      glow(p.x, p.y, 44 * k, 30 * k, AMBER, .5 * far);
      if (c.i) continue;
      const cos = Math.cos(c.a), sin = Math.sin(c.a), at = (l, w) => proj(c.x + cos * l - sin * w, c.y + sin * l + cos * w);
      const a = at(16, 0), e = at(150, 0), l = at(150, -42), r = at(150, 42), g = ctx.createLinearGradient(a.x, a.y, e.x, e.y);
      g.addColorStop(0, 'rgba(255,238,170,.85)'); g.addColorStop(.4, 'rgba(255,232,150,.35)'); g.addColorStop(1, 'rgba(255,232,150,0)');
      ctx.globalAlpha = night; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(a.x, a.y - 6 * k); ctx.lineTo(l.x, l.y); ctx.lineTo(r.x, r.y); ctx.closePath(); ctx.fill();
      glow(a.x, a.y - 6 * k, 26 * k, 26 * k, '255,240,190', night);
      continue;
    }
    if (hills.some(h => hides(h, p))) continue;
    const { r, h } = KIND[item.kind];
    glow(p.x, p.y, r * 2.7 * k, r * 1.3 * k, AMBER, .75 * far); // on the ground
    glow(p.x, p.y - h * .4 * k, r * 1.9 * k, h * .85 * k, AMBER, .42 * far); // around the walls
    if (item.kind === 'ferris' || item.kind === 'carousel') for (let i = 0; i < 12; i++) {
      const big = item.kind === 'ferris', a = i * TAU / 12 + now * (big ? .35 : .8);
      glow(p.x + Math.cos(a) * (big ? 38 : 32) * k, p.y + (big ? -62 + Math.sin(a) * 38 : -36 + Math.sin(a) * 5) * k, 13 * k, 13 * k, BULBS[i % 6], night);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

function render() {
  ctx.setTransform(S * DPR, 0, 0, S * DPR, 0, 0);
  const list = [], edge = cam - EDGE();
  for (const i of items) list.push({ y: i.y, item: i, f: () => drawItem(i) });
  for (const h of hills) list.push({ y: h.y, hill: h, f: () => drawHill(h) });
  for (const t of tracks) if (!t.leaving) {
    for (const run of bridges(t)) list.push({ y: Math.max(t.pts[run[0]].y, t.pts[run[1]].y) + 9, run, t, f: () => drawBridge(t, run, true) });
    if (t.train) for (const c of cars(t)) list.push({ y: c.y + 6, t, c, f: () => drawCar(t, c) });
  }
  list.sort((a, b) => a.y - b.y);
  drawSky();
  for (const d of list) if (d.y < edge && !d.run) d.f(); // sinking behind the horizon
  drawLand();
  for (const r of rivers) drawDuck(r);
  for (const t of tracks) if (!t.live || t.pts.length > 2) drawTrack(t);
  drawHaze();
  for (const d of list) if (d.run) drawBridge(d.t, d.run, false);
  for (const d of list) if (d.y >= edge) d.f();
  const dusk = evening * (1 - night);
  if (dusk > 0) shade(mix('#ffffff', '#ffc0a0', dusk));
  if (night > 0) { shade(mix('#ffffff', '#4b50a0', night)); drawLights(list); }
  parts.forEach(drawPart);
  for (const s of strokes.values()) {
    const g = ctx.createRadialGradient(s.at.x, s.at.y, 2, s.at.x, s.at.y, 34);
    g.addColorStop(0, '#fff6c0'); g.addColorStop(1, '#fff6c000'); ctx.fillStyle = g; ctx.fillRect(s.at.x - 34, s.at.y - 34, 68, 68);
  }
  drawSun(); drawHint();
}
function frame(ms) {
  const t = ms / 1000, dt = Math.min(.05, t - last || 0); last = t; now += dt;
  update(dt); render(); requestAnimationFrame(frame);
}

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
  strokes.clear(); tracks = []; items = []; parts = []; rivers = []; hills = []; decor = []; festival = 0; laid = day = 0; idle = 0;
  landY = cam - EDGE() * 1.2; nextRiver = landY + rnd(200, 500); nextHill = landY;
  makeLand();
}
resize(); newLand();
addEventListener('resize', resize);
requestAnimationFrame(frame);
