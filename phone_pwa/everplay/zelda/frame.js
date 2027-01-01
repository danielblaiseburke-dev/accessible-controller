// The Zelda engine in a page of its own inside Everplay's (play/zelda.js), since it can start only once in a page: leaving the
// game removes this page, and with it all the memory it took. Everplay's pad reaches it as an ordinary gamepad.
import * as keep from './keep.js';
const ENGINE = '/engine/oot/', SETTINGS = 'shipofharkinian.json', LINES = 720;
const NAMES = ['A', 'B', 'X', 'Y', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_TRIGGER', 'RIGHT_TRIGGER', 'BACK', 'START', 'LEFT_THUMB', 'RIGHT_THUMB', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'GUIDE'];
// The first time only, so what the player changes in the game's own menu stays. As in the Android app: cel shading, 60 pictures a
// second, and the head moves the camera, which counts as a C button only when pushed past 90% (the head never does). Also here:
// the engine's own autosave, since a phone may close an app that is in the background.
const FIRST = { CVars: { gEnhancements: { Autosave: 1, Graphics: { ToonLighting: { Enabled: 1 }, WWSky: { Enabled: 1 } } }, gSettings: { InterpolationFPS: 60, FreeLook: { Enabled: 1 }, Controllers: { GlobalSDLDeviceSettings: { StickAxisThresholdPercentage: 90 } } } }, ConfigVersion: 6 };

// ---- the pad
const gamepad = (buttons, axes) => ({ id: 'Everplay', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes, buttons: NAMES.map((n) => { const pressed = buttons.includes(n); return { pressed, touched: pressed, value: +pressed }; }) });
let now = gamepad([], [0, 0, 0, 0]);
navigator.getGamepads = () => [now];

// The engine wants helper threads by the number of cores, but has 8 ready and can't start more while it waits for them: with a
// phone's 10 cores it would hang.
Object.defineProperty(navigator, 'hardwareConcurrency', { value: Math.min(navigator.hardwareConcurrency || 4, 6) });

// A phone's full sharpness is more than the game needs, and costs speed and heat.
const real = devicePixelRatio;
Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => Math.min(real, LINES / Math.min(innerWidth, innerHeight)) || 1 });

const at = (name) => (name.startsWith('save~') ? `/Save/${name.slice(5)}` : `/${name}`);
const seen = new Map();
let FS, busy = Promise.resolve();
const stamp = (p) => { const s = FS.stat(p); return `${+s.mtime} ${s.size}`; };
const kept = () => [...FS.readdir('/Save').filter((f) => FS.isFile(FS.stat(`/Save/${f}`).mode)).map((f) => `save~${f}`), ...(FS.analyzePath(`/${SETTINGS}`).exists ? [SETTINGS] : [])];
/** Copies saves and settings that changed to the phone's storage. Answers which ones. */
const copy = () => (busy = busy.catch(() => {}).then(async () => {
  const names = kept(), did = [];
  for (const n of names) { const s = stamp(at(n)); if (s !== seen.get(n)) { await keep.put(n, FS.readFile(at(n))); seen.set(n, s); did.push(n); } }
  for (const n of [...seen.keys()]) if (!names.includes(n)) { await keep.remove(n); seen.delete(n); }
  return did;
}));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sound = () => window.Module?.SDL2?.audioContext;
let go = null, running = false;

window.Frame = {
  pad: (s) => { now = gamepad(s.buttons, [s.lx, -s.ly, s.rx, -s.ry]); },
  pictures: () => window.Module?.everplayPictures || 0,
  size: () => { const c = document.getElementById('canvas'); return `${c.width}x${c.height}`; },
  pause(on) {
    if (on && !go) { Module.everplayPause = new Promise((ok) => { go = ok; }); sound()?.suspend(); } else if (!on && go) { Module.everplayPause = null; go(); go = null; sound()?.resume(); }
  },
  copy,
  /** Saves as the game's pause menu does. true: saved and on the phone. false: not possible at this spot. Throws: the phone couldn't keep it. */
  async save() {
    if (!running) return false;
    await copy();
    if (!Module._everplay_save()) return false;
    for (let i = 0; i < 30; i++) { await sleep(100); if ((await copy()).some((n) => n.startsWith('save~'))) return true; }
    throw new Error('no save was written');
  },
  /** on: { said(line), stopped(error or null) } */
  async start(on) {
    let over = false;
    const stop = (e) => { if (over) return; over = true; running = false; on.stopped(e); };
    const files = await keep.all(), canvas = document.getElementById('canvas');
    canvas.addEventListener('webglcontextlost', () => stop(new Error('the phone took the graphics away')));
    addEventListener('unhandledrejection', (e) => on.said(`page: ${e.reason?.stack || e.reason}`));
    window.Module = {
      canvas, locateFile: (f) => ENGINE + f, print: on.said, printErr: on.said, onAbort: (e) => stop(new Error(e)),
      async onRuntimeInitialized() {
        try {
          FS = Module.FS;
          FS.mkdirTree('/assets'); FS.mkdirTree('/Save');
          FS.writeFile('/soh.o2r', new Uint8Array(await (await fetch(`${ENGINE}soh.o2r`)).arrayBuffer()));
          if (!files.has(SETTINGS)) files.set(SETTINGS, new TextEncoder().encode(JSON.stringify(FIRST)));
          for (const [name, bytes] of files) FS.writeFile(at(name), bytes);
          files.clear();
          for (const n of kept()) seen.set(n, stamp(at(n)));
          setInterval(() => copy().catch((e) => on.said(`saves: ${e}`)), 2000);
          running = true;
          await Module.callMain([]);
          stop(null);
        } catch (e) { stop(e?.name === 'ExitStatus' && !e.status ? null : e); }
      },
    };
    const s = document.createElement('script');
    s.src = `${ENGINE}soh.js`; s.onerror = () => stop(new Error('the engine file is missing'));
    document.body.append(s);
  },
};
window.dispatchEvent(new Event('everplay-frame'));
