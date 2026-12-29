// Voice calibration for the phone, before the first game: like the Surface app's Calibrate page.
// The player says each command word a few times. For every word we keep whether it was heard
// right and how long after the prompt it was heard; words heard less than 2 times in 3 are
// flagged so the player can pick another word. The tap timing is set from the player's own delays.

export const TRIES = 3;

export function plan(words, tries = TRIES) {
  const out = [];
  for (const w of words) for (let i = 0; i < tries; i++) out.push({ word: w, try: i + 1 });
  return out;
}

/** heard: what recognition returned (or '' for nothing); ms: from prompt to result. */
export function judge(word, heard, aliases = {}) {
  const said = (heard || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  return said.some((w) => w === word || aliases[w] === word);
}

export function summarise(results) {
  const byWord = new Map();
  for (const r of results) {
    if (!byWord.has(r.word)) byWord.set(r.word, []);
    byWord.get(r.word).push(r);
  }
  const words = [];
  const delays = [];
  for (const [word, rs] of byWord) {
    const ok = rs.filter((r) => r.ok);
    const ms = ok.map((r) => r.ms).sort((a, b) => a - b);
    const median = ms.length ? ms[Math.floor(ms.length / 2)] : null;
    if (median != null) delays.push(median);
    words.push({ word, heard: ok.length, of: rs.length, medianMs: median, replace: ok.length * 3 < rs.length * 2 });
  }
  delays.sort((a, b) => a - b);
  const typical = delays.length ? delays[Math.floor(delays.length / 2)] : null;
  return { words, typicalMs: typical, toReplace: words.filter((w) => w.replace).map((w) => w.word) };
}

/** A microphone level meter (0..1) for the "can you hear me" step. Browser only. */
export async function micLevel(onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext();
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  let on = true;
  const tick = () => {
    if (!on) return;
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    requestAnimationFrame(tick);
  };
  tick();
  return () => { on = false; stream.getTracks().forEach((t) => t.stop()); ctx.close(); };
}

/** Listens once for up to waitMs; resolves { heard, ms }. Browser only (Chrome's recognition). */
export function listenOnce(lang = 'en-US', waitMs = 4000) {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) return Promise.resolve({ heard: '', ms: null, unsupported: true });
  return new Promise((resolve) => {
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const t0 = performance.now();
    let done = false;
    const finish = (heard) => {
      if (done) return;
      done = true;
      try { rec.stop(); } catch { /* stopped */ }
      resolve({ heard, ms: Math.round(performance.now() - t0) });
    };
    rec.onresult = (e) => finish(e.results[e.results.length - 1][0].transcript);
    rec.onerror = () => finish('');
    rec.onend = () => finish('');
    setTimeout(() => finish(''), waitMs);
    rec.start();
  });
}
