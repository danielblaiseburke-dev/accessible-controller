// Everplay on top of any game: voice, face, touch, gamepad and keyboard onto one pad, the small line at the top that says what was
// heard, the menu that "controller" opens, and the button swap. What PlayLayer.java does in the Android app.
import { Commands, Controls, Face, Lips, Pad } from './core.js';
import { Ear } from './ear.js';
import { Eye } from './eye.js';

const KEYBOARD = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', x: 'A', z: 'B', Enter: 'START', Backspace: 'BACK', a: 'LEFT_SHOULDER', s: 'RIGHT_SHOULDER', q: 'LEFT_TRIGGER', w: 'RIGHT_TRIGGER' };
const MENU = [['Game', 'back to playing'], ['Save', 'keep your place now'], ['Save and exit', 'keep your place and leave'], ['Exit', 'leave without saving'], ['Center', 'your head’s place now is its rest']];
const MENU_WORDS = MENU.map(([w]) => w.toLowerCase());
const secs = () => performance.now() / 1000;
const plain = (t) => t.replaceAll('[talk]', '').replaceAll('[unk]', '').trim();
const usual = (b) => ({ BACK: 'Select', START: 'Start', LEFT_SHOULDER: 'L', RIGHT_SHOULDER: 'R' })[b] || b.replace('DPAD_', 'D-pad ').replace(/[A-Z]+$/, (w) => (b.startsWith('DPAD') ? w.toLowerCase() : w));

/** The screen of one game: what it brings in `html`, with Everplay's own parts on top. */
export function screen(name, html) {
  const root = document.createElement('div');
  root.className = 'ev-game';
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', name);
  root.innerHTML = `${html}<canvas class="ev-pad"></canvas><button class="ev-line" aria-label="Everplay menu"></button>
    <div class="ev-menu" role="dialog" aria-label="Menu" hidden><p role="status"></p>${MENU.map(([w, does]) => `<button data-word="${w.toLowerCase()}"><b>${w}</b>${does}</button>`).join('')}</div>
    <div class="ev-swap" role="status" hidden><small>Game paused</small><h2></h2><b></b><p></p></div>`;
  document.body.append(root);
  return root;
}

/** on, what the game does:
 *    pad(state)         the pad changed (Pad.state in core.js)
 *    buttons            gamepad button number -> name, and stick: 'DPAD' or 'LSTICK', what the left stick and arrow keys press
 *    touch(pad, menu)   makes the touch controls: { show(state), place() }
 *    pause(on)          the menu or the swap is open
 *    save()             true, or why it couldn't
 *    unsaved()          true when leaving now would lose something
 *    leave()            clears up; the screen goes when it is done
 *    names              button name -> what this game's player calls it, if not the usual
 *    hide(), back()     the app went to the background, and is here again */
export function layer(root, { game, profile, may, log }, on) {
  const $ = (s) => root.querySelector(s), line = $('.ev-line'), menu = $('.ev-menu'), swapBox = $('.ev-swap');
  const named = (b) => on.names?.[b] || usual(b);
  const controls = new Controls(game, profile.voice), commands = new Commands(controls), lips = new Lips();
  let over, menuOpen = false, exitAsked = false, note = '', swapping = null, mic = '', cam = '', last = '', until = 0, closed = false;
  const finished = new Promise((ok) => { over = ok; });

  // ---- the pad
  let touch, logged = '';
  const way = (n, x, y) => { const r = (v) => Math.round(v * 2) / 2 || 0; return r(x) || r(y) ? [`${n}(${r(x)} ${r(y)})`] : []; };       // sticks in rough steps, or the head would fill the log
  const pad = new Pad((s) => { const l = [...s.buttons, ...way('LSTICK', s.lx, s.ly), ...way('RSTICK', s.rx, s.ry)].join('+') || '-'; if (l !== logged) log('pad', logged = l); on.pad(s); touch?.show(s); });
  touch = on.touch(pad, () => open(!menuOpen));
  const face = new Face(controls.face, profile, controls.tapMs, pad, (what, detail) => {
    log(what, detail);
    if (what === 'combo') { if (!swapping && !menuOpen) { Commands.play(controls.combos.get(detail), pad, 'face'); show(detail); } } else if (what === 'gesture' && detail.includes(' on ')) show(detail.split(' ')[0].split('#')[0].replace('_', ' '));
    else if (what === 'face') { cam = detail === 'lost' ? 'can’t see your face' : ''; draw(); }
  });
  const useVoice = profile.useVoice !== false && may.mic, useFace = profile.useFace !== false && face.ready() && may.camera;
  const useLips = useVoice && controls.lips && may.camera;      // needs the camera too, also when the face presses nothing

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
    // Lip Assist: a word acts only if the player's lips moved with it. Stopping always works.
    const still = useLips && commands.notes.some((n) => n.actions.length) && !lips.allows(secs());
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
      if (f.none) face.nothing(secs()); else { f.t = secs(); if (useFace) face.frame(f); lips.see(f.t, f.values); }
      looks++; lookMs += ms;
      const now = performance.now();
      if (now - second > 5000) { log('camera', `${(looks * 1000 / (now - second)).toFixed(0)} pictures a second, ${(lookMs / looks).toFixed(0)} ms each`); second = now; looks = lookMs = 0; }
    },
    status: (s) => { log('camera', s); cam = s === 'watching' ? '' : s.startsWith('error') ? `face is off: ${s.slice(7)}` : 'camera is starting'; draw(); },
  });

  // ---- the menu
  function open(yes) {
    if (menuOpen === yes || closed || swapping) return;
    menuOpen = yes;
    pad.releaseAll(); face.pause(yes || commands.asleep); commands.reset();
    exitAsked = false; note = '';
    menu.hidden = !yes;
    on.pause(yes); listen(); draw();
  }
  async function choose(word) {
    if (!menuOpen) return;
    log('menu', word);
    if (word === 'game') open(false);
    else if (word === 'center') { face.recenter(); open(false); show('centered'); } else if (word === 'save') { const ok = await on.save(); open(false); show(ok === true ? 'Saved' : ok, 3000); } else if (word === 'save and exit') {
      const ok = await on.save();
      if (ok === true) leave(); else { note = ok; draw(); }
    } else if (word === 'exit') {
      if (on.unsaved() && !exitAsked) { exitAsked = true; note = 'Not saved yet. Exit again to leave without saving'; draw(); return; }
      leave();
    }
  }
  menu.onclick = (e) => { const w = e.target.closest('[data-word]')?.dataset.word; if (w) choose(w); };
  line.onclick = () => open(!menuOpen);

  // ---- the in-game swap: two buttons are named, the new pairing shows, the confirm word keeps it until the game is closed
  function swapStart() {
    if (swapping || menuOpen) return;
    swapping = { a: null, b: null };
    pad.releaseAll(); face.pause(true); commands.reset(); on.pause(true); listen(); swapPaint(); swapBox.hidden = false;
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
    commands.reset(); face.pause(commands.asleep); on.pause(false); listen();
    show(ok ? `${named(a)} and ${named(b)} swapped` : 'Nothing swapped');
  }

  // ---- a real controller and a keyboard
  let held = new Set();
  function gamepads() {
    const now = new Set();
    for (const g of navigator.getGamepads?.() || []) {
      if (!g) continue;
      g.buttons.forEach((b, i) => { if (b.pressed && on.buttons[i]) now.add(on.buttons[i]); });
      const [x = 0, y = 0, rx = 0, ry = 0] = g.axes;
      if (on.stick === 'LSTICK') {
        const live = (a, b) => (Math.hypot(a, b) > .15 ? [a, -b] : [0, 0]);
        pad.stick('L', 'gamepad', ...live(x, y)); pad.stick('R', 'gamepad', ...live(rx, ry));
      } else { if (x < -.5) now.add('DPAD_LEFT'); if (x > .5) now.add('DPAD_RIGHT'); if (y < -.5) now.add('DPAD_UP'); if (y > .5) now.add('DPAD_DOWN'); }
    }
    for (const b of held) if (!now.has(b)) pad.release(b, 'gamepad');
    for (const b of now) if (!held.has(b)) pad.press(b, 'gamepad');
    held = now;
  }
  const every = () => { if (closed) return; requestAnimationFrame(every); gamepads(); };
  const onKey = (e) => {
    let b = KEYBOARD[e.key];
    if (!b) return;
    if (e.key.startsWith('Arrow')) b = `${on.stick}_${b}`;
    e.preventDefault(); if (e.repeat) return; if (e.type === 'keydown') pad.press(b, 'keyboard'); else pad.release(b, 'keyboard');
  };

  // ---- comings and goings
  const begin = () => { if (useVoice) { listen(); ear.start(); } if (useFace || useLips) eye.start(); };
  const onHide = () => {
    if (closed) return;
    if (document.hidden) { on.hide(); ear.stop(true); eye.stop(); face.letGo(); commands.reset(); pad.releaseAll(); } else { on.back(); begin(); }
  };
  const onSize = () => touch.place();
  function leave() {
    if (closed) return;
    closed = true;
    ear.stop(true); eye.stop(); eye.video.remove();
    removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); removeEventListener('resize', onSize); document.removeEventListener('visibilitychange', onHide);
    window.EverplayBack = null;
    Promise.resolve(on.leave()).catch((e) => log('error', `leaving: ${e}`)).finally(() => { root.remove(); over(); });
  }
  addEventListener('keydown', onKey); addEventListener('keyup', onKey); addEventListener('resize', onSize); document.addEventListener('visibilitychange', onHide);
  window.EverplayBack = () => open(!menuOpen);           // the phone's back gesture: the menu, as leaving asks about saving
  log('play', `${game.name} voice=${useVoice} face=${useFace} lips=${useLips} wait=${controls.confirmMs} words=${[...controls.words].map((w) => w.join('=')).join(' ')}`);
  draw(); begin(); every();
  return { finished, leave, show, pad, stopped: () => menuOpen || !!swapping };
}
