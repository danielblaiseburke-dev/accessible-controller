// Spoken words -> Game Boy Advance buttons, with the same parser as the Switch phone app
// (webapp/js/voice.js): "a", "jump", "go up" ... "stop".

export const GBA_VOICE = {
  lang: 'en-US',
  tapMs: 120,
  buttons: {
    a: 'A', b: 'B', l: 'L', r: 'R', start: 'START', select: 'SELECT',
    up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT',
    talk: 'A', yes: 'A', next: 'A', cancel: 'B', run: 'B', menu: 'START', item: 'SELECT',
  },
  aliases: { hey: 'a', eh: 'a', ay: 'a', okay: 'a', be: 'b', bee: 'b', no: 'b', back: 'b', pause: 'menu', ok: 'a' },
  hold: { word: 'go', stopWords: ['stop', 'halt'] },
  pauseWords: ['freeze'],
  resumeWords: ['unfreeze'],
};

export const DIRECTIONS = new Set(['UP', 'DOWN', 'LEFT', 'RIGHT']);

/** Carries out the parser's actions on the emulator. "go up" keeps walking until "stop". */
export class GbaVoiceControl {
  constructor(emu, timers = globalThis) {
    this.emu = emu;
    this.timers = timers;
    this.walking = null;
    this.paused = false;
  }

  act(actions) {
    for (const a of actions) {
      if (a.type === 'pause') { this.paused = true; this.releaseAll(); continue; }
      if (a.type === 'resume') { this.paused = false; continue; }
      if (this.paused) continue;
      if (a.type === 'releaseAll') this.releaseAll();
      else if (a.type === 'hold') {
        if (this.walking) this.emu.release(this.walking);
        this.walking = a.button;
        this.emu.press(a.button);
      } else if (a.type === 'tap') {
        const b = a.button;
        if (DIRECTIONS.has(b) && this.walking) { this.emu.release(this.walking); this.walking = null; }
        this.emu.press(b);
        this.timers.setTimeout(() => { if (this.walking !== b) this.emu.release(b); }, GBA_VOICE.tapMs);
      }
    }
  }

  releaseAll() {
    if (this.walking) this.emu.release(this.walking);
    this.walking = null;
  }
}
