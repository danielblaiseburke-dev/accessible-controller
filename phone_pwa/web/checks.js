// What the phone test measures. Each check answers { value, good, note }.
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise(requestAnimationFrame);

/** Runs a GBA game for `ms`, one game frame per 1/60 s, and draws it. */
export async function gba(canvas, rom, ms, also = () => {}) {
  const { Emulator, W, H } = await import('/mgba/emulator.mjs');
  const emu = await Emulator.create();
  if (!emu.load(rom)) throw new Error('This file is not a GBA game.');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d', { alpha: false }), picture = new ImageData(W, H), work = [];
  let made = 0, owed = 1, slowest = 0, last = await frame();
  const start = last;
  for (let now = last; now - start < ms; now = await frame()) {
    owed = Math.min(3, owed + (now - last) * 59.7275 / 1000);       // a phone that falls behind drops frames, so the count shows it
    slowest = Math.max(slowest, now - last); last = now;
    const due = Math.floor(owed);
    for (let i = 0; i < due; i++) { const t = performance.now(); emu.frame(); work.push(performance.now() - t); made++; owed--; }
    if (due) { picture.data.set(emu.pixels()); c.putImageData(picture, 0, 0); }
    also(now);
  }
  const fps = made * 1000 / (performance.now() - start);
  return { value: `${Math.round(fps)} frames a second`, good: fps >= 57, note: `${median(work).toFixed(1)} ms of work per frame, longest pause ${Math.round(slowest)} ms`, fps, slowest };
}
/** AI Assist's two picture models, the same shape as the real ones but with made-up contents. */
export async function assist() {
  const out = [];
  for (const how of ['wasm', 'webgpu']) {
    if (how === 'webgpu' && !(await navigator.gpu?.requestAdapter().catch(() => null))) continue;
    try {
      const ort = await import('/ort/ort.webgpu.min.mjs');
      ort.env.logLevel = 'error';
      ort.env.wasm.wasmPaths = '/ort/';
      ort.env.wasm.numThreads = crossOriginIsolated ? Math.min(4, Math.max(1, navigator.hardwareConcurrency >> 1)) : 1;
      let sum = 0;
      for (const m of ['screen', 'people']) {
        const s = await ort.InferenceSession.create(`/models/${m}.onnx`, { executionProviders: [how] });
        const feeds = {}, times = [];
        for (const i of s.inputMetadata) {
          const d = i.shape.map((n) => (typeof n === 'number' && n > 0 ? n : 1)), n = d.reduce((a, b) => a * b, 1);
          feeds[i.name] = i.type === 'int64' ? new ort.Tensor('int64', new BigInt64Array(n).fill(160n), d) : new ort.Tensor('float32', new Float32Array(n).fill(.5), d);
        }
        for (let k = 0; k < 9; k++) {
          const t = performance.now(), r = await s.run(feeds);
          for (const o of Object.values(r)) await o.getData();
          if (k > 1) times.push(performance.now() - t);
          await wait(0);
        }
        sum += median(times);
        await s.release();
      }
      out.push({ how: how === 'wasm' ? 'processor' : 'graphics chip', ms: Math.round(sum) });
    } catch (e) { console.warn('assist', how, e); }
  }
  if (!out.length) throw new Error('The models did not run.');
  out.sort((a, b) => a.ms - b.ms);
  return { value: `${out[0].ms} ms a look`, good: out[0].ms <= 200, note: out.map((o) => `${o.how}: ${o.ms} ms`).join(', ') };
}

/** The microphone and Vosk, with the app's own voice files. */
export class Ear {
  static WORDS = ['up', 'down', 'left', 'right', 'start'];

  async open() {
    if (!window.Vosk) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vosk.js'; s.onload = ok; s.onerror = () => no(new Error('The voice program did not load.')); document.head.append(s); });
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    this.model = await Vosk.createModel('/voice.tar.gz');
    this.rec = new this.model.KaldiRecognizer(16000, JSON.stringify([...Ear.WORDS, '[unk]']));
    this.sent = []; this.work = []; this.heard = () => {};
    const back = (text) => { const t = this.sent.shift(); if (t) this.work.push(performance.now() - t); if (text) this.heard(text); };
    this.rec.on('partialresult', (m) => back(m.result.partial));
    this.rec.on('result', (m) => back(m.result.text));
    this.ctx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' });
    await this.ctx.resume();
    await this.ctx.audioWorklet.addModule('/mic.js');
    const mic = this.ctx.createMediaStreamSource(this.stream), node = new AudioWorkletNode(this.ctx, 'mic', { numberOfOutputs: 0 });
    this.noise = 200;
    node.port.onmessage = ({ data }) => {
      const loud = Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length), now = performance.now();
      if (loud > Math.max(250, this.noise * 3)) { this.quiet = 0; this.began ??= now - 50; } else {
        this.noise = this.noise * .95 + loud * .05;
        if (++this.quiet > 12) this.began = null;
      }
      this.sent.push(now);
      this.rec.acceptWaveformFloat(data, 16000);
    };
    mic.connect(node);
  }

  /** From the start of the word to the moment it is known, or null when it isn't heard in time. */
  word(w, ms = 6000) {
    return new Promise((ok) => {
      const end = setTimeout(() => { this.heard = () => {}; ok(null); }, ms);
      this.heard = (text) => {
        if (!text.split(' ').includes(w)) return;
        clearTimeout(end); this.heard = () => {};
        ok(this.began ? performance.now() - this.began : null);
      };
    });
  }

  close() { this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close(); this.rec?.remove(); this.model?.terminate(); }

  result(times) {
    const heard = times.filter((t) => t !== null), ms = Math.round(median(heard));
    const work = Math.round(median(this.work)), worst = Math.round(Math.max(0, ...this.work.slice(5)));
    return { value: heard.length ? `${ms} ms a word` : 'No word heard', good: heard.length >= times.length - 1 && ms <= 500 && work <= 25,
      note: `${heard.length} of ${times.length} words, ${work} ms of work per 50 ms, longest pause ${worst} ms` };
  }
}

/** The front camera and MediaPipe's face tracker, the one the app uses. */
export class Face {
  constructor(video) { this.video = video; this.work = []; this.times = []; this.seen = 0; }

  async open() {
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.eye = new Worker('/looker.js');
    this.how = await new Promise((ok, no) => {
      this.eye.onerror = (e) => no(new Error(e.message || 'The face program did not load.'));
      this.eye.onmessage = ({ data }) => (data.error ? no(new Error(data.error)) : ok(data.how));
      this.eye.postMessage({});
    });
    this.eye.onmessage = ({ data }) => {
      this.busy = false;
      if (data.error) { this.wrong = data.error; return; }
      if (this.skip) { this.skip = false; return; }       // belongs to the check before this one
      this.work.push(data.ms); this.times.push(performance.now());
      if (data.seen) this.seen++;
      if (performance.now() - this.asked < 60) this.look(this.asked);       // straight on, without waiting for the next game frame
    };
  }

  /** Sends the newest camera picture to the tracker, unless it is still busy with the last one. Never waits. */
  look(asked = performance.now()) {
    this.asked = asked;
    if (this.busy || this.video.currentTime === this.last) return;
    this.busy = true; this.last = this.video.currentTime;
    createImageBitmap(this.video).then((picture) => this.eye.postMessage({ picture, now: performance.now() }, [picture]), () => { this.busy = false; });
  }

  async run(ms) {
    const start = await frame();
    for (let now = start; now - start < ms; now = await frame()) this.look();
    return this.result();
  }

  result() {
    if (!this.times.length && this.wrong) throw new Error(this.wrong);
    const n = this.times.length, fps = n > 1 ? (n - 1) * 1000 / (this.times[n - 1] - this.times[0]) : 0;
    return { value: `${Math.round(fps)} looks a second`, good: fps >= 20 && this.seen > n / 2, fps,
      note: `${Math.round(median(this.work))} ms a look on the ${this.how}, face found in ${n ? Math.round(this.seen * 100 / n) : 0}%` };
  }

  again() { this.skip = this.busy; this.work = []; this.times = []; this.seen = 0; }
  close() { this.stream?.getTracks().forEach((t) => t.stop()); this.eye?.terminate(); }
}
