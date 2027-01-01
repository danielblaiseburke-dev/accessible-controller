// The emulator for the phone app: mGBA's GBA core in WebAssembly (web/mgba/), behind one small
// interface. The Flutter app talks to this through dart:js_interop; the store apps later get the
// same calls from a native build of the same C file.

export const KEYS = { A: 0, B: 1, SELECT: 2, START: 3, RIGHT: 4, LEFT: 5, UP: 6, DOWN: 7, R: 8, L: 9 };
export const W = 240, H = 160;

export class Emulator {
  static async create(createCore) {
    if (!createCore) createCore = (await import('./avc_core.mjs')).default;
    return new Emulator(await createCore());
  }

  constructor(m) {
    this.m = m;
    this.held = 0;
    this.frames = 0;
    this._rgba = new Uint8ClampedArray(W * H * 4);
    this._audio = m._malloc(4096 * 4);
  }

  /** Start a game from the player's own file (ArrayBuffer or Uint8Array). */
  load(bytes) {
    const rom = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const ptr = this.m._malloc(rom.length);
    this.m.HEAPU8.set(rom, ptr);
    const ok = this.m._avc_load(ptr, rom.length) === 1;       // the core keeps its own copy
    this.m._free(ptr);
    this.frames = 0;
    return ok;
  }

  press(name) { this.held |= 1 << KEYS[name]; this.m._avc_keys(this.held); }
  release(name) { this.held &= ~(1 << KEYS[name]); this.m._avc_keys(this.held); }
  setHeld(names) { this.held = names.reduce((m, n) => m | (1 << KEYS[n]), 0); this.m._avc_keys(this.held); }

  frame() { this.m._avc_frame(); this.frames++; }

  /** The game's own picture, 240 x 160 RGBA: what the assist's vision models look at. */
  pixels() {
    const src = this.m.HEAPU8.subarray(this.m._avc_pixels(), this.m._avc_pixels() + W * H * 4);
    const out = this._rgba;
    out.set(src);
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return out;
  }

  read8(addr) { return this.m._avc_read8(addr) & 0xff; }
  read16(addr) { return this.m._avc_read16(addr) & 0xffff; }
  read32(addr) { return this.m._avc_read32(addr) >>> 0; }

  sampleRate() { return this.m._avc_sample_rate(); }

  /** The sound made since the last call: interleaved stereo Int16Array. */
  audio() {
    const n = this.m._avc_audio(this._audio, 4096);
    return this.m.HEAP16.slice(this._audio >> 1, (this._audio >> 1) + n * 2);
  }

  /** The game's battery save, to keep in the browser's storage. */
  save() {
    const n = this.m._avc_save_size();
    return n ? this.m.HEAPU8.slice(this.m._avc_save(), this.m._avc_save() + n) : new Uint8Array(0);
  }

  restore(bytes) {
    const ptr = this.m._malloc(bytes.length);
    this.m.HEAPU8.set(bytes, ptr);
    const ok = this.m._avc_restore(ptr, bytes.length) === 1;
    this.m._free(ptr);
    return ok;
  }

  /** The exact place in the game, as one file, and back to it. */
  place() { const n = this.m._avc_state_size(); if (!n) return new Uint8Array(0); const at = this.m._avc_state(); return this.m.HEAPU8.slice(at, at + n); }
  loadPlace(bytes) {
    const ptr = this.m._malloc(bytes.length);
    this.m.HEAPU8.set(bytes, ptr);
    const ok = this.m._avc_state_load(ptr, bytes.length) === 1;
    this.m._free(ptr);
    return ok;
  }
}
