/* Puts the artifact version together: node artifact/build.mjs <output folder>
   It is the game from public/ without the phone link and the home screen parts, plus plugins.js, api.js and wish.js. */
import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname, pub = here + '../public/', out = process.argv[2] + '/';
mkdirSync(out, { recursive: true });
let html = read(pub + 'index.html', 'utf8');
const swap = (from, to) => { if (!(from instanceof RegExp ? from.test(html) : html.includes(from))) throw Error('not found: ' + from); html = html.replace(from, () => to); };
swap(/<meta name="apple-mobile[\s\S]*?(?=<title>)/, '');
swap('<title>trainwall</title>', `<title>Trainwall wishes</title>
<meta name="claude:search" content="A cute picture-book train game for children. Draw tracks with a finger and trains run on them while a town grows alongside, through four seasons, day and night. Tap the microphone and say a wish in any language, such as a dinosaur running, and Claude writes it into the running game. Interactive toy, sandbox, voice-controlled game.">`);
swap(/<link rel="icon"[\s\S]*?(?=<style>)/, '');
swap(/  \.page \{[\s\S]*?(?=  \[hidden\])/, read(here + 'wish.css', 'utf8'));
swap(/<div class="page" id="control">[\s\S]*?(?=<script src="art\.js">)/, read(here + 'wish.html', 'utf8'));
swap('<script src="link.js">', '<script src="plugins.js"></script>\n<script src="api.js"></script>\n<script src="wish.js">');
write(out + 'index.html', html);
for (const f of ['art', 'night', 'sound', 'folk', 'nature', 'air', 'game']) copyFileSync(`${pub}${f}.js`, `${out}${f}.js`);
for (const f of ['plugins.js', 'api.js', 'wish.js']) copyFileSync(here + f, out + f);
