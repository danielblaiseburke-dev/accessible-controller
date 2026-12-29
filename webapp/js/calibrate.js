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

/** How far (degrees) this player can comfortably turn, from rest to a held movement. Uses the
 * 80th percentile of the movement, so one big jerk doesn't count. */
export function comfortableRange(rest, moved, signal) {
  const n = median(rest.map((f) => frameValue(f, signal)));
  const d = moved.map((f) => Math.abs(frameValue(f, signal) - n));
  if (d.length < 5) throw new CalibrationError('Too few frames with a face in view. Check the camera and light.');
  const reach = percentile(d, 0.8);
  if (reach < MIN_SEPARATION.head) {
    throw new CalibrationError('The head barely moved. Turn a little further, as far as is comfortable.');
  }
  return r(reach, 1);
}

/** Head settings that fit her reach: full stick a little before her comfortable limit (smaller of the two sides). */
export function fitHeadRange(head, reachA, reachB, deadKey = 'deadzoneDeg', rangeKey = 'rangeDeg') {
  const reach = Math.min(reachA, reachB);
  const dead = Math.min(head[deadKey], Math.max(3, reach * 0.3));   // under 3° the face model's own wobble walks
  const span = Math.max(4, Math.min(35, reach * 0.85 - dead));
  return { ...head, [deadKey]: r(dead, 1), [rangeKey]: r(span, 1) };
}

/** The guided calibration, step by step. Head steps come in pairs (each way), so we learn which
 * way is her right and how far she can comfortably go each way. */
export function calibrationPlan(faceConfig, only = null) {
  const steps = [];
  const want = (id) => !only || only === id;
  const h = faceConfig.head;
  if (h.mode !== 'off' && want('turn')) {
    steps.push({ id: 'turn', side: 'right', signal: 'head_yaw', ms: 2000, prompt: 'Turn your head to the RIGHT, as far as is comfortable, and hold' });
    steps.push({ id: 'turn', side: 'left', signal: 'head_yaw', ms: 2000, prompt: 'Now turn to the LEFT and hold' });
  }
  if (h.mode !== 'off' && want('nod')) {
    steps.push({ id: 'nod', side: 'up', signal: 'head_pitch', ms: 2000, prompt: 'Tilt your head UP and hold' });
    steps.push({ id: 'nod', side: 'down', signal: 'head_pitch', ms: 2000, prompt: 'Now tilt it DOWN and hold' });
  }
  if (h.roll === 'camera' && want('tilt')) {
    steps.push({ id: 'tilt', side: 'right', signal: 'head_roll', ms: 2000, prompt: 'Tip your head towards your RIGHT shoulder and hold' });
    steps.push({ id: 'tilt', side: 'left', signal: 'head_roll', ms: 2000, prompt: 'Now towards your LEFT shoulder and hold' });
  }
  for (const [name, g] of Object.entries(faceConfig.gestures)) {
    if (want(name)) steps.push({ id: name, kind: 'gesture', signal: g.signal, ms: 3000, prompt: g.prompt });
  }
  return steps;
}

/** One head item from its two recordings: which way is her right/up, and how far she reaches. */
export function headItem(rest, a, b, signal) {
  const sign = headSign(rest, a, signal);
  return { sign, reachA: comfortableRange(rest, a, signal), reachB: comfortableRange(rest, b, signal) };
}

/** Puts a head item's result into the head settings and signs. */
export function applyHeadItem(head, signs, id, item) {
  const out = { head: { ...head }, signs: { ...signs } };
  if (id === 'turn' || id === 'nod') {
    const key = id === 'turn' ? 'x' : 'y';
    out.signs[key] = item.sign;
    const reachKey = id === 'turn' ? 'reachYaw' : 'reachPitch';
    out.head[reachKey] = Math.min(item.reachA, item.reachB);
    // Both axes share one range: fit it to whichever axis she can move least.
    const reach = Math.min(out.head.reachYaw ?? 99, out.head.reachPitch ?? 99);
    Object.assign(out.head, fitHeadRange(out.head, reach, reach));
  } else if (id === 'tilt') {
    out.signs.r = item.sign;
    Object.assign(out.head, fitHeadRange(out.head, item.reachA, item.reachB, 'rollDeadzoneDeg', 'rollRangeDeg'));
  }
  return out;
}
