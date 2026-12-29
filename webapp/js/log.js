// Diagnostic logs on the phone, like the PC app's logs\app-<time>.log (voice_helper/diaglog.py):
// one JSON line per event with local time to the millisecond, kept on the phone, so we can see
// why a movement did or didn't reach the Switch, and fix it.
//
// Each line: {"t": "2026-12-29 14:03:07.512", "ev": "...", ...}. Events:
//   app        start: version, browser, screen
//   camera     started / failed, the camera's real size and frame rate
//   scan       face scan checks as they change, and the result (face size, light)
//   cal        each calibration step: signal, rest, peak, on/off levels, or why it failed
//   face       once a second: frames per second, ms per frame, frames without a face
//   lost/found the face left or came back
//   gesture    a movement turned on or off, its level, the button it pressed
//   head       look-around on/off, re-centred (new rest angles)
//   sticks     left and right stick, sent at most 10 times a second while they change
//   report     what was sent to the dongle (buttons, sticks, number), when the buttons change
//   echo       the dongle's answer to a report, with the round trip in ms
//   dongle     connected, lost, send failed
//   heard      what voice heard and the actions it chose
//   error      anything that went wrong

const KEY = 'avc.logs';
const MAX_LINES = 20000;       // per session
const KEEP_SESSIONS = 3;

const pad2 = (n, w = 2) => String(n).padStart(w, '0');
export function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad2(d.getMilliseconds(), 3)}`;
}

export class DiagLog {
  /** store: a localStorage-like object, or null to keep logs only in memory (tests). */
  constructor(store = globalThis.localStorage ?? null, now = () => new Date()) {
    this.store = store;
    this.now = now;
    this.lines = [];
    this.session = `app-${stamp(now()).replace(/[-: ]/g, '').replace('.', '-')}`;
    this.dirty = false;
    this.lastSticks = 0;
    this.lastStickKey = '';
  }

  write(ev, data = {}) {
    const line = JSON.stringify({ t: stamp(this.now()), ev, ...data });
    this.lines.push(line);
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
    this.dirty = true;
    return line;
  }

  /** Sticks change every frame: log them at most 10 times a second, and only when they change. */
  sticks(st, ms = Date.now()) {
    const key = [st.lx, st.ly, st.rx, st.ry].map((v) => v.toFixed(2)).join(',');
    if (key === this.lastStickKey || ms - this.lastSticks < 100) return null;
    this.lastSticks = ms;
    this.lastStickKey = key;
    const [lx, ly, rx, ry] = key.split(',').map(Number);
    return this.write('sticks', { lx, ly, rx, ry });
  }

  /** Saves this session on the phone (called every few seconds and when the page hides). */
  flush() {
    if (!this.store || !this.dirty) return;
    let all = {};
    try { all = JSON.parse(this.store.getItem(KEY) || '{}'); } catch { all = {}; }
    all[this.session] = this.lines.join('\n');
    const names = Object.keys(all).sort();
    while (names.length > KEEP_SESSIONS) delete all[names.shift()];
    for (;;) {
      try { this.store.setItem(KEY, JSON.stringify(all)); break; } catch {
        // Phone storage full: drop the oldest half of this session's lines and try again.
        if (this.lines.length < 100) break;
        this.lines.splice(0, Math.floor(this.lines.length / 2));
        all[this.session] = this.lines.join('\n');
      }
    }
    this.dirty = false;
  }

  sessions() {
    try { return JSON.parse(this.store?.getItem(KEY) || '{}'); } catch { return {}; }
  }

  text() { return this.lines.join('\n') + '\n'; }
}

/** Lines up each face press with what reached the dongle, like the PC's report (diagreport.py):
 * movement -> report sent with that button -> dongle's answer. Returns text, one row per press. */
export function pressReport(text, { sendWaitMs = 250, echoWaitMs = 500 } = {}) {
  const rows = [];
  for (const l of text.split('\n')) {
    try { const r = JSON.parse(l); r.at = Date.parse(r.t.replace(' ', 'T')); rows.push(r); } catch { /* skip */ }
  }
  const out = ['time         movement            button       sent   reached dongle   round trip'];
  let lost = 0, presses = 0;
  // Look-around and re-centre steer the head and send no button: the head events count them.
  for (const g of rows.filter((r) => r.ev === 'gesture' && r.on && r.button && !r.button.startsWith('HEAD_'))) {
    presses++;
    const sent = rows.find((r) => r.ev === 'report' && r.at >= g.at && r.at - g.at <= sendWaitMs && (r.buttons || []).includes(g.button));
    const echo = sent && rows.find((r) => r.ev === 'echo' && r.seq === sent.seq && r.at >= sent.at && r.at - sent.at <= echoWaitMs);
    if (!sent || !echo) lost++;
    out.push([g.t.slice(11), g.name.padEnd(19), g.button.padEnd(12),
      (sent ? `${sent.at - g.at} ms` : 'NO').padEnd(6), (echo ? 'yes' : sent ? (sent.sent === false ? 'no dongle' : 'NO (no answer)') : '-').padEnd(16),
      echo ? `${echo.rtt} ms` : ''].join(' '));
  }
  const looks = rows.filter((r) => r.ev === 'head').length;
  const lostFace = rows.filter((r) => r.ev === 'lost').length;
  const secs = rows.filter((r) => r.ev === 'face');
  const fps = secs.length ? secs.reduce((a, r) => a + r.fps, 0) / secs.length : 0;
  const msf = secs.length ? secs.reduce((a, r) => a + r.ms, 0) / secs.length : 0;
  out.push('', `${presses} face presses, ${lost} didn't reach the dongle. ${looks} head events, face lost ${lostFace} times.`,
    secs.length ? `Camera: ${fps.toFixed(0)} frames a second on average, ${msf.toFixed(1)} ms per frame for the face model.` : 'No camera seconds logged.');
  return out.join('\n') + '\n';
}
