// The microphone and the speech recogniser (Vosk, on the phone). Answers every 50 ms. Same settings as the Android app's Ear.
import { grammar, markTalk } from './core.js';

let model;            // stays loaded: starting it takes a moment
const load = () => (model ??= (async () => {
  if (!window.Vosk) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vosk.js'; s.onload = ok; s.onerror = () => no(new Error('the voice program did not load')); document.head.append(s); });
  return Vosk.createModel('/voice.tar.gz');
})().catch((e) => { model = null; throw e; }));

export class Ear {
  /** on: { partial(text), done(text), level(0..1), status(text) } */
  constructor(on) { this.on = on; this.list = []; this.run = 0; }

  words(list) { this.list = [...new Set(list)]; this.forget(); }
  /** Starts a new sentence: nothing said before this counts. */
  forget() { if (this.vosk && this.node) this.listen(); }

  listen() {
    const known = new Set(this.list), old = this.rec;
    const rec = this.rec = new this.vosk.KaldiRecognizer(16000, grammar(this.list));
    rec.on('partialresult', (m) => { if (rec === this.rec) this.on.partial(markTalk(m.result.partial, known)); });
    rec.on('result', (m) => { if (rec === this.rec) this.on.done(markTalk(m.result.text, known)); });
    old?.remove();
  }

  async start() {
    clearTimeout(this.ending);
    if (this.wanted) return;
    this.wanted = true;
    if (this.node) return;                  // it was about to stop
    const mine = ++this.run;
    let stream, ctx;
    const end = () => { stream?.getTracks().forEach((t) => t.stop()); ctx?.close(); };
    try {
      this.on.status('starting');
      // No echo canceller: with it, Chrome on Android treats the app as a phone call, and the game's sound then follows the call
      // volume instead of the phone's media volume (Chromium's audio_manager_android.cc, MakeAudioInputStream).
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      const vosk = await load();
      ctx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' });
      await ctx.audioWorklet.addModule('/play/mic.js');
      if (mine !== this.run) return end();
      const mic = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
      Object.assign(this, { vosk, node, end });
      this.listen();
      node.port.onmessage = ({ data }) => {
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
        this.on.level(Math.min(1, Math.sqrt(sum / (data.length / 4)) / 6000));
        this.rec.acceptWaveformFloat(data, 16000);
      };
      mic.connect(node);
      stream.getTracks()[0].onended = () => { if (mine === this.run) { this.stop(true); this.on.status('error: the microphone stopped'); } };
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      this.on.status('listening');
    } catch (e) {
      end();
      if (mine === this.run) { this.wanted = false; this.on.status(`error: ${e.name === 'NotAllowedError' ? 'the microphone isn’t allowed' : e.message}`); }
    }
  }

  /** Between two pages it stays open a moment, since opening the microphone again takes time. */
  stop(now = false) {
    this.wanted = false;
    clearTimeout(this.ending);
    const end = () => {
      this.run++;
      if (this.node) this.node.port.onmessage = null;
      this.rec?.remove();
      this.end?.();
      this.rec = this.node = this.end = null;
    };
    if (now || !this.node) end(); else this.ending = setTimeout(end, 1500);
  }
}
