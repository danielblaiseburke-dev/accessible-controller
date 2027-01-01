// Dolphin, the Wii engine, in a page of its own inside Everplay's (play/wii.js): leaving the game removes this page, and with it all the
// memory it took. Everplay's pad reaches it as an ordinary gamepad, pointing as a mouse over the picture, and Home as its key.
// The engine is GPL software by others (engine-source.txt); it is talked to only through these few calls.
import * as keep from './keep.js';
import { textures } from './packs.js';
const NAMES = ['A', 'B', 'X', 'Y', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_TRIGGER', 'RIGHT_TRIGGER', 'BACK', 'START', 'LEFT_THUMB', 'RIGHT_THUMB', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'];
const WRONG = {
  DOLPHIN_THREADS_UNAVAILABLE: 'this browser can’t run it', DOLPHIN_BOOT_TIMEOUT: 'it showed no picture for two minutes',
  DOLPHIN_RESTORE_STATE_FAILED: 'your saved place couldn’t be opened. It is still kept', DOLPHIN_CHECKPOINT_INVALID: 'your saved place couldn’t be opened. It is still kept',
};
const plain = (e) => Object.assign(new Error(WRONG[e?.message] || e?.message || String(e)), { code: e?.message });

const gamepad = (buttons, axes) => ({ id: 'Everplay', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes, buttons: NAMES.map((n) => { const pressed = buttons.includes(n); return { pressed, touched: pressed, value: +pressed }; }) });
let now = gamepad([], [0, 0, 0, 0]), home = false, engine = null, id = '', busy = Promise.resolve();
navigator.getGamepads = () => [now];
// The engine lets go of everything while its page isn't the focused one, and the player's fingers are on Everplay's page, not on this one.
addEventListener('blur', (e) => e.stopImmediatePropagation(), true);
// The engine takes the keyboard focus and has keys of its own: real keys go to Everplay instead, which knows the player's controls.
for (const t of ['keydown', 'keyup']) addEventListener(t, (e) => { if (!e.isTrusted) return; e.stopImmediatePropagation(); e.preventDefault(); parent.dispatchEvent(new parent.KeyboardEvent(t, { key: e.key, code: e.code, repeat: e.repeat, cancelable: true })); }, true);

const after = (fn) => (busy = busy.catch(() => {}).then(fn));      // pausing, going on and saving, one at a time

window.Frame = {
  pad(s) {
    now = gamepad(s.buttons, [s.lx, -s.ly, s.rx, -s.ry]);
    const h = s.buttons.includes('GUIDE');
    if (h !== home) { home = h; dispatchEvent(new KeyboardEvent(h ? 'keydown' : 'keyup', { code: 'KeyH', cancelable: true })); }
  },
  /** Where the Wii Remote points: -1..1 from the middle, up is positive. */
  point(x, y) {
    const c = engine?.canvas, r = c?.getBoundingClientRect();
    if (r) c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * (x + 1) / 2, clientY: r.top + r.height * (1 - y) / 2 }));
  },
  pictures: () => engine?.frameCount() || 0,
  /** Seconds the Wii's own clock has run: a second of it in a second of ours is full speed. */
  clock: () => engine.clock(),
  size: () => (engine ? `${engine.canvas.width}x${engine.canvas.height}` : ''),
  pause: (on) => after(() => (on ? engine?.pause() : engine?.resume())),
  /** Keeps the player's place. which: "place" when they asked, "auto" when the app goes to the background. */
  save: (which = 'place') => after(async () => keep.save(id, which, await engine.checkpoint())),
  stop: () => after(async () => { await engine?.stop(); engine = null; }),
  /** on: { controller, renderer, progress(0..1), failed(error), file: a game that wasn't added, for Everplay Test }. Answers once there is a picture. */
  async start(game, on) {
    id = game;
    const file = on.file || await keep.game(id);
    if (!file) throw new Error('the game file isn’t on this phone any more');
    const assets = await keep.engine(on.progress);
    const { createRetromDolphin: start, contentAbi: abi, contractSha256 } = await import(assets['dolphin-retrom.mjs']);
    // Ties a saved place to its game. The start of the file and its size do; reading gigabytes would take minutes.
    const mark = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob([file.slice(0, 1048576), `${file.size}`]).arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const disc = { abi, sizeBytes: file.size, async readInto(at, to) { const b = new Uint8Array(await file.slice(at, at + to.length).arrayBuffer()); to.set(b); return b.length; } };
    const place = on.file ? null : await keep.place(id), pack = on.file ? undefined : await textures(id);
    try {
      engine = await start({
        target: document.getElementById('screen'), assets, disc: { sizeBytes: file.size, sha256: mark }, content: { abi, contractSha256, disc },
        ...(place ? { restorePayload: place } : {}), ...(pack ? { textures: pack } : {}), options: { system: 'wii', wiiController: on.controller, renderer: on.renderer || 'auto' }, onFailure: (e) => on.failed(plain(e)),
      });
    } catch (e) { throw plain(e); }
    return { place: !!place, textures: pack?.files.length || 0 };
  },
};
window.dispatchEvent(new Event('everplay-frame'));
