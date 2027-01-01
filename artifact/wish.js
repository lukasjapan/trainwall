'use strict';
/*
 * Wishes: say what you want in the game, Claude writes it, and it joins the running game.
 * Only for the version that runs as a Claude artifact; see build.mjs. The game files know nothing of this one:
 * it wraps a few of their functions. A wish is an object with some of these parts:
 *   start() step(dt) things() land(g) sky(g) lights() tap(p) stop()
 * A wish that fails is taken out again and the game goes on.
 */

/* ---------- this page runs the game alone, without link.js ---------- */
function drawCursors() {}
document.body.dataset.mode = 'host';
if (!document.fullscreenEnabled) $('full').hidden = true;

/* ---------- running wishes ---------- */
let wishes = [], made = null;
const RC = CanvasRenderingContext2D.prototype;
/* Run one part of a wish. Whatever it does to the brush is undone, even if it stops halfway. */
function run(w, part, g, ...args) {
  if (w.bad || typeof w.parts[part] !== 'function') return;
  let deep = 0, out;
  RC.save.call(g); g.save = () => { deep++; RC.save.call(g); }; g.restore = () => { if (deep) { deep--; RC.restore.call(g); } };
  const t = performance.now();
  try { out = w.parts[part](...args); } catch (e) { w.bad = `${part}(): ${e && e.message || e}`; }
  delete g.save; delete g.restore; while (deep--) RC.restore.call(g); RC.restore.call(g);
  w.cost += performance.now() - t;
  return out;
}
function drop(w) { wishes = wishes.filter(o => o !== w); w.bad = ''; run(w, 'stop', ctx); }
const MAX_THINGS = 150;
function thingsOf(w) {
  const all = run(w, 'things', ctx);
  return Array.isArray(all) ? all.slice(0, MAX_THINGS).filter(t => t && Number.isFinite(t.x) && Number.isFinite(t.y) && typeof t.draw === 'function') : [];
}
function drawThing(w, t, g) {
  const q = proj(t.x, t.y); if (q.d < -250 || q.x < -400 || q.x > W + 400) return;
  const one = { bad: w.bad, cost: 0, parts: { draw: () => { g.translate(q.x, q.y); g.scale(q.k, q.k); t.draw(g); } } };
  run(one, 'draw', g); w.cost += one.cost; if (one.bad) w.bad = one.bad;
}
{
  const before = { update, listNature, drawHaze, drawAir, drawAirLights, tap, newLand };
  update = dt => {
    before.update(dt);
    for (const w of wishes) {
      if (run(w, 'step', ctx, dt) === 'done') { drop(w); continue; }
      w.slow = w.cost > 25 ? w.slow + 1 : Math.max(0, w.slow - 1); w.cost = 0;
      if (w.slow > 40) w.bad = 'it was too slow: step, things and draw together have to stay under 8 ms a frame';
      if (w.bad) { console.warn('wish', w.name, w.bad); drop(w); say(`${w.name} had to go home again.`, 4); }
    }
  };
  listNature = list => { before.listNature(list); for (const w of wishes) for (const t of thingsOf(w)) list.push({ y: t.y, f: () => drawThing(w, t, ctx) }); };
  drawHaze = () => { for (const w of wishes) run(w, 'land', ctx, ctx); before.drawHaze(); };
  drawAir = () => { before.drawAir(); for (const w of wishes) run(w, 'sky', ctx, ctx); };
  drawAirLights = () => { before.drawAirLights(); for (const w of wishes) { ctx.globalCompositeOperation = 'lighter'; run(w, 'lights', ctx); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } };
  tap = p => { for (const w of [...wishes].reverse()) if (run(w, 'tap', ctx, p) === true) return; before.tap(p); };
  newLand = () => { for (const w of [...wishes]) drop(w); before.newLand(); };
}

/* Turn the written code into a wish and try it out of sight. Returns the wish, or throws what is wrong. */
const HIDDEN = 'window,self,globalThis,top,parent,frames,document,location,navigator,fetch,XMLHttpRequest,WebSocket,claude,localStorage,sessionStorage,indexedDB,setTimeout,setInterval,requestAnimationFrame,Function,wishes'.split(',');
function build(name, code) {
  let wrong = ''; made = null;
  const caught = e => { wrong = e.message || 'syntax error'; e.preventDefault(); };
  addEventListener('error', caught);
  const s = document.createElement('script');
  s.textContent = `{ const ${HIDDEN.map(n => n + ' = undefined').join(', ')}; made = (\n${code}\n); }`;
  document.head.append(s); s.remove(); removeEventListener('error', caught);
  if (wrong) throw Error(wrong);
  if (!made || typeof made !== 'object') throw Error('the code has to be one object in braces');
  const w = { name, code, parts: made, bad: '', cost: 0, slow: 0 };
  const c = document.createElement('canvas'); c.width = c.height = 400; const g = c.getContext('2d');
  run(w, 'start', ctx);
  for (let i = 0; i < 20 && !w.bad; i++) if (run(w, 'step', ctx, 1 / 30) === 'done') break;
  for (const t of thingsOf(w)) { if (w.bad) break; g.setTransform(1, 0, 0, 1, 0, 0); drawThing(w, t, g); }
  run(w, 'land', g, g); run(w, 'sky', g, g);
  if (w.bad) throw Error(w.bad);
  w.cost = 0; return w;
}

/* ---------- asking Claude ---------- */
const RULES = `You add things to a running children's game while it is being played. A child or parent has just said a wish aloud, in any language. Write the code that makes the wish come true in the game. Speech recognition may have misheard: choose the most sensible meaning.

THE GAME. A cute, flat picture-book landscape on a 2D canvas: meadows, rivers, lakes, woods, snow-capped hills, houses, people, and trains on tracks that the players draw with their fingers. The land rolls slowly upwards, away from the viewer, and sinks behind the horizon at the top.

ANSWER in exactly this form and nothing else:
<say>One short happy sentence in the language of the wish, for a small child, saying what you are making</say>
<name>Short name of the thing, in the language of the wish</name>
<remove>name of an active wish to take away (only if needed; repeat the tag for several)</remove>
<code>
({ ...an object literal with some of the parts below... })
</code>
Leave <code> out if nothing has to be written, for example when something only has to go away. To change an active wish (bigger, faster, two of them), write it whole again under the same name; it replaces the old one.

PARTS, all optional. They are methods of the object; keep state in its own fields and use "this" (arrow functions inside things() keep it).
  start()      once, at the beginning
  step(dt)     30 times a second, dt in seconds. Move things here. Return 'done' when a one-time event is over.
  things()     returns an array of { x, y, draw(g) } standing on the land. x, y is a place in the WORLD. draw gets the canvas brush g already moved to the point on the ground and scaled for the distance: (0,0) is between the feet, up is NEGATIVE y. The game sorts them, so they go behind and in front of houses properly.
  land(g)      flat things on the ground, under everything that stands: use proj(x, y) for places
  sky(g)       over everything, in SCREEN units: weather, flying things, rainbows
  lights()     only at night: call glow(screenX, screenY, radiusX, radiusY, '255,200,80', strength 0..1)
  tap(p)       somebody tapped at the SCREEN point p {x,y}. Return true if it hit your thing, and let it react.
  stop()       when it goes away; undo any change you made to the game
Nothing may change in things(), land(), sky() or lights(): they can run twice per picture. Never use unbounded loops, timers, the page or the network. Use the variable now (seconds) for animation.

SIZES in units: a house is 50 wide and 56 high, a tree 40 high, a person 20 high, a train car 38 long, a hill 160 wide and 100 high. A giant is 130 to 200 high. The screen is W by H units (about W=680 H=1470 on a phone held upright, 1330 by 750 on a wide screen).

WORLD. cam is the world y at the bottom edge of the screen; it grows all the time, so everything standing still drifts up and away. Visible land: y from cam - EDGE() * .85 (far) to cam - 10 (near), x from 0 to W. Something that should stay must keep walking or reappear: when cam - y > EDGE() * .8, let it walk nearer or come in again from a side. New things should appear where they can be seen at once: about y = cam - EDGE() * .3, moving in from a side or growing.
  proj(x, y) -> {x, y, k, d}: world to screen; k is the scale there, d the distance (visible while d < EDGE())
  unproj({x, y}) -> world place under a screen point

WHAT YOU CAN READ
  now, night (0 day .. 1 night), season (0 spring, 1 summer, 2 autumn, 3 winter), W, H, cam, EDGE()
  tracks: [{ pts: [{x, y}], loop, live, train: { s, dir, v, n, col, boost, hop } }]; cars(t) gives [{x, y, a}] of a track that has a train; set train.boost = 2 for two seconds of speed, train.hop = now for a jump
  items: [{ kind, x, y, v, wob, gone }], kind one of tree pine flower house shop station school hotel tower bakery carousel castle windmill ferris; set i.wob = now to make one wobble, i.gone = now to let it vanish. KIND[kind].r and .h are its size
  folk: people [{ kind: 'walk'|'bike'|'scoot'|'car', x, y, hop }]; f.hop = now makes one jump
  hills, rivers, lakes; riverDist({x, y}) is below 35 in or near water
WHAT YOU CAN CALL
  rnd(a, b), pick(array), clamp(v, a, b), dist(a, b), mix('#aabbcc', '#ddeeff', 0..1), TAU
  rr(g, x, y, w, h, radius, fill) a rounded box; poly(g, fill, [x, y], [x, y], ...) a filled shape with soft corners
  puff(worldX, worldY, count, [colours]) small stars; sparks({x, y, k: 1}, count, [colours]) the same on the screen; firework(screenX, screenY)
  addItem(kind, x, y) a new building; free(kind, x, y) says whether there is room
  nextSeason(), switchNight()
  sfx.note(0..1), sfx.pop(), sfx.hop(), sfx.boing(), sfx.honk(), sfx.quack(), sfx.boom(), sfx.jingle(): use them now and then, never every frame

LOOK. This matters most: the thing has to be recognised at once. Draw it big enough, from the side, as a warm picture book would: clear silhouette, 3 to 6 flat colours, a darker shade of each colour for the far legs and the underside, a few details that are typical for it, rounded ends, and a soft shadow on the ground (g.fillStyle = '#5a4a7026' and a flat ellipse). Build bodies with bezier curves, not just boxes and circles. No outlines around everything. Animals and creatures get one small plain dark eye, no smiling cartoon faces; vehicles, buildings and nature get no eyes or faces at all. Move it well: legs that swing from the hips in step with the speed, a body that bobs, a tail that follows. Mirror with g.scale(-1, 1) when it goes left.
React to the game where it is fun: houses wobble when a giant walks by, people jump, a tap makes it do a trick. Keep it friendly for a small child: nobody is hurt, nothing is frightening, and any fight or fire becomes something funny. If a wish is not for children, make a friendly version of it.
Cheap to draw: step, things and draw together under 8 ms; at most 60 things. Keep the code under 130 lines.

EXAMPLE of <code> for "an elephant":
({
  x: -80, y: 0, dir: 1, step_: 0, trick: -9,
  start() { this.y = cam - EDGE() * .3; },
  step(dt) {
    this.x += 34 * dt * this.dir; this.step_ += dt * 5;
    if (cam - this.y > EDGE() * .6) this.y += 40 * dt;
    if (this.x > W + 90) this.dir = -1; if (this.x < -90) this.dir = 1;
  },
  things() {
    return [{ x: this.x, y: this.y, draw: g => {
      g.fillStyle = '#5a4a7026'; g.beginPath(); g.ellipse(0, 0, 44, 8, 0, 0, TAU); g.fill();
      const up = Math.max(0, 1 - (now - this.trick) / .6) * Math.sin((now - this.trick) / .6 * Math.PI) * 30;
      g.scale(this.dir, 1); g.translate(0, -up - Math.abs(Math.sin(this.step_)) * 1.5); g.lineCap = 'round';
      const leg = (x, a, c) => { g.strokeStyle = c; g.lineWidth = 12; g.beginPath(); g.moveTo(x, -26); g.lineTo(x + Math.sin(a) * 9, -6); g.stroke(); };
      leg(-18, this.step_ + Math.PI, '#7d8799'); leg(16, this.step_, '#7d8799');
      g.fillStyle = '#98a3b5'; g.beginPath(); g.moveTo(-36, -30); g.bezierCurveTo(-38, -64, 10, -70, 26, -56); g.bezierCurveTo(44, -60, 56, -46, 50, -34); g.bezierCurveTo(40, -20, -30, -14, -36, -30); g.fill();
      leg(-22, this.step_, '#98a3b5'); leg(12, this.step_ + Math.PI, '#98a3b5');
      g.strokeStyle = '#98a3b5'; g.lineWidth = 8; g.beginPath(); g.moveTo(48, -42); g.quadraticCurveTo(62, -28, 56 + Math.sin(now * 2) * 4, -12); g.stroke();
      g.fillStyle = '#8590a4'; g.beginPath(); g.ellipse(24, -44, 11, 15, .2 + Math.sin(now * 3) * .1, 0, TAU); g.fill();
      g.fillStyle = '#4a3328'; g.beginPath(); g.arc(42, -48, 1.9, 0, TAU); g.fill();
    } }];
  },
  tap(p) { const q = proj(this.x, this.y); if (Math.hypot(p.x - q.x, p.y - q.y + 35 * q.k) > 50 * q.k) return false; this.trick = now; sfx.boing(); puff(this.x, this.y, 12); return true; },
})`;
const part = (text, tag) => { const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text); return m ? m[1].trim() : ''; };
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function request(words) {
  const active = wishes.slice(-6).map(w => `<wish name=${JSON.stringify(w.name)}>\n${w.code}\n</wish>`).join('\n');
  return `${RULES}\n\nRIGHT NOW: season ${season}, night ${night.toFixed(1)}, W ${Math.round(W)}, H ${Math.round(H)}, ${tracks.length} tracks, ${items.filter(isHome).length} buildings.\n\nACTIVE WISHES:\n${active || 'none'}\n\nTHE NEW WISH, as heard:\n${JSON.stringify(words)}`;
}
/* One wish at a time. If the code does not run, Claude gets to see why and may mend it once. */
async function wish(words) {
  words = words.trim().slice(0, 500); if (!words || phase === 'make') return;
  phase = 'make'; paint(); say(`“${words}”`);
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 170000);
  try {
    const ask = window.claude && await claude.use('sample');
    if (!ask) throw { code: 'missing' };
    const talk = [{ role: 'user', content: request(words) }];
    for (let turn = 0; ; turn++) {
      const { text, truncated } = await ask(talk, { signal: stop.signal, onText: ({ text }) => { const s = part(text, 'say'); if (s && !turn) say(s); } });
      const code = part(text, 'code').replace(/^```\w*\n?|\n?```$/g, '').replace(/;\s*$/, ''), name = part(text, 'name') || words.slice(0, 30);
      const gone = [...text.matchAll(/<remove>([\s\S]*?)<\/remove>/g)].map(m => m[1]);
      try {
        if (truncated || (!code && /<code>/.test(text))) throw Error('the answer was cut off; write shorter code');
        if (!code && !gone.length && !part(text, 'say')) throw Error('the answer was not in the form that was asked for');
        const fresh = code && build(name, code);
        for (const w of [...wishes]) if (gone.some(n => same(n, w.name)) || (fresh && same(w.name, name))) drop(w);
        if (fresh) { wishes.push(fresh); if (wishes.length > 12) drop(wishes[0]); }
        sfx.jingle(); sparks({ x: W / 2, y: H - 90, k: 1.6 }, 30); say(fresh ? `${name}!` : part(text, 'say'), 4); break;
      } catch (e) {
        console.warn('wish', e.message); if (turn) throw { code: 'broken' };
        talk.push({ role: 'assistant', content: text }, { role: 'user', content: `That did not run: ${e.message}. Answer again in the same form, with the whole code mended.` });
      }
    }
  } catch (e) {
    console.warn('wish', e && e.code, e && e.message);
    say({ not_granted: 'Claude needs your permission to make wishes come true.', missing: 'Wishes only work when this page is open in Claude.', rate_limited: 'Claude needs a little rest. Try again later.', broken: 'That one was too tricky. Try saying it another way.' }[e && e.code] || 'That did not work. Please try again.', 7);
  } finally { clearTimeout(timer); phase = 'idle'; paint(); }
}

/* ---------- listening ---------- */
const LANGS = { 'ar-SA': 'العربية', 'zh-CN': '中文（简体）', 'zh-TW': '中文（繁體）', 'cs-CZ': 'Čeština', 'da-DK': 'Dansk', 'de-DE': 'Deutsch', 'en-US': 'English', 'es-ES': 'Español', 'fr-FR': 'Français', 'el-GR': 'Ελληνικά', 'he-IL': 'עברית', 'hi-IN': 'हिन्दी', 'id-ID': 'Indonesia', 'it-IT': 'Italiano', 'ja-JP': '日本語', 'ko-KR': '한국어', 'hu-HU': 'Magyar', 'nl-NL': 'Nederlands', 'nb-NO': 'Norsk', 'pl-PL': 'Polski', 'pt-BR': 'Português', 'ro-RO': 'Română', 'ru-RU': 'Русский', 'fi-FI': 'Suomi', 'sv-SE': 'Svenska', 'th-TH': 'ไทย', 'vi-VN': 'Tiếng Việt', 'tr-TR': 'Türkçe', 'uk-UA': 'Українська' };
let lang = ''; try { lang = localStorage.getItem('trainwall-lang') || ''; } catch {}
if (!LANGS[lang]) lang = Object.keys(LANGS).find(l => l === navigator.language) || Object.keys(LANGS).find(l => l.slice(0, 2) === (navigator.language || 'en').slice(0, 2)) || 'en-US';
$('lang').append(...Object.entries(LANGS).map(([v, n]) => new Option(n, v, v === lang, v === lang)));
$('lang').onchange = () => { lang = $('lang').value; try { localStorage.setItem('trainwall-lang', lang); } catch {} paint(); };

const Ear = window.SpeechRecognition || window.webkitSpeechRecognition;
let phase = 'idle', deaf = !Ear, dict = null, finish = null, hushed = false;
if (window.claude) claude.use('dictation').then(d => { dict = d; }).catch(() => {});
/* The band is quiet while somebody speaks, and an iPhone has to be told that the microphone is used as well */
function hush(on) {
  const a = navigator.audioSession;
  if (on) { if (!sfx.muted) { sfx.toggle(); hushed = sfx.muted; if (!hushed) setTimeout(() => { if (phase === 'listen') hush(true); }, 620); } if (a) try { a.type = 'play-and-record'; } catch {} }
  else { if (a) try { a.type = 'playback'; } catch {} if (hushed && sfx.muted) sfx.toggle(); hushed = false; }
  showSound();
}
function listen() {
  let heard = '', done = false, limit;
  const end = why => {
    if (done) return; done = true; clearTimeout(limit); finish = null; phase = 'idle'; hush(false); paint();
    if (heard.trim()) wish(heard); else if (why) write(why); else say('I did not hear anything. Tap and try again.', 4);
  };
  const hear = t => { heard = t; if (t.trim()) say(t); };
  const NO = 'The microphone does not work here. Write your wish, or use the microphone key of the keyboard.';
  phase = 'listen'; hush(true); paint(); say('Say your wish…');
  if (!deaf) {
    const ear = new Ear(); ear.lang = lang; ear.interimResults = true; ear.maxAlternatives = 1;
    ear.onresult = e => hear([...e.results].map(r => r[0].transcript).join(' '));
    ear.onerror = e => { if (/not-allowed|audio-capture|language/.test(e.error)) { deaf = true; end(dict ? '' : NO); if (dict) say('Tap once more and speak.', 6); } };
    ear.onend = () => end();
    finish = () => ear.stop(); limit = setTimeout(() => ear.stop(), 20000);
    try { ear.start(); } catch { end(NO); }
  } else {
    let fixed = ''; const off = [dict.onPartial(({ text }) => hear(`${fixed} ${text}`)), dict.onFinal(({ text }) => { fixed += ' ' + text; hear(fixed); })];
    const close = why => { for (const f of off) if (typeof f === 'function') f(); end(why); };
    off.push(dict.onState(({ state }) => { if (state === 'idle') close(); }));
    finish = () => dict.stop().then(() => close(), () => close()); limit = setTimeout(finish, 20000);
    dict.start().catch(() => { dict = null; close(NO); });
  }
}
$('wish').onclick = () => {
  if (phase === 'listen') finish && finish();
  else if (phase === 'idle') { $('write').hidden = true; if (!deaf || dict) listen(); else write('Write your wish, or use the microphone key of the keyboard.'); }
};
function write(hint) { say(hint || 'Write your wish', 8); $('write').hidden = false; $('words').focus(); }
$('pen').onclick = () => { if (phase !== 'idle') return; if ($('write').hidden) write(); else $('write').hidden = true; };
$('write').onsubmit = e => { e.preventDefault(); const t = $('words').value; if (!t.trim() || phase !== 'idle') return; $('words').value = ''; $('words').blur(); $('write').hidden = true; wish(t); };

/* ---------- what the player sees ---------- */
let sayTimer;
function say(text, secs) { clearTimeout(sayTimer); $('say').textContent = text; $('say').hidden = !text; if (secs) sayTimer = setTimeout(() => { $('say').hidden = true; }, secs * 1000); }
function paint() {
  document.body.dataset.wish = phase; $('wish').disabled = phase === 'make'; $('pen').disabled = $('lang').disabled = phase !== 'idle';
  $('wish').setAttribute('aria-label', { idle: 'Say a wish', listen: 'Stop listening', make: 'Your wish is being made' }[phase]);
  $('tongue').textContent = { zh: '中', ja: 'あ', ko: '한' }[lang.slice(0, 2)] || lang.slice(0, 2).toUpperCase();
}
paint(); say('Tap the microphone and make a wish, like “a dinosaur running”', 12);
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });
render(); runGame(true); stayAwake();
