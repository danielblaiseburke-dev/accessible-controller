// The 8-byte controller report the dongle forwards to the Switch (see dongle/src/report.h).

export const BUTTON_BITS = {
  Y: 1 << 0, B: 1 << 1, A: 1 << 2, X: 1 << 3,
  L: 1 << 4, R: 1 << 5, ZL: 1 << 6, ZR: 1 << 7,
  MINUS: 1 << 8, PLUS: 1 << 9, LSTICK: 1 << 10, RSTICK: 1 << 11,
  HOME: 1 << 12, CAPTURE: 1 << 13,
};
export const DPAD = ['DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'];
export const ALL_BUTTONS = [...Object.keys(BUTTON_BITS), ...DPAD];
export const HAT_CENTER = 8;

export function hat(up, down, left, right) {
  // Opposite directions cancel out.
  const y = (up ? 1 : 0) - (down ? 1 : 0);
  const x = (right ? 1 : 0) - (left ? 1 : 0);
  const table = { '0,1': 0, '1,1': 1, '1,0': 2, '1,-1': 3, '0,-1': 4, '-1,-1': 5, '-1,0': 6, '-1,1': 7 };
  return table[`${x},${y}`] ?? HAT_CENTER;
}

// -1..1 -> 0..255 with 128 in the middle. For Y, up is positive here but low on the wire.
export function axisByte(v, flip = false) {
  const c = Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
  const b = Math.round(128 + (flip ? -c : c) * 127);
  return Math.max(0, Math.min(255, b));
}

/** state: { buttons: Set<string>, lx, ly, rx, ry } with sticks in -1..1 (y up = +1). */
export function encode(state, seq = 0) {
  let bits = 0;
  for (const name of state.buttons) bits |= BUTTON_BITS[name] ?? 0;
  const b = state.buttons;
  const out = new Uint8Array(8);
  out[0] = bits & 0xff;
  out[1] = (bits >> 8) & 0xff;
  out[2] = hat(b.has('DPAD_UP'), b.has('DPAD_DOWN'), b.has('DPAD_LEFT'), b.has('DPAD_RIGHT'));
  out[3] = axisByte(state.lx);
  out[4] = axisByte(state.ly, true);
  out[5] = axisByte(state.rx);
  out[6] = axisByte(state.ry, true);
  out[7] = seq & 0xff;
  return out;
}
