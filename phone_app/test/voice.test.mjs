import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommandParser, UtteranceTracker } from '../../webapp/js/voice.js';
import { GBA_VOICE, GbaVoiceControl } from '../web/js/gba_voice.mjs';
import { plan, judge, summarise } from '../web/js/voicecal.mjs';

class FakeEmu {
  constructor() { this.held = new Set(); this.log = []; }
  press(b) { this.held.add(b); this.log.push(`+${b}`); }
  release(b) { this.held.delete(b); this.log.push(`-${b}`); }
}
const timers = { q: [], setTimeout(f) { this.q.push(f); }, run() { this.q.splice(0).forEach((f) => f()); } };

function setup() {
  const emu = new FakeEmu();
  const ctl = new GbaVoiceControl(emu, timers);
  const tr = new UtteranceTracker(new CommandParser(GBA_VOICE));
  return { emu, say: (t) => ctl.act(tr.final(t)) };
}

test('words tap GBA buttons', () => {
  const { emu, say } = setup();
  say('a');
  assert.deepEqual([...emu.held], ['A']);
  timers.run();
  assert.equal(emu.held.size, 0);
  say('hey');                 // how recognition often spells "a"
  say('start');
  assert.deepEqual([...emu.held].sort(), ['A', 'START']);
  timers.run();
});

test('"go up" walks until "stop"', () => {
  const { emu, say } = setup();
  say('go up');
  timers.run();
  assert.deepEqual([...emu.held], ['UP']);
  say('a');
  timers.run();
  assert.deepEqual([...emu.held], ['UP'], 'talking while walking keeps walking');
  say('go left');
  assert.deepEqual([...emu.held], ['LEFT']);
  say('stop');
  assert.equal(emu.held.size, 0);
});

test('"freeze" ignores words until "unfreeze"', () => {
  const { emu, say } = setup();
  say('freeze');
  say('a');
  assert.equal(emu.held.size, 0);
  say('unfreeze');
  say('b');
  assert.deepEqual([...emu.held], ['B']);
  timers.run();
});

test('voice calibration flags words heard less than 2 times in 3', () => {
  assert.equal(plan(['a', 'b']).length, 6);
  assert.equal(judge('a', 'Hey', GBA_VOICE.aliases), true);
  assert.equal(judge('b', 'tea', GBA_VOICE.aliases), false);
  const r = summarise([
    { word: 'a', ok: true, ms: 900 }, { word: 'a', ok: true, ms: 700 }, { word: 'a', ok: false, ms: null },
    { word: 'b', ok: true, ms: 1200 }, { word: 'b', ok: false, ms: null }, { word: 'b', ok: false, ms: null },
  ]);
  assert.deepEqual(r.toReplace, ['b']);
  assert.equal(r.words[0].medianMs, 900);
  assert.equal(r.typicalMs, 1200);
});
