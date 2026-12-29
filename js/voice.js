// Words -> controller actions (port of voice_helper/commands.py), plus Switch defaults.

export class CommandParser {
  constructor(cfg) {
    this.cfg = cfg;
    this.holdPending = false;
  }

  lookup(word) {
    const { buttons, aliases } = this.cfg;
    if (buttons[word]) return buttons[word];
    const target = aliases?.[word];
    return target ? buttons[target] ?? null : null;
  }

  feed(raw) {
    const word = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!word) return [];
    const { hold } = this.cfg;
    if (this.cfg.pauseWords?.includes(word)) return [{ type: 'pause' }];
    if (this.cfg.resumeWords?.includes(word)) return [{ type: 'resume' }];
    if (hold.stopWords.includes(word)) {
      this.holdPending = false;
      return [{ type: 'releaseAll' }];
    }
    if (hold.word && word === hold.word) {
      this.holdPending = true;
      return [];
    }
    const button = this.lookup(word);
    if (!button) return [];
    if (this.holdPending) {
      this.holdPending = false;
      return [{ type: 'hold', button }];
    }
    return [{ type: 'tap', button }];
  }

  endOfUtterance() { this.holdPending = false; }
}

/** Acts on words as soon as they show up in interim results, without acting twice. */
export class UtteranceTracker {
  constructor(parser) {
    this.parser = parser;
    this.done = 0;
  }

  newWords(words) {
    const actions = [];
    for (const w of words.slice(this.done)) actions.push(...this.parser.feed(w));
    this.done = Math.max(this.done, words.length);
    return actions;
  }

  partial(text) { return this.newWords(split(text)); }

  final(text) {
    const actions = this.newWords(split(text));
    this.done = 0;
    this.parser.endOfUtterance();
    return actions;
  }
}

export function split(text) {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Continuous speech via the browser (Chrome on Android). Restarts itself when Android stops it. */
export class Listener {
  constructor(lang, onPartial, onFinal, onStatus) {
    const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    this.supported = !!SR;
    if (!SR) return;
    this.rec = new SR();
    this.rec.lang = lang;
    this.rec.continuous = true;
    this.rec.interimResults = true;
    this.rec.maxAlternatives = 1;
    this.want = false;
    this.rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (e.results[i].isFinal) onFinal(text); else onPartial(text);
      }
    };
    this.rec.onerror = (e) => onStatus(`voice: ${e.error}`);
    this.rec.onend = () => { if (this.want) setTimeout(() => this.safeStart(), 50); else onStatus('voice off'); };
    this.rec.onstart = () => onStatus('listening');
  }

  safeStart() { try { this.rec.start(); } catch { /* already running */ } }
  start() { if (!this.supported) return; this.want = true; this.safeStart(); }
  stop() { if (!this.supported) return; this.want = false; this.rec.stop(); }
}
