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
  /** settings: {deadzoneDeg, rangeDeg, smoothing, invertX, invertY}; neutral [yaw,pitch,roll]; signs {x, y}. */
  constructor(settings, neutral, signs = { x: 1, y: 1 }) {
    this.s = settings;
    this.neutralYaw = neutral[0];
    this.neutralPitch = neutral[1];
    this.signs = signs;
    this.x = 0;
    this.y = 0;
  }

  axis(delta) {
    const mag = Math.abs(delta) - this.s.deadzoneDeg;
    if (mag <= 0) return 0;
    const v = Math.min(1, mag / this.s.rangeDeg);
    return delta > 0 ? v : -v;
  }

  update(frame) {
    let tx = this.axis(frame.yaw - this.neutralYaw) * this.signs.x;
    let ty = this.axis(frame.pitch - this.neutralPitch) * this.signs.y;
    if (this.s.invertX) tx = -tx;
    if (this.s.invertY) ty = -ty;
    const a = this.s.smoothing;
    this.x = a * this.x + (1 - a) * tx;
    this.y = a * this.y + (1 - a) * ty;
    if (Math.abs(this.x) < 0.02) this.x = 0;
    if (Math.abs(this.y) < 0.02) this.y = 0;
    return [this.x, this.y];
  }

  center() { this.x = 0; this.y = 0; }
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
