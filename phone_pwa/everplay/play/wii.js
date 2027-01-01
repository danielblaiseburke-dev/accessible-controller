// A Wii game with Everplay's voice and face on top, as play/zelda.js does for Ocarina of Time. The engine runs in a page of its own
// (wii/frame.js). about.game is the game's controls (wii/controls.js). There are no drawn keys yet: a finger on the picture points and presses A.
import { CAMERA_MAX } from './core.js';
import { layer, screen } from './layer.js';

const GAMEPAD = ['A', 'B', 'X', 'Y', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_TRIGGER', 'RIGHT_TRIGGER', 'BACK', 'START', null, null, 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'GUIDE'];
const POINTS = ['wiimote', 'wiimote-nunchuk'];       // held like this, the right stick is where the Remote points; otherwise it tilts
const WIDE = 16 / 9;

/** Comes back when the player leaves the game. */
export async function play(id, about) {
  const { game, log } = about, points = POINTS.includes(game.controller);
  const root = screen(game.name, '<iframe class="ev-screen" title="Wii game" tabindex="-1"></iframe><p class="ev-wait" role="status">Starting the game…</p>'), frame = root.querySelector('iframe'), wait = root.querySelector('.ev-wait');
  root.classList.add('ev-zelda');       // its picture lies behind the controls
  let on, ended = null, ready = false, head = false, savedAt = performance.now();
  try {
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('its page didn’t open')), 15000);
      frame.onload = () => { const w = frame.contentWindow; if (w.Frame) { clearTimeout(t); ok(); } else w.addEventListener('everplay-frame', () => { clearTimeout(t); ok(); }); };
      frame.src = '/wii/index.html';
    });
  } catch (e) { root.remove(); throw e; }
  const engine = frame.contentWindow.Frame, oops = (what) => (e) => log('error', `${what}: ${e}`);
  const fail = (e) => { if (ended) return; ended = e; log('error', `engine: ${e.stack || e}`); on.leave(); };

  let pictures = 0, counted = performance.now();
  const speed = setInterval(() => {
    const n = engine.pictures(), t = performance.now();
    if (ready && !on.stopped() && !document.hidden) log('speed', `${((n - pictures) * 1000 / (t - counted)).toFixed(1)} frames a second, ${engine.size()}`);
    pictures = n; counted = t;
  }, 10000);

  function touch(pad) {
    const canvas = root.querySelector('.ev-pad');
    canvas.setAttribute('aria-label', 'The game. Touch to point and press A');
    const at = (e) => { const r = frame.getBoundingClientRect(); engine.point(...[(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2].map((v) => Math.max(-1, Math.min(1, v)))); };
    canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); if (points) at(e); pad.press('A', 'touch'); };
    canvas.onpointermove = (e) => { if (points && e.buttons) at(e); };
    canvas.onpointerup = canvas.onpointercancel = () => pad.release('A', 'touch');
    const place = () => {
      const W = innerWidth, H = innerHeight, w = Math.min(W, H * WIDE), h = w / WIDE;
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
      frame.style.cssText = `left:${(W - w) / 2}px;top:${(H - h) / 2}px;width:${w}px;height:${h}px`;
    };
    place();
    return { show() {}, place };
  }

  on = layer(root, about, {
    pad(s) {
      // The head points straight at a spot, back to the middle at rest. A stick or a spoken direction moves the pointer along instead.
      const h = points && on?.pad.sticks.get('R:head');
      if (h || head) { engine.point(...(h || [0, 0]).map((v) => v / CAMERA_MAX)); s = { ...s, rx: 0, ry: 0 }; }
      head = !!h;
      engine.pad(s);
    },
    buttons: GAMEPAD, stick: game.controller === 'wiimote-sideways' ? 'DPAD' : 'LSTICK', names: game.names, touch,
    pause: (yes) => { if (ready) engine.pause(yes).catch(oops('pause')); },
    async save() {
      if (!ready) return 'The game is still starting';
      try { await engine.save(); savedAt = performance.now(); return true; } catch (e) { oops('save')(e); return 'Couldn’t save. Free some room on the phone, then try again'; }
    },
    unsaved: () => ready && performance.now() - savedAt > 3000,
    hide() { if (!ready) return; engine.pause(true).catch(oops('pause')); engine.save('auto').catch(oops('save')); },
    back() { if (ready && !on.stopped()) engine.pause(false).catch(oops('pause')); },
    async leave() {
      clearInterval(speed); log('play', `closed after ${engine.pictures()} pictures`);
      await Promise.race([engine.stop(), new Promise((ok) => setTimeout(ok, 4000))]).catch(oops('stop'));
      frame.src = 'about:blank';
      if (ready && !ended) await (await import('/wii/keep.js')).dropAuto(id);       // left on purpose: only what the player saved counts
    },
  });
  engine.start(id, { controller: game.controller, renderer: about.renderer, failed: fail, progress: (p) => { wait.textContent = p < 1 ? `Getting the Wii part of Everplay: ${Math.round(p * 100)}%` : 'Starting the game…'; } }).then(({ place, textures }) => {
    ready = true; savedAt = performance.now(); wait.remove(); log('play', `${id} started${place ? ' at the saved place' : ''}${textures ? ` with ${textures} textures` : ''}, ${engine.size()}`);
    if (on.stopped() || document.hidden) engine.pause(true).catch(oops('pause'));
  }, fail);
  await on.finished;
  if (ended) throw new Error(ended.message);
}
