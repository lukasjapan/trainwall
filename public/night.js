'use strict';
/* How long day and night last, and the lights after dark. */
const FEST_LENGTH = 10000;  // track to lay before the night festival
const DAY_TIME = 100;       // a day lasts at least this many seconds, however fast they draw
const FEST_TIME = 55;       // seconds of night
const NIGHTFALL = 9;        // seconds for night to fall, and to lift again
const EVENING = 14;         // seconds for the evening light to come or go

let fall = NIGHTFALL;
function switchNight() { // now, from a phone
  fall = 2.5; if (festival) { festival = 0; laid = day = 0; } else startFestival();
}
function nextSeason() { fadeFrom = season; fadeAt = now; season = (season + 1) % 4; sfx.jingle(); }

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
let beamImg;
function beam() { // a cone that widens and fades, with no hard edge
  if (beamImg) return beamImg;
  beamImg = document.createElement('canvas'); beamImg.width = beamImg.height = 128;
  const g = beamImg.getContext('2d'), d = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const l = x / 127, across = Math.abs(y - 63.5) / (13 + 50 * l), side = Math.max(0, 1 - across * across);
    d.data.set([255, 226, 150, 255 * side * side * (1 - l) ** 1.6 * Math.min(1, l * 12)], (y * 128 + x) * 4);
  }
  g.putImageData(d, 0, 0); return beamImg;
}
const AMBER = '255,176,72', BULBS = ['255,110,90', '90,230,200', '255,200,80', '190,140,255', '110,180,255', '255,120,180'];
const lamps = document.createElement('canvas'), lit = lamps.getContext('2d');
function drawLights(list) {
  // Lit windows go on a layer of their own, back to front, so whatever stands in front covers them
  if (lamps.width !== canvas.width || lamps.height !== canvas.height) { lamps.width = canvas.width; lamps.height = canvas.height; }
  lit.setTransform(1, 0, 0, 1, 0, 0); lit.clearRect(0, 0, lamps.width, lamps.height); lit.setTransform(S * DPR, 0, 0, S * DPR, 0, 0);
  const put = (img, x, y, w, h, op) => { lit.globalCompositeOperation = op; lit.drawImage(img, x, y, w, h); }, halos = [], edge = EDGE();
  // Headlights lie flat on the ground, so they go first and everything standing up covers them
  for (const { t, c } of list) if (c && !c.i && now - t.train.born > 1.2 && c.p.d < edge && !hills.some(h => hides(h, c.p))) {
    const cos = Math.cos(c.a), sin = Math.sin(c.a), at = (l, w) => proj(c.x + cos * l - sin * w, c.y + sin * l + cos * w);
    const o = at(15, 0), e = at(125, 0), w = at(15, 40);
    lit.save(); lit.globalAlpha = .6;
    lit.transform((e.x - o.x) / 128, (e.y - o.y) / 128, (w.x - o.x) / 64, (w.y - o.y) / 64, o.x, o.y);
    lit.drawImage(beam(), 0, -64); lit.restore();
  }
  for (const { item, hill, t, c } of list) {
    if (item) {
      const p = proj(item.x, item.y), k = p.k; if (p.d > edge || item.gone || item.from || now - item.born < .5 || p.x < -90 || p.x > W + 90) continue;
      const SPR = boxOf(item.kind), box = [p.x - SPR.w / 2 * k, p.y - SPR.up * k, SPR.w * k, (SPR.up + SPR.down) * k];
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
  ctx.globalAlpha = .88 * night; ctx.drawImage(lamps, 0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  for (const { p, item, c } of halos) {
    const k = p.k, far = night * (.45 + .55 * p.f); // a crowded horizon should not burn out
    if (c) {
      glow(p.x, p.y, 40 * k, 24 * k, AMBER, .14 * far);
      continue;
    }
    if (hills.some(h => hides(h, p))) continue;
    const { r, h } = KIND[item.kind];
    glow(p.x, p.y, r * 2.7 * k, r * 1.3 * k, AMBER, .34 * far); // on the ground
    glow(p.x, p.y - h * .4 * k, r * 1.9 * k, h * .85 * k, AMBER, .14 * far); // around the walls
    if (item.kind === 'ferris' || item.kind === 'carousel') for (let i = 0; i < 12; i++) {
      const big = item.kind === 'ferris', a = i * TAU / 12 + now * (big ? .35 : .8);
      glow(p.x + Math.cos(a) * (big ? 38 : 32) * k, p.y + (big ? -62 + Math.sin(a) * 38 : -36 + Math.sin(a) * 5) * k, 8 * k, 8 * k, BULBS[i % 6], .7 * night);
    }
  }
  natureLights();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
