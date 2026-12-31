'use strict';
/* People on foot, on bicycles, on kick scooters and in cars. They come out of the houses, look around and go in again. */
const MAX_FOLK = 32;
const SPEED = { walk: 15, scoot: 36, bike: 48, car: 60 };
const SKIN = ['#f3c9a5', '#e0a97e', '#b97f56', '#8a5a3c'], HAIR = ['#3a2a24', '#6b4530', '#c08a45', '#2b2b33', '#a9a29c'];
let folk = [], folkIn = 0;

const isHome = i => !i.gone && KIND[i.kind].r > 15;
/* A straight way that stays out of water, hills and buildings */
function clearWay(a, b) {
  const n = Math.ceil(dist(a, b) / 12);
  for (let k = 1; k <= n; k++) {
    const p = { x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n };
    if (riverDist(p) < RIVER_R + 9) return false;
    if (hills.some(h => Math.abs(p.x - h.x) < HILL.w + 8 && p.y > h.y - 40 && p.y < h.y + 8)) return false;
    if (items.some(i => isHome(i) && Math.abs(p.x - i.x) < KIND[i.kind].r + 3 && p.y > i.y - 26 && p.y < i.y + 5)) return false;
  }
  return true;
}
const doorOf = i => ({ x: i.x - 6, y: i.y + 9 });

function addFolk() {
  const near = items.filter(i => isHome(i) && !i.from && now - i.born > 1 && cam - i.y < EDGE() * .75 && cam - i.y > 5 && i.x > 0 && i.x < W);
  if (!near.length || folk.length >= Math.min(MAX_FOLK, 1 + near.length * .9)) return;
  const at = doorOf(pick(near));
  if (tracks.some(t => t.pts.some(p => dist(p, at) < 18)) || riverDist(at) < RIVER_R + 9) return;
  const ride = Math.random(), kind = ride < .33 ? 'walk' : ride < .56 ? 'bike' : ride < .75 ? 'scoot' : 'car';
  folk.push({ ...at, kind, model: Math.floor(rnd(3)), kid: kind !== 'car' && Math.random() < .35, top: pick(ROOFS), legs: pick(['#4a5a78', '#6b4f45', '#3f6f6a', '#5a4a70']), skin: pick(SKIN), hair: pick(HAIR), hat: Math.random() < .3 && pick(ROOFS),
    paint: pick(ROOFS), to: null, home: false, wait: rnd(.2, .8), step: rnd(TAU), face: 1, v: 0, born: now, gone: 0, hop: -9, trips: Math.floor(rnd(3, 8)) });
}
function whereTo(f) {
  if (--f.trips < 0) { // time to go in
    for (const i of items.filter(i => isHome(i) && dist(i, f) < 260).sort((a, b) => dist(a, f) - dist(b, f)).slice(0, 5)) if (clearWay(f, doorOf(i))) { f.home = true; return doorOf(i); }
  }
  for (let k = 0; k < 10; k++) {
    const a = rnd(TAU), d = rnd(50, f.kind === 'walk' ? 150 : 300), b = { x: f.x + Math.cos(a) * d, y: f.y + Math.sin(a) * d * (f.kind === 'car' ? .4 : .7) };
    if (b.x > 10 && b.x < W - 10 && b.y < cam - 12 && clearWay(f, b)) return b;
  }
  return null;
}
function stepFolk(dt) {
  folkIn -= dt; if (folkIn <= 0) { folkIn = .8; addFolk(); }
  const wagons = tracks.flatMap(t => t.train ? cars(t) : []);
  for (const f of folk) {
    if (f.gone) continue;
    if (f.wait > 0) f.wait -= dt;
    else if (!f.to) { f.to = whereTo(f); if (!f.to) f.wait = 1; }
    let go = f.wait <= 0 && f.to ? SPEED[f.kind] * (f.kid ? .85 : 1) : 0, a = f.to ? Math.atan2(f.to.y - f.y, f.to.x - f.x) : 0;
    let c = null, cd = 62;
    for (const w of wagons) { const d = dist(w, f); if (d < cd) { cd = d; c = w; } }
    if (c && cd < 30) { a = Math.atan2(f.y - c.y, f.x - c.x); go = 70; f.wait = 0; } // out of the way!
    else if (c && go && Math.cos(Math.atan2(c.y - f.y, c.x - f.x) - a) > -.2) go = 0; // let the train pass
    f.v += (go - f.v) * Math.min(1, dt * 7);
    if (f.v > .5 && go) {
      f.x += Math.cos(a) * f.v * dt; f.y += Math.sin(a) * f.v * dt; if (Math.abs(Math.cos(a)) > .15) f.face = Math.sign(Math.cos(a));
    }
    f.step += f.v * dt * (f.kind === 'walk' ? .55 : f.kind === 'bike' ? .16 : .13);
    if (f.to && dist(f, f.to) < 3) { f.to = null; f.wait = rnd(.4, 2.6); if (f.home) f.gone = now; }
  }
  folk = folk.filter(f => (!f.gone || now - f.gone < .4) && cam - f.y < EDGE() * 1.05);
}
const folkAt = p => folk.find(f => { const q = proj(f.x, f.y); return !f.gone && q.d < EDGE() && Math.hypot(p.x - q.x, p.y - q.y + 13 * q.k) < 19; });
function greet(f) {
  f.hop = now; const q = proj(f.x, f.y); sparks({ x: q.x, y: q.y - 24 * q.k, k: q.k }, 6);
  if (f.kind === 'walk') sfx.hop(); else if (f.kind === 'car') sfx.honk(); else { sfx.note(.88); setTimeout(() => sfx.note(.88), 130); } // ring ring
}

/* A small car from the side, driving to the right: hatchback, van or pickup */
function drawAuto(f) {
  const glass = night > .5 ? '#ffe27a' : '#6fa9c4', dark = mix(f.paint, '#3a2a50', .2), jolt = f.v > 3 ? Math.sin(f.step * 5) * .25 : 0;
  ctx.save(); ctx.translate(0, jolt);
  if (f.model === 1) { // van
    ctx.beginPath(); ctx.roundRect(-14, -15, 25, 12.5, [3, 5, 1, 2]); ctx.fillStyle = f.paint; ctx.fill(); rr(ctx, 4, -8.5, 10, 6, [1, 3, 2, 1], f.paint);
    poly(ctx, glass, [5, -12.5], [8.5, -12.5], [10.5, -9.5], [5, -9.5]); rr(ctx, -4, -13.2, 6.5, 4.6, 1.2, glass); rr(ctx, -14, -7.3, 27.5, 1.6, .5, '#fffaf0');
  } else {
    const [a, b, c, d] = f.model ? [-3, 0, 5, 9] : [-11.5, -8, 3.5, 8];
    poly(ctx, dark, [a, -8.5], [b, -14], [c, -14], [d, -8.5]);
    if (f.model) { rr(ctx, -14, -10, 12, 3, 1, dark); rr(ctx, -11.5, -12, 7, 3.5, 1, '#c9905c'); } // pickup with a crate
    else { poly(ctx, glass, [a + 3.2, -9.3], [b + 1.6, -12.6], [-3.6, -12.6], [-3.6, -9.3]); }
    poly(ctx, glass, [f.model ? 1.4 : -1, -9.3], [f.model ? 1.4 : -1, -12.6], [c - .6, -12.6], [d - 2.6, -9.3]);
    rr(ctx, -14, -9, 28, 6.5, [2.5, 4, 2, 2], f.paint);
  }
  rr(ctx, 12, -7.5, 2.2, 2.4, 1, '#fff3b0'); rr(ctx, -14.2, -7.5, 1.7, 2.4, .8, '#ff5a48'); rr(ctx, -14, -3.8, 28, 1.6, .8, dark);
  ctx.restore();
  for (const x of [-8.5, 8]) {
    ctx.fillStyle = '#2f333d'; ctx.beginPath(); ctx.arc(x, -2.9, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c3ccd4'; ctx.beginPath(); ctx.arc(x, -2.9, 1.5, 0, TAU); ctx.fill();
  }
}

function drawFolk(f) {
  const q = proj(f.x, f.y), s = q.k * (f.gone ? Math.max(0, 1 - (now - f.gone) / .35) : pop((now - f.born) / .4)) * (f.kid ? .8 : 1) * 1.3;
  if (s <= 0 || q.x < -30 || q.x > W + 30) return;
  const h = now - f.hop, up = h < .4 ? Math.sin(h / .4 * Math.PI) * 12 : 0, moving = f.v > 3, sw = Math.sin(f.step);
  const line = (w, c, ...p) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
  const ring = (x, y, r, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); };
  const body = (x, y, lean) => { // from the hips up
    ctx.save(); ctx.translate(x, y); ctx.rotate(lean);
    rr(ctx, -3.1, -8.5, 6.2, 9.5, 2.8, f.top);
    ctx.fillStyle = f.skin; ctx.beginPath(); ctx.arc(.3, -11.8, 3.6, 0, TAU); ctx.fill();
    const wool = season === 3 && (f.hat || f.paint); // hat and scarf in winter
    ctx.fillStyle = wool || f.hat || f.hair; ctx.beginPath(); ctx.arc(0, -12.4, 3.9, Math.PI * .93, TAU * .985); if (!f.hat && !wool) ctx.arc(-1.6, -11.4, 2.6, -.6, Math.PI * .8); ctx.fill();
    if (wool) { rr(ctx, -4, -13.6, 8, 2, 1, '#fffaf0'); ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(0, -16.8, 1.7, 0, TAU); ctx.fill(); rr(ctx, -3.3, -9.2, 6.6, 2.2, 1.1, wool); rr(ctx, -4.6, -8.6, 2.2, 5, 1, wool); }
    else if (f.hat) rr(ctx, -.5, -13.3, 6, 1.5, .7, f.hat);
    ctx.restore();
  };
  ctx.save(); ctx.translate(q.x, q.y);
  ctx.fillStyle = '#5a4a7026'; ctx.beginPath(); ctx.ellipse(0, 0, (f.kind === 'walk' ? 5 : f.kind === 'car' ? 15 : 10) * s, 2.4 * s, 0, 0, TAU); ctx.fill();
  ctx.scale(s * f.face, s); ctx.translate(0, -up); ctx.lineCap = ctx.lineJoin = 'round';
  const arm = mix(f.top, '#3a2a50', .18);
  if (f.kind === 'walk') {
    const k = moving ? sw * 3.4 : 0, bob = moving ? Math.abs(Math.cos(f.step)) * .8 : 0;
    line(2.5, mix(f.legs, '#2a2040', .2), [0, -7 - bob], [-k, -.8]); line(2.5, f.legs, [0, -7 - bob], [k, -.8]);
    line(2, arm, [0, -14 - bob], [k * 1.1 - .5, -8.6 - bob]);
    body(0, -7 - bob, 0);
    line(2, arm, [0, -13.500 - bob], [-k * 1.1 + .5, -8.2 - bob]);
  } else if (f.kind === 'skate') { // one leg glides, the other pushes; a tap makes a twirl
    ctx.scale(h < .4 ? Math.cos(h / .4 * TAU) : 1, 1); const k = sw * 5;
    line(2.4, mix(f.legs, '#2a2040', .2), [-.5, -8], [-2 - Math.max(0, k), -1.8 - Math.max(0, k) * .5]); line(2.4, f.legs, [-.5, -8], [1.5 + Math.max(0, -k) * .4, -1.8]);
    line(1.2, '#6d7a8c', [-1.5, -.2], [4.5, -.2]); line(2, arm, [0, -14.5], [-5.5, -12 + k * .4]); body(-.5, -8, .14); line(2, arm, [.8, -14.5], [6, -12 - k * .4]);
  } else if (f.kind === 'car') drawAuto(f);
  else if (f.kind === 'bike') {
    const px = Math.cos(f.step) * 2, py = Math.sin(f.step) * 2;
    ring(-6.8, -4.8, 4.3, '#3b3f4a', 1.4); ring(6.8, -4.8, 4.3, '#3b3f4a', 1.4);
    line(2, mix(f.legs, '#2a2040', .25), [-2.6, -12], [1.500 - px * .3, -8.500 - py * .5], [-px, -4.6 - py]);
    line(1.6, f.paint, [-6.8, -4.8], [-2.8, -10.4], [4.8, -10.8], [0, -4.6], [-6.8, -4.8]); line(1.6, f.paint, [-2.8, -10.4], [0, -4.6]);
    line(1.6, f.paint, [6.8, -4.8], [4.500, -12.8]); line(1.8, '#3b3f4a', [3.4, -13], [5.8, -13.4]); line(2, '#3b3f4a', [-4.4, -11.2], [-1.4, -11.2]);
    line(2.3, f.legs, [-2.6, -12], [2 + px * .3, -8.500 + py * .5], [px, -4.6 + py]);
    body(-2.6, -11.800, .3); line(2, arm, [-.4, -17.800], [4.600, -13.600]);
  } else {
    const kick = moving ? Math.max(0, sw) : 0;
    line(1.8, f.paint, [-6.500, -2.6], [5.800, -2.6], [7.200, -2.200]); line(1.6, '#8b93a3', [7, -2.4], [5.2, -13.500]); line(1.8, '#3b3f4a', [3.8, -13.500], [6.4, -13.900]);
    for (const x of [-7, 7.4]) { ctx.fillStyle = '#3b3f4a'; ctx.beginPath(); ctx.arc(x, -1.7, 1.8, 0, TAU); ctx.fill(); }
    line(2.4, mix(f.legs, '#2a2040', .2), [-1.4, -9.800], [-2 - kick * 5, kick ? -1 : -3.6]);
    line(2.4, f.legs, [-1.4, -9.800], [.6, -3.6]);
    body(-1.4, -9.500, .1); line(2, arm, [-.7, -15.800], [4.6, -13.300]);
  }
  ctx.restore();
}
