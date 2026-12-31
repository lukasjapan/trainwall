'use strict';
/*
 * One device in the house runs the game, the others steer or watch it over WebRTC.
 * The public PeerJS server passes the WebRTC handshake on, in PeerJS's own message format; everything else goes
 * over the direct link. When it is out of reach the game just runs here.
 * The device that holds the shared id is the big screen. The id is made from SECRET and the home internet
 * address, so only devices on the same Wi-Fi arrive at the same one.
 */
/* Switched off for now: everybody simply gets the game. Add ?phones to the address to use it, or set this to true. */
const PHONES = /[?&]phones\b/.test(location.search);
const BROKER = 'wss://0.peerjs.com/peerjs';
const SECRET = 'trainwall-7c1f0e5b92';
const ICE = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }] };
const PLAYERS = ['#e2583e', '#3f7fd0', '#f0a63a', '#8b6bb8', '#2f9c95', '#e0668f'];
const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} } };
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const me = store.get('trainwall-id') || newId(); store.set('trainwall-id', me);

let mode = 'boot';            // boot, host, menu, control, watch
let hostId = null;            // the shared id
let registered = false;       // we hold it
let taking = false;           // we are to have it as soon as the last big screen lets go
let moved = false;            // somebody else took it from us
let room = { there: true, control: 0, watch: 0 };

/* ---------- the PeerJS server ---------- */
let ws, tries = 0, wsTimer;
const wantId = () => mode === 'boot' || mode === 'host' ? hostId : `${hostId}-${me}`;
function connect(fresh) {
  clearTimeout(wsTimer); if (!hostId) return;
  if (ws && ws.readyState < 2) { if (!fresh) return; const old = ws; ws = null; old.close(); }
  const id = wantId(), s = ws = new WebSocket(`${BROKER}?key=peerjs&id=${id}&token=${me}&version=1.5.4`);
  const again = wait => { if (s === ws) { ws = null; s.close(); clearTimeout(wsTimer); wsTimer = setTimeout(connect, wait); } };
  s.onmessage = e => {
    if (s !== ws) return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'OPEN') { tries = 0; onOpen(id === hostId); }
    else if (m.type === 'ID-TAKEN') { if (taking) again(1500); else { ws = null; s.close(); onTaken(); } }
    else if (m.type === 'EXPIRE') { if (m.src === hostId) onAbsent(); }
    else if (m.payload && typeof m.payload.connectionId === 'string') onSignal(m.type, m.src, m.payload);
  };
  s.onclose = () => again(Math.min(15000, 800 * 2 ** tries++));
}
const signal = (type, to, n, d) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, dst: to, payload: { ...d, type: 'data', connectionId: n } })); };
setInterval(() => { if (ws && ws.readyState === 1) ws.send('{"type":"HEARTBEAT"}'); }, 5000);
addEventListener('pagehide', () => {
  for (const p of peers.values()) p.pc.close(); if (link) link.pc.close();
  if (ws) { const s = ws; ws = null; s.close(); } });
addEventListener('pageshow', e => { if (e.persisted) connect(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  connect();
  if (mode !== 'menu' && mode !== 'boot') stayAwake();
  if (!linkOpen()) join();
});

function onOpen(asHost) {
  if (asHost) { if (mode === 'boot') host(); if (mode === 'host') { registered = true; taking = false; } else connect(true); }
  else if (!linkOpen()) join();
}
function onTaken() { // a game is running somewhere in the house already
  if (mode === 'boot') { const before = store.get('trainwall-role'); before === 'control' || before === 'watch' ? guestAs(before) : menu(); }
  else if (mode === 'host' && registered) { moved = true; menu(); } // the latest one wins
}
function onAbsent() {
  if (mode === 'menu') { room = { there: false, control: 0, watch: 0 }; menu(); }
  else if (guest() && !linkOpen()) hold('Waiting for the big screen…');
}

/* ---------- which part this device plays ---------- */
const guest = () => mode === 'control' || mode === 'watch';
function show(name) { document.body.dataset.mode = name; }
function host(force) {
  if (force && linkOpen()) { link.dc.send('["kill"]'); const l = link; link = null; setTimeout(() => l.pc.close(), 1000); } // give the word time to arrive
  dropLink(); mode = 'host'; moved = registered = false; taking = !!force; store.set('trainwall-role', '');
  show('host'); runGame(true); stayAwake(); if (force) setTimeout(connect, 400, true);
}
function stopHost() { for (const id of [...peers.keys()]) dropPeer(id); runGame(false); }
function menu() {
  if (mode === 'host') stopHost();
  if (mode !== 'menu') { dropLink(); room = { there: true, control: 0, watch: 0 }; mode = 'menu'; taking = false; connect(true); store.set('trainwall-role', ''); render(); show('menu'); }
  const n = room.control + room.watch, there = room.there;
  $('menu-title').textContent = !there ? 'No game is running' : moved ? 'The game moved to another screen' : 'A game is already running';
  $('menu-text').textContent = !there ? 'Start it here, on this screen.' : n ? `${n} ${n === 1 ? 'device is' : 'devices are'} connected to it.` : 'Nobody is connected to it yet.';
  $('go-control').hidden = $('go-watch').hidden = !there;
  $('go-host').querySelector('b').textContent = there ? 'Start here instead' : 'Start here';
  $('go-host').querySelector('span').hidden = !there;
}
function guestAs(what) {
  if (mode === 'host') stopHost();
  mode = what; moved = false; store.set('trainwall-role', what); show(what); stayAwake();
  layPad(); connect();
  if (linkOpen()) { hold(''); link.dc.send(JSON.stringify(['role', what])); } else join();
}
function hold(text) { $('hold').hidden = !text; if (text) $('hold-text').textContent = text; }
$('go-control').onclick = () => guestAs('control');
$('go-watch').onclick = () => guestAs('watch');
$('go-host').onclick = () => { sfx.wake(); host(true); };
$('hold-menu').onclick = $('leave').onclick = $('unwatch').onclick = () => menu();

/* ---------- the big screen: one connection per guest ---------- */
const peers = new Map(), cursors = new Map();
let view = null; // the canvas as video, only while somebody watches
/* Descriptions and candidates have to be applied one after the other. */
const inOrder = p => { let last = Promise.resolve(); return f => { last = last.then(() => p.pc.signalingState !== 'closed' && f()).catch(e => console.warn('link', e)); }; };

function addPeer(id, n, offer) {
  dropPeer(id); if (peers.size >= 12) return;
  const pc = new RTCPeerConnection(ICE), used = [...peers.values()].map(p => p.color);
  const p = { pc, n, role: 'menu', color: PLAYERS.find(c => !used.includes(c)) || pick(PLAYERS), dc: null, sent: '' };
  p.next = inOrder(p); peers.set(id, p);
  pc.onicecandidate = e => { if (e.candidate) signal('CANDIDATE', id, n, { candidate: e.candidate }); };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected') liftAll(id);
    if (pc.connectionState === 'failed' && peers.get(id) === p) dropPeer(id);
  };
  pc.ondatachannel = e => {
    p.dc = e.channel;
    p.dc.onopen = () => { stayAwake(); tellPeers(); };
    p.dc.onclose = () => { if (peers.get(id) === p) dropPeer(id); };
    p.dc.onmessage = e => { if (peers.get(id) === p && mode === 'host') hear(id, p, e.data); };
  };
  setTimeout(() => { if (peers.get(id) === p && !isOpen(p)) dropPeer(id); }, 15000);
  p.next(async () => { await pc.setRemoteDescription(offer); await pc.setLocalDescription(await pc.createAnswer()); signal('ANSWER', id, n, { sdp: pc.localDescription }); });
}
const isOpen = p => !!p.dc && p.dc.readyState === 'open';
function hear(id, p, text) {
  let m; try { m = JSON.parse(text); } catch { return; }
  if (!Array.isArray(m)) { if (m && m.sdp) p.next(() => p.pc.setRemoteDescription(m.sdp)); return; }
  if (m[0] === 'role') {
    if (p.role !== 'menu' || (m[1] !== 'control' && m[1] !== 'watch')) return;
    p.role = m[1]; drawDots(); tellPeers(); if (p.role === 'watch') film(p);
  } else if (m[0] === 'kill') { moved = true; menu(); } // the latest one wins
  else if (p.role === 'control') steer(id, m);
}
function film(p) { // the video is agreed on over the link itself
  if (!canvas.captureStream) return;
  view = view || canvas.captureStream(30);
  p.pc.addTransceiver(view.getVideoTracks()[0], { direction: 'sendonly', streams: [view], sendEncodings: [{ maxBitrate: 4e6, scaleResolutionDownBy: Math.max(1, Math.max(canvas.width, canvas.height) / 1280) }] });
  p.next(async () => { await p.pc.setLocalDescription(await p.pc.createOffer()); p.dc.send(JSON.stringify({ sdp: p.pc.localDescription })); });
}
function dropPeer(id) {
  const p = peers.get(id); if (!p) return;
  peers.delete(id); liftAll(id); p.pc.close(); drawDots();
  if (view && ![...peers.values()].some(q => q.role === 'watch')) { view.getTracks().forEach(t => t.stop()); view = null; }
}
function liftAll(id) { for (const k of [...cursors.keys()]) if (k.startsWith(id + ':')) lift(k); }
function lift(k) { endStroke(k); const c = cursors.get(k); if (c && !c.up) c.up = now; }
function drawDots() { $('dots').replaceChildren(...[...peers.values()].filter(p => p.role === 'control' && isOpen(p)).map(p => { const i = document.createElement('i'); i.style.background = p.color; return i; })); }

/* What a phone may do: ['d', finger, x, y], ['m', finger, x, y, x, y, ...], ['u', finger], ['do', what]; x and y run from 0 to 1. */
function steer(id, m) {
  if (m[0] === 'do') { if (Object.hasOwn(ACTIONS, m[1])) { ACTIONS[m[1]](); tellPeers(); } return; }
  const k = `${id}:${m[1] | 0}`, xy = m.slice(2);
  if (!xy.every(v => typeof v === 'number' && v >= 0 && v <= 1)) return;
  if (m[0] === 'u') { lift(k); return; }
  if (xy.length < 2) return;
  if (m[0] === 'd') {
    if ([...cursors.keys()].filter(c => c.startsWith(id + ':') && !cursors.get(c).up).length >= 10) return;
    endStroke(k); startStroke(k, { x: xy[0] * W, y: xy[1] * H });
  } else if (m[0] === 'm') { if (!cursors.has(k)) return; for (let i = 0; i + 1 < xy.length; i += 2) moveStroke(k, { x: xy[i] * W, y: xy[i + 1] * H }); } else return;
  const e = xy.length - xy.length % 2;
  cursors.set(k, { x: xy[e - 2] * W, y: xy[e - 1] * H, c: peers.get(id).color, up: 0 });
}
const ACTIONS = { night: () => switchNight(), season: () => nextSeason(), sound: () => $('mute').click(), music: () => $('music').click(), land: () => newLand() };
function tellPeers() {
  const n = r => [...peers.values()].filter(p => p.role === r && isOpen(p)).length, room = { there: true, control: n('control'), watch: n('watch') };
  for (const p of peers.values()) if (isOpen(p)) {
    const m = JSON.stringify({ room, shape: W / H, sky: (H - HZ) / H, night: !!festival, season, muted: sfx.muted, music: sfx.music, color: p.color });
    if (m !== p.sent) p.dc.send(p.sent = m);
  }
}
setInterval(() => { if (mode === 'host' && peers.size) tellPeers(); }, 400);

function drawCursors() { // a ring in the colour of each phone
  for (const [k, c] of cursors) {
    const f = c.up ? 1 - (now - c.up) / 1.2 : 1; if (f <= 0) { cursors.delete(k); continue; }
    ctx.globalAlpha = f; ctx.beginPath(); ctx.arc(c.x, c.y, c.up ? 17 : 14, 0, TAU);
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = c.c; ctx.lineWidth = 5; ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/* ---------- the guest: one connection to the big screen ---------- */
let link = null, linkTimer, misses = 0;
const linkOpen = () => link && link.dc && link.dc.readyState === 'open';
function dropLink() { clearTimeout(linkTimer); if (link) { const l = link; link = null; l.pc.close(); } fingers.clear(); $('video').srcObject = null; }
function join() {
  dropLink(); if (mode === 'host' || mode === 'boot' || !hostId) return;
  hold(misses > 1 ? 'Still trying. Are both devices on the same Wi-Fi?' : 'Connecting…');
  const pc = new RTCPeerConnection(ICE), l = link = { pc, n: newId(), dc: pc.createDataChannel('trainwall') }, to = hostId;
  l.next = inOrder(l);
  const again = wait => { if (link !== l) return; clearTimeout(linkTimer); linkTimer = setTimeout(() => { if (link === l) { misses++; join(); } }, wait); };
  pc.onicecandidate = e => { if (e.candidate) signal('CANDIDATE', to, l.n, { candidate: e.candidate }); };
  pc.ontrack = e => { $('video').srcObject = e.streams[0]; $('video').play().catch(() => {}); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') again(300); else if (pc.connectionState === 'disconnected') again(2500); else if (pc.connectionState === 'connected' && linkOpen()) clearTimeout(linkTimer); };
  l.dc.onopen = () => { if (link !== l) return; clearTimeout(linkTimer); misses = 0; hold(''); if (guest()) l.dc.send(JSON.stringify(['role', mode])); };
  l.dc.onclose = () => { if (link === l) { hold('Connecting…'); again(600); } };
  l.dc.onmessage = e => {
    if (link !== l) return;
    const m = JSON.parse(e.data);
    if (m.sdp) { l.next(async () => { await pc.setRemoteDescription(m.sdp); await pc.setLocalDescription(await pc.createAnswer()); l.dc.send(JSON.stringify({ sdp: pc.localDescription })); }); return; }
    Object.assign(big, m); room = m.room; mode === 'menu' ? menu() : layPad();
  };
  // if the server is not there yet, onOpen comes back here
  l.next(async () => { await pc.setLocalDescription(await pc.createOffer()); signal('OFFER', to, l.n, { sdp: pc.localDescription, label: 'trainwall', reliable: true, serialization: 'json' }); });
  again(8000);
}
function onSignal(type, from, d) {
  if (mode === 'host') {
    if (type === 'OFFER') { if (d.sdp) addPeer(from, d.connectionId, d.sdp); return; }
    const p = peers.get(from); if (type === 'CANDIDATE' && p && p.n === d.connectionId) p.next(() => p.pc.addIceCandidate(d.candidate));
  } else if (link && from === hostId && link.n === d.connectionId) {
    const l = link;
    if (type === 'ANSWER') l.next(() => l.pc.setRemoteDescription(d.sdp)); else if (type === 'CANDIDATE') l.next(() => l.pc.addIceCandidate(d.candidate));
  }
}

/* ---------- the phone as a pad: a small map of the big screen, nothing of the game is drawn ---------- */
const big = { shape: 16 / 9, sky: .13, night: false, season: 0, muted: false, music: true, color: PLAYERS[0] };
const pad = $('pad'), pen = pad.getContext('2d'), fingers = new Map();
let trail = [], padW = 1, padH = 1, penOn = false;
function layPad() {
  if (mode !== 'control') return;
  const r = $('field').getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
  padW = Math.max(1, Math.floor(Math.min(r.width, r.height * big.shape))); padH = Math.max(1, Math.floor(padW / big.shape));
  if (pad.width !== Math.round(padW * k) || pad.height !== Math.round(padH * k)) { pad.width = Math.round(padW * k); pad.height = Math.round(padH * k); pad.style.width = padW + 'px'; pad.style.height = padH + 'px'; }
  $('turn').hidden = !(big.shape > 1 && r.height > r.width);
  $('do-night').querySelector('span').textContent = big.night ? 'Day' : 'Night';
  $('do-night').classList.toggle('on', big.night); $('do-sound').classList.toggle('off', big.muted); $('do-music').classList.toggle('off', !big.music);
  $('control').style.setProperty('--mine', big.color);
  if (!penOn) drawPad();
}
function drawPad() {
  const k = pad.width / padW, y = padH * big.sky, t = performance.now();
  pen.setTransform(k, 0, 0, k, 0, 0);
  pen.fillStyle = big.night ? '#4d5b96' : '#9fd6ec'; pen.fillRect(0, 0, padW, padH);
  pen.fillStyle = big.night ? '#566a78' : SEASONS[big.season].grass;
  pen.beginPath(); pen.moveTo(0, y + padH * .03); pen.quadraticCurveTo(padW / 2, y - padH * .03, padW, y + padH * .03); pen.lineTo(padW, padH); pen.lineTo(0, padH); pen.fill();
  trail = trail.filter(p => t - p.t < 900);
  pen.lineCap = 'round'; pen.strokeStyle = big.color; pen.lineWidth = 9;
  for (const p of trail) { pen.globalAlpha = .7 * (1 - (t - p.t) / 900); pen.beginPath(); pen.moveTo(p.a.x * padW, p.a.y * padH); pen.lineTo(p.b.x * padW, p.b.y * padH); pen.stroke(); }
  pen.globalAlpha = 1; pen.fillStyle = big.color;
  for (const p of fingers.values()) { pen.beginPath(); pen.arc(p.x * padW, p.y * padH, 26, 0, TAU); pen.globalAlpha = .35; pen.fill(); pen.globalAlpha = 1; }
  penOn = trail.length > 0 || fingers.size > 0;
  if (penOn) requestAnimationFrame(drawPad);
}
const wake = () => { if (!penOn) { penOn = true; requestAnimationFrame(drawPad); } };
const tellHost = m => { if (linkOpen()) link.dc.send(JSON.stringify(m)); };
const round = v => Math.round(clamp(v, 0, 1) * 1e4) / 1e4;
const spot = e => { const r = pad.getBoundingClientRect(); return { x: round((e.clientX - r.left) / r.width), y: round((e.clientY - r.top) / r.height) }; };
let fingerNo = 0;
pad.addEventListener('pointerdown', e => {
  if (e.button > 0 || !linkOpen()) return;
  e.preventDefault(); stayAwake(); try { pad.setPointerCapture(e.pointerId); } catch {}
  const p = spot(e), n = fingerNo = (fingerNo + 1) % 1e6; fingers.set(e.pointerId, { ...p, n }); tellHost(['d', n, p.x, p.y]); wake();
});
pad.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f) return;
  const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [], xy = [];
  for (const q of all.length ? all : [e]) { const p = spot(q); trail.push({ a: { x: f.x, y: f.y }, b: p, t: performance.now() }); f.x = p.x; f.y = p.y; xy.push(p.x, p.y); }
  tellHost(['m', f.n, ...xy]);
});
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, e => { const f = fingers.get(e.pointerId); if (f) { fingers.delete(e.pointerId); tellHost(['u', f.n]); wake(); } });
for (const n of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu', 'dblclick']) $('control').addEventListener(n, e => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });
$('do-night').onclick = () => tellHost(['do', 'night']);
$('do-season').onclick = () => tellHost(['do', 'season']);
$('do-sound').onclick = () => tellHost(['do', 'sound']);
$('do-music').onclick = () => tellHost(['do', 'music']);
holdButton($('do-land'), () => tellHost(['do', 'land']));
addEventListener('resize', layPad);

/* ---------- begin ---------- */
/* One home has one IPv4 address, or one block of IPv6 addresses that share the first four groups. */
function home(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::'), a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}
async function findHome() { // Cloudflare tells every page the address it is called from
  const ip = /^ip=(.+)$/m.exec(await (await fetch('/cdn-cgi/trace', { cache: 'no-store' })).text())[1];
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SECRET + home(ip)));
  return 'trainwall-' + [...new Uint8Array(h)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
render();
if (!PHONES || location.protocol === 'file:') host();
else {
  findHome().then(id => { hostId = id; connect(); }).catch(() => { if (mode === 'boot') host(); });
  setTimeout(() => { if (mode === 'boot') host(); }, 4000); // no answer: play here, and offer it to the others once there is one
}
