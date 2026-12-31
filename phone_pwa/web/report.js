// Crash reports and usage, sent to Daniel's own Google Cloud project (reports/main.py). What is sent: what went wrong and
// where, the app's version, the phone's model as Chrome gives it, and timings. Never sound, pictures, words said or game files.
// Kept on the phone until it is online.
const KEY = 'everplay-reports', DOING = 'everplay-doing', visit = Math.random().toString(36).slice(2, 10);
let app = '', sent = 0, busy = false;

const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const keep = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-40))); } catch { /* full: reports matter less than play */ } };

function add(kind, name, more) {
  if (++sent > 60) return;                  // an error that repeats every frame is told once in a while, not thousands of times
  keep([...kept(), { kind, name: String(name).slice(0, 80), at: new Date().toISOString(), version: app, visit, ...more }]);
  send();
}
export const event = (name, data = {}) => add('event', name, { data });
export const failure = (e, where) => add('error', where, { text: String(e?.stack || e?.message || e).slice(0, 4000), doing: localStorage.getItem(DOING) || '' });

/** What the app is busy with. Still there at the next start, without a goodbye: the phone closed the app in the middle. */
export const doing = (what) => { if (what) localStorage.setItem(DOING, what); else localStorage.removeItem(DOING); };

async function send() {
  if (busy || !navigator.onLine) return;
  busy = true;
  try {
    for (let list; (list = kept()).length;) {
      const batch = list.slice(0, 10);
      const r = await fetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch), keepalive: true });
      if (!r.ok) break;
      const done = new Set(batch.map((b) => JSON.stringify(b)));
      keep(kept().filter((b) => !done.has(JSON.stringify(b))));
    }
  } catch { /* offline: next time */ } finally { busy = false; }
}

export function start(version) {
  app = version;
  addEventListener('error', (e) => failure(e.error || e.message, 'uncaught'));
  addEventListener('unhandledrejection', (e) => failure(e.reason, 'uncaught'));
  addEventListener('online', send);
  addEventListener('pagehide', () => doing(''));
  const was = localStorage.getItem(DOING);
  if (was) { doing(''); add('error', 'closed by the phone', { text: `Everplay closed by itself during: ${was}`, doing: was }); }
  event('app opened');
}
