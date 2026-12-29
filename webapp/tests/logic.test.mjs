import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calibrateSignal, CalibrationError, headNeutral, headSign } from '../js/calibrate.js';
import { DEFAULT_CONFIG } from '../js/config.js';
import { Controller } from '../js/controller.js';
import { FACE_BUTTONS, GestureDetector, HeadStick, matrixToAngles, routeHead, stickToDpad } from '../js/gestures.js';
import { ALL_BUTTONS, encode, hat } from '../js/report.js';
import { CommandParser, UtteranceTracker } from '../js/voice.js';

const frame = (t, values = {}, yaw = 0, pitch = 0) => ({ t, values, yaw, pitch, roll: 0 });

test('neutral report matches the dongle', () => {
  const r = encode({ buttons: new Set(), lx: 0, ly: 0, rx: 0, ry: 0 }, 5);
  assert.deepEqual([...r], [0, 0, 8, 128, 128, 128, 128, 5]);
});

test('buttons, hat and sticks encode like the HORI report', () => {
  const r = encode({ buttons: new Set(['A', 'PLUS', 'DPAD_UP', 'DPAD_RIGHT']), lx: 1, ly: 1, rx: -1, ry: -1 }, 300);
  assert.equal(r[0], 0x04);
  assert.equal(r[1], 0x02);
  assert.equal(r[2], 1); // up-right
  assert.deepEqual([...r.slice(3, 7)], [255, 1, 1, 255]); // stick up = low Y byte
  assert.equal(r[7], 300 & 0xff);
  assert.equal(hat(true, true, false, false), 8); // opposite directions cancel
});

test('controller keeps sources apart', () => {
  let n = 0;
  const c = new Controller(() => n++);
  c.press('A', 'voice');
  c.press('A', 'face:x');
  c.release('A', 'voice');
  assert.ok(c.state().buttons.has('A'));
  c.releaseSource('face');
  assert.ok(!c.state().buttons.has('A'));
  c.setStick('L', 'head', 0.8, 0);
  c.setStick('L', 'voice', 0.8, 0);
  assert.equal(c.state().lx, 1); // clamped
  c.releaseSource('voice');
  assert.equal(c.state().lx, 0.8);
  assert.ok(n > 0);
});

test('every configured button exists', () => {
  for (const b of Object.values(DEFAULT_CONFIG.voice.buttons)) assert.ok(ALL_BUTTONS.includes(b), b);
  for (const g of Object.values(DEFAULT_CONFIG.face.gestures)) assert.ok(ALL_BUTTONS.includes(g.button) || FACE_BUTTONS.includes(g.button), g.button);
  for (const a of Object.values(DEFAULT_CONFIG.voice.aliases)) assert.ok(DEFAULT_CONFIG.voice.buttons[a], a);
});

test('voice: taps, aliases, go + direction holds, stop', () => {
  const p = new CommandParser(DEFAULT_CONFIG.voice);
  assert.deepEqual(p.feed('Jump'), [{ type: 'tap', button: 'X' }]);
  assert.deepEqual(p.feed('bee'), [{ type: 'tap', button: 'B' }]);
  assert.deepEqual(p.feed('go'), []);
  assert.deepEqual(p.feed('up'), [{ type: 'hold', button: 'DPAD_UP' }]);
  assert.deepEqual(p.feed('stop'), [{ type: 'releaseAll' }]);
  assert.deepEqual(p.feed('freeze'), [{ type: 'pause' }]);
  assert.deepEqual(p.feed('banana'), []);
});

test('voice acts on interim words once', () => {
  const u = new UtteranceTracker(new CommandParser(DEFAULT_CONFIG.voice));
  assert.equal(u.partial('a').length, 1);
  assert.equal(u.partial('a b').length, 1);
  assert.equal(u.final('a b').length, 0);
  assert.equal(u.partial('a').length, 1); // new utterance
});

test('calibration finds levels and rejects tiny movements', () => {
  const rest = Array.from({ length: 30 }, (_, i) => frame(i, { mouthSmileLeft: 0.05 + (i % 3) * 0.01 }));
  const act = Array.from({ length: 30 }, (_, i) => frame(i, { mouthSmileLeft: 0.6 + (i % 3) * 0.02 }));
  const cal = calibrateSignal('mouthSmileLeft', rest, act);
  assert.ok(cal.peak > 0.55 && cal.neutral < 0.1);
  assert.ok(cal.on_level >= 0.45 && cal.off_level < cal.on_level);
  assert.throws(() => calibrateSignal('mouthSmileLeft', rest, rest), CalibrationError);
});

test('gesture needs min_ms and has hysteresis', () => {
  const cal = { signal: 'browInnerUp', neutral: 0, peak: 1, on_level: 0.5, off_level: 0.3 };
  const d = new GestureDetector({ minMs: 100 }, cal);
  assert.equal(d.update(frame(0, { browInnerUp: 0.7 })), null);
  assert.equal(d.update(frame(0.12, { browInnerUp: 0.7 })), true);
  assert.equal(d.update(frame(0.2, { browInnerUp: 0.4 })), null);
  assert.equal(d.update(frame(0.3, { browInnerUp: 0.2 })), false);
});

test('head stick uses the calibrated direction', () => {
  const rest = Array.from({ length: 10 }, (_, i) => frame(i, {}, 2, -1));
  const right = Array.from({ length: 10 }, (_, i) => frame(i, {}, -12, -1));
  const sx = headSign(rest, right, 'head_yaw');
  assert.equal(sx, -1);
  const h = new HeadStick({ deadzoneDeg: 5, rangeDeg: 15, smoothing: 0, invertX: false, invertY: false }, headNeutral(rest), { x: sx, y: 1 });
  const [x] = h.update(frame(0, {}, -18, -1));
  assert.ok(x > 0.6); // turning right pushes right
  assert.equal(stickToDpad(x, 0, 0.6), 'DPAD_RIGHT');
});

test('matrix to angles: identity is straight ahead', () => {
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  assert.deepEqual(matrixToAngles(id).map((v) => Math.round(v) || 0), [0, 0, 0]);
});
