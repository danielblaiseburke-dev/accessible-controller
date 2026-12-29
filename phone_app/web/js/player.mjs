// Plays a GBA game in the page: mGBA core, picture, sound, saves, voice. The Flutter app calls
// window.avc (see lib/avc_js.dart). The assist gets each frame from avc.frame() and, if a game ever
// needs it, the console's memory from avc.read().

import { Emulator, W, H } from './emulator.mjs';
import { GBA_VOICE, GbaVoiceControl } from './gba_voice.mjs';
import { CommandParser, UtteranceTracker, Listener } from '../face/js/voice.js';
import * as voicecal from './voicecal.mjs';

const FPS = 16777216 / 280896;          // the console's own frame rate, 59.73
const SAVE_EVERY_MS = 4000;

// ---------- saves: the browser's own storage (IndexedDB), one entry per game ----------
function db() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('avc-saves', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('saves');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function getSave(id) {
  const d = await db();
  return new Promise((ok) => { const q = d.transaction('saves').objectStore('saves').get(id); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); });
}
async function putSave(id, bytes) {
  const d = await db();
  return new Promise((ok) => { const t = d.transaction('saves', 'readwrite'); t.objectStore('saves').put(bytes, id); t.oncomplete = () => ok(true); t.onerror = () => ok(false); });
}
const sameBytes = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);

class Player {
  constructor() {
    this.emu = null;
    this.running = false;
    this.voice = null;
    this.status = 'idle';
  }

  async start(canvas, bytes, gameId) {
    this.stop();
    if (!this.emu) this.emu = await Emulator.create();
    if (!this.emu.load(bytes)) { this.status = 'not a GBA game'; return false; }
    const saved = await getSave(gameId);
    if (saved && saved.length) this.emu.restore(saved);
    this.gameId = gameId;
    this.lastSave = this.emu.save();
    this.canvas = canvas;
    canvas.width = W; canvas.height = H;
    this.ctx2d = canvas.getContext('2d');
    this.image = new ImageData(W, H);
    this.startAudio();
    this.running = true;
    this.status = 'playing';
    this.t = performance.now();
    this.owed = 0;
    this.savedAt = this.t;
    requestAnimationFrame((now) => this.tick(now));
    return true;
  }

  tick(now) {
    if (!this.running) return;
    this.owed += Math.min(100, now - this.t) * FPS / 1000;
    this.t = now;
    let ran = 0;
    while (this.owed >= 1 && ran < 4) { this.emu.frame(); this.owed -= 1; ran++; }
    if (ran) {
      this.image.data.set(this.emu.pixels());
      this.ctx2d.putImageData(this.image, 0, 0);
      this.playAudio();
    }
    if (now - this.savedAt > SAVE_EVERY_MS) { this.savedAt = now; this.keepSave(); }
    requestAnimationFrame((n) => this.tick(n));
  }

  async keepSave() {
    const s = this.emu.save();
    if (s.length && !sameBytes(s, this.lastSave)) { this.lastSave = s; await putSave(this.gameId, s); }
  }

  startAudio() {
    try {
      this.audio = this.audio || new AudioContext();
      this.audio.resume();
      this.audioAt = this.audio.currentTime + 0.05;
    } catch { this.audio = null; }
  }

  playAudio() {
    const pcm = this.emu.audio();
    if (!this.audio || pcm.length < 2) return;
    const n = pcm.length / 2;
    const buf = this.audio.createBuffer(2, n, this.emu.sampleRate());
    const l = buf.getChannelData(0), r = buf.getChannelData(1);
    for (let i = 0; i < n; i++) { l[i] = pcm[2 * i] / 32768; r[i] = pcm[2 * i + 1] / 32768; }
    const src = this.audio.createBufferSource();
    src.buffer = buf;
    src.connect(this.audio.destination);
    const now = this.audio.currentTime;
    if (this.audioAt < now || this.audioAt > now + 0.2) this.audioAt = now + 0.03;   // fell behind or ran ahead
    src.start(this.audioAt);
    this.audioAt += buf.duration;
  }

  stop() {
    if (this.running) this.keepSave();
    this.running = false;
    this.voiceOff();
  }

  voiceOn(onStatus = () => {}) {
    if (!this.emu) return false;
    const control = new GbaVoiceControl(this.emu);
    const tracker = new UtteranceTracker(new CommandParser(GBA_VOICE));
    this.voice = new Listener(GBA_VOICE.lang, (t) => control.act(tracker.partial(t)), (t) => control.act(tracker.final(t)), onStatus);
    if (!this.voice.supported) return false;
    this.voice.start();
    return true;
  }

  voiceOff() { if (this.voice) this.voice.stop(); this.voice = null; }
}

const player = new Player();

globalThis.avc = {
  start: (canvas, bytes, id) => player.start(canvas, bytes, id),
  stop: () => player.stop(),
  press: (b) => player.emu && player.emu.press(b),
  release: (b) => player.emu && player.emu.release(b),
  status: () => player.status,
  voiceOn: () => player.voiceOn(),
  voiceOff: () => player.voiceOff(),
  // For the AI Assist: the game's own picture (240 x 160 RGBA) and, if ever needed, memory.
  frame: () => player.emu && player.emu.pixels(),
  read: (addr, size = 1) => (!player.emu ? -1 : size === 4 ? player.emu.read32(addr) : size === 2 ? player.emu.read16(addr) : player.emu.read8(addr)),
  // Voice calibration (journey step 2).
  cal: {
    words: () => ['a', 'b', 'up', 'down', 'left', 'right', 'start', 'go', 'stop'],
    micLevel: voicecal.micLevel,
    listenOnce: voicecal.listenOnce,
    judge: (word, heard) => voicecal.judge(word, heard, GBA_VOICE.aliases),
    summarise: (results) => voicecal.summarise(results),
  },
};
