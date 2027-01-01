// The rules in everplay/play/core.js against the Android app's own recorded examples. node test/core.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Commands, Controls, Face, Pad, angles, everyday, judge, markTalk, Lips } from '../everplay/play/core.js';
const json = (p) => JSON.parse(readFileSync(new URL(`../../android/${p}`, import.meta.url)));
const games = json('app/src/main/assets/controls.json'), T = 'core/src/test/resources/';
class Clock {
  jobs = []; now = 0; n = 0;
  after = (ms, fn) => this.jobs.push({ at: this.now + ms, n: this.n++, fn });
  run(ms) { const end = this.now + ms; for (;;) { const j = this.jobs.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.n - b.n)[0]; if (!j) break; this.jobs.splice(this.jobs.indexOf(j), 1); this.now = j.at; j.fn(); } this.now = end; }
}
const text = (a) => a.kind + (a.button ? ` ${a.button}` : '');
const fire = new Controls(games.firered);

let steps = 0;
json(`${T}voice_vectors.json`).forEach((talk, i) => {
  const t = new Commands(fire);
  talk.forEach(([how, said, want], k) => { steps++;
    const got = how === 'p' ? t.partial(said) : t.done(said);
    assert.deepEqual(got.map(text), want, `conversation ${i} step ${k}: ${how} ${said}`);
    assert.deepEqual(t.notes.flatMap((n) => n.actions), got); });
});

const v = json(`${T}face_vectors.json`);
let frames = 0;
for (const id of Object.keys(games)) {
  let ev = [];
  const pad = new Pad(() => {}, new Clock().after), face = new Face(games[id].face, v.profile, 120, pad, (w, d) => { if (w === 'gesture') ev.push(d.slice(0, d.lastIndexOf(' '))); });
  v.frames.forEach((f, i) => { frames++; ev = []; face.frame(f);
    const w = v.games[id][i], s = pad.state(), at = `${id} frame ${i}`;
    assert.deepEqual(ev, w.ev, at);
    assert.equal(s.buttons.filter((b) => b.startsWith('DPAD')).at(-1) ?? null, w.dpad, at);
    assert(Math.abs(s.lx - w.l[0]) < .011 && Math.abs(s.ly - w.l[1]) < .011, at); });
}
angles(v.matrix.m).forEach((a, i) => assert(Math.abs(a - v.matrix.angles[i]) < .01));

{ // taps, holds and sources stay apart
  const k = new Clock(), seen = [], p = new Pad((s) => seen.push(s.buttons.join('+')), k.after);
  p.tap('A', 'voice', 120); k.run(119); assert(p.isHeld('A')); k.run(2); assert(!p.isHeld('A'));
  p.press('B', 'voice'); p.press('B', 'face:x'); p.releaseSource('voice'); assert(p.isHeld('B'));
  seen.length = 0; p.tap('B', 'voice', 100); k.run(500); assert.deepEqual(seen, ['', 'B', '']);
  p.press('DPAD_UP', 'voice'); p.tap('DPAD_UP', 'voice', 100); k.run(500); assert(p.isHeld('DPAD_UP'), 'walking goes on after a step');
}
{ // skip keeps pressing until stop
  const k = new Clock(); let n = 0;
  const p = new Pad((s) => { if (s.buttons.includes('A')) n++; }, k.after), t = new Commands(fire);
  t.done('skip').forEach((a) => Commands.apply(a, p, fire)); k.run(1000); assert.equal(n, 4);
  t.done('stop').forEach((a) => Commands.apply(a, p, fire)); k.run(1000); assert.equal(n, 4);
}
{ // a new direction takes over; the head goes on walking after stop
  const c = new Controls(games.oot), p = new Pad(() => {}, new Clock().after);
  p.stick('L', 'head', .2, .3);
  for (const w of ['up', 'left']) new Commands(c).done(w).forEach((a) => Commands.apply(a, p, c));
  assert.deepEqual([p.state().lx, p.state().ly], [-1, 0]);
  new Commands(c).done('stop').forEach((a) => Commands.apply(a, p, c)); assert.equal(p.state().ly, .3);
}
{ // a combo's steps, and the Controls page's own settings
  const g = json(`${T}page_firered.json`), c = new Controls({ ...games.firered, combos: { leap: { steps: [{ buttons: ['DPAD_RIGHT'], ms: 100 }, { buttons: ['A'], ms: 100 }] } } }), k = new Clock(), log = [];
  new Controls({ ...games.firered, ...g });
  const p = new Pad((s) => log.push(`${s.buttons.join('+')}@${k.now}`), k.after);
  new Commands(c).done('leap').forEach((a) => Commands.apply(a, p, c)); k.run(1000);
  assert.deepEqual(log, ['DPAD_RIGHT@0', '@100', 'A@140', '@240']);
}
{ // losing the face lets go, but not for one missed picture
  const p = new Pad(() => {}, new Clock().after), f = new Face(games.oot.face, v.profile, 120, p);
  for (let i = 0; i < 20; i++) f.frame({ t: i / 30, yaw: -30, pitch: -3, roll: 0, values: { browInnerUp: .7 } });
  assert(p.state().rx > .8 && p.state().buttons.includes('LEFT_TRIGGER')); f.nothing(.7); assert(p.state().rx > .8); f.nothing(1.1); assert.deepEqual(p.state().buttons, []);
}
assert.equal(markTalk('went up', new Set(['up'])), '[talk] up'); assert(!everyday(['sword']).includes('word'));
assert.deepEqual(judge('up', ['a', 'a', 'a', 'a', 'a', 'up'], 'up'), { ok: true, heard: 'up', confirmMs: 350 }); assert(!judge('b', [], '[talk]').ok);
const l = new Lips(); for (let i = 0; i < 10; i++) l.see(i / 10, { jawOpen: .1 }); assert(!l.allows(1)); l.see(1, { jawOpen: .4 }); assert(l.allows(1)); assert(l.allows(9));
console.log(`same answers as the Android app: ${steps} spoken steps, ${frames} face pictures`);
