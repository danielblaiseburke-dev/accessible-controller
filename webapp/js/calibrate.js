// Per-player calibration, ported from face_helper/profile.py so profiles match the PC helper.

export const HEAD_SIGNALS = ['head_yaw', 'head_pitch', 'head_roll'];
const MIN_SEPARATION = { blendshape: 0.08, head: 4.0 };

export class CalibrationError extends Error {}

export function frameValue(frame, signal) {
  if (signal === 'head_yaw') return frame.yaw;
  if (signal === 'head_pitch') return frame.pitch;
  if (signal === 'head_roll') return frame.roll;
  return frame.values[signal] ?? 0;
}

export function level(cal, value) {
  const span = cal.peak - cal.neutral;
  return span ? (value - cal.neutral) / span : 0;
}

function median(v) { return percentile(v, 0.5); }

export function percentile(values, q) {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) throw new CalibrationError('No camera frames were recorded. Is the face in view?');
  const k = (s.length - 1) * q;
  const lo = Math.floor(k), hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (k - lo);
}

const r = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

export function calibrateSignal(signal, rest, active) {
  const restV = rest.map((f) => frameValue(f, signal));
  const actV = active.map((f) => frameValue(f, signal));
  if (restV.length < 5 || actV.length < 5) {
    throw new CalibrationError('Too few frames with a face in view. Check the camera and light.');
  }
  const neutral = median(restV);
  const up = median(actV) >= neutral;
  const peak = percentile(actV, up ? 0.85 : 0.15);
  const span = peak - neutral;
  const kind = HEAD_SIGNALS.includes(signal) ? 'head' : 'blendshape';
  if (Math.abs(span) < MIN_SEPARATION[kind]) {
    throw new CalibrationError(`The movement barely changed '${signal}'. Try a bigger movement, or pick another one.`);
  }
  const noise = percentile(restV, up ? 0.95 : 0.05);
  const noiseLevel = (noise - neutral) / span;
  if (noiseLevel > 0.6) {
    throw new CalibrationError(`'${signal}' wobbles almost as much at rest as when moving. Pick another movement.`);
  }
  const onLevel = Math.min(0.8, Math.max(0.45, noiseLevel + 0.25));
  const offLevel = Math.max(noiseLevel + 0.05, onLevel - 0.2);
  return { signal, neutral: r(neutral, 4), peak: r(peak, 4), on_level: r(onLevel, 3), off_level: r(offLevel, 3) };
}

export function headNeutral(rest) {
  if (!rest.length) throw new CalibrationError('No camera frames were recorded. Is the face in view?');
  return [r(median(rest.map((f) => f.yaw)), 2), r(median(rest.map((f) => f.pitch)), 2), r(median(rest.map((f) => f.roll)), 2)];
}

/** Which way the player's own "right" and "up" move the angles, so no sign is ever guessed. */
export function headSign(rest, moved, signal) {
  const n = median(rest.map((f) => frameValue(f, signal)));
  const m = median(moved.map((f) => frameValue(f, signal)));
  if (Math.abs(m - n) < MIN_SEPARATION.head) {
    throw new CalibrationError('The head barely moved. Turn a little further, as far as is comfortable.');
  }
  return m > n ? 1 : -1;
}

/** Top signals the player's own movement changed most, relative to resting wobble (PC "discover"). */
export function rankSignals(rest, active, signals, top = 5) {
  const scored = [];
  for (const signal of signals) {
    const restV = rest.map((f) => frameValue(f, signal));
    const actV = active.map((f) => frameValue(f, signal));
    if (restV.length < 2 || !actV.length) continue;
    const neutral = median(restV);
    const mean = restV.reduce((a, b) => a + b, 0) / restV.length;
    const spread = Math.sqrt(restV.reduce((a, b) => a + (b - mean) ** 2, 0) / restV.length);
    const change = Math.abs(median(actV) - neutral);
    const kind = HEAD_SIGNALS.includes(signal) ? 'head' : 'blendshape';
    if (change < MIN_SEPARATION[kind]) continue;
    const floor = kind === 'head' ? 1.0 : 0.01;
    scored.push([signal, r(change / Math.max(spread, floor), 2)]);
  }
  return scored.sort((a, b) => b[1] - a[1]).slice(0, top);
}
