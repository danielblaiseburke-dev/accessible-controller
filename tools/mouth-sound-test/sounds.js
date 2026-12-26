/* Mouth-sound detector: tongue click, lip pop, "sss" and "shh". Runs on 16 kHz mono audio, causal.
   Same file runs in the test page and in Node, so what is measured is what ships. */
(function (root) {
'use strict';
const SR = 16000, HOP = 40, WIN = 128, MS = HOP / SR * 1000;           // 2.5 ms steps, 8 ms window
const EDGES = [200, 400, 700, 1100, 1600, 2300, 3200, 4200, 5200, 6300, 7500], NB = EDGES.length - 1;
const HANN = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / WIN));
const COS = Float64Array.from({ length: WIN / 2 }, (_, i) => Math.cos(2 * Math.PI * i / WIN));
const SIN = Float64Array.from({ length: WIN / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / WIN));
const REV = Uint8Array.from({ length: WIN }, (_, i) => { let r = 0; for (let b = 0; b < 7; b++) r |= (i >> b & 1) << (6 - b); return r; });
const BIN = Array.from({ length: NB }, (_, b) => [Math.ceil(EDGES[b] / 125), Math.ceil(EDGES[b + 1] / 125)]);
const db = p => 10 * Math.log10(p + 1e-10);

/** Turns audio into one {e, b[10]} (dB) frame every 2.5 ms. */
class Front {
  constructor() { this.buf = new Float64Array(WIN); this.n = 0; this.re = new Float64Array(WIN); this.im = new Float64Array(WIN); }
  push(x, onFrame) {
    for (let i = 0; i < x.length; i++) {
      this.buf[this.n % WIN] = x[i]; this.n++;
      if (this.n % HOP === 0 && this.n >= WIN) onFrame(this.frame());
    }
  }
  frame() {
    const { re, im } = this;
    for (let i = 0; i < WIN; i++) { re[REV[i]] = this.buf[(this.n + i) % WIN] * HANN[i]; im[REV[i]] = 0; }
    for (let s = 2; s <= WIN; s *= 2) for (let a = 0, h = s / 2, st = WIN / s; a < WIN; a += s) for (let k = 0; k < h; k++) {
      const c = COS[k * st], d = SIN[k * st], p = a + k, q = p + h;
      const tr = re[q] * c - im[q] * d, ti = re[q] * d + im[q] * c;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
    }
    const b = new Float32Array(NB); let tot = 0;
    for (let j = 0; j < NB; j++) { let s = 0; for (let k = BIN[j][0]; k < BIN[j][1]; k++) s += re[k] * re[k] + im[k] * im[k]; s /= 1500; tot += s; b[j] = db(s); }
    return { e: db(tot), b };
  }
}

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
function profile(frames) {                                             // band shape, loudness removed
  const p = new Array(NB).fill(0);
  for (const f of frames) for (let j = 0; j < NB; j++) p[j] += Math.max(f.b[j], f.e - 45) / frames.length;
  const m = mean(p); return p.map(v => v - m);
}

/** Finds sharp starts after a quieter moment and describes each one twice: early (25 ms) and, for unsure cases, late (50 ms). */
class Bursts {
  constructor(waits = [25, 50], riseDb = 14) { this.W = waits.map(w => Math.round(w / MS)); this.rise = riseDb; this.h = []; this.floor = -60; this.t = 0; this.at = -1; this.last = -999; this.min = -58; }
  push(f) {                                                            // returns null or {t, x, late}
    const h = this.h; h.push(f); if (h.length > 90) h.shift(); this.t++;
    this.floor += (f.e < this.floor ? 0.05 : 0.002) * (f.e - this.floor);
    if (h.length < 30) return null;
    if (this.at < 0) {
      const L = h.length, before = Math.max(...h.slice(L - 12, L - 4).map(g => g.e));   // 10 to 27 ms ago
      if (this.t - this.last > 32 && f.e > this.floor + this.rise && f.e > this.min && f.e > before + 10) this.at = this.t;
      return null;
    }
    const T = this.t - this.at, late = T === this.W[1];
    if (T !== this.W[0] && !late) return null;
    const s = h.length - 1 - T, on = h.slice(s), t = this.at; if (late) { this.at = -1; this.last = t; }
    const pre = h.slice(Math.max(0, s - 24), s - 3), pk = Math.max(...on.map(g => g.e)), x = [];
    for (let i = 0; i + 1 < on.length; i += 2) x.push(Math.max(-40, (on[i].e + on[i + 1].e) / 2 - pk) / 5);
    x.push(Math.max(-40, mean(pre.map(g => g.e)) - pk) / 5);
    const q = on.findIndex(g => g.e === pk);
    for (const v of profile(on.slice(Math.max(0, q - 1), q + 2))) x.push(v / 5);
    for (const v of profile(on.slice(-4))) x.push(v / 5);
    const was = h.slice(Math.max(0, s - 61), Math.max(0, s - 4));          // the 150 ms before, to spot talking
    return { t, x, pk, late, was };
  }
}

/** Average and spread of a set of examples; `train` takes one of these per class. */
function stat(X) {
  const d = X[0].length, mu = new Array(d).fill(0), C = [];
  for (const x of X) for (let j = 0; j < d; j++) mu[j] += x[j] / X.length;
  for (let a = 0; a < d; a++) for (let b = 0; b <= a; b++) { let s = 0; for (const x of X) s += (x[a] - mu[a]) * (x[b] - mu[b]); C.push(+(s / X.length).toFixed(5)); }
  return { mu: mu.map(v => +v.toFixed(5)), C };
}
/** Linear classifier with one shared, shrunk spread: trains in milliseconds from a few examples.
    Classes whose name starts with "~" are things to ignore. */
function train(stats, shrink = 0.2) {
  const names = Object.keys(stats), d = stats[names[0]].mu.length, S = Array.from({ length: d }, () => new Float64Array(d));
  for (const c of names) { let i = 0; for (let a = 0; a < d; a++) for (let b = 0; b <= a; b++) S[a][b] += stats[c].C[i++] / names.length; }
  let tr = 0; for (let a = 0; a < d; a++) tr += S[a][a] / d;
  for (let a = 0; a < d; a++) { for (let b = 0; b < a; b++) { S[a][b] *= 1 - shrink; S[b][a] = S[a][b]; } S[a][a] = S[a][a] * (1 - shrink) + shrink * tr + 1e-6; }
  const W = {}, B = {};
  for (const c of names) { const w = solve(S, stats[c].mu); W[c] = Array.from(w); B[c] = -0.5 * w.reduce((s, v, j) => s + v * stats[c].mu[j], 0); }
  return { names, W, B };
}
function solve(S, v) {
  const n = v.length, A = S.map((r, i) => [...r, v[i]]);
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) { const f = A[k][i] / A[i][i]; if (f) for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}
const scores = (m, x) => { const o = {}; for (const c of m.names) { let s = m.B[c]; const w = m.W[c]; for (let j = 0; j < w.length; j++) s += w[j] * x[j]; o[c] = s; } return o; };

/** Best sound for x, or null when something to ignore scores within `margin` of it. */
function decide(m, x, margin) {
  const s = scores(m, x); let no = -Infinity, best = null;
  for (const c of m.names) if (c[0] === '~') no = Math.max(no, s[c]); else if (best === null || s[c] > s[best]) best = c;
  return best !== null && s[best] > no + margin ? best : null;
}

/** Follows steady hisses. Emits {down}, then {up}; `run` holds the frames of the current hiss. */
class Hiss {
  constructor() { this.run = []; this.gap = 0; this.floor = -60; this.t = 0; }
  push(f) {                                                            // returns the finished run or null
    this.t++; this.floor += (f.e < this.floor ? 0.05 : 0.002) * (f.e - this.floor);
    if (this.run.length > 60) this.floor = Math.min(this.floor, this.run[0].e - 12);   // a long hiss is not the room
    const lo = Math.max(...f.b.slice(0, 4)), hi = Math.max(...f.b.slice(5));
    if (hi > lo + 6 && f.e > this.floor + 10) { this.run.push(f); this.gap = 0; if (this.run.length > 4000) this.run.splice(1, 1000); return null; }
    if (this.run.length && ++this.gap > 6) { const r = this.run; this.run = []; this.gap = 0; return r; }
    return null;
  }
}
const hissX = frames => profile(frames).map(v => v / 5);
/** Examples from one recorded hiss: its shape every 20 ms, first 10 ms skipped. */
function hissExamples(run) { const o = []; for (let i = 4; i + 8 <= run.length && o.length < 30; i += 8) o.push(hissX(run.slice(i, i + 8))); return o; }

/** True when at least 30 ms of voice came just before: a tap in the middle of a word needs a clearer match. */
const talking = (was, level) => was.filter(f => f.e > level - 25 && Math.max(...f.b.slice(0, 4)) > Math.max(...f.b.slice(5))).length > 12;

/** The whole detector. model = {tap, hiss, near, margin, holdMs}; without one it only collects examples. */
class Detector {
  constructor(emit) { this.emit = emit; this.front = new Front(); this.bursts = new Bursts(); this.hiss = new Hiss(); this.model = null; this.held = null; this.t = 0; this.tapAt = -999; this.early = null; }
  push(x) { this.front.push(x, f => this.step(f)); }
  step(f) {
    // A headset that mutes silence makes faint noises look like sharp starts; they must not hide the real tap.
    this.bursts.min = this.model ? Math.max(-58, this.model.level - 20) : -58;
    this.t++; const m = this.model, now = this.t * MS, b = this.bursts.push(f), r = this.hiss.push(f), run = this.hiss.run;
    if (b) {
      // Sure after 25 ms: act now. Unsure: look again at 50 ms, when a word's vowel would have started.
      const done = b.late && this.early !== null && this.early.name;
      const heard = m && !this.held && !done && b.pk > m.level - 12;     // much fainter than the player's own taps: ignore
      const name = heard ? decide(b.late ? m.tapLate : m.tap, b.x, (b.late ? m.marginLate : m.margin) + (talking(b.was, m.level) ? 3 : 0)) : null;
      if (!b.late) this.early = { name, x: b.x };
      if (name) { this.tapAt = this.t; this.emit({ kind: 'tap', name, on: b.t * MS, at: now }); }
      if (b.late) { this.emit({ kind: 'burst', on: b.t * MS, at: now, x: { early: this.early.x, late: b.x }, pk: b.pk, name: done || name }); }
    }
    if (m && !this.held && run.length === Math.round(m.holdMs / MS) && this.t - this.tapAt > 40) {
      const x = hissX(run.slice(-8)), s = scores(m.hiss, x), name = s.sss > s.shh ? 'sss' : 'shh';
      const far = Math.sqrt(mean(x.map((v, j) => (v - m.mu[name][j]) ** 2)));
      if (far < m.near) { this.held = name; this.emit({ kind: 'down', name, on: now - m.holdMs, at: now }); }
    }
    if (r) {
      if (this.held) { this.emit({ kind: 'up', name: this.held, at: now }); this.held = null; }
      this.emit({ kind: 'run', ms: r.length * MS, on: now - (r.length + 7) * MS, at: now, ex: r.length >= 16 ? hissExamples(r) : [], pk: Math.max(...r.map(g => g.e)) });
    }
  }
}
/** ex = {click:[{early,late,pk}], pop:[..], sss:[[x..]..], shh:[[x..]..], talk:[{early,late}]} from the player. */
function build(ex, words, opt = {}) {
  const tap = k => {
    const st = { ...words[k], click: stat(ex.click.map(e => e[k])), pop: stat(ex.pop.map(e => e[k])) };
    if (ex.talk && ex.talk.length >= 6) st['~own'] = stat(ex.talk.map(e => e[k]));
    return train(st);
  };
  const s = stat(ex.sss.flat()), h = stat(ex.shh.flat());
  const mid = a => a.map(e => e.pk).sort((p, q) => p - q)[a.length >> 1];
  return { level: Math.min(mid(ex.click), mid(ex.pop)), tap: tap('early'), tapLate: tap('late'), hiss: train({ sss: s, shh: h }), mu: { sss: s.mu, shh: h.mu },
    near: opt.near ?? 1.2, margin: opt.margin ?? 2, marginLate: opt.marginLate ?? -2, holdMs: opt.holdMs ?? 60 };
}

const api = { SR, HOP, MS, NB, Front, Bursts, Hiss, Detector, profile, stat, train, scores, decide, build, hissExamples, mean };
if (typeof module !== 'undefined') module.exports = api; else root.Sounds = api;
})(typeof self !== 'undefined' ? self : this);
