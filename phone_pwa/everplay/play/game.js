// Plays a Game Boy Advance game with voice, face, touch or a real controller. What GbaActivity.java and PlayLayer.java do in the
// Android app: the game, the small line at the top that says what was heard, the menu that "controller" opens, and the button swap.
import { Commands, Controls, Face, Lips, Pad } from './core.js';
import { Ear } from './ear.js';
import { Eye } from './eye.js';
import { Touch } from './touch.js';
import * as files from './files.js';
import { Emulator, W, H } from '/mgba/emulator.mjs';

const KEYS = { A: 'A', B: 'B', START: 'START', BACK: 'SELECT', DPAD_UP: 'UP', DPAD_DOWN: 'DOWN', DPAD_LEFT: 'LEFT', DPAD_RIGHT: 'RIGHT', LEFT_SHOULDER: 'L', RIGHT_SHOULDER: 'R' };
const KEYBOARD = { ArrowUp: 'DPAD_UP', ArrowDown: 'DPAD_DOWN', ArrowLeft: 'DPAD_LEFT', ArrowRight: 'DPAD_RIGHT', x: 'A', z: 'B', Enter: 'START', Backspace: 'BACK', a: 'LEFT_SHOULDER', s: 'RIGHT_SHOULDER' };
const GAMEPAD = ['A', 'B', 'B', null, 'LEFT_SHOULDER', 'RIGHT_SHOULDER', null, null, 'BACK', 'START', null, null, 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'];
const FPS = 16777216 / 280896;
const MENU = [['Game', 'back to playing'], ['Save', 'keep your place now'], ['Save and exit', 'keep your place and leave'], ['Exit', 'leave without saving'], ['Center', 'your head’s place now is its rest']];
const MENU_WORDS = MENU.map(([w]) => w.toLowerCase());
const secs = () => performance.now() / 1000;
const plain = (t) => t.replaceAll('[talk]', '').replaceAll('[unk]', '').trim();
const named = (b) => ({ BACK: 'Select', START: 'Start', LEFT_SHOULDER: 'L', RIGHT_SHOULDER: 'R' })[b] || b.replace('DPAD_', 'D-pad ').replace(/[A-Z]+$/, (w) => (b.startsWith('DPAD') ? w.toLowerCase() : w));
const same = (a, b) => a?.length === b?.length && a.every((x, i) => x === b[i]);

/** Comes back when the player leaves the game. */
export async function play(id, { game, profile, may, log }) {
  const [rom, battery, place] = await Promise.all(['rom', 'save', 'place'].map((k) => files.get(`${k}:${id}`)));
  const emu = await Emulator.create();
  if (!rom || !emu.load(rom)) throw new Error('this file isn’t a game Everplay can play');
  if (battery?.length && !emu.restore(battery)) log('error', `the save of ${id} wasn't taken`);
  if (place?.length && !emu.loadPlace(place)) log('error', `couldn't go back to the last place in ${id}`);

  const root = document.createElement('div');
  root.className = 'ev-game';
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', game.name);
  root.innerHTML = `<canvas class="ev-screen" width="${W}" height="${H}"></canvas><canvas class="ev-pad"></canvas><button class="ev-line" aria-label="Everplay menu"></button>
    <div class="ev-menu" role="dialog" aria-label="Menu" hidden><p role="status"></p>${MENU.map(([w, does]) => `<button data-word="${w.toLowerCase()}"><b>${w}</b>${does}</button>`).join('')}</div>
    <div class="ev-swap" role="status" hidden><small>Game paused</small><h2></h2><b></b><p></p></div>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s), line = $('.ev-line'), menu = $('.ev-menu'), swapBox = $('.ev-swap');

  const controls = new Controls(game, profile.voice), commands = new Commands(controls), lips = new Lips();
  let over, menuOpen = false, exitAsked = false, note = '', swapping = null, mic = '', cam = '', last = '', until = 0, keptAt = 0, paused = false, closed = false, keptBattery = battery;
  const finished = new Promise((ok) => { over = ok; });

  // ---- the pad
  let touch;
  const pad = new Pad((s) => { log('pad', s.buttons.join('+') || '-'); emu.setHeld(s.buttons.filter((b) => KEYS[b]).map((b) => KEYS[b])); touch?.show(s.buttons); });
  touch = new Touch($('.ev-pad'), $('.ev-screen'), pad, () => open(!menuOpen));
  const face = new Face(controls.face, profile, controls.tapMs, pad, (what, detail) => {
    log(what, detail);
    if (what === 'combo') { if (!swapping && !menuOpen) { Commands.play(controls.combos.get(detail), pad, 'face'); show(detail); } } else if (what === 'gesture' && detail.includes(' on ')) show(detail.split(' ')[0].split('#')[0].replace('_', ' '));
    else if (what === 'face') { cam = detail === 'lost' ? 'can’t see your face' : ''; draw(); }
  });
  const useVoice = profile.useVoice !== false && may.mic, useFace = profile.useFace !== false && face.ready() && may.camera;

  // ---- the line at the top
  function show(s, ms = 1500) { last = s; until = performance.now() + ms; draw(); setTimeout(draw, ms + 100); }
  function draw() {
    const s = commands.asleep ? 'Asleep. Say “wake”' : performance.now() < until ? last : mic || cam || '●';
    line.textContent = s; line.classList.toggle('calm', s === '●');
    $('.ev-menu p').textContent = note || 'Say one of these';
  }

  // ---- voice
  const ear = new Ear({
    level() {}, partial: (t) => heard(t, false), done: (t) => heard(t, true),
    status: (s) => { log('voice', s); mic = s === 'listening' ? '' : s.startsWith('error') ? `voice is off: ${s.slice(7)}` : 'voice is starting'; draw(); },
  });
  const listen = () => ear.words(menuOpen ? [...new Set(MENU_WORDS.join(' ').split(' '))] : swapping ? [...controls.words.keys(), controls.confirmWord, controls.cancelWord] : controls.vocabulary());
  let guess = '';
  function heard(text, done) {
    if (closed) return;
    if (text) face.talking(secs());
    if (text && (done || text !== guess)) log(done ? 'heard' : 'guess', text);
    guess = done ? '' : text;
    if (menuOpen) { if (done && MENU_WORDS.includes(text.trim())) choose(text.trim()); return; }       // said on its own, and only once it is certain
    if (swapping) { if (done) swapHeard(plain(text)); return; }
    if (done) commands.done(text); else commands.partial(text);
    // Soundless: a word acts only if the player's lips moved with it. Stopping always works.
    const still = controls.soundless && useFace && commands.notes.some((n) => n.actions.length) && !lips.allows(secs());
    let did = false;
    for (const n of commands.notes) {
      const actions = still ? n.actions.filter((a) => a.kind.startsWith('release')) : n.actions;
      log('word', `'${n.word}' -> ${actions.map((a) => `${a.kind} ${a.button}`.trim()).join(', ') || 'nothing'}${still ? ', the lips were still' : n.why ? `, ${n.why}` : ''}`);
      if (still && done && actions.length < n.actions.length) show('Not you (lips still)');
      for (const a of actions) {
        did = true;
        Commands.apply(a, pad, controls);
        if (a.kind === 'app') open(true);
        if (a.kind === 'swap') swapStart();
        if (a.kind === 'sleep' || a.kind === 'wake') { face.pause(a.kind === 'sleep'); draw(); }
      }
    }
    if (did && !still) show(plain(text).split(/\s+/).at(-1));
  }

  // ---- face
  let looks = 0, lookMs = 0, second = performance.now();
  const eye = new Eye({
    frame(f, ms) {
      if (closed) return;
      if (f.none) face.nothing(secs()); else { f.t = secs(); face.frame(f); lips.see(f.t, f.values); }
      looks++; lookMs += ms;
      const now = performance.now();
      if (now - second > 5000) { log('camera', `${(looks * 1000 / (now - second)).toFixed(0)} pictures a second, ${(lookMs / looks).toFixed(0)} ms each`); second = now; looks = lookMs = 0; }
    },
    status: (s) => { log('camera', s); cam = s === 'watching' ? '' : s.startsWith('error') ? `face is off: ${s.slice(7)}` : 'camera is starting'; draw(); },
  });

  // ---- the menu
  const pause = (on) => { paused = on; sound?.port.postMessage(null); };
  function open(on) {
    if (menuOpen === on || closed || swapping) return;
    menuOpen = on;
    pad.releaseAll(); face.pause(on || commands.asleep); commands.reset();
    exitAsked = false; note = '';
    menu.hidden = !on;
    pause(on); listen(); draw();
  }
  async function choose(word) {
    if (!menuOpen) return;
    log('menu', word);
    if (word === 'game') open(false);
    else if (word === 'center') { face.recenter(); open(false); show('centered'); } else if (word === 'save') { const ok = await keep(true); open(false); show(ok ? 'Saved' : 'Couldn’t save'); } else if (word === 'save and exit') {
      if (await keep(true)) leave(); else { note = 'Couldn’t save. Free some room on the phone, then try again'; draw(); }
    } else if (word === 'exit') {
      if (emu.frames - keptAt > 180 && !exitAsked) { exitAsked = true; note = 'Not saved yet. Exit again to leave without saving'; draw(); return; }
      await keep(false); leave();
    }
  }
  menu.onclick = (e) => { const w = e.target.closest('[data-word]')?.dataset.word; if (w) choose(w); };
  line.onclick = () => open(!menuOpen);

  // ---- saving: the game's own save always, the exact place when asked or when the app goes to the background
  async function keep(withPlace) {
    try {
      const save = emu.save(), out = {};
      if (save.length) out[`save:${id}`] = save;
      if (withPlace) { const p = emu.place(); if (!p.length) throw new Error('no place'); out[`place:${id}`] = p; }
      const at = emu.frames;
      await files.put(out);
      keptBattery = save;
      if (withPlace) keptAt = at;
      return true;
    } catch (e) { log('error', `save: ${e}`); return false; }
  }
  const everySave = setInterval(() => { if (!paused && !same(emu.save(), keptBattery)) keep(false); }, 5000);       // a save made inside the game is safe within seconds

  // ---- the in-game swap: two buttons are named, the new pairing shows, the confirm word keeps it until the game is closed
  function swapStart() {
    if (swapping || menuOpen) return;
    swapping = { a: null, b: null };
    pad.releaseAll(); face.pause(true); commands.reset(); pause(true); listen(); swapPaint(); swapBox.hidden = false;
  }
  function swapPaint() {
    const a = swapping.a && named(swapping.a), b = swapping.b && named(swapping.b), { confirmWord, cancelWord } = controls;
    swapBox.querySelector('h2').textContent = !a ? 'Swap two buttons' : !b ? 'Now the second button' : `${a} and ${b} swap`;
    swapBox.querySelector('b').textContent = a ? `${a} ⇄ ${b || '?'}` : '';
    swapBox.querySelector('p').textContent = b ? `Say “${confirmWord}” to keep it, or “${cancelWord}” to go back` : `Say a button, or “${cancelWord}” to go back`;
  }
  function swapHeard(w) {
    if (!w) return;
    if (w === controls.cancelWord) return swapEnd(false);
    if (w === controls.confirmWord) { if (swapping.b) swapEnd(true); return; }
    const b = controls.words.get(w);
    if (!b) return;
    if (!swapping.a) swapping.a = b; else if (!swapping.b && b !== swapping.a) swapping.b = b;
    swapPaint();
  }
  function swapEnd(ok) {
    const { a, b } = swapping;
    if (ok) { controls.swap(a, b); face.swap(a, b); log('swap', `${a} <-> ${b}`); }
    swapping = null; swapBox.hidden = true;
    commands.reset(); face.pause(commands.asleep); pause(false); listen();
    show(ok ? `${named(a)} and ${named(b)} swapped` : 'Nothing swapped');
  }

  // ---- sound
  let sound, audio;
  try {
    audio = new AudioContext({ sampleRate: emu.sampleRate(), latencyHint: 'interactive' });
    await audio.audioWorklet.addModule('/play/sound.js');
    sound = new AudioWorkletNode(audio, 'sound', { numberOfInputs: 0, outputChannelCount: [2] });
    sound.connect(audio.destination);
    audio.resume().catch(() => {});
  } catch (e) { log('error', `sound: ${e}`); }

  // ---- the game itself, one picture every 1/59.7 second
  const c = $('.ev-screen').getContext('2d', { alpha: false }), picture = new ImageData(W, H);
  let t = performance.now(), owed = 1, held = new Set(), shown = 0, counted = t, longest = 0;
  function gamepads() {
    const now = new Set();
    for (const g of navigator.getGamepads?.() || []) {
      if (!g) continue;
      g.buttons.forEach((b, i) => { if (b.pressed && GAMEPAD[i]) now.add(GAMEPAD[i]); });
      const [x = 0, y = 0] = g.axes;
      if (x < -.5) now.add('DPAD_LEFT'); if (x > .5) now.add('DPAD_RIGHT'); if (y < -.5) now.add('DPAD_UP'); if (y > .5) now.add('DPAD_DOWN');
    }
    for (const b of held) if (!now.has(b)) pad.release(b, 'gamepad');
    for (const b of now) if (!held.has(b)) pad.press(b, 'gamepad');
    held = now;
  }
  function tick(now) {
    if (closed) return;
    requestAnimationFrame(tick);
    gamepads();
    const gap = now - t;
    t = now;
    if (paused || document.hidden) { counted = now; shown = longest = 0; return; }
    longest = Math.max(longest, gap);
    owed = Math.min(3, owed + gap * FPS / 1000);
    let n = 0;
    for (; owed >= 1; owed--, n++) emu.frame();
    if (n) {
      shown += n;
      picture.data.set(emu.pixels()); c.putImageData(picture, 0, 0);
      const s = emu.audio();
      if (sound && s.length) sound.port.postMessage(s, [s.buffer]);
    }
    if (now - counted > 10000) { log('speed', `${(shown * 1000 / (now - counted)).toFixed(1)} frames a second, longest pause ${longest.toFixed(0)} ms`); counted = now; shown = longest = 0; }
  }

  // ---- comings and goings
  const onKey = (e) => { const b = KEYBOARD[e.key]; if (!b) return; e.preventDefault(); if (e.repeat) return; if (e.type === 'keydown') pad.press(b, 'keyboard'); else pad.release(b, 'keyboard'); };
  const begin = () => { if (useVoice) { listen(); ear.start(); } if (useFace) eye.start(); audio?.resume().catch(() => {}); };
  const onHide = () => {
    if (closed) return;
    if (document.hidden) { keep(true); ear.stop(true); eye.stop(); face.letGo(); commands.reset(); pad.releaseAll(); sound?.port.postMessage(null); } else { t = performance.now(); begin(); }
  };
  const onSize = () => touch.place();
  function leave() {
    closed = true;
    clearInterval(everySave);
    ear.stop(true); eye.stop(); eye.video.remove(); audio?.close();
    removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); removeEventListener('resize', onSize); document.removeEventListener('visibilitychange', onHide);
    window.EverplayBack = null;
    root.remove();
    log('play', `closed after ${emu.frames} pictures`);
    over();
  }
  addEventListener('keydown', onKey); addEventListener('keyup', onKey); addEventListener('resize', onSize); document.addEventListener('visibilitychange', onHide);
  window.EverplayBack = () => open(!menuOpen);           // the phone's back gesture: the menu, as leaving asks about saving
  log('play', `${id} voice=${useVoice} face=${useFace} wait=${controls.confirmMs} words=${[...controls.words].map((w) => w.join('=')).join(' ')}`);
  draw(); begin();
  requestAnimationFrame(tick);
  return finished;
}
