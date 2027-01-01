// Everplay's rules for voice, face and the shared pad: the installed Android app's own (android/core), line for line, and
// held to the same recorded examples (test/core.test.mjs). Change a rule there and here together.

export const TALK = '[talk]', UNKNOWN = '[unk]', BLOCK_MS = 50;      // the recogniser answers once for each 50 ms of sound
export const DIRECTIONS = new Set(['DPAD', 'LSTICK'].flatMap((p) => ['UP', 'DOWN', 'LEFT', 'RIGHT'].map((d) => `${p}_${d}`)));
export const BUTTONS = new Set(['A', 'B', 'X', 'Y', 'START', 'BACK', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_TRIGGER', 'RIGHT_TRIGGER',
  'LEFT_THUMB', 'RIGHT_THUMB', 'GUIDE', 'SHARE', ...DIRECTIONS, 'RSTICK_UP', 'RSTICK_DOWN', 'RSTICK_LEFT', 'RSTICK_RIGHT']);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const words = (text) => text.trim().split(/\s+/).filter(Boolean);

// ---------------------------------------------------------------- one game's controls for one player
export class Controls {
  /** game: its entry in controls.json with the player's own changes on top. voice: what voice calibration learned, or null. */
  constructor(game, voice = null) {
    Object.assign(this, { tapMs: 120, confirmMs: 200, repeatMs: 300, stepWord: 'step', skipWord: 'skip', releaseWord: 'release',
      sleepWord: 'sleep', wakeWord: 'wake', appWord: 'controller', swapWord: null, confirmWord: null, cancelWord: null });
    this.words = new Map();
    for (const [w, b] of Object.entries(game.words)) {
      if (!BUTTONS.has(b)) throw new Error(`'${w}' presses an unknown button: ${b}`);
      this.words.set(w.toLowerCase(), b);
    }
    this.modes = { ...game.modes };
    this.skipButton = game.skip || 'A';
    if (!BUTTONS.has(this.skipButton)) throw new Error(`skip presses an unknown button: ${this.skipButton}`);
    this.alone = new Set(game.alone || []);
    this.face = game.face || {};
    this.holdWord = (game.hold_word || 'go').toLowerCase();
    this.repeatWord = (game.repeat_word || 'repeat').toLowerCase();
    this.stopWords = new Set((game.stop_words?.length ? game.stop_words : ['stop', 'halt']).map((s) => s.toLowerCase()));
    this.ways = { hold: 'hold', [this.releaseWord]: 'release', [this.holdWord]: 'hold', [this.repeatWord]: 'repeat' };
    this.combos = new Map();
    for (const [k, o] of Object.entries(game.combos || {})) {
      const known = (bs) => (bs || []).filter((b) => BUTTONS.has(b));
      let steps = (o.steps || []).map((s) => ({ buttons: known(s.buttons), ms: clamp(s.ms ?? 120, 30, 2000) }));
      if (!steps.length && known(o.buttons).length) steps = [{ buttons: known(o.buttons), ms: this.tapMs }];
      if (steps.every((s) => !s.buttons.length)) continue;
      const name = k.toLowerCase();
      this.combos.set(name, { name, steps, held: o.mode === 'hold', face: o.trigger === 'face' });
    }
    if (game.swap?.on) {
      this.swapWord = (game.swap.word || 'swap').toLowerCase();
      this.confirmWord = (game.swap.confirm || 'confirm').toLowerCase();
      this.cancelWord = (game.swap.cancel || 'cancel').toLowerCase();
    }
    this.lips = game.lips !== false;          // Voice + Lip Assist is the default
    if (voice) {
      this.confirmMs = clamp(voice.confirmMs ?? this.confirmMs, 150, 600);
      for (const [k, of] of Object.entries(voice.aliases || {})) {     // an extra word presses whatever the word it stands for does here
        const to = this.words.get(of);
        if (to && !this.alone.has(of) && !this.words.has(k) && !this.special().includes(k)) this.words.set(k, to);
      }
    }
  }

  modeFor(b) { return this.modes[b] || (DIRECTIONS.has(b) ? 'hold' : 'tap'); }
  special() {
    return [...this.stopWords, this.holdWord, 'hold', this.stepWord, this.skipWord, this.releaseWord, this.repeatWord, this.sleepWord,
      this.wakeWord, this.appWord, ...(this.swapWord ? [this.swapWord] : [])];
  }
  spokenCombo(w) { const k = this.combos.get(w); return k && !k.face ? k : null; }
  vocabulary() { return [...new Set([...this.words.keys(), ...[...this.combos.values()].filter((k) => !k.face).map((k) => k.name), ...this.special()])]; }
  swap(a, b) {
    for (const [w, x] of this.words) if (x === a) this.words.set(w, b); else if (x === b) this.words.set(w, a);
    const { [a]: ma, [b]: mb } = this.modes;
    delete this.modes[a]; delete this.modes[b];
    if (ma) this.modes[b] = ma;
    if (mb) this.modes[a] = mb;
  }
}

// ---------------------------------------------------------------- the word list for the recogniser
// It can only answer with words it was given, so with a short list ordinary talk gets squeezed into the nearest command.
const COMMAND_WEIGHT = 60;
const EVERYDAY = ('about actually after again always and anything as because been before being big by came car come coffee could day did dinner do '
  + 'does door even everyone feel food from give great guess had have here him his house if into it just kids kitchen last leave little long look '
  + 'love make man many maybe mean might money morning much mum dad must my need never nothing only other our over people please probably put '
  + 'really room said say see should some something sorry still take talking thanks that their them then there they thing think this time to too '
  + 'very wait want was water week were what when where which who why will with woman work would year you your').split(' ');
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) return [...a].filter((c, i) => c !== b[i]).length <= 1;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return [...l].some((_, i) => l.slice(0, i) + l.slice(i + 1) === s);
}
export const everyday = (commands) => EVERYDAY.filter((w) => !commands.some((c) => near(w, c)));
export function grammar(commands) {
  const out = [];
  for (let i = 0; i < COMMAND_WEIGHT; i++) out.push(...commands);
  return JSON.stringify([...out, ...everyday(commands), UNKNOWN]);
}
/** Every everyday word becomes "[talk]", so nothing after this can take it for a command. */
export const markTalk = (text, commands) => words(text).map((w) => (commands.has(w) || w === UNKNOWN ? w : TALK)).join(' ');

// ---------------------------------------------------------------- spoken words -> actions
// A first guess must stay the same for a while; directions and "stop" act sooner; a command inside ordinary talk is ignored;
// words that pause voice or leave the game must be said on their own. An action is { kind, button }.
const act = (kind, button = '') => ({ kind, button });
const ALL_UP = act('release_all');
export class Commands {
  constructor(c) {
    this.c = c; this.notes = []; this.asleep = false; this.wasHeld = false;
    this.confirmAt = 1 + Math.trunc(c.confirmMs / BLOCK_MS);
    this.stopAt = Math.min(this.confirmAt, 3);
    this.reset();
  }
  reset() { this.early = new Map(); this.acted = []; this.recent = []; this.pending = this.said = this.joined = null; }

  note(word, actions, why = '') { this.notes.push({ word, actions, why }); return actions; }
  tell(w, why) {
    const did = this.feed(w);
    if (!did.length) why = this.asleep ? 'voice is asleep' : this.c.ways[w] || w === this.c.stepWord ? 'waits for the button it goes with' : 'does nothing in this game';
    return this.note(w, did, why);
  }
  feed(w) {
    const j = this.joined, button = this.c.words.get(w);
    this.joined = null;
    if (j && button && !this.asleep) {       // "a hold b" said in one go means "hold b": a goes back to the single press it was
      this.pending = j.way;
      return [...(j.undo && j.button !== button ? [act('release', j.button)] : []), ...this.feedOne(w)];
    }
    return this.feedOne(w);
  }
  feedOne(w) {
    const c = this.c, forget = () => { this.pending = this.said = null; };
    if (this.asleep) { if (w !== c.wakeWord) return []; this.asleep = false; return [act('wake')]; }
    if (w === c.appWord) { forget(); return [ALL_UP, act('app')]; }
    if (w === c.sleepWord) { forget(); this.asleep = true; return [ALL_UP, act('sleep')]; }
    if (c.stopWords.has(w)) { forget(); return [ALL_UP]; }
    if (w === c.swapWord) { forget(); return [ALL_UP, act('swap')]; }
    if (c.spokenCombo(w)) { forget(); return [act('combo', w)]; }
    const way = Object.hasOwn(c.ways, w) ? c.ways[w] : null;
    if (way) {
      if (this.said) {          // "a hold", in one breath
        const b = this.said;
        this.joined = { way, button: b, undo: way !== 'release' && !this.wasHeld };
        forget();
        return [act(way, b)];
      }
      this.pending = way;
      return [];
    }
    if (w === c.stepWord) { this.pending = 'step'; return []; }
    if (w === c.skipWord) { forget(); return [act('repeat', c.skipButton)]; }
    const button = c.words.get(w);
    if (!button) return [];
    const how = this.pending ?? c.modeFor(button);
    this.said = this.pending ? null : button;
    this.pending = null;
    this.wasHeld = how === 'hold';
    return [act(['hold', 'release', 'repeat'].includes(how) ? how : 'tap', button)];
  }

  static split(text) {
    const raw = words(text.toLowerCase()), out = [];
    raw.forEach((w, i) => { if (w !== TALK && w !== UNKNOWN) out.push({ w, talk: raw[i - 1] === TALK || raw[i + 1] === TALK }); });
    return out;
  }
  isMode(w) { const c = this.c; return w === c.sleepWord || w === c.wakeWord || w === c.appWord || c.alone.has(w); }
  settled(i, w, early) {
    let need = this.c.stopWords.has(w) ? this.stopAt : this.confirmAt;
    if (early) need = Math.min(need, 3);      // a direction: 100 ms
    return this.recent.length >= need && this.recent.slice(-need).every((r) => r[i] === w);
  }
  confirm(i, w, talk) {
    const e = this.early.get(i);
    this.early.delete(i);
    if (w === e) return [];
    const undo = this.letGo(e);
    return [...undo, ...(talk && !this.c.stopWords.has(w) ? this.note(w, [], 'part of ordinary talk') : this.tell(w, e ? `first taken for '${e}'` : ''))];
  }
  letGo(e) { return e && !this.asleep ? this.note(e, [act('release', this.c.words.get(e))], 'let go: it was a wrong first guess') : []; }

  /** The recogniser's guess so far for what is being said right now. Call it for every one, repeats too. */
  partial(text) {
    this.notes = [];
    const h = Commands.split(text), out = [];
    this.recent.push(h.map((x) => x.w));
    while (this.recent.length > this.confirmAt) this.recent.shift();
    for (let i = this.acted.length; i < h.length; i++) {
      const { w, talk } = h[i];
      if (this.isMode(w) || !this.settled(i, w, false)) break;
      this.acted.push(w);
      out.push(...this.confirm(i, w, talk));
    }
    for (let i = this.acted.length; i < h.length; i++) {
      const { w, talk } = h[i];
      if (!DIRECTIONS.has(this.c.words.get(w)) || talk || !this.settled(i, w, true)) break;
      const was = this.early.get(i);
      this.early.set(i, w);
      if (w !== was) out.push(...this.tell(w, was ? `first taken for '${was}'` : ''));      // a new direction takes over from the last one
    }
    return out;
  }

  /** What the recogniser settled on after a pause. */
  done(text) {
    this.notes = [];
    const h = Commands.split(text), n = h.length, out = [], acted = this.acted;
    for (let i = 0; i < n; i++) {
      const { w, talk } = h[i];
      if (this.isMode(w)) {
        if (this.saidAlone(w, h, text)) {
          const was = this.asleep;
          out.push(...this.tell(w, ''));
          if (was && !this.asleep) break;       // "wake up" wakes voice; it doesn't also walk up
        } else this.note(w, [], 'only works said on its own');
        continue;
      }
      if (i < acted.length && !(i === n - 1 && n === acted.length && acted[i] !== w)) {
        if (acted[i] !== w) this.note(w, [], `too late: '${acted[i]}' was already done for it`);
        continue;
      }
      out.push(...this.confirm(i, w, talk));
    }
    for (const w of acted.slice(n)) this.note(w, [], "was done, but isn't in the final words");
    for (const e of this.early.values()) if (e !== h[n - 1]?.w) out.push(...this.letGo(e));
    this.reset();
    return out;
  }
  saidAlone(w, h, text) {
    if (words(text).includes(TALK)) return false;
    return w === this.c.wakeWord || (h.at(-1).w === w && h.slice(0, -1).every((x) => this.c.stopWords.has(x.w)));
  }

  /** Does what the words asked. Sleep, wake, app and swap are the caller's: it shows them on the screen. */
  static apply({ kind, button }, pad, c) {
    if (kind === 'tap') pad.tap(button, 'voice', c.tapMs);
    else if (kind === 'hold') {
      if (DIRECTIONS.has(button)) for (const d of DIRECTIONS) if (d !== button && d.split('_')[0] === button.split('_')[0]) pad.release(d, 'voice');   // the newest direction wins
      pad.press(button, 'voice');
    } else if (kind === 'repeat') pad.repeat(button, 'voice', c.repeatMs, 0, c.tapMs);
    else if (kind === 'release') pad.release(button, 'voice');
    else if (kind === 'release_all') pad.releaseSource('voice');
    else if (kind === 'combo') Commands.play(c.combos.get(button), pad, 'voice');
  }
  static play(k, pad, source) {
    if (!k) return;
    if (k.held) k.steps.forEach((s) => s.buttons.forEach((b) => pad.press(b, source))); else pad.steps(k.steps, source);
  }
}

// ---------------------------------------------------------------- one shared virtual controller
// Voice, face, head and touch each press and let go as their own source, so one letting go never cancels another.
export class Pad {
  /** sink(state) after every change; after(ms, fn) runs something later (the app's clock, or the tests'). */
  constructor(sink, after = (ms, fn) => setTimeout(fn, ms)) {
    Object.assign(this, { sink, after, held: new Map(), sticks: new Map(), repeats: new Map(), combos: new Map(), count: 0, last: '' });
  }
  on(b) { let s = this.held.get(b); if (!s) this.held.set(b, s = new Map()); return s; }

  press(b, source) { if (!BUTTONS.has(b)) return; this.on(b).set(source, ++this.count); this.push(); }
  release(b, source) { this.repeats.delete(`${source}:${b}`); if (this.held.get(b)?.delete(source)) this.push(); }

  /** Presses for a moment. A button already down is let go first, so the game sees a new press. */
  tap(b, source, ms) {
    if (!BUTTONS.has(b)) return;
    const s = this.on(b);
    if (!s.size) return this.tapNow(b, source, ms);
    const before = [...s];
    s.clear();
    this.push();
    this.after(50, () => {
      if (/_(UP|DOWN|LEFT|RIGHT)$/.test(b)) for (const [k, n] of before) if (!k.includes(':tap')) this.on(b).set(k, n);      // walking goes on
      this.tapNow(b, source, ms);
    });
  }
  tapNow(b, source, ms) {
    const src = `${source}:tap`, mine = ++this.count;
    this.on(b).set(src, mine);
    this.push();
    this.after(ms, () => { if (this.held.get(b)?.get(src) === mine) { this.held.get(b).delete(src); this.push(); } });
  }

  /** A combo's steps, one after another. Letting go of the source ("stop") or another combo drops the steps still to come. */
  steps(steps, source) {
    const mine = ++this.count, src = `${source}:combo`;
    this.combos.set(src, mine);
    let at = 0;
    for (const { buttons, ms } of steps) {
      if (buttons.length) {
        this.after(at, () => { if (this.combos.get(src) !== mine) return; for (const b of buttons) this.on(b).set(src, mine); this.push(); });
        this.after(at + ms, () => { for (const b of buttons) if (this.held.get(b)?.get(src) === mine) this.held.get(b).delete(src); this.push(); });
      }
      at += ms + (buttons.length ? 40 : 0);      // a short gap, so the same button twice is two presses
    }
  }

  /** Keeps tapping until the source lets go (or `times` presses; 0 = no end). */
  repeat(b, source, every, times, ms) {
    const key = `${source}:${b}`, mine = ++this.count;
    this.repeats.set(key, mine);
    const again = (done) => {
      if (this.repeats.get(key) !== mine) return;
      if (times > 0 && done >= times) { this.repeats.delete(key); return; }
      this.tapNow(b, source, Math.min(ms, every / 2));
      this.after(every, () => again(done + 1));
    };
    again(0);
  }

  stick(which, source, x, y) {
    const key = `${which}:${source}`, was = this.sticks.get(key);
    if (!x && !y) { if (!this.sticks.delete(key)) return; } else { if (was && was[0] === x && was[1] === y) return; this.sticks.set(key, [x, y]); }
    this.push();
  }

  releaseSource(source) {
    const mine = (k) => k === source || k.startsWith(`${source}:`);
    for (const k of [...this.repeats.keys()]) if (mine(k)) this.repeats.delete(k);
    this.combos.delete(`${source}:combo`);
    for (const s of this.held.values()) for (const k of [...s.keys()]) if (mine(k)) s.delete(k);
    for (const k of [...this.sticks.keys()]) if (k.endsWith(`:${source}`)) this.sticks.delete(k);
    this.push();
  }
  releaseAll() { for (const m of [this.repeats, this.combos, this.held, this.sticks]) m.clear(); this.push(); }
  isHeld(b) { return !!this.held.get(b)?.size; }

  state() {
    const down = (b) => this.isHeld(b), st = { buttons: [], lx: 0, ly: 0, rx: 0, ry: 0 };
    for (const [k, [x, y]] of this.sticks) { const s = k[0] === 'L' ? 'l' : 'r'; st[`${s}x`] += x; st[`${s}y`] += y; }
    for (const s of ['L', 'R']) {        // a spoken direction wins over the head on that stick: it is said on purpose
      let x = down(`${s}STICK_RIGHT`) - down(`${s}STICK_LEFT`), y = down(`${s}STICK_UP`) - down(`${s}STICK_DOWN`);
      if (!x && !y) continue;
      if (x && y) { x *= 0.7071; y *= 0.7071; }
      st[`${s.toLowerCase()}x`] = x; st[`${s.toLowerCase()}y`] = y;
    }
    for (const k of ['lx', 'ly', 'rx', 'ry']) st[k] = clamp(st[k], -1, 1);
    st.buttons = [...this.held.keys()].filter((b) => down(b) && !b.includes('STICK_')).sort();
    return st;
  }
  push() {
    const s = this.state(), key = JSON.stringify(s);
    if (key === this.last) return;
    this.last = key;
    this.sink(s);
  }
}

// ---------------------------------------------------------------- face and head -> the pad
const MOUTH = /^(mouth|jaw|cheekPuff)/;
export const CAMERA_MAX = 0.85;
/** The face model's 4x4 head matrix (column by column) -> yaw, pitch, roll in degrees. */
export function angles(m) {
  const deg = (r) => r * 180 / Math.PI;
  return [deg(Math.asin(clamp(-m[2], -1, 1))), deg(Math.atan2(m[6], m[10])), deg(Math.atan2(m[1], m[0]))];
}
export class Face {
  /** face: the game's face controls. profile: the player's calibration. events(what, detail) tells what happened. */
  constructor(face, profile, tapMs, pad, events = () => {}) {
    Object.assign(this, { pad, events, tapMs, x: 0, y: 0, turn: 0, looking: false, lost: true, paused: false, lostSince: -1, talkUntil: -1, headDpad: null, lastFrame: null });
    const cals = profile.gestures || {};
    this.gestures = Object.entries(face.gestures || {}).sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([name, g]) => {
      const cal = cals[name.split('#')[0]];       // "pucker#2": a second use of a movement shares its calibration
      return cal ? [{ name, signal: cal.signal, button: g.button, hold: g.mode === 'hold', minMs: g.minMs || 0, neutral: cal.neutral, peak: cal.peak, on: cal.on_level, off: cal.off_level, active: false, since: -1 }] : [];
    });
    const h = face.head || {}, own = profile.head || {};       // the game says what the head does, the calibration how far it moves
    this.mode = h.mode || 'off';
    Object.assign(this, { rollCamera: h.roll === 'camera', ix: h.invertX ? -1 : 1, iy: h.invertY ? -1 : 1, dead: own.deadzoneDeg ?? h.deadzoneDeg ?? 5, range: own.rangeDeg ?? h.rangeDeg ?? 14,
      rollDead: own.rollDeadzoneDeg ?? h.rollDeadzoneDeg ?? 6, rollRange: own.rollRangeDeg ?? h.rollRangeDeg ?? 14, smooth: h.smoothing ?? 0.5, curve: h.curve ?? 1, dpadLevel: h.dpadLevel ?? 0.6 });
    const r = profile.head_neutral, s = profile.head_signs || {};
    this.headKnown = r?.length === 3 && this.mode !== 'off';
    this.rest = this.headKnown ? [...r] : [0, 0, 0];
    this.sign = [s.x ?? 1, s.y ?? 1, s.r ?? 1];
  }
  ready() { return this.headKnown || this.gestures.length > 0; }
  /** The player is talking: mouth movements don't press buttons for a moment. */
  talking(t) { this.talkUntil = t + 0.6; }
  pause(on) { this.paused = on; if (on) this.letGo(); }
  recenter() {
    const f = this.lastFrame;
    if (!f) return false;
    this.rest = [f.yaw, f.pitch, f.roll];
    this.x = this.y = this.turn = 0;
    this.events('head', 're-centred');
    return true;
  }
  letGo() {
    for (const g of this.gestures) { g.active = false; g.since = -1; }
    this.x = this.y = this.turn = 0; this.headDpad = null; this.looking = false;
    this.pad.releaseSource('face'); this.pad.releaseSource('head');
  }
  /** No face in this picture. */
  nothing(t) {
    if (this.lostSince < 0) this.lostSince = t;
    if (!this.lost && (t - this.lostSince) * 1000 > 300) { this.lost = true; this.letGo(); this.events('face', 'lost'); }
  }
  swap(a, b) { this.letGo(); for (const g of this.gestures) g.button = g.button === a ? b : g.button === b ? a : g.button; }

  update(g, f) {         // 1 = it started, -1 = it ended, 0 = no change
    const value = { head_yaw: f.yaw, head_pitch: f.pitch, head_roll: f.roll }[g.signal] ?? f.values[g.signal] ?? 0;
    const span = g.peak - g.neutral, level = span ? (value - g.neutral) / span : 0;
    if (g.active) { if (level <= g.off) { g.active = false; return -1; } return 0; }
    if (level < g.on) { g.since = -1; return 0; }
    if (g.since < 0) g.since = f.t;
    if ((f.t - g.since) * 1000 < g.minMs) return 0;
    g.active = true; g.since = -1;
    return 1;
  }
  /** f: { t in seconds, yaw, pitch, roll in degrees, values: the face model's scores 0..1 } */
  frame(f) {
    this.lostSince = -1;
    if (this.lost) { this.lost = false; this.events('face', 'found'); }
    this.lastFrame = f;
    if (this.paused) return;
    const pad = this.pad;
    for (const g of this.gestures) {
      const src = `face:${g.name}`;
      if (f.t < this.talkUntil && MOUTH.test(g.signal)) {
        if (g.active) { if (g.button === 'HEAD_LOOK') this.looking = false; else if (g.hold) pad.release(g.button, src); }
        g.active = false; g.since = -1;
        continue;
      }
      const ch = this.update(g, f);
      if (!ch) continue;
      const on = ch > 0;
      this.events('gesture', `${g.name} ${on ? 'on' : 'off'} ${g.button}`);
      if (g.button === 'HEAD_LOOK') this.looking = on;
      else if (g.button === 'HEAD_CENTER') { if (on) this.recenter(); }
      else if (g.button.startsWith('COMBO:')) { if (on) this.events('combo', g.button.slice(6)); }
      else if (g.button === 'STOP') { if (on) pad.releaseAll(); }
      else if (g.hold) { if (on) pad.press(g.button, src); else pad.release(g.button, src); }
      else if (on) pad.tap(g.button, src, this.tapMs);
    }
    if (this.headKnown) this.head(f);
  }
  head(f) {
    const axis = (d, dead, span) => { const m = Math.abs(d) - dead; return m <= 0 ? 0 : Math.sign(d) * Math.min(1, m / span) ** this.curve; };
    const still = (v) => (Math.abs(v) < 0.02 ? 0 : v), ease = (was, to) => still(this.smooth * was + (1 - this.smooth) * to), [sx, sy, sr] = this.sign, [yaw, pitch, roll] = this.rest;
    this.x = ease(this.x, axis(f.yaw - yaw, this.dead, this.range) * sx * this.ix);
    this.y = ease(this.y, axis(f.pitch - pitch, this.dead, this.range) * sy * this.iy);
    if (this.rollCamera) this.turn = ease(this.turn, axis(f.roll - roll, this.rollDead, this.rollRange) * sr * this.ix);
    const { x, y, pad } = this;
    let d = null, lx = 0, ly = 0, rx = this.turn, ry = 0;
    if (this.mode === 'dpad' && !this.looking) {             // the stronger way wins, once it is clear enough
      if (Math.max(Math.abs(x), Math.abs(y)) >= this.dpadLevel) d = Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'DPAD_RIGHT' : 'DPAD_LEFT') : (y > 0 ? 'DPAD_UP' : 'DPAD_DOWN');
    } else if ((this.mode === 'camera') !== this.looking) { rx = x * CAMERA_MAX; ry = y * CAMERA_MAX; } else { lx = x; ly = y; }
    if (d !== this.headDpad) {
      if (this.headDpad) pad.release(this.headDpad, 'head');
      if (d) pad.press(d, 'head');
      this.headDpad = d;
    }
    const round = (v) => Math.round(v * 100) / 100;
    pad.stick('L', 'head', round(lx), round(ly));
    pad.stick('R', 'head', round(rx), round(ry));
  }
}

// ---------------------------------------------------------------- Soundless: were those the player's own lips?
const LIPS = ['jawOpen', 'mouthFunnel', 'mouthPucker', 'mouthClose', 'mouthLowerDownLeft', 'mouthLowerDownRight', 'mouthUpperUpLeft', 'mouthUpperUpRight',
  'mouthStretchLeft', 'mouthStretchRight', 'mouthPressLeft', 'mouthPressRight', 'mouthRollLower', 'mouthRollUpper'];
export class Lips {
  looks = []; lastSeen = -99;
  see(t, values) {
    this.looks.push({ t, v: LIPS.map((k) => values[k] ?? 0) });
    this.lastSeen = t;
    while (this.looks[0].t < t - 2.4) this.looks.shift();
  }
  moved(t) {
    const seen = this.looks.filter((k) => k.t >= t - 1.4 && k.t <= t + 0.2);
    return LIPS.some((_, i) => { const a = seen.map((k) => k.v[i]); return Math.max(...a) - Math.min(...a) >= 0.12; });
  }
  /** Should a word heard at t act? Yes when the lips moved, or when they can't be seen. */
  allows(t) { return !(t - this.lastSeen <= 1 && this.looks.length >= 4) || this.moved(t); }
}

/** One word of voice calibration: was it heard, and how long did wrong first guesses last? */
export function judge(word, guesses, heard) {
  const clean = (t) => words(t).filter((w) => w !== TALK && w !== UNKNOWN), firsts = guesses.map((g) => clean(g)[0]).filter(Boolean);
  const ok = clean(heard).includes(word), wrong = firsts.indexOf(word);
  return { ok, heard: clean(heard).join(' '), confirmMs: clamp((ok && wrong > 0 ? wrong * BLOCK_MS : 0) + 100, 200, 600) };
}
