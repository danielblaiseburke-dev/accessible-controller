// Writes core/src/test/resources/face_vectors.json: made-up head and face movements and what the phone
// test page's rules (webapp/js/gestures.js) make of them. The Java rules must agree.
// Run from the repository's root: node android/scripts/make_face_vectors.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { GestureDetector, HeadStick, matrixToAngles, routeHead, stickToDpad } from '../../webapp/js/gestures.js';

const root = new URL('../../', import.meta.url);
const games = JSON.parse(readFileSync(new URL('android/app/src/main/assets/controls.json', root)));
const SIGNAL = { smile_left: 'mouthSmileLeft', smile_right: 'mouthSmileRight', brows_up: 'browInnerUp', pucker: 'mouthPucker' };
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const out = { frames: [], games: {}, matrix: null };
const profile = { head_neutral: [2, -3, 1], head_signs: { x: -1, y: 1, r: 1 }, head: { deadzoneDeg: 4, rangeDeg: 11 }, gestures: {} };
for (const [n, s] of Object.entries(SIGNAL)) profile.gestures[n] = { signal: s, neutral: 0.05, peak: 0.6, on_level: 0.5, off_level: 0.3 };
let yaw = 2, pitch = -3, roll = 1; const v = Object.fromEntries(Object.values(SIGNAL).map((s) => [s, 0.05]));
let goal = {};
for (let i = 0; i < 900; i++) {
  if (i % 20 === 0) goal = { yaw: 2 + (rnd() - 0.5) * 50, pitch: -3 + (rnd() - 0.5) * 40, roll: 1 + (rnd() - 0.5) * 40, v: Object.fromEntries(Object.keys(v).map((k) => [k, rnd() < 0.3 ? 0.65 : 0.05])) };
  yaw += (goal.yaw - yaw) * 0.25; pitch += (goal.pitch - pitch) * 0.25; roll += (goal.roll - roll) * 0.25;
  for (const k of Object.keys(v)) v[k] += (goal.v[k] - v[k]) * 0.4;
  out.frames.push({ t: i / 30, yaw, pitch, roll, values: { ...v } });
}
for (const [id, g] of Object.entries(games)) {
  const s = { ...g.face.head, ...profile.head };
  const head = new HeadStick(s, profile.head_neutral, profile.head_signs);
  const det = Object.keys(g.face.gestures).sort().map((n) => [n, new GestureDetector(g.face.gestures[n], profile.gestures[n])]);
  let dpad = null, looking = false;
  out.games[id] = out.frames.map((f) => {
    const ev = [];
    for (const [n, d] of det) {
      const ch = d.update(f);
      if (ch === null) continue;
      ev.push(`${n} ${ch ? 'on' : 'off'}`);
      if (ch && g.face.gestures[n].button === 'HEAD_CENTER') { head.last = f; head.recenter(); }
      if (g.face.gestures[n].button === 'HEAD_LOOK') looking = ch;
    }
    const [x, y] = head.update(f);
    const r = routeHead(s.mode, looking, x, y, head.turn);
    dpad = r.dpad ? stickToDpad(r.dpad[0], r.dpad[1], s.dpadLevel) : null;
    return { ev, dpad, l: r.left ? r.left.map((k) => +k.toFixed(2) || 0) : [0, 0] };
  });
}
const m = Array.from({ length: 16 }, () => rnd() * 2 - 1);
out.profile = profile;
out.matrix = { m, angles: matrixToAngles(m) };
writeFileSync(new URL('android/core/src/test/resources/face_vectors.json', root), JSON.stringify(out, (k, x) => (typeof x === 'number' ? +x.toFixed(6) : x)));
