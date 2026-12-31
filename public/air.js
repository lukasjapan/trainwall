'use strict';
/* Aeroplanes and helicopters. They fly over the screen, not over the land; tap one and it loops or spins. */
const AIR = { jet: { v: 95, r: 46 }, prop: { v: 62, r: 32 }, heli: { v: 48, r: 32 } };
let air = [], airIn = 5, airNo = Math.floor(rnd(3));

function stepAir(dt) {
  airIn -= dt;
  if (airIn <= 0) {
    airIn = rnd(11, 20);
    if (air.length < 3) {
      const kind = ['jet', 'heli', 'prop'][airNo++ % 3], dir = Math.random() < .5 ? 1 : -1;
      air.push({ kind, dir, x: dir > 0 ? -130 : W + 130, y: H * (kind === 'jet' ? rnd(.13, .24) : rnd(.2, .42)), v: AIR[kind].v, paint: pick(ROOFS), stay: kind === 'heli' ? rnd(4, 8) : 0, stop: rnd(.25, .75), t: rnd(9), trick: -9, blades: 0 });
    }
  }
  for (const a of air) {
    a.t += dt; a.blades += dt * 34;
    const hover = a.stay > 0 && (a.dir > 0 ? a.x > a.stop * W : a.x < a.stop * W); // a helicopter stops to have a look
    if (hover) a.stay -= dt;
    a.v += ((hover ? 0 : AIR[a.kind].v) - a.v) * Math.min(1, dt * 1.6);
    a.x += a.v * a.dir * dt;
  }
  air = air.filter(a => a.dir > 0 ? a.x < W + 150 : a.x > -150);
}
const airY = a => a.y + Math.sin(a.t * (a.kind === 'heli' ? 1.7 : .8)) * (a.kind === 'jet' ? 3 : 6);
const airAt = p => air.find(a => Math.hypot((p.x - a.x) * .8, p.y - airY(a)) < AIR[a.kind].r);
function airTrick(a) {
  if (now - a.trick < 1.5) return;
  a.trick = now; sparks({ x: a.x, y: airY(a), k: 1.2 }, 12);
  [.2, .5, .8].forEach((n, i) => setTimeout(() => sfx.note(n), i * 110));
}
/* Where it is and how it is turned: planes fly a loop, helicopters whirl round */
function airPose(a) {
  const u = clamp((now - a.trick) / 1.5, 0, 1), e = u < 1 ? u * u * (3 - 2 * u) : 0, y = airY(a);
  if (a.kind === 'heli') return { x: a.x, y: y - Math.sin(u * Math.PI) * 26, turn: a.v / AIR.heli.v * .12, wide: u < 1 ? Math.cos(e * TAU * 2) : 1 };
  return { x: a.x + Math.sin(e * TAU) * 55 * a.dir, y: y - (1 - Math.cos(e * TAU)) * 55, turn: -e * TAU, wide: 1 };
}

function drawAir() {
  const c = ctx;
  for (const a of air) {
    const { x, y, turn, wide } = airPose(a), big = AIR[a.kind].r;
    c.fillStyle = '#5a4a7018'; c.beginPath(); c.ellipse(x + 20, a.y + H * .27, big * .9, big * .16, 0, 0, TAU); c.fill();
    c.save(); c.translate(x, y); c.scale(a.dir * wide, 1); c.rotate(turn); c.lineCap = c.lineJoin = 'round';
    const dark = mix(a.paint, '#3a2a50', .22), glass = night > .5 ? '#ffe27a' : '#6fa9c4';
    if (a.kind === 'jet') {
      const trail = c.createLinearGradient(-150, 0, -42, 0); trail.addColorStop(0, '#ffffff00'); trail.addColorStop(1, '#ffffffb0');
      c.fillStyle = trail; c.fillRect(-150, -2, 108, 2.500); c.fillRect(-150, 5, 122, 2.500);
      poly(c, '#d5dce3', [4, -5], [-14, -20], [-20, -20], [-9, -5]);                       // the wing behind
      poly(c, a.paint, [-31, -6], [-45, -25], [-37, -25], [-19, -7]);                      // tail
      c.beginPath(); c.moveTo(-46, -7); c.lineTo(26, -8.500); c.quadraticCurveTo(44, -7, 46, 0); c.quadraticCurveTo(43, 7, 26, 7.500); c.lineTo(-20, 7.500); c.quadraticCurveTo(-40, 4, -46, -7); c.closePath();
      c.fillStyle = '#fbfcfd'; c.fill(); c.save(); c.clip(); c.fillStyle = a.paint; c.fillRect(-50, 2.500, 100, 2); c.fillStyle = '#d5dce3'; c.fillRect(-50, 4.500, 100, 4); c.restore();
      for (let i = 0; i < 8; i++) rr(c, -24 + i * 6.200, -4, 3.200, 3.600, 1.300, glass);
      poly(c, glass, [32, -5], [38, -4], [40, -1.500], [32, -1.500]);
      poly(c, mix(a.paint, '#ffffff', .15), [-36, -5], [-49, 1], [-44, 2], [-27, -3]);
      rr(c, -6, 9, 16, 7.500, 3.500, '#c3ccd4'); rr(c, 7, 9, 3.500, 7.500, 1.700, dark);
      poly(c, '#e6ebef', [9, 3], [-16, 22], [-23, 22], [-10, 3]);
    } else if (a.kind === 'prop') {
      poly(c, dark, [-24, -4], [-31, -16], [-24, -16], [-14, -5]);
      c.beginPath(); c.moveTo(-31, -5); c.lineTo(10, -8); c.quadraticCurveTo(24, -7, 25, 0); c.quadraticCurveTo(23, 7, 10, 7); c.quadraticCurveTo(-14, 6, -31, -5); c.closePath(); c.fillStyle = a.paint; c.fill();
      c.save(); c.clip(); c.fillStyle = '#fffaf0'; c.fillRect(-40, -1, 70, 2.500); c.restore();
      c.fillStyle = glass; c.beginPath(); c.moveTo(-7, -7); c.quadraticCurveTo(-4, -15, 3, -14.500); c.lineTo(9, -8); c.closePath(); c.fill();
      c.strokeStyle = '#5b6472'; c.lineWidth = 1.800; for (const q of [-4, 7]) { c.beginPath(); c.moveTo(q, -7); c.lineTo(q, 4); c.stroke(); }
      rr(c, -9, 3, 21, 4, 2, dark); rr(c, -34, -6.500, 11, 3, 1.500, dark);
      c.beginPath(); c.moveTo(6, 6); c.lineTo(8, 11); c.stroke(); c.fillStyle = '#3b3f4a'; c.beginPath(); c.arc(8.500, 12, 3, 0, TAU); c.fill();
      c.fillStyle = '#ffffff66'; c.beginPath(); c.ellipse(27, 0, 1.800, 13, 0, 0, TAU); c.fill();
      c.strokeStyle = '#4a3328'; c.lineWidth = 2; c.beginPath(); c.moveTo(27, -12 * Math.cos(a.blades)); c.lineTo(27, 12 * Math.cos(a.blades)); c.stroke(); rr(c, 25, -2, 4, 4, 2, '#fffaf0');
    } else {
      poly(c, dark, [-10, -5], [-37, -5], [-37, -2], [-8, 4]); poly(c, a.paint, [-36, -4], [-42, -14], [-37, -14], [-31, -4]);
      const r = a.blades; c.strokeStyle = '#4a3328'; c.lineWidth = 1.600; c.beginPath(); c.moveTo(-39 - Math.cos(r) * 6, -8 - Math.sin(r) * 6); c.lineTo(-39 + Math.cos(r) * 6, -8 + Math.sin(r) * 6); c.stroke();
      c.fillStyle = a.paint; c.beginPath(); c.ellipse(2, 0, 17, 11.500, 0, 0, TAU); c.fill();
      c.save(); c.clip(); c.fillStyle = '#fffaf0'; c.fillRect(-20, 4, 40, 2.500); c.fillStyle = glass; c.beginPath(); c.ellipse(12, -3, 11, 8, .15, 0, TAU); c.fill(); c.restore();
      rr(c, -8, -6, 7, 7, 2, glass);
      c.strokeStyle = '#5b6472'; c.lineWidth = 2; c.beginPath(); c.moveTo(-6, 10); c.lineTo(-8, 16); c.moveTo(8, 10); c.lineTo(10, 16); c.moveTo(-15, 16); c.lineTo(15, 16); c.quadraticCurveTo(19, 16, 20, 13); c.stroke();
      rr(c, -1.500, -17, 4, 7, 1.500, '#5b6472'); c.fillStyle = '#ffffff55'; c.beginPath(); c.ellipse(.500, -17, 34, 3, 0, 0, TAU); c.fill();
      const w = 34 * Math.cos(r * .7); c.strokeStyle = '#4a3328'; c.lineWidth = 2.200; c.beginPath(); c.moveTo(.500 - w, -17); c.lineTo(.500 + w, -17); c.stroke();
    }
    c.restore();
  }
}
function drawAirLights() { // small blinking lights, at night only
  ctx.globalCompositeOperation = 'lighter';
  for (const a of air) {
    const { x, y, turn, wide } = airPose(a), put = (px, py, r, c, f) => { const s = Math.sin(turn), k = Math.cos(turn); glow(x + (px * k - py * s) * a.dir * wide, y + px * s + py * k, r, r, c, f * night); };
    const tail = { jet: [-41, -25], prop: [-28, -16], heli: [-39, -15] }[a.kind];
    put(...tail, 11, '255,90,80', a.t % 1.2 < .16 ? .9 : .12); put(2, a.kind === 'jet' ? 18 : 11, 9, '255,240,210', (a.t + .6) % 1.2 < .1 ? .8 : .08); put(0, 0, 40, AMBER, .16);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
