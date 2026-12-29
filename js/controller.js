// One shared virtual controller. Voice, face, head and on-screen buttons each press
// and release as their own "source", so one letting go never cancels another.
import { ALL_BUTTONS } from './report.js';

export class Controller {
  constructor(onChange = () => {}, clock = () => performance.now()) {
    this.onChange = onChange;
    this.clock = clock;
    this.held = new Map();    // button -> Set(source)
    this.sticks = new Map();  // `${stick}:${source}` -> {stick, x, y}
    this.timers = new Set();
  }

  press(button, source) {
    if (!ALL_BUTTONS.includes(button)) return;
    if (!this.held.has(button)) this.held.set(button, new Set());
    const s = this.held.get(button);
    if (s.has(source)) return;
    s.add(source);
    this.onChange();
  }

  release(button, source) {
    const s = this.held.get(button);
    if (s && s.delete(source)) this.onChange();
  }

  tap(button, source, ms = 120) {
    const src = `${source}:tap:${button}`;
    this.press(button, src);
    const t = setTimeout(() => { this.timers.delete(t); this.release(button, src); }, ms);
    this.timers.add(t);
  }

  setStick(stick, source, x, y) {
    const key = `${stick}:${source}`;
    const prev = this.sticks.get(key);
    if (prev && prev.x === x && prev.y === y) return;
    if (x === 0 && y === 0) this.sticks.delete(key);
    else this.sticks.set(key, { stick, x, y });
    this.onChange();
  }

  releaseSource(source) {
    let changed = false;
    for (const s of this.held.values()) {
      for (const src of [...s]) {
        if (src === source || src.startsWith(`${source}:`)) { s.delete(src); changed = true; }
      }
    }
    for (const key of [...this.sticks.keys()]) {
      if (key.endsWith(`:${source}`)) { this.sticks.delete(key); changed = true; }
    }
    if (changed) this.onChange();
  }

  releaseAll() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.held.clear();
    this.sticks.clear();
    this.onChange();
  }

  state() {
    const buttons = new Set([...this.held].filter(([, s]) => s.size).map(([b]) => b));
    const st = { buttons, lx: 0, ly: 0, rx: 0, ry: 0 };
    for (const { stick, x, y } of this.sticks.values()) {
      if (stick === 'R') { st.rx += x; st.ry += y; } else { st.lx += x; st.ly += y; }
    }
    for (const k of ['lx', 'ly', 'rx', 'ry']) st[k] = Math.max(-1, Math.min(1, st[k]));
    return st;
  }
}
