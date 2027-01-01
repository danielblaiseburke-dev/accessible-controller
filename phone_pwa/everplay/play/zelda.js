// Ocarina of Time with Everplay's voice and face on top: what ZeldaActivity.java does in the Android app. The engine runs in a page
// of its own (zelda/frame.js); it is a pack the player adds by hand (pack.js), never part of this app's own files.
import { layer, screen } from './layer.js';
import { Touch64 } from './touch64.js';

const GAMEPAD = ['A', 'B', 'X', 'Y', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_TRIGGER', 'RIGHT_TRIGGER', null, 'START', null, null, 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'];
const NAMES = { LEFT_TRIGGER: 'Z', RIGHT_TRIGGER: 'R', LEFT_SHOULDER: 'L', RSTICK_UP: 'C up', RSTICK_DOWN: 'C down', RSTICK_LEFT: 'C left', RSTICK_RIGHT: 'C right', LSTICK_UP: 'Up', LSTICK_DOWN: 'Down', LSTICK_LEFT: 'Left', LSTICK_RIGHT: 'Right' };

// Profiles made for a Nintendo 64 name two buttons as its emulators do: B is X, and R is the right shoulder button.
const AS_N64 = { X: 'B', RIGHT_SHOULDER: 'RIGHT_TRIGGER' };

/** Comes back when the player leaves the game. */
export async function play(id, about) {
  const { game, log } = about;
  const root = screen(game.name, '<iframe class="ev-screen" title="Ocarina of Time" tabindex="-1"></iframe><p class="ev-wait" role="status">Starting the game…</p>'), frame = root.querySelector('iframe');
  root.classList.add('ev-zelda');
  let engine, on, ended = null, lines = 0, savedAt = performance.now();
  try {
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('its page didn’t open')), 15000);
      frame.onload = () => { const w = frame.contentWindow; if (w.Frame) { clearTimeout(t); ok(); } else w.addEventListener('everplay-frame', () => { clearTimeout(t); ok(); }); };
      frame.src = '/zelda/index.html';
    });
  } catch (e) { root.remove(); throw e; }
  engine = frame.contentWindow.Frame;

  const say = (l) => { if (++lines < 400) log('engine', String(l).slice(0, 600)); };
  // ---- speed, and the cover until the first picture
  let pictures = 0, counted = performance.now();
  const look = setInterval(() => {
    const n = engine.pictures(), now = performance.now();
    if (n) root.querySelector('.ev-wait')?.remove();
    if (now - counted < 10000) return;
    if (!on.stopped() && !document.hidden) log('speed', `${((n - pictures) * 1000 / (now - counted)).toFixed(1)} frames a second, ${engine.size()}`);
    pictures = n; counted = now;
  }, 500);

  on = layer(root, about, {
    pad: (s) => engine.pad({ ...s, buttons: s.buttons.map((b) => AS_N64[b] || b) }), buttons: GAMEPAD, stick: 'LSTICK', names: NAMES,
    touch: (pad, menu) => new Touch64(root.querySelector('.ev-pad'), frame, pad, menu),
    pause: engine.pause,
    async save() {
      try {
        if (!await engine.save()) return 'The game can’t be saved at this spot';
        savedAt = performance.now();
        return true;
      } catch (e) { log('error', `save: ${e}`); return 'Couldn’t save. Free some room on the phone, then try again'; }
    },
    unsaved: () => performance.now() - savedAt > 3000,
    hide() { engine.save().catch((e) => log('error', `save: ${e}`)); engine.pause(true); },
    back() { if (!on.stopped()) engine.pause(false); },
    async leave() { clearInterval(look); await engine.copy().catch((e) => log('error', `saves: ${e}`)); log('play', `closed after ${engine.pictures()} pictures`); frame.src = 'about:blank'; },
  });
  engine.start({ said: say, stopped(e) { if (e) { ended = e; log('error', `engine: ${e.stack || e}`); } on.leave(); } }).catch((e) => { ended = e; on.leave(); });
  await on.finished;
  if (ended) throw new Error('it stopped by itself. Your saves are kept. Settings > Send the log tells what happened');
}
