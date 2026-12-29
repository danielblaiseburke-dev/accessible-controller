// Face scan for the intro: is the face in view, centred, near enough, lit and facing the phone?
// Pure logic on frames, so it can be tested without a camera.
//   frame.box = {x, y, w, h} of the face points, 0..1 of the picture (x as the camera sees it)
//   frame.light = average brightness of the picture, 0..255 (sampled a few times a second)

export const SCAN_RULES = {
  minWidth: 0.22,      // face narrower than this: too far away
  maxWidth: 0.6,       // wider: too close (parts of the face leave the picture when she turns)
  maxOffCentre: 0.18,  // face centre this far from the picture's centre: move the phone
  minLight: 60,        // darker than this: blendshapes get noisy
  maxLight: 235,       // brighter: washed out (a window behind the phone)
  maxAngle: 15,        // looking more than this many degrees away: face the phone
  maxWobble: 2.5,      // head angle spread (degrees) over the steady window
  steadyMs: 1500,      // all checks must hold this long
};

export const CHECKS = [
  ['face', 'Face in view'],
  ['distance', 'Distance'],
  ['centre', 'Centred'],
  ['light', 'Light'],
  ['facing', 'Facing the phone'],
  ['steady', 'Holding still'],
];

/** Each check for one frame (and the recent frames, for steadiness). Returns {id: {ok, tip}}. */
export function checkFrame(frame, recent = [], rules = SCAN_RULES) {
  const out = {};
  if (!frame || !frame.box) {
    for (const [id] of CHECKS) out[id] = { ok: false, tip: id === 'face' ? 'Bring the face into the picture.' : '' };
    return out;
  }
  out.face = { ok: true, tip: '' };
  const { x, y, w, h } = frame.box;
  out.distance = w < rules.minWidth ? { ok: false, tip: 'Move the phone a little closer.' }
    : w > rules.maxWidth ? { ok: false, tip: 'Move the phone a little further away.' } : { ok: true, tip: '' };
  const cx = x + w / 2 - 0.5, cy = y + h / 2 - 0.5;
  out.centre = Math.hypot(cx, cy) > rules.maxOffCentre
    ? { ok: false, tip: Math.abs(cx) > Math.abs(cy) ? 'Move the phone so the face is in the middle, left to right.' : 'Raise or lower the phone to eye level.' }
    : { ok: true, tip: '' };
  const light = frame.light ?? 128;
  out.light = light < rules.minLight ? { ok: false, tip: 'Turn on a light in front of the face.' }
    : light > rules.maxLight ? { ok: false, tip: 'Too bright: avoid a window behind the head.' } : { ok: true, tip: '' };
  out.facing = Math.max(Math.abs(frame.yaw), Math.abs(frame.pitch)) > rules.maxAngle
    ? { ok: false, tip: 'Look straight at the phone.' } : { ok: true, tip: '' };
  const win = recent.filter((f) => f && f.box && frame.t - f.t <= rules.steadyMs / 1000);
  const spread = (k) => win.length ? Math.max(...win.map((f) => f[k])) - Math.min(...win.map((f) => f[k])) : 99;
  const enough = win.length >= 5 && frame.t - win[0].t >= (rules.steadyMs / 1000) * 0.9;
  out.steady = enough && Math.max(spread('yaw'), spread('pitch')) <= rules.maxWobble
    ? { ok: true, tip: '' } : { ok: false, tip: enough ? 'Keep the head still for a moment.' : '' };
  return out;
}

/** The scan passes once every check has held for steadyMs. Feed frames in order. */
export class FaceScan {
  constructor(rules = SCAN_RULES) {
    this.rules = rules;
    this.recent = [];
    this.goodSince = null;
    this.done = false;
    this.result = null;
  }

  feed(frame) {
    if (this.done) return { checks: this.lastChecks, done: true, progress: 1 };
    if (frame) this.recent.push(frame);
    const t = frame?.t ?? (this.recent.at(-1)?.t ?? 0);
    this.recent = this.recent.filter((f) => t - f.t <= 3);
    const checks = checkFrame(frame, this.recent, this.rules);
    this.lastChecks = checks;
    const allOk = CHECKS.every(([id]) => checks[id].ok);
    if (!allOk) { this.goodSince = null; return { checks, done: false, progress: 0 }; }
    this.goodSince ??= t;
    const progress = Math.min(1, ((t - this.goodSince) * 1000) / this.rules.steadyMs);
    if (progress >= 1) {
      this.done = true;
      const good = this.recent.filter((f) => f.t >= this.goodSince);
      const med = (get) => { const v = good.map(get).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
      this.result = { rest: good, faceWidth: med((f) => f.box.w), light: med((f) => f.light ?? 128) };
    }
    return { checks, done: this.done, progress };
  }
}
