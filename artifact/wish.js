'use strict';
/*
 * Wishes: say what you want in the game, Claude writes it, and it joins the running game.
 * Only for the version that runs as a Claude artifact; see build.mjs. This file asks, listens and shows the buttons;
 * plugins.js runs the wishes, api.js tells Claude how to write them.
 */

/* ---------- this page runs the game alone, without link.js ---------- */
function drawCursors() {}
document.body.dataset.mode = 'host';
if (!document.fullscreenEnabled) $('full').hidden = true;

/* ---------- asking Claude ---------- */
const part = (text, tag) => { const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text); return m ? m[1].trim() : ''; };
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function request(words) {
  const active = wishes.slice(-6).map(w => `<wish name=${JSON.stringify(w.name)}>\n${w.code}\n</wish>`).join('\n');
  return `${API}\n\nRIGHT NOW: season ${season}, night ${night.toFixed(1)}, ${tracks.length} tracks, ${items.filter(isHome).length} buildings.\n\nACTIVE WISHES:\n${active || 'none'}\n\nTHE NEW WISH, as heard:\n${JSON.stringify(words)}`;
}
/* One wish at a time. If the code does not run, Claude gets to see why and may mend it once. */
async function wish(words) {
  words = words.trim().slice(0, 500); if (!words || phase === 'make') return;
  phase = 'make'; paint(); say(words, 2.5);
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 170000);
  try {
    const ask = window.claude && await claude.use('sample');
    if (!ask) throw { code: 'missing' };
    let told = ''; const talk = [{ role: 'user', content: request(words) }];
    for (let turn = 0; ; turn++) {
      const { text, truncated } = await ask(talk, { signal: stop.signal, onText: ({ text }) => { const s = part(text, 'say'); if (s && !turn && s !== told) say(told = s, 3); } });
      const code = part(text, 'code').replace(/^```\w*\n?|\n?```$/g, '').replace(/;\s*$/, ''), name = part(text, 'name') || words.slice(0, 30);
      const gone = [...text.matchAll(/<remove>([\s\S]*?)<\/remove>/g)].map(m => m[1]);
      try {
        if (truncated || (!code && /<code>/.test(text))) throw Error('the answer was cut off; write shorter code');
        if (!code && !gone.length && !part(text, 'say')) throw Error('the answer was not in the form that was asked for');
        const fresh = code && build(name, code);
        for (const w of [...wishes]) if (gone.some(n => same(n, w.name)) || (fresh && same(w.name, name))) drop(w);
        if (fresh) { fresh.emoji = [...part(text, 'icon')].slice(0, 4).join(''); admit(fresh); }
        sfx.jingle(); sparks({ x: W / 2, y: H - 70, k: 1.4 }, 20); say(''); break;
      } catch (e) {
        console.warn('wish', e.message); if (turn > 1) throw { code: 'broken' };
        talk.push({ role: 'assistant', content: text }, { role: 'user', content: `That did not run: ${e.message}. Answer again in the same form, with the whole code mended.` });
      }
    }
  } catch (e) {
    console.warn('wish', e && e.code, e && e.message);
    say({ not_granted: 'Claude needs your permission first.', missing: 'Wishes only work inside Claude.', rate_limited: 'Claude needs a rest. Try later.', broken: 'Too tricky. Say it another way.' }[e && e.code] || 'That did not work. Try again.', 5);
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
    if (heard.trim()) wish(heard); else if (why) write(why); else say('I heard nothing. Try again.', 3);
  };
  const hear = t => { heard = t; if (t.trim()) say(t); };
  const NO = 'No microphone here. Type, or use the keyboard’s mic key.';
  phase = 'listen'; hush(true); paint(); say('…');
  if (!deaf) {
    const ear = new Ear(); ear.lang = lang; ear.interimResults = true; ear.maxAlternatives = 1;
    ear.onresult = e => hear([...e.results].map(r => r[0].transcript).join(' '));
    ear.onerror = e => { if (/not-allowed|audio-capture|language/.test(e.error)) { deaf = true; end(dict ? '' : NO); if (dict) say('Tap once more and speak.', 4); } };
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
  else if (phase === 'idle') { $('write').hidden = true; if (!deaf || dict) listen(); else write('Type, or use the keyboard’s mic key.'); }
};
function write(hint) { say(hint || '', 5); $('write').hidden = false; $('words').focus(); }
$('pen').onclick = () => { if (phase !== 'idle') return; if ($('write').hidden) write(); else $('write').hidden = true; };
$('write').onsubmit = e => { e.preventDefault(); const t = $('words').value; if (!t.trim() || phase !== 'idle') return; $('words').value = ''; $('words').blur(); $('write').hidden = true; wish(t); };

/* ---------- what the player sees ---------- */
/* One small picture for each wish; a tap takes the wish away */
onWishes = () => {
  $('made').replaceChildren(...wishes.map(w => {
    if (w.button) return w.button;
    const b = w.button = document.createElement('button'), x = document.createElement('i'); b.type = 'button'; b.title = w.name; b.setAttribute('aria-label', `Take away: ${w.name}`);
    const face = w.icon || document.createElement('span'); if (!w.icon) face.textContent = w.emoji || w.name.slice(0, 2);
    b.append(face, x); b.onclick = () => { drop(w); sfx.pop(); }; return b;
  }));
};
let sayTimer;
function say(text, secs) { clearTimeout(sayTimer); $('say').textContent = text.length > 46 ? '…' + text.slice(-45) : text; $('say').hidden = !text; if (secs) sayTimer = setTimeout(() => { $('say').hidden = true; }, secs * 1000); }
function paint() {
  document.body.dataset.wish = phase; $('wish').disabled = phase === 'make'; $('pen').disabled = $('lang').disabled = phase !== 'idle';
  $('wish').setAttribute('aria-label', { idle: 'Say a wish', listen: 'Stop listening', make: 'Your wish is being made' }[phase]);
  $('tongue').textContent = { zh: '中', ja: 'あ', ko: '한' }[lang.slice(0, 2)] || lang.slice(0, 2).toUpperCase();
}
paint(); say('Say a wish: “a running dinosaur”', 6);
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });
render(); runGame(true); stayAwake();
