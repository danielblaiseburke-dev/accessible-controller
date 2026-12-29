// 29 Dec: 3D head controls, face scan, guided calibration and logs on the phone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyHeadItem, calibrationPlan, comfortableRange, CalibrationError, fitHeadRange, headItem } from '../js/calibrate.js';
import { DEFAULT_CONFIG, clone } from '../js/config.js';
import { HeadStick, routeHead } from '../js/gestures.js';
import { DiagLog, pressReport, stamp } from '../js/log.js';
import { checkFrame, FaceScan, SCAN_RULES } from '../js/scan.js';

const f = (t, o = {}) => ({ t, values: {}, yaw: 0, pitch: 0, roll: 0, box: { x: 0.33, y: 0.3, w: 0.34, h: 0.4 }, light: 130, ...o });
const H = (o = {}) => ({ deadzoneDeg: 5, rangeDeg: 10, smoothing: 0, curve: 1, roll: 'off', rollDeadzoneDeg: 6, rollRangeDeg: 10, ...o });

test('curve gives fine control near the middle and still reaches full speed', () => {
  const h = new HeadStick(H({ curve: 2 }), [0, 0, 0]);
  assert.equal(h.update(f(0, { yaw: 10 }))[0], 0.25);
  assert.equal(h.update(f(0.1, { yaw: 15 }))[0], 1);
});

test('tilt turns the camera, with her own sign', () => {
  const h = new HeadStick(H({ roll: 'camera' }), [0, 0, 0], { x: 1, y: 1, r: -1 });
  h.update(f(0, { roll: 11 }));
  assert.equal(h.turn, -0.5);
});

test('re-centre makes the pose now the rest', () => {
  const h = new HeadStick(H(), [0, 0, 0]);
  assert.ok(h.update(f(0, { yaw: 9 }))[0] > 0);
  assert.ok(h.recenter());
  assert.deepEqual(h.update(f(0.1, { yaw: 9 })), [0, 0]);
});

test('look-around sends the head to the camera stick and back', () => {
  assert.deepEqual(routeHead('stick', false, 0.5, 0.2, 0.3), { left: [0.5, 0.2], dpad: null, right: [0.3, 0] });
  assert.deepEqual(routeHead('stick', true, 0.5, 0.2, 0.3), { left: [0, 0], dpad: null, right: [0.5, 0.2] });
  assert.deepEqual(routeHead('camera', false, 0.5, 0.2, 0), { left: [0, 0], dpad: null, right: [0.5, 0.2] });
  assert.deepEqual(routeHead('dpad', false, 1, 0, 0), { left: null, dpad: [1, 0], right: [0, 0] });
});

test('face scan: each check tells what to change', () => {
  const tip = (o) => checkFrame(f(0, o), []);
  assert.equal(tip({ box: { x: 0.45, y: 0.4, w: 0.1, h: 0.15 } }).distance.tip, 'Move the phone a little closer.');
  assert.equal(tip({ box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }).distance.ok, false);
  assert.equal(tip({ box: { x: 0.0, y: 0.3, w: 0.3, h: 0.4 } }).centre.ok, false);
  assert.equal(tip({ light: 30 }).light.tip, 'Turn on a light in front of the face.');
  assert.equal(tip({ yaw: 25 }).facing.ok, false);
  assert.equal(checkFrame(null).face.ok, false);
});

test('face scan passes only after every check holds for 1.5 s, and restarts if one fails', () => {
  const s = new FaceScan();
  let r;
  for (let i = 0; i <= 30; i++) r = s.feed(f(i / 30, { yaw: (i % 3) * 0.3 }));   // 1 s steady
  assert.equal(r.done, false);
  r = s.feed(f(31 / 30, { light: 20 }));           // the room went dark: start again
  assert.equal(r.progress, 0);
  for (let i = 32; i <= 140 && !r.done; i++) r = s.feed(f(i / 30));
  assert.equal(r.done, true);
  assert.ok(s.result.rest.length > 20 && Math.abs(s.result.faceWidth - 0.34) < 1e-9);
});

test('a wobbly head never passes the scan', () => {
  const s = new FaceScan();
  let r;
  for (let i = 0; i < 150; i++) r = s.feed(f(i / 30, { yaw: i % 2 ? 4 : -4 }));
  assert.equal(r.done, false);
  assert.equal(r.checks.steady.ok, false);
});

test('calibration plan: head both ways, tilt only when it turns the camera, then each movement', () => {
  const plan = calibrationPlan(DEFAULT_CONFIG.face);
  assert.deepEqual(plan.map((s) => `${s.id}:${s.side || ''}`).slice(0, 6), ['turn:right', 'turn:left', 'nod:up', 'nod:down', 'tilt:right', 'tilt:left']);
  assert.equal(plan.length, 6 + Object.keys(DEFAULT_CONFIG.face.gestures).length);
  const noTilt = clone(DEFAULT_CONFIG.face); noTilt.head.roll = 'off';
  assert.ok(!calibrationPlan(noTilt).some((s) => s.id === 'tilt'));
  assert.deepEqual(calibrationPlan(DEFAULT_CONFIG.face, 'pucker').map((s) => s.id), ['pucker']);
});

test('head range fits her own reach', () => {
  const rest = Array.from({ length: 10 }, (_, i) => f(i, { yaw: 0.2 * (i % 2) }));
  const right = Array.from({ length: 10 }, (_, i) => f(i, { yaw: 12 }));
  const left = Array.from({ length: 10 }, (_, i) => f(i, { yaw: -9 }));
  assert.equal(comfortableRange(rest, right, 'head_yaw'), 11.9);
  const item = headItem(rest, right, left, 'head_yaw');
  assert.equal(item.sign, 1);
  const out = applyHeadItem(H({ rangeDeg: 14 }), { x: 1, y: 1, r: 1 }, 'turn', item);
  // She reaches about 9° to the left: full speed comes a little before that (dead zone 3°, then 4.7°).
  assert.ok(out.head.deadzoneDeg + out.head.rangeDeg < 9.2 && out.head.rangeDeg >= 4, JSON.stringify(out.head));
  assert.throws(() => comfortableRange(rest, rest, 'head_yaw'), CalibrationError);
  assert.equal(fitHeadRange(H(), 40, 40).rangeDeg, 29);
});

test('log lines carry local time to the millisecond, and sticks are thinned out', () => {
  const log = new DiagLog(null, () => new Date(2026, 11, 29, 14, 3, 7, 5));
  assert.equal(stamp(new Date(2026, 11, 29, 14, 3, 7, 5)), '2026-12-29 14:03:07.005');
  const l = JSON.parse(log.write('gesture', { name: 'smile_left', on: true, button: 'A' }));
  assert.equal(l.t, '2026-12-29 14:03:07.005');
  assert.ok(log.sticks({ lx: 0.5, ly: 0, rx: 0, ry: 0 }, 1000));
  assert.equal(log.sticks({ lx: 0.6, ly: 0, rx: 0, ry: 0 }, 1050), null);   // under 100 ms
  assert.equal(log.sticks({ lx: 0.5, ly: 0, rx: 0, ry: 0 }, 2000), null);   // no change
});

test('logs are kept on the phone, last three sessions', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  for (let i = 0; i < 5; i++) {
    const log = new DiagLog(store, () => new Date(2026, 11, 29, 10, i, 0, 0));
    log.write('app', { i });
    log.flush();
  }
  assert.equal(Object.keys(new DiagLog(store).sessions()).length, 3);
});

test('press report: face press -> report sent -> dongle answered', () => {
  const lines = [
    { t: '2026-12-29 14:00:00.000', ev: 'gesture', name: 'smile_left', on: true, button: 'A' },
    { t: '2026-12-29 14:00:00.004', ev: 'report', seq: 7, buttons: ['A'] },
    { t: '2026-12-29 14:00:00.020', ev: 'echo', seq: 7, rtt: 16 },
    { t: '2026-12-29 14:00:05.000', ev: 'gesture', name: 'smile_right', on: true, button: 'B' },
    { t: '2026-12-29 14:00:05.010', ev: 'face', fps: 30, ms: 9 },
  ].map((x) => JSON.stringify(x)).join('\n');
  const rep = pressReport(lines);
  assert.match(rep, /smile_left\s+A\s+4 ms\s+yes\s+16 ms/);
  assert.match(rep, /smile_right\s+B\s+NO/);
  assert.match(rep, /2 face presses, 1 didn't reach the dongle/);
  assert.match(rep, /9\.0 ms per frame/);
});
