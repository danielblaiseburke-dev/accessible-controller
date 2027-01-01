// Plays a Game Boy Advance game: what GbaActivity.java does in the Android app. Voice, face and the menu are in layer.js.
import { layer, screen } from './layer.js';
import { Touch } from './touch.js';
import * as files from './files.js';
import { Emulator, W, H } from '/mgba/emulator.mjs';

const KEYS = { A: 'A', B: 'B', START: 'START', BACK: 'SELECT', DPAD_UP: 'UP', DPAD_DOWN: 'DOWN', DPAD_LEFT: 'LEFT', DPAD_RIGHT: 'RIGHT', LEFT_SHOULDER: 'L', RIGHT_SHOULDER: 'R' };
const GAMEPAD = ['A', 'B', 'B', null, 'LEFT_SHOULDER', 'RIGHT_SHOULDER', null, null, 'BACK', 'START', null, null, 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'];
const FPS = 16777216 / 280896;
const same = (a, b) => a?.length === b?.length && a.every((x, i) => x === b[i]);

/** Comes back when the player leaves the game. */
export async function play(id, about) {
  const { game, log } = about;
  const [rom, battery, place] = await Promise.all(['rom', 'save', 'place'].map((k) => files.get(`${k}:${id}`)));
  const emu = await Emulator.create();
  if (!rom || !emu.load(rom)) throw new Error('this file isn’t a game Everplay can play');
  if (battery?.length && !emu.restore(battery)) log('error', `the save of ${id} wasn't taken`);
  if (place?.length && !emu.loadPlace(place)) log('error', `couldn't go back to the last place in ${id}`);

  const root = screen(game.name, `<canvas class="ev-screen" width="${W}" height="${H}"></canvas>`), $ = (s) => root.querySelector(s);
  let keptAt = 0, paused = false, closed = false, keptBattery = battery, sound;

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

  // ---- sound
  let audio;
  try {
    audio = new AudioContext({ sampleRate: emu.sampleRate(), latencyHint: 'interactive' });
    await audio.audioWorklet.addModule('/play/sound.js');
    sound = new AudioWorkletNode(audio, 'sound', { numberOfInputs: 0, outputChannelCount: [2] });
    sound.connect(audio.destination);
    audio.resume().catch(() => {});
  } catch (e) { log('error', `sound: ${e}`); }

  // ---- the game itself, one picture every 1/59.7 second
  const c = $('.ev-screen').getContext('2d', { alpha: false }), picture = new ImageData(W, H);
  let t = performance.now(), owed = 1, shown = 0, counted = t, longest = 0;
  function tick(now) {
    if (closed) return;
    requestAnimationFrame(tick);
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

  const quiet = () => sound?.port.postMessage(null);
  const on = layer(root, about, {
    pad: (s) => emu.setHeld(s.buttons.filter((b) => KEYS[b]).map((b) => KEYS[b])),
    buttons: GAMEPAD, stick: 'DPAD',
    touch: (pad, menu) => { const t = new Touch($('.ev-pad'), $('.ev-screen'), pad, menu); return { show: (s) => t.show(s.buttons), place: () => t.place() }; },
    pause(yes) { paused = yes; quiet(); },
    save: async () => (await keep(true)) || 'Couldn’t save. Free some room on the phone, then try again',
    unsaved: () => emu.frames - keptAt > 180,
    hide() { keep(true); quiet(); },
    back() { t = performance.now(); audio?.resume().catch(() => {}); },
    async leave() { closed = true; clearInterval(everySave); audio?.close(); await keep(false); log('play', `closed after ${emu.frames} pictures`); },
  });
  requestAnimationFrame(tick);
  return on.finished;
}
