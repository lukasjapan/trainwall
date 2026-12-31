'use strict';
/* All sound is made here, live. A little jazz band plays, and the town joins in: whatever happens is played in
   the key of the music and falls on its swinging beat. More houses and trains bring in more of the band. */
const DAY_TEMPO = 104, NIGHT_TEMPO = 84;  // beats a minute
const MUSIC_VOLUME = 1.05;
const KEYS = [0, 5, -2, 3];               // one key for each season
const FIVE = [0, 2, 4, 7, 9];             // the pentatonic scale: these five notes fit every chord below
/* bass: root, third, fifth. hand: the notes of the piano, counted from the middle C */
const CHORDS = {
  C: { bass: [0, 4, 7], hand: [-8, -3, 2, 7] }, Am: { bass: [9, 12, 16], hand: [-5, 0, 4, 11] }, Dm: { bass: [2, 5, 9], hand: [-7, -3, 0, 4] },
  G: { bass: [7, 11, 14], hand: [-7, -1, 4, 9] }, Em: { bass: [4, 7, 11], hand: [-5, -1, 2, 7] }, A: { bass: [9, 13, 16], hand: [-5, 1, 4, 9] },
  F: { bass: [5, 9, 12], hand: [-8, -3, 0, 7] }, Fo: { bass: [6, 9, 12], hand: [-9, -3, 0, 6] },
};
const FORM = 'C Am Dm G Em A Dm G C Am Dm G Em A Dm G F Fo C A Dm G Em A C Am Dm G Em A Dm G'.split(' '); // AABA, one chord a bar
const COMPING = [[0, 3], [3, 6], [1, 4], [0, 5], [2, 5, 7], [0, 3]];
const TUNES = [[0, 3, 4, 7], [1, 2, 4, 6], [0, 1, 3, 6], [3, 4, 5, 7], [0, 2, 3, 5]];

const sfx = (() => {
  let ac, out, band, room, noise, muted = false, touched = false, began = -9e3;
  let music = true; try { music = localStorage.getItem('trainwall-music') !== 'off'; } catch {}
  /* Safari only gives sound to what starts inside a touch, and dislikes a context that is closed and replaced. So there it is
     made at the first touch and then kept. Other browsers may allow sound without a touch, so they try at once. */
  const safari = 'GestureEvent' in window;
  let clock = -1, seen = 0;
  const wake = () => {
    const live = navigator.userActivation ? navigator.userActivation.isActive : true, first = !touched && live;
    if (safari && !ac && !live) return;
    if (first) { touched = true; began = performance.now(); }
    if (ac && live && ac.state === 'running') { // after a call or a long sleep it can say "running" and yet stand still
      const t = performance.now(); if (ac.currentTime !== clock) { clock = ac.currentTime; seen = t; } else if (t - seen > 1500) { ac.close().catch(() => {}); ac = null; }
    }
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; // iPad and iPhone: also with the silent switch on
      ac = new AC(); playing = false; last = {}; clock = -1; seen = performance.now(); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      out = ac.createGain(); out.gain.value = muted ? 0 : .5;
      const press = ac.createDynamicsCompressor(); out.connect(press); press.connect(ac.destination);
      band = ac.createGain(); band.gain.value = music ? MUSIC_VOLUME : 0; band.connect(out);
      room = ac.createConvolver(); // the sound of a small club
      const echo = ac.createBuffer(2, ac.sampleRate * 1.1, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const e = echo.getChannelData(c); for (let i = 0; i < e.length; i++) e[i] = (Math.random() * 2 - 1) * (1 - i / e.length) ** 4; }
      room.buffer = echo; const wet = ac.createGain(); wet.gain.value = .16; band.connect(room); room.connect(wet); wet.connect(out);
    }
    if (ac.state !== 'running') ac.resume().then(() => { if (first) sfx.pop(); }).catch(() => {});
  };
  for (const n of ['touchend', 'click']) addEventListener(n, e => { if (e.isTrusted) wake(); }, true); // Safari does not count every pointerup as a touch

  /* ---------- instruments: f is a frequency, t the exact time ---------- */
  const hz = n => 261.6 * 2 ** (n / 12);
  function env(g, t, vol, len, attack = .012) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, len / 4)); g.gain.exponentialRampToValueAtTime(.0001, t + len); }
  function tone(f, t, len, vol, type = 'sine', to = 0, bus = out) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    env(g, t, vol, len); o.connect(g); g.connect(bus); o.start(t); o.stop(t + len + .02);
  }
  function hiss(t, len, vol, type, f, to = 0, bus = out) { // filtered noise, for everything that is not a note
    const n = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noise; n.loop = true; q.type = type; q.frequency.setValueAtTime(f, t); if (to) q.frequency.exponentialRampToValueAtTime(to, t + len);
    env(g, t, vol, len); n.connect(q); q.connect(g); g.connect(bus); n.start(t, Math.random()); n.stop(t + len + .02);
  }
  const piano = (n, t, len, vol, bus = band) => { tone(hz(n), t, len, vol, 'sine', 0, bus); tone(hz(n) * 2, t, len * .5, vol * .22, 'sine', 0, bus); tone(hz(n) * 3, t, len * .25, vol * .1, 'sine', 0, bus); };
  const vibes = (n, t, len, vol, bus = band) => { tone(hz(n), t, len, vol, 'sine', 0, bus); tone(hz(n) * 4, t, .12, vol * .22, 'sine', 0, bus); };
  const bass = (n, t, len, vol) => { tone(hz(n), t, len, vol, 'triangle', 0, band); tone(hz(n) * 2, t, .1, vol * .25, 'sine', 0, band); };
  const horn = (n, t, len, vol, bus = band) => { tone(hz(n), t, len, vol, 'triangle', 0, bus); tone(hz(n) * 1.004, t, len, vol * .5, 'triangle', 0, bus); };

  /* ---------- the band ---------- */
  let playing = false, zero = 0, B = 60 / DAY_TEMPO, next = 0, beat = 0, bar = 0, key = 0, plan = [], tune = null, last = {};
  const chord = () => CHORDS[FORM[bar % FORM.length]];
  const scale = i => key + FIVE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
  const swing = i => Math.floor(i / 2) + (i % 2 ? 2 / 3 : 0);  // the second half of a beat comes late
  const near = n => { // the note of the scale that is closest to a note of the chord
    const hand = chord().hand.map(h => ((h % 12) + 12) % 12), fits = i => hand.includes(FIVE[((i % 5) + 5) % 5]);
    return fits(n) ? n : fits(n - 1) ? n - 1 : n + 1;
  };
  function newBar() {
    B += (60 / (night > .5 ? NIGHT_TEMPO : DAY_TEMPO) - B) * .5; key = KEYS[season];
    const homes = items.filter(isHome).length, trains = tracks.filter(t => t.train).length, c = chord(), after = CHORDS[FORM[(bar + 1) % FORM.length]];
    const add = (i, f) => plan.push({ i, f }), low = n => key + n - (n < 4 ? 12 : 24), soft = night > .5 ? .75 : 1;
    plan = [];
    // piano: long chords for an empty land, then short ones off the beat
    if (homes < 3) add(0, t => c.hand.forEach((n, i) => piano(key + n, t + i * .02, B * 4, .075)));
    else for (const i of COMPING[Math.floor(rnd(COMPING.length))]) add(i, t => c.hand.forEach(n => piano(key + n, t, B * (i % 2 ? .7 : 1.3), .06 * soft)));
    // bass: two notes a bar, walking once there is a town
    const [r, third, fifth] = c.bass, to = low(after.bass[0]), walk = homes < 6 || night > .5 ? [low(r), null, low(fifth), null]
      : [low(r), low(pick([third, fifth])), low(pick([fifth, r])), to + pick([-1, 1])];
    walk.forEach((n, i) => { if (n !== null) add(i * 2, t => bass(n, t, B * (homes < 6 ? 1.7 : 1.05), .2)); });
    // brushes and cymbal
    if (homes >= 3) {
      for (const i of [2, 6]) add(i, t => hiss(t, .16, .1 * soft, 'bandpass', 2600, 0, band));
      for (const i of [0, 2, 3, 4, 6, 7]) add(i, t => hiss(t, i % 2 ? .05 : .09, (i % 2 ? .025 : .04) * soft, 'highpass', 7500, 0, band));
    }
    // every train that runs is a shaker: tsh-ka tsh-ka
    if (trains) for (let i = 0; i < 8; i++) add(i, t => hiss(t, .045, (i % 2 ? .035 : .018) * Math.min(1, .35 + trains * .12), 'bandpass', 4600, 0, band));
    if (season === 3 && homes >= 1) for (const i of [0, 2, 4, 6]) add(i, t => { for (const n of [45, 50]) tone(hz(key + n), t, .09, .008, 'sine', 0, band); hiss(t, .06, .02, 'highpass', 9000, 0, band); }); // sleigh bells
    // the tune: a little figure, said twice, then an ending, then a bar of silence
    const four = bar % 4;
    if (!four) tune = { at: pick(TUNES), from: Math.floor(rnd(4, 8)), steps: Array.from({ length: 4 }, () => pick([-2, -1, -1, 1, 1, 2])) };
    if (homes >= 8 && tune && four < 3) {
      let n = tune.from - (four === 1 ? 1 : 0);
      (four === 2 ? tune.at.slice(0, 2) : tune.at).forEach((i, k, all) => {
        n = clamp(n + (k ? tune.steps[k] : 0), 2, 10); const m = k === all.length - 1 ? near(n) : n;
        add(i, t => { if (!strokes.size) vibes(scale(m), t, k === all.length - 1 ? 1.5 : .7, .11 * soft); }); // whoever draws plays the solo
      });
    }
    // a bigger town has horns, and the fair has bells
    if (homes >= 16 && four === 3 && night < .5) for (const [i, len] of [[3, .16], [4, .4]]) add(i, t => c.hand.slice(1).forEach(n => horn(key + n, t, len, .035)));
    if (four === 3 && items.some(i => !i.gone && (i.kind === 'carousel' || i.kind === 'ferris'))) [5, 6, 7].forEach((i, k) => add(i, t => vibes(scale(11 + k * 2), t, .8, .035)));
  }
  function play() {
    const go = music && !muted && ac && ac.state === 'running' && !document.hidden && document.body.dataset.mode === 'host';
    if (!go) { playing = false; return; }
    if (!playing || next < ac.currentTime - .1) { playing = true; next = zero = ac.currentTime + .12; beat = bar = 0; last = {}; newBar(); }
    while (next < ac.currentTime + .16) {
      for (const { i, f } of plan) if (i >> 1 === beat) f(next + (swing(i) - beat) * B + rnd(.006));
      zero = next; next += B;
      if (++beat === 4) { beat = 0; bar++; newBar(); }
    }
  }
  setInterval(play, 40);

  /* ---------- the town ---------- */
  /* When to play: now if there is no music, otherwise the next free place on the beat. What does not fit is left out. */
  function place(name, parts) {
    if (!ac || ac.state !== 'running' || muted) return 0;
    const t = ac.currentTime + .004;
    if (!playing) { if (t - (last[name] ?? -9) < .07) return 0; return last[name] = t; }
    for (let b = Math.floor((t - zero) / B) - 1; b < 9e9; b++) for (const p of parts) {
      const at = zero + (b + p) * B;
      if (at > t + B * 1.1) return 0;
      if (at < t - .06 || at < (last[name] ?? -9) + .05) continue;
      last[name] = at; return Math.max(t, at);
    }
  }
  const EIGHTHS = [0, 2 / 3], TRIPLETS = [0, 1 / 3, 2 / 3];
  const at = (name, gap) => { if (!ac || ac.state !== 'running' || muted) return 0; const t = ac.currentTime + .004; if (t - (last[name] ?? -9) < gap) return 0; return last[name] = t; }; // at once: a finger is waiting
  const answer = t => { if (!playing) return t + .2; let b = Math.ceil((t - zero) / B * 1.0001); if (zero + b * B < t + .12) b++; return zero + b * B; }; // the next beat
  let built = 0;
  return {
    wake, get muted() { return muted; }, get music() { return music; }, get ready() { return !!ac && ac.state === 'running'; },
    toggle() {
      if (!muted && performance.now() - began < 600) return; // this very tap has just started the sound
      muted = !muted; wake(); if (out) out.gain.value = muted ? 0 : .5;
    },
    toggleMusic() {
      if (music && performance.now() - began < 600) return;
      music = !music; try { localStorage.setItem('trainwall-music', music ? 'on' : 'off'); } catch {}
      wake(); if (band) band.gain.setTargetAtTime(music ? MUSIC_VOLUME : 0, ac.currentTime, .12);
    },
    note(h) { const t = place('note', TRIPLETS); if (t) { const n = scale(clamp(Math.floor(h * 11), 0, 10)); piano(n, t, .8, .15, out); } }, // drawing is the solo
    pop() { const t = place('pop', EIGHTHS); if (t) vibes(scale([5, 7, 8, 9, 10, 8, 7, 6][built++ % 8]), t, .5, .1, out); }, // each new house is the next note of a riff
    hop() { const t = place('hop', TRIPLETS); if (t) { tone(hz(key + 7), t, .08, .12, 'triangle', hz(key + 12)); hiss(t, .03, .05, 'bandpass', 1800); } },
    boing() { const t = at('boing', .08); if (!t) return; const a = answer(t); tone(hz(key - 5), t, .24, .18, 'triangle', hz(key + 7)); chord().hand.slice(1).forEach(n => piano(key + n, a, .5, .06, out)); },
    toot(c, v = 1) { // the horns of the train, in the chord of the moment
      const t = at('toot', .25); if (!t) return;
      const up = [0, 0, -12, 0, 0, -12][c], a = answer(t);
      for (const [when, len] of [[t, .15], [a, .42]]) chord().hand.slice(1).forEach(n => horn(key + n + up + (n < -2 ? 12 : 0), when, len, .06 * v, out));
    },
    honk() { const t = at('honk', .15); if (t) for (const d of [0, .16]) for (const n of [2, 4]) tone(hz(scale(n + 1)), t + d, .1, .06, 'square'); },
    quack() { const t = at('quack', .15); if (t) for (const d of [0, .17]) tone(520, t + d, .13, .08, 'sawtooth', 300); },
    boom() { const t = place('boom', TRIPLETS); if (t) hiss(t, .9, rnd(.5, .8), 'lowpass', rnd(200, 290), 60); }, // a soft thud far away
    jingle() { const t = at('jingle', 1); if (!t) return; const a = playing ? answer(t) : t; [5, 7, 8, 10, 9, 10, 12, 15].forEach((n, i) => vibes(scale(n), a + swing(i) * B, .7, .1, out)); },
  };
})();

const showMusic = () => document.getElementById('music').classList.toggle('off', !sfx.music);
document.getElementById('music').onclick = () => { sfx.toggleMusic(); showMusic(); };
showMusic();
