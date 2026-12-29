// Calibrated measurements -> on/off gestures and a stick position (port of face_helper/gestures.py).
import { frameValue, level } from './calibrate.js';

export class GestureDetector {
  constructor(binding, cal) {
    this.binding = binding;
    this.cal = cal;
    this.active = false;
    this.since = null;
  }

  /** true when the gesture starts, false when it ends, null if no change. frame.t in seconds. */
  update(frame) {
    const lv = level(this.cal, frameValue(frame, this.cal.signal));
    if (!this.active) {
      if (lv >= this.cal.on_level) {
        if (this.since === null) this.since = frame.t;
        if ((frame.t - this.since) * 1000 >= (this.binding.minMs ?? 0)) {
          this.active = true;
          this.since = null;
          return true;
        }
      } else {
        this.since = null;
      }
    } else if (lv <= this.cal.off_level) {
      this.active = false;
      return false;
    }
    return null;
  }

  reset() {
    const was = this.active;
    this.active = false;
    this.since = null;
    return was;
  }
}

export class HeadStick {
  /** settings: {deadzoneDeg, rangeDeg, smoothing, invertX, invertY, curve, roll, rollDeadzoneDeg, rollRangeDeg};
   * neutral [yaw,pitch,roll]; signs {x, y, r}: which way this player's own right / up / right tilt moves the angles. */
  constructor(settings, neutral, signs = { x: 1, y: 1 }) {
    this.s = settings;
    this.neutralYaw = neutral[0];
    this.neutralPitch = neutral[1];
    this.neutralRoll = neutral[2] ?? 0;
    this.signs = { r: 1, ...signs };
    this.x = 0;
    this.y = 0;
    this.turn = 0;
    this.last = null;
  }

  axis(delta, dead = this.s.deadzoneDeg, span = this.s.rangeDeg) {
    const mag = Math.abs(delta) - dead;
    if (mag <= 0) return 0;
    const v = Math.min(1, mag / span) ** (this.s.curve ?? 1);   // a curve gives small head moves fine control
    return delta > 0 ? v : -v;
  }

  update(frame) {
    this.last = frame;
    let tx = this.axis(frame.yaw - this.neutralYaw) * this.signs.x;
    let ty = this.axis(frame.pitch - this.neutralPitch) * this.signs.y;
    if (this.s.invertX) tx = -tx;
    if (this.s.invertY) ty = -ty;
    const a = this.s.smoothing;
    this.x = a * this.x + (1 - a) * tx;
    this.y = a * this.y + (1 - a) * ty;
    if (this.s.roll === 'camera') {
      let tr = this.axis(frame.roll - this.neutralRoll, this.s.rollDeadzoneDeg ?? 6, this.s.rollRangeDeg ?? 15) * this.signs.r;
      if (this.s.invertX) tr = -tr;
      this.turn = a * this.turn + (1 - a) * tr;
      if (Math.abs(this.turn) < 0.02) this.turn = 0;
    }
    if (Math.abs(this.x) < 0.02) this.x = 0;
    if (Math.abs(this.y) < 0.02) this.y = 0;
    return [this.x, this.y];
  }

  /** The head's position now becomes its resting position (the player shifted). */
  recenter() {
    if (!this.last) return false;
    this.neutralYaw = this.last.yaw;
    this.neutralPitch = this.last.pitch;
    this.neutralRoll = this.last.roll;
    this.center();
    return true;
  }

  center() { this.x = 0; this.y = 0; this.turn = 0; }
}

/** Buttons only a face gesture can press. They steer the head, not the game. */
export const HEAD_LOOK = 'HEAD_LOOK';      // hold: the head moves the camera (right stick) instead of walking
export const HEAD_CENTER = 'HEAD_CENTER';  // tap: the head's position now is its new rest
export const FACE_BUTTONS = [HEAD_LOOK, HEAD_CENTER];

/** Where the head goes this frame. mode: stick | camera | dpad. Returns {left:[x,y]|null, right:[x,y], dpad:[x,y]|null}. */
export function routeHead(mode, looking, x, y, turn) {
  const toCamera = (mode === 'camera') !== looking;
  if (mode === 'dpad' && !looking) return { left: null, dpad: [x, y], right: [turn, 0] };
  if (toCamera) return { left: [0, 0], dpad: null, right: [x, y] };
  return { left: [x, y], dpad: null, right: [turn, 0] };
}

/** QuadStick-style 4-way: the stronger axis wins, once past `lv`. */
export function stickToDpad(x, y, lv) {
  if (Math.max(Math.abs(x), Math.abs(y)) < lv) return null;
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'DPAD_RIGHT' : 'DPAD_LEFT';
  return y > 0 ? 'DPAD_UP' : 'DPAD_DOWN';
}

export function movesWhenTalking(signal) {
  return ['mouth', 'jaw', 'cheekPuff'].some((p) => signal.startsWith(p));
}

/** Rotation matrix (MediaPipe's column-major 4x4 array) -> [yaw, pitch, roll] in degrees. */
export function matrixToAngles(data) {
  const m = (row, col) => data[col * 4 + row];
  const deg = (x) => (x * 180) / Math.PI;
  const pitch = deg(Math.atan2(m(2, 1), m(2, 2)));
  const yaw = deg(Math.asin(Math.max(-1, Math.min(1, -m(2, 0)))));
  const roll = deg(Math.atan2(m(1, 0), m(0, 0)));
  return [yaw, pitch, roll];
}
