// Times a real Wii game on this phone. The engine and its page are Everplay's own (everplay/wii). The game is read straight from the file
// the player chose: nothing is copied, kept or sent. Speed is the Wii's own clock against a real one, so a game that draws 30 pictures
// a second by design still reads 100%.
import { look } from '/wii/disc.js';
import { version } from '/update.js';
import * as report from '/report.js';

const $ = (id) => document.getElementById(id), HELLO = 'Choose a Wii game file (.rvz, .wbfs or .iso). It stays on this phone.\n\nPlay until you can walk around, keep going for a minute, then open Menu for the result.';
const EVERY = 5000, SKIP = 1;           // one reading each 5 seconds; the first after the start, or after the menu, isn't counted
let frame, game, on = false, began = 0, started = 0, readings = [], skip = SKIP, last, lock, stop = () => {};
report.start(await version());
$('text').style.whiteSpace = 'pre-line'; $('text').textContent = HELLO;
$('home').onclick = () => { location.href = '/?app'; };
$('go').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  $('go').hidden = true;
  try { await play(f); } catch (x) { ended(x); }
};

function ended(x) {
  on = false; stop(); report.doing(''); lock?.release().catch(() => {});
  $('screen').src = 'about:blank'; if ($('sheet').open) $('sheet').close();
  $('play').hidden = true; $('front').hidden = false; $('bar').hidden = true; $('go').hidden = false; $('go').textContent = x || readings.length ? 'Choose again' : 'Choose a Wii game';
  $('title').textContent = x ? 'The game stopped' : 'Wii game speed';
  $('text').textContent = x ? `${x.message}.${readings.length ? `\n\nUntil then: ${result()}` : ''}` : readings.length ? result() : HELLO;
  if (x) report.failure(x, 'Wii game speed');
}

async function play(file) {
  readings = []; skip = SKIP; last = null; $('title').textContent = 'Starting the game'; $('text').textContent = '';
  game = await look(async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer()), file.size);
  report.doing('Wii game speed');
  lock = await navigator.wakeLock?.request('screen').catch(() => null);
  await new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('Its page didn’t open')), 15000), done = () => { clearTimeout(t); ok(); }, s = $('screen');
    s.onload = () => { const w = s.contentWindow; if (w.location.href === 'about:blank') return; if (w.Frame) done(); else w.addEventListener('everplay-frame', done); };
    s.src = '/wii/index.html';
  });
  frame = $('screen').contentWindow.Frame;
  $('play').hidden = false; $('play').classList.add('unseen');        // off the page, Chrome would slow it down
  began = performance.now();
  await frame.start(game.id || 'program', { file, controller: 'wiimote-nunchuk', renderer: new URLSearchParams(location.search).get('renderer') || undefined, failed: ended, progress: (p) => {
    $('bar').hidden = p >= 1; $('bar').firstElementChild.style.width = `${Math.round(p * 100)}%`;
    $('text').textContent = p < 1 ? 'Getting the Wii part of Everplay, the first time only.' : 'This can take a minute.';
  } });
  started = performance.now() - began;
  $('front').hidden = true; $('play').classList.remove('unseen'); on = true;
  const t = setInterval(read, EVERY); stop = () => clearInterval(t);
  $('rate').textContent = 'Measuring'; read();
}

async function read() {
  if (!on || $('sheet').open || document.hidden) { last = null; return; }
  const now = { clock: await frame.clock().catch(() => null), pictures: frame.pictures(), at: performance.now() }, was = last;
  if (now.clock === null) return;
  last = now;
  if (!was || skip-- > 0) return;
  const s = (now.at - was.at) / 1000, r = { speed: (now.clock - was.clock) / s, pictures: (now.pictures - was.pictures) / s };
  readings.push(r); $('rate').textContent = `${Math.round(r.speed * 100)}% speed\n${Math.round(r.pictures)} pictures`;
}
const middle = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
function numbers() {
  const speed = readings.map((r) => Math.round(r.speed * 100));
  return { speed: middle(speed), slowest: Math.min(...speed), pictures: Math.round(middle(readings.map((r) => r.pictures))), seconds: readings.length * EVERY / 1000, start: Math.round(started / 1000) };
}
const verdict = (n) => (n.speed >= 97 ? (n.slowest >= 90 ? 'Full speed' : 'Full speed, with slow moments') : n.speed >= 85 ? 'A little slow' : 'Too slow to play well');
function result() {
  if (!readings.length) return 'Nothing measured yet. Play for about 15 seconds first.';
  const n = numbers();
  return `${verdict(n)}: ${n.speed}% of a real Wii’s speed, ${n.slowest}% at the slowest, ${n.pictures} pictures a second. Measured for ${n.seconds} seconds; the game took ${n.start} seconds to start.`;
}

// ---- playing
const held = new Map();        // finger -> its button
const tell = () => {
  const s = { buttons: [], lx: 0, ly: 0, rx: 0, ry: 0 };
  for (const b of held.values()) { if (b.s) { s.lx += b.s[0]; s.ly += b.s[1]; } else s.buttons.push(b.b); }
  const far = Math.hypot(s.lx, s.ly); if (far > 1) { s.lx /= far; s.ly /= far; }
  frame?.pad(s);
};
for (const el of document.querySelectorAll('#pad [data-b], #pad [data-s]')) {
  const what = { b: el.dataset.b, s: el.dataset.s?.split(',').map(Number) };
  el.onpointerdown = (e) => { el.setPointerCapture(e.pointerId); held.set(e.pointerId, what); el.classList.add('on'); tell(); };
  el.onpointerup = el.onpointercancel = (e) => { held.delete(e.pointerId); el.classList.remove('on'); tell(); };
}
const point = (e) => { const r = $('touch').getBoundingClientRect(); frame?.point((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
$('touch').onpointerdown = (e) => { $('touch').setPointerCapture(e.pointerId); point(e); held.set(e.pointerId, { b: 'A' }); tell(); };
$('touch').onpointermove = (e) => { if (e.buttons) point(e); };
$('touch').onpointerup = $('touch').onpointercancel = (e) => { held.delete(e.pointerId); tell(); };
addEventListener('contextmenu', (e) => e.preventDefault());

const pause = (yes) => { last = null; skip = SKIP; if (on) frame.pause(yes).catch((e) => report.failure(e, 'Wii game speed')); };
document.addEventListener('visibilitychange', () => { if (!$('sheet').open) pause(document.hidden); });
$('menu').onclick = () => {
  $('verdict').textContent = readings.length ? verdict(numbers()) : 'Keep playing'; $('results').textContent = result(); $('share').hidden = !readings.length; $('share').textContent = 'Share the results';
  $('sheet').showModal(); pause(true);
  if (readings.length) report.event('wii speed', numbers());
};
$('sheet').onclose = () => { if (on) pause(false); };
$('back').onclick = () => $('sheet').close();
$('leave').onclick = () => { on = false; frame.stop().catch(() => {}).then(() => ended()); };
$('share').onclick = async () => {
  const text = `Everplay Test ${await version()}, ${game.title || 'a Wii program'}\n${result()}\n${frame.size()} picture, ${navigator.hardwareConcurrency} cores, ${navigator.userAgent}`;
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('share').textContent = 'Copied'; } } catch { /* closed without sharing */ }
};
