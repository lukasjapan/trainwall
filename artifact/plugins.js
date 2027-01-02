'use strict';
/*
 * The plugin interface. A wish is a plugin: one object with start(game) and, if it needs them, step(dt, game) and stop(game).
 * It only gets `game`. Everything it adds through `game` belongs to it and disappears with it, and the engine here does
 * the moving, so nothing can stick to the glass. api.js describes all of it for Claude; keep the two together.
 * The files of the game know nothing of this: a few of their functions are wrapped at the end.
 */
let wishes = [], onWishes = () => {};
const RC = CanvasRenderingContext2D.prototype;
/* Run a piece of a wish. Whatever it does to the brush is undone, even if it stops halfway; an error marks the wish. */
function safe(w, fn, g = ctx) {
  if (w.bad) return;
  let deep = 0, out; const t = performance.now();
  RC.save.call(g); g.save = () => { deep++; RC.save.call(g); }; g.restore = () => { if (deep) { deep--; RC.restore.call(g); } };
  try { out = fn(); } catch (e) { w.bad = String(e && e.message || e); }
  delete g.save; delete g.restore; while (deep-- > 0) RC.restore.call(g); RC.restore.call(g);
  w.cost += performance.now() - t; return out;
}
const num = (v, or) => Number.isFinite(v) ? v : or;
const need = (ok, text) => { if (!ok) throw Error(text); };

/* ---------- what is in the game already ---------- */
const isTree = i => i.kind === 'tree' || i.kind === 'pine';
const GROUPS = {
  house: () => items.filter(isHome), tree: () => items.filter(i => !i.gone && isTree(i)),
  person: () => folk.filter(f => !f.gone && f.kind !== 'car'), car: () => folk.filter(f => !f.gone && f.kind === 'car'), bike: () => folk.filter(f => !f.gone && f.kind === 'bike'), scooter: () => folk.filter(f => !f.gone && f.kind === 'scoot'),
  train: () => tracks.filter(t => t.train && !t.leaving), track: () => tracks.filter(t => !t.live && !t.leaving), hill: () => hills, lake: () => lakes, river: () => rivers, duck: () => rivers.filter(r => r.duck.p), plane: () => air,
};
const handles = new WeakMap();
/* A handle is how a wish sees one thing of the game: where it is, and what it can be made to do. */
function handle(o, kind) {
  let all = handles.get(o); if (!all) handles.set(o, all = {});
  if (all[kind]) return all[kind];
  const head = () => cars(o)[0], ends = () => o.pts[o.pts.length >> 1];
  const at = kind === 'train' ? head : kind === 'track' ? ends : kind === 'river' ? () => o.pts.reduce((a, p) => Math.abs(p.x - W / 2) < Math.abs(a.x - W / 2) ? p : a)
    : kind === 'duck' ? () => o.pts[Math.floor(o.duck.s)] : kind === 'plane' ? () => unproj({ x: o.x, y: o.y + H * .27 }) : () => o;
  return all[kind] = {
    kind: o.kind && kind !== 'plane' ? o.kind : kind, get x() { return at().x; }, get y() { return at().y; }, get far() { return clamp((cam - at().y) / EDGE(), 0, 1); },
    get dir() { return kind === 'train' ? Math.cos(head().a) < 0 ? -1 : 1 : o.face || o.dir || 1; }, get height() { return kind === 'hill' ? HILL.h : KIND[o.kind] ? KIND[o.kind].h : kind === 'train' ? 24 : 20; },
    get cars() { return kind === 'train' ? o.train.n : 0; }, get points() { return o.pts ? o.pts.map(p => ({ x: p.x, y: p.y })) : []; },
    jump() { if (kind === 'train') o.train.hop = now; else if (kind === 'duck') o.duck.hop = now; else if (kind === 'plane') airTrick(o); else if (GROUPS.person().includes(o) || o.paint) o.hop = now; else o.wob = now; return this; },
    fast(s = 2) { if (kind === 'train') o.train.boost = s; return this; },
    remove() { if (kind === 'train' || kind === 'track') { if (!o.leaving) o.leaving = now; } else if (KIND[o.kind] || o.trips !== undefined) { if (!o.gone) { o.gone = now; puff(o.x, o.y - 12, 6); } } return this; },
  };
}
const nameOf = w => w.name.toLowerCase();
function all(kind) {
  if (GROUPS[kind]) return GROUPS[kind]().map(o => handle(o, kind));
  if (KIND[kind]) return items.filter(i => !i.gone && i.kind === kind).map(o => handle(o, kind));
  const w = wishes.find(w => nameOf(w) === String(kind).toLowerCase()); return w ? w.actors.filter(a => !a.off) : [];
}
const near = (kind, p, max = 1e9) => all(kind).reduce((b, o) => { const d = dist(o, p); return d < (b ? dist(b, p) : max) ? o : b; }, null);

/* ---------- actors: things a wish brings into the game ---------- */
const HOMES = ['land', 'stand', 'track', 'train', 'lake', 'river', 'water', 'hill', 'roof', 'air', 'sky'];
const roll = () => H * ROLL;                                    // how fast the land rolls
const seen = (y, far = .8) => cam - y > 20 && cam - y < EDGE() * far;
const dry = (p, r) => riverDist(p) > RIVER_R + r && hills.every(h => Math.abs(p.x - h.x) > HILL.w + r || p.y < h.y - 70 || p.y > h.y + r);
function spot(a) { // a free place on the land that can be seen
  let p; for (let i = 0; i < 40; i++) { p = { x: rnd(.12, .88) * W, y: cam - EDGE() * rnd(.1, .32) }; if (dry(p, 12) && items.every(o => !isHome(o) || dist(o, p) > KIND[o.kind].r + 14)) break; }
  return p;
}
const take = (list, a, key) => { // one that no other thing of this wish has; those near the viewer last longest
  const free = list.filter(o => !a.w.actors.some(b => b !== a && b[key] === o)), y = o => o.y ?? o.pts.reduce((m, p) => Math.max(m, p.y), -1e9);
  return (free.length ? free : list).sort((p, q) => y(q) - y(p))[free.length ? 0 : Math.floor(rnd(list.length))];
};
/* Every thing belongs to its piece of land, its lake or its track. When that has sunk behind the horizon the thing is gone as well. */
const STAY = 90;  // seconds that walkers and flyers hold their place in the picture; then the land takes them along
const gone = y => cam - y > EDGE() * 1.04;
const MOVES = {
  land(a, dt) {
    const held = a.age < num(a.stay, STAY); if (gone(a.y)) { a.over = true; return; }
    if (a.wait > 0) { a.wait -= dt; a.v = 0; if (held && cam - a.y > EDGE() * .7) a.wait = 0; return; }
    const prey = a.chase && near(a.chase, a), pace = num(a.speed, 30);
    if (prey) a.to = { x: prey.x, y: prey.y, prey: true };
    else if (!a.to || a.to.prey || (a.to.d && !held)) {
      for (let i = 0; i < 12; i++) {
        const side = a.route === 'cross', x = (side ? (a.x < W / 2 ? .93 : .07) : rnd(.08, .92)) * W, d = EDGE() * rnd(.12, .52);
        a.to = held ? { x, d } : { x, y: a.y + rnd(-70, 50) }; if (side || a.size > 90 || clearWay(a, { x, y: a.to.y ?? cam - d })) break;
      }
    }
    const goal = { x: a.to.x, y: a.to.d ? cam - a.to.d : a.to.y }, dx = goal.x - a.x, dy = goal.y - a.y, l = Math.hypot(dx, dy) || 1, stop = prey ? a.size * .3 + 12 : 8;
    if (l < stop) { a.v = 0; if (!prey) { a.to = null; a.wait = a.route === 'cross' || pace > 55 ? 0 : rnd(.3, 1.6); } return; }
    // whoever walks towards the viewer walks against the rolling land, so a slow one gets a little help
    a.x += dx / l * pace * dt; a.y += dy / l * (dy > 0 && held ? pace + roll() * 1.2 : pace) * dt; a.v = pace; if (Math.abs(dx) > 6) a.dir = Math.sign(dx);
  },
  stand(a) { if (gone(a.y)) a.over = true; },
  track(a, dt) {
    if (a.t && !tracks.includes(a.t) && !gone(a.y)) a.t = null; // joined to another track: get on again
    if (a.t && (a.t.leaving || gone(a.y))) { a.over = true; return; }
    if (!a.t) {
      const l = GROUPS.track().filter(t => t.pts.some(p => seen(p.y))); a.t = l.length ? take(l, a, 't') : null;
      if (!a.t) { MOVES.land(a, dt); return; } // no track yet: it waits for one on the grass
      a.s = rnd(.1, .9) * trackLen(a.t); a.way = Math.random() < .5 ? 1 : -1;
    }
    const len = trackLen(a.t), pace = num(a.speed, 50); a.s += pace * a.way * dt; a.v = pace;
    if (a.t.loop) a.s = (a.s % len + len) % len; else if (a.s > len - 6 || a.s < 6) { a.s = clamp(a.s, 6, len - 6); a.way *= -1; }
    const p = at(a.t, a.s), r = dirAt(a.t, a.s) + (a.way < 0 ? Math.PI : 0); a.x = p.x; a.y = p.y + 2; if (Math.abs(Math.cos(r)) > .12) a.dir = Math.sign(Math.cos(r));
    const over = a.t.train && cars(a.t).some(c => dist(c, a) < 34 + a.size * .15); a.rise += ((over ? 24 : 0) - a.rise) * Math.min(1, dt * 9); // over the roofs when the train comes
  },
  train(a, dt) {
    if (a.t && !tracks.includes(a.t) && !gone(a.y)) a.t = null;
    if (a.t && (a.t.leaving || gone(a.y))) { a.over = true; return; }
    if (!a.t) { const l = GROUPS.train().filter(t => seen(cars(t)[0].y)); a.t = l.length ? take(l, a, 't') : null; if (!a.t) { a.rise = 0; MOVES.land(a, dt); return; } }
    const l = cars(a.t), n = l.length, way = a.t.train.dir; // a train that turns back swaps its first and last car; the rider stays in its seat
    if (a.seatOf !== a.t) { a.seatOf = a.t; const i = ((num(a.car, a.no) % n) + n) % n; a.seat = way < 0 ? n - 1 - i : i; }
    const i = Math.min(a.seat, n - 1), c = l[way < 0 ? n - 1 - i : i]; a.x = c.x; a.y = c.y + 6.1; a.rise = 19 + hopLift(a.t.train, c.i); a.v = a.t.train.v; if (Math.abs(Math.cos(c.a)) > .12) a.dir = Math.sign(Math.cos(c.a));
  },
  lake(a, dt) {
    if (a.l && (!lakes.includes(a.l) || gone(a.l.y))) { a.over = true; return; }
    if (!a.l) { const l = lakes.filter(l => seen(l.y, .75)); a.l = l.length ? take(l, a, 'l') : null; a.ang = rnd(TAU); a.r = rnd(.3, .62); a.way = Math.random() < .5 ? 1 : -1; }
    a.hidden = !a.l; if (!a.l) return;
    const pace = num(a.speed, 16); a.ang += pace / (a.l.rx * a.r) * a.way * dt; a.v = pace;
    a.x = a.l.x + Math.cos(a.ang) * a.l.rx * a.r; a.y = a.l.y + Math.sin(a.ang) * a.l.ry * a.r; const s = -Math.sin(a.ang) * a.way; if (Math.abs(s) > .1) a.dir = Math.sign(s);
  },
  river(a, dt) {
    if (a.l && (!rivers.includes(a.l) || gone(a.l.y))) { a.over = true; return; }
    if (!a.l) { const l = rivers.filter(r => seen(r.y, .8)); a.l = l.length ? take(l, a, 'l') : null; if (a.l) { a.s = rnd(.3, .6) * a.l.pts.length; a.way = Math.random() < .5 ? 1 : -1; } }
    a.hidden = !a.l; if (!a.l) return;
    const p = a.l.pts, pace = num(a.speed, 22); let i = clamp(Math.floor(a.s), 0, p.length - 2); a.s += pace * a.way * dt / Math.max(2, dist(p[i], p[i + 1])); a.v = pace;
    if (a.s < 1 || a.s > p.length - 2 || (a.x < 15 && a.dir < 0) || (a.x > W - 15 && a.dir > 0)) a.way *= -1;
    a.s = clamp(a.s, 1, p.length - 2.01); i = Math.floor(a.s); const f = a.s - i; a.x = p[i].x + (p[i + 1].x - p[i].x) * f; a.y = p[i].y + (p[i + 1].y - p[i].y) * f; a.dir = Math.sign((p[i + 1].x - p[i].x) * a.way) || 1;
  },
  water(a, dt) { if (!a.wet || (a.hidden && !a.l)) a.wet = a.wet === 'lake' || (!a.wet && a.no % 2) ? 'river' : 'lake'; MOVES[a.wet](a, dt); },
  hill(a) { if (a.l && (!hills.includes(a.l) || gone(a.l.y))) { a.over = true; return; }
    if (!a.l) { const l = hills.filter(h => seen(h.y) && h.x > 0 && h.x < W); a.l = l.length ? take(l, a, 'l') : null; } a.hidden = !a.l; if (a.l) { a.x = a.l.x; a.y = a.l.y + .2; a.rise = HILL.h - 3; } },
  roof(a) {
    if (a.l && (!items.includes(a.l) || a.l.gone || gone(a.l.y))) { a.over = true; return; }
    if (!a.l) { const l = items.filter(i => isHome(i) && (!a.kind || i.kind === a.kind) && seen(i.y) && i.x > 0 && i.x < W); a.l = l.length ? take(l, a, 'l') : null; }
    a.hidden = !a.l; if (a.l) { a.x = a.l.x; a.y = a.l.y + .2; a.rise = KIND[a.l.kind].h - 4; }
  },
  air(a, dt) { // in screen units, over everything; it always keeps going, and at last it flies away
    const pace = Math.max(12, num(a.speed, 60)), held = a.age < num(a.stay, STAY); a.v = pace;
    if (!held && (a.sx < -a.size || a.sx > W + a.size)) { a.over = true; return; }
    if (a.route === 'circle' && held) { a.ang = (a.ang ?? rnd(TAU)) + pace / (W * .3) * dt; a.sx = W / 2 + Math.cos(a.ang) * W * .36; a.sy = H * (.3 + .1 * Math.sin(a.ang)); a.dir = Math.sin(a.ang) > 0 ? -1 : 1; }
    else { a.sx += pace * a.dir * dt; if (held && (a.dir > 0 ? a.sx > W * .92 : a.sx < W * .08)) { a.dir *= -1; a.high = rnd(.14, .42); } a.sy += (H * a.high + Math.sin(a.age * 1.3 + a.no) * 9 - a.sy) * Math.min(1, dt * 2); }
    const p = unproj({ x: a.sx, y: Math.min(H - 5, a.sy + H * .27) }); a.x = p.x; a.y = p.y;
  },
  sky(a, dt) { const v = num(a.speed, 0); if (v) { a.sx += v * dt; if (a.sx > W + a.size) a.sx = -a.size; if (a.sx < -a.size) a.sx = W + a.size; } a.y = cam - EDGE(); a.x = a.sx; },
};
function newActor(w, o, no) {
  const a = Object.assign({}, o, { w, no, x: 0, y: 0, dir: 1, v: 0, stride: rnd(TAU), age: 0, rise: 0, hop: -9, wait: 0, to: null, met: new Map(), look: 0, off: false });
  a.size = clamp(num(o.size, 30), 4, 400); a.lift = num(o.lift, 0); a.high = clamp(num(o.high, rnd(.16, .36)), .05, .8);
  a.jump = () => { if (now - a.hop > .6) a.hop = now; return a; }; a.remove = () => { a.over = true; return a; };
  a.goTo = p => { need(p && Number.isFinite(p.x) && Number.isFinite(p.y), 'goTo() needs a place {x, y}'); a.to = { x: p.x, y: p.y }; a.wait = 0; return a; };
  if (o.at) { need(Number.isFinite(o.at.x) && Number.isFinite(o.at.y), 'at has to be a place, for example game.place(.5, .6)'); a.x = o.at.x + (no ? rnd(-60, 60) : 0); a.y = o.at.y + (no ? rnd(-40, 40) : 0); }
  else { const p = spot(a); a.x = p.x; a.y = p.y; if (a.on === 'land' && a.route === 'cross') { a.x = (no % 2 ? .95 : .05) * W; } }
  a.sx = a.on === 'air' ? (a.dir = no % 2 ? -1 : 1, a.dir > 0 ? -a.size * .4 - no * 40 : W + a.size * .4 + no * 40) : clamp(num(o.across, rnd(.25, .75)), 0, 1) * W; a.sy = H * a.high;
  return a;
}
function stepActor(a, dt) {
  a.age += dt; a.hidden = false; MOVES[a.on](a, dt);
  a.stride += a.v * dt * 11 / Math.max(14, a.size);
  if (a.step) safe(a.w, () => a.step(a, dt));
  need(Number.isFinite(a.x) && Number.isFinite(a.y), 'x and y have to stay numbers');
  if (a.life && a.age > a.life) a.over = true;
  a.look -= dt;
  if (a.look <= 0 && !a.hidden && a.on !== 'sky' && a.on !== 'air' && (a.meets || a.shakes)) { // who is close?
    a.look = .15; const reach = a.size * .3;
    for (const [o, t] of a.met) if (now - t > 5) a.met.delete(o);
    const meet = (kind, r, f) => { for (const o of all(kind)) if (o !== a && !a.met.has(o) && Math.hypot(o.x - a.x, (o.y - a.y) * 1.2) < r) { a.met.set(o, now); safe(a.w, () => f(a, o)); } };
    if (a.meets) for (const k in a.meets) { need(typeof a.meets[k] === 'function', `meets.${k} has to be a function (me, other)`); meet(k, reach + (KIND[k] ? KIND[k].r : { house: 26, tree: 14, hill: 60, lake: 90, train: 24 }[k] || 14), a.meets[k]); }
    if (a.shakes) for (const k of ['house', 'person', 'tree', 'car']) for (const o of all(k)) if (!a.met.has(o) && dist(o, a) < a.size * .7) { a.met.set(o, now); o.jump(); }
  }
}
const upOf = a => { const h = (now - a.hop) / .6; return a.rise + a.lift + (h > 0 && h < 1 ? Math.sin(h * Math.PI) * (14 + a.size * .25) : 0); };
const growth = a => pop(a.age / .5) * (a.over ? Math.max(0, 1 - (now - a.end) / .35) : 1);
function paintActor(a, g, k) { safe(a.w, () => { g.scale(k * a.dir, k); g.lineCap = g.lineJoin = 'round'; a.draw(g, a); }, g); }
function drawActor(a) { // on the land: the engine does place, distance, shadow and direction
  const q = proj(a.x, a.y), k = q.k * growth(a); if (k <= 0 || a.hidden || q.x < -a.size * 2 || q.x > W + a.size * 2 || q.d < -a.size * 2) return;
  const up = upOf(a) * k, wet = a.on === 'lake' || a.on === 'river' || a.on === 'water';
  ctx.save(); ctx.translate(q.x, q.y);
  if (a.flat) { ctx.scale(1, q.f); paintActor(a, ctx, k); ctx.restore(); return; }
  if (a.shadow !== false && !a.rise && !wet) { ctx.fillStyle = '#5a4a7026'; ctx.beginPath(); ctx.ellipse(0, 0, num(a.width, a.size * .7) * .5 * k, Math.min(12, a.size * .09 + 1.5) * k, 0, 0, TAU); ctx.fill(); }
  if (wet && season !== WINTER) { ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.ellipse(0, 1, (num(a.width, a.size * .7) * .5 + Math.sin(now * 3) * 2) * k, a.size * .1 * k + 2, 0, 0, TAU); ctx.stroke(); }
  ctx.translate(0, -up); paintActor(a, ctx, k); ctx.restore();
}
function drawFlyer(a) {
  const k = growth(a); if (k <= 0) return;
  if (a.on === 'air' && a.shadow !== false) { ctx.fillStyle = '#5a4a7018'; ctx.beginPath(); ctx.ellipse(a.sx + 20, a.sy + H * .27, a.size * .4, a.size * .08, 0, 0, TAU); ctx.fill(); }
  ctx.save(); ctx.translate(a.sx, a.on === 'sky' ? H - HZ + 10 - a.lift : a.sy - upOf(a)); paintActor(a, ctx, k); ctx.restore();
}
function hitActor(a, p) {
  if (a.hidden || a.over || a.on === 'sky' || a.flat) return false;
  const q = a.on === 'air' ? { x: a.sx, y: a.sy + a.size * .5, k: 1, d: 0 } : proj(a.x, a.y), w = Math.max(20, num(a.width, a.size * .7) * .5 * q.k), h = Math.max(36, a.size * q.k), y = q.y - (a.on === 'air' ? 0 : upOf(a) * q.k);
  return q.d < EDGE() && Math.abs(p.x - q.x) < w && p.y < y + 10 && p.y > y - h - 6;
}

/* ---------- weather: always over the whole picture ---------- */
const AREA = () => clamp(W * H / 330000, 1, 2.5); // a bigger screen needs more of it
/* The n-th of m places that fill the picture evenly, with a little disorder */
function scatter(n, m) { const c = Math.max(1, Math.round(Math.sqrt(m * W / H))), r = Math.ceil(m / c), row = Math.floor(n / c); return { x: ((n % c) + rnd(.1, .9)) / (row === r - 1 ? m - row * c : c) * W, y: (row + rnd(.1, .9)) / r * H }; }
function stepWeather(w, dt) { for (const p of w.drops) { const f = p.of; p.age += dt; p.y += f.fall * p.z * dt; p.x += (f.wind + Math.sin(p.age * 2 + p.no) * f.wiggle) * dt; const m = f.size + 5; if (p.y > H + m) { p.y = -m; p.x = rnd(W); } else if (p.y < -m) { p.y = H + m; p.x = rnd(W); } if (p.x > W + m) { p.x = -m; p.y = rnd(H); } else if (p.x < -m) { p.x = W + m; p.y = rnd(H); } } }
function drawWeather(w) {
  for (const f of w.veils) safe(w, () => { ctx.globalAlpha = .6; f(ctx, W, H); });
  for (const p of w.drops) safe(w, () => { ctx.translate(p.x, p.y); ctx.scale(p.z, p.z); p.of.draw(ctx, p); }); }

/* ---------- looks: change how something looks that is there already ---------- */
const val = (v, o, or) => typeof v === 'function' ? num(v(o), or) : num(v, or);
const looksFor = kinds => wishes.flatMap(w => w.looks.filter(l => kinds.includes(l.kind)).map(l => ({ w, l })));
function dressed(kinds, q, dir, o, plain) {
  const on = looksFor(kinds); if (!on.length) { plain(); return; }
  ctx.save(); let hide = false; ctx.translate(q.x, q.y);
  for (const { w, l } of on) safe(w, () => { l.now = [val(l.lift, o, 0), val(l.turn, o, 0), clamp(val(l.size, o, 1), .05, 8)]; });
  for (const { l } of on) if (l.now) { ctx.translate(0, -l.now[0] * q.k); ctx.rotate(l.now[1]); ctx.scale(l.now[2], l.now[2]); hide ||= !!(l.hide || l.draw); }
  if (!hide) { ctx.save(); ctx.translate(-q.x, -q.y); plain(); ctx.restore(); }
  for (const { w, l } of on) for (const f of [l.draw, l.over]) if (f) safe(w, () => { ctx.scale(q.k * dir, q.k); ctx.lineCap = ctx.lineJoin = 'round'; f(ctx, o); });
  ctx.restore();
}
const itemKinds = i => [i.kind, ...(isHome(i) ? ['house'] : isTree(i) ? ['tree'] : [])];
const folkKinds = f => f.kind === 'car' ? ['car'] : f.kind === 'bike' ? ['bike', 'person'] : f.kind === 'scoot' ? ['scooter', 'person'] : ['person'];

/* ---------- the object every wish gets ---------- */
const LOOKS = ['train', 'house', 'tree', 'person', 'car', 'bike', 'scooter', 'hill', 'duck', ...Object.keys(KIND)], SPEEDS = ['train', 'person', 'plane', 'water', 'land'], EVENTS = ['build', 'track', 'night', 'day', 'season', 'tap'];
const SOUNDS = ['pop', 'hop', 'boing', 'honk', 'quack', 'boom', 'jingle', 'toot'];
const place = p => { need(p && Number.isFinite(p.x) && Number.isFinite(p.y), 'a place {x, y} is missing'); return p; };
function gameFor(w) {
  return Object.freeze({
    get time() { return now; }, get season() { return season; }, get night() { return night; }, get width() { return W; }, get height() { return H; },
    add(o) {
      need(o && typeof o.draw === 'function', 'add({...}) needs draw(g, me)'); need(HOMES.includes(o.on ?? 'land'), `on has to be one of: ${HOMES.join(', ')}`);
      if (o.chase) need(typeof o.chase === 'string', 'chase has to be a kind such as "person"');
      const n = clamp(Math.round(num(o.count, 1)), 1, 40), made = [];
      for (let i = 0; i < n && w.actors.length < 60; i++) { const a = newActor(w, { ...o, on: o.on ?? 'land' }, w.actors.length); w.actors.push(a); made.push(a); if (o.start) o.start(a); }
      return o.count ? made : made[0] || newActor(w, { ...o, on: o.on ?? 'land' }, 0);
    },
    weather(o) { need(o && (typeof o.draw === 'function' || typeof o.all === 'function'), 'weather({...}) needs draw(g, p) or all(g, w, h)'); if (typeof o.all === 'function') w.veils.push(o.all); if (!o.draw) return; const of = { ...o, fall: num(o.fall, 90), wind: num(o.wind, 0), wiggle: num(o.wiggle, 12), size: num(o.size, 12) }; if (Math.abs(of.fall) + Math.abs(of.wind) < 5) of.wind = 15; for (let i = 0, n = Math.round(clamp(num(o.count, 60), 1, 200) * AREA()); i < n && w.drops.length < 400; i++) w.drops.push({ of, no: w.drops.length, ...scatter(i, n), z: rnd(.6, 1.15), age: rnd(9) }); },
    look(kind, o) { need(LOOKS.includes(kind), `look(): the kind has to be one of: ${LOOKS.join(', ')}`); need(o && typeof o === 'object', 'look(kind, {...})'); w.looks = w.looks.filter(l => l.kind !== kind); w.looks.push({ ...o, kind }); },
    speed(kind, f) { need(SPEEDS.includes(kind), `speed(): the kind has to be one of: ${SPEEDS.join(', ')}`); w.speeds[kind] = clamp(num(f, 1), 0, 8); },
    on(name, f) { need(EVENTS.includes(name), `on(): the event has to be one of: ${EVENTS.join(', ')}`); need(typeof f === 'function', 'on(event, function)'); w.ears.push([name, f]); },
    all(kind) { return all(kind); }, near(kind, p, max) { return near(kind, place(p), max); }, mine() { return w.actors.filter(a => !a.over); },
    place(across, down) { return unproj({ x: clamp(across, -.2, 1.2) * W, y: H - HZ * (1 - clamp(num(down, .5), .06, 1)) }); },
    isWater(p) { return riverDist(place(p)) < RIVER_R + 4; },
    build(kind, p) { need(KIND[kind], `build(): the kind has to be one of: ${Object.keys(KIND).join(', ')}`); p = p ? place(p) : spot({}); const o = free(kind, p.x, p.y) ? addItem(kind, p.x, p.y) : growNear(p, kind, 30); if (o) w.made.push(o); return o ? handle(o, kind) : null; },
    lay(points) { // tracks, as if a finger had drawn them
      need(Array.isArray(points) && points.length > 1, 'lay() needs a list of places'); const id = {}, on = points.slice(0, 400).map(p => proj(place(p).x, p.y));
      const old = new Set(tracks); startStroke(id, on[0]); for (let i = 1; i < on.length; i++) for (let k = 1; k <= 8; k++) moveStroke(id, { x: on[i - 1].x + (on[i].x - on[i - 1].x) * k / 8, y: on[i - 1].y + (on[i].y - on[i - 1].y) * k / 8 }); endStroke(id); w.made.push(...tracks.filter(t => !old.has(t)));
    },
    setNight(yes) { if (!!festival !== !!yes) switchNight(); }, setSeason(n) { n = ((Math.round(num(n, 0)) % 4) + 4) % 4; if (n !== season) { fadeFrom = season; fadeAt = now; season = n; } },
    stars(p, n = 10, colours) { place(p); puff(p.x, p.y, clamp(n, 1, 60), colours); }, firework(across = .5, down = .25) { firework(clamp(across, 0, 1) * W, clamp(down, 0, 1) * H); },
    sound(name, v) { if (name === 'note') sfx.note(clamp(num(v, .5), 0, 1)); else { need(SOUNDS.includes(name), `sound(): one of: note, ${SOUNDS.join(', ')}`); name === 'toot' ? sfx.toot(0) : sfx[name](); } },
  });
}
const tell = (name, o) => { for (const w of [...wishes]) for (const [n, f] of w.ears) if (n === name) safe(w, () => f(o)); };

/* ---------- putting a wish in and taking it out ---------- */
/* Names of the page and of the game that a wish must not touch. Using one is an error that Claude gets to read and mend. */
const HIDDEN = ('window,self,globalThis,top,parent,frames,document,location,navigator,fetch,XMLHttpRequest,WebSocket,claude,localStorage,sessionStorage,indexedDB,setTimeout,setInterval,requestAnimationFrame,Function,'
  + 'wishes,ctx,canvas,cam,W,H,HZ,now,night,season,items,tracks,folk,hills,rivers,lakes,air,parts,decor,proj,unproj,addItem,sfx,puff,sparks,strokes,festival,day').split(',');
let handed = null;
function build(name, code) {
  let wrong = ''; handed = null;
  const caught = e => { wrong = e.message || 'syntax error'; e.preventDefault(); };
  addEventListener('error', caught);
  const s = document.createElement('script');
  s.textContent = `{ const ${HIDDEN.map(n => n + ' = undefined').join(', ')}; handed = (\n${code}\n); }`;
  document.head.append(s); s.remove(); removeEventListener('error', caught);
  need(!wrong, wrong); need(handed && typeof handed === 'object', 'the code has to be one object in braces');
  need(typeof handed.start === 'function', 'the object needs start(game)');
  for (const k of ['things', 'sky', 'land', 'draw']) need(!(k in handed), `${k}() is not part of a wish; use game.add({...}) or game.weather({...}) in start(game)`);
  const w = { name, code, parts: handed, bad: '', cost: 0, slow: 0, actors: [], drops: [], veils: [], looks: [], speeds: {}, ears: [], made: [], icon: null, empty: 0 };
  w.game = gameFor(w);
  // try it out of sight: two seconds of moving and one picture of everything
  safe(w, () => w.parts.start(w.game));
  for (let i = 0; i < 60 && !w.bad; i++) { stepWish(w, 1 / 30); now += 1e-6; }
  const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d', { willReadFrequently: true }), one = w.actors[0];
  const shoot = (f, size) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 300, 300); const k = 150 / size; g.translate(150, 225); safe(w, () => { g.scale(k, k); g.lineCap = g.lineJoin = 'round'; f(g); }, g); return w.bad ? null : trim(c, g); };
  for (const a of new Map(w.actors.map(a => [a.draw, a])).values()) if (!w.bad) { const box = shoot(g => a.draw(g, a), a.size); if (!w.bad && !box) w.bad = 'draw(g, me) painted nothing near the ground point (0, 0)'; else if (a === one) w.icon = box; }
  if (!w.icon && w.drops[0] && !w.bad) w.icon = shoot(g => w.drops[0].of.draw(g, w.drops[0]), 12);
  for (const f of w.veils) if (!w.bad) { // it has to reach all of the picture, or it is no weather
    let t = 0; const was = now; try { for (let i = 0; i < 40 && !w.bad; i++) { now = was + i * .13; safe(w, () => { g.setTransform(300 / W, 0, 0, 300 / H, 0, 0); if (!i) g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round'; f(g, W, H); }, g); } } finally { now = was; }
    const d = g.getImageData(0, 0, 300, 300).data; for (let i = 3 + 300 * 4 * 180; i < d.length; i += 16) if (d[i] > 2) t++;
    if (!w.bad && !t) w.bad = 'weather all(g, w, h) painted only the top of the picture; spread it over the whole height h';
  }
  for (const l of w.looks) for (const f of [l.draw, l.over]) if (f && !w.bad) { const o = all(l.kind)[0] || { kind: l.kind, x: 0, y: 0, dir: 1, i: 0, height: 30 }; const box = shoot(g => f(g, o), 30); w.icon ||= box; }
  if (w.bad) { // the next try begins without the houses and tracks of this one
    const why = w.bad; for (const o of w.made) { if (o.pts) o.leaving ||= now; else o.gone ||= now; } clear(w); throw Error(why);
  }
  w.cost = 0; w.done = false; w.empty = 0; for (const a of w.actors) a.age = 0; return w;
}
function trim(c, g) { // cut out what was painted, for the button that takes the wish away
  const d = g.getImageData(0, 0, 300, 300).data; let l = 300, t = 300, r = -1, b = -1;
  for (let y = 0; y < 300; y += 2) for (let x = 0; x < 300; x += 2) if (d[(y * 300 + x) * 4 + 3] > 24) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (r < 0) return null; const s = Math.max(r - l, b - t, 8) + 4, o = document.createElement('canvas'); o.width = o.height = 88;
  o.getContext('2d').drawImage(c, (l + r) / 2 - s / 2, (t + b) / 2 - s / 2, s, s, 0, 0, 88, 88); return o;
}
function clear(w) { w.bad = ''; if (typeof w.parts.stop === 'function') safe(w, () => w.parts.stop(w.game)); w.actors = []; w.drops = []; w.veils = []; w.looks = []; w.speeds = {}; w.ears = []; }
function drop(w) { if (!wishes.includes(w)) return; wishes = wishes.filter(o => o !== w); for (const a of w.actors) if (!a.hidden && a.on !== 'sky' && a.on !== 'air') puff(a.x, a.y - a.size * .4, 10); clear(w); onWishes(); }
function admit(w) { wishes.push(w); while (wishes.length > 10) drop(wishes[0]); onWishes(); }
function stepWish(w, dt) {
  if (typeof w.parts.step === 'function' && safe(w, () => w.parts.step(dt, w.game)) === 'done') w.done = true;
  for (const a of w.actors) safe(w, () => { if (a.over) { a.end ??= now; if (now - a.end > .35) a.off = true; } else stepActor(a, dt); });
  w.actors = w.actors.filter(a => !a.off); stepWeather(w, dt);
  // all its things are gone: so is the wish, unless it also changes the weather or the game
  if (w.actors.length || w.drops.length || w.veils.length || w.looks.length || w.ears.length || Object.keys(w.speeds).length) w.empty = 0; else if ((w.empty += dt) > (w.had ? .5 : 5)) w.done = true;
  if (w.actors.length) w.had = true;
}

/* ---------- the places where the wishes meet the game ---------- */
{
  const was = { update, stepTrain, stepFolk, stepAir, stepNature, listNature, drawHaze, drawSky, drawAir, drawLights, drawAirLights, drawItem, drawFolk, drawCar, drawHill, drawDuckAt, tap, addItem, endStroke, newLand };
  const pace = kind => wishes.reduce((f, w) => f * (w.speeds[kind] ?? 1), 1), on = f => { for (const w of wishes) for (const a of w.actors) f(a, w); };
  let wasNight = false, wasSeason = season;
  update = dt => {
    cam += H * ROLL * dt * (pace('land') - 1); was.update(dt);
    if (!!festival !== wasNight) { wasNight = !!festival; tell(wasNight ? 'night' : 'day'); } if (season !== wasSeason) { wasSeason = season; tell('season', season); }
    for (const w of [...wishes]) {
      stepWish(w, dt); w.slow = w.cost > 25 ? w.slow + 1 : Math.max(0, w.slow - 1); w.cost = 0;
      if (w.slow > 45) w.bad = 'too slow'; if (w.bad) console.warn('wish', w.name, w.bad); if (w.bad || w.done) drop(w);
    }
  };
  stepTrain = (t, dt) => was.stepTrain(t, dt * pace('train')); stepFolk = dt => was.stepFolk(dt * pace('person')); stepAir = dt => was.stepAir(dt * pace('plane')); stepNature = dt => was.stepNature(dt * pace('water'));
  listNature = list => { was.listNature(list); on(a => { if (!a.flat && a.on !== 'air' && a.on !== 'sky') list.push({ y: a.y, f: () => drawActor(a) }); }); };
  drawSky = () => { was.drawSky(); on(a => { if (a.on === 'sky') drawFlyer(a); }); };
  drawHaze = () => { on(a => { if (a.flat && a.on !== 'air' && a.on !== 'sky' && cam - a.y < EDGE()) drawActor(a); }); was.drawHaze(); };
  drawAir = () => { was.drawAir(); on(a => { if (a.on === 'air') drawFlyer(a); }); for (const w of wishes) drawWeather(w); };
  drawLights = list => was.drawLights(list.filter(d => !(d.item && looksFor(itemKinds(d.item)).length) && !(d.c && looksFor(['train']).length)));
  drawAirLights = () => {
    was.drawAirLights(); ctx.globalCompositeOperation = 'lighter';
    on((a, w) => { if (!a.glow || a.hidden) return; const q = a.on === 'air' ? { x: a.sx, y: a.sy, k: 1, d: 0 } : a.on === 'sky' ? { x: a.sx, y: H - HZ - a.size / 2, k: 1, d: 0 } : proj(a.x, a.y); if (q.d < EDGE()) safe(w, () => glow(q.x, q.y - (a.on === 'air' ? 0 : upOf(a) + a.size * .5) * q.k, a.size * .9 * q.k, a.size * .9 * q.k, /^\d+, ?\d+, ?\d+$/.test(a.glow) ? a.glow : '255,210,120', .5 * night)); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  };
  drawItem = i => dressed(itemKinds(i), proj(i.x, i.y), 1, handle(i, i.kind), () => was.drawItem(i));
  drawFolk = f => dressed(folkKinds(f), proj(f.x, f.y), f.face || 1, handle(f, folkKinds(f)[0]), () => was.drawFolk(f));
  drawHill = h => dressed(['hill'], proj(h.x, h.y), 1, handle(h, 'hill'), () => was.drawHill(h));
  drawCar = (t, c) => { const q = { ...c.p }; dressed(['train'], q, Math.cos(c.a) < 0 ? -1 : 1, { kind: 'train', x: c.x, y: c.y, i: c.i, n: t.train.n, angle: c.a, dir: Math.cos(c.a) < 0 ? -1 : 1, height: 24 }, () => was.drawCar(t, c)); };
  drawDuckAt = (q, way, up) => dressed(['duck'], q, way, { kind: 'duck', x: q.x, y: q.y, dir: way, height: 20 }, () => was.drawDuckAt(q, way, up));
  addItem = (kind, x, y) => { const o = was.addItem(kind, x, y); if (o && wishes.length) tell('build', handle(o, kind)); return o; };
  endStroke = id => { const s = strokes.get(id); was.endStroke(id); if (s && tracks.includes(s.t) && !s.t.live) tell('track', handle(s.t, 'track')); };
  tap = p => {
    for (const w of [...wishes].reverse()) for (const a of w.actors) if (hitActor(a, p)) {
      a.jump(); if (a.tap) safe(w, () => a.tap(a)); else sfx.boing(); sparks({ x: p.x, y: p.y, k: 1 }, 9); return;
    }
    tell('tap', unproj(p)); was.tap(p);
  };
  newLand = () => { for (const w of [...wishes]) drop(w); was.newLand(); };
}
