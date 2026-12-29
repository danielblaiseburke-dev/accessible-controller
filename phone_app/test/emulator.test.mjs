// Runs the real mGBA WebAssembly core on our own test program (test/test_rom), in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Emulator } from '../web/js/emulator.mjs';
import createCore from '../web/mgba/avc_core.mjs';

const rom = readFileSync(new URL('./test_rom/test_rom.bin', import.meta.url));
const px = (rgba, x, y) => Array.from(rgba.subarray((y * 240 + x) * 4, (y * 240 + x) * 4 + 3));

async function started() {
  const emu = await Emulator.create(createCore);
  assert.equal(emu.load(rom), true);
  for (let i = 0; i < 10; i++) emu.frame();
  return emu;
}

test('loads the game and runs frames', async () => {
  const emu = await started();
  const counted = emu.read32(0x02000000);
  assert.ok(counted >= 5 && counted <= 10, `frames counted by the game: ${counted}`);   // start-up and the first full redraw take a few
  emu.frame();
  assert.equal(emu.read32(0x02000000), counted + 1);
});

test('memory reads see what the game wrote', async () => {
  const emu = await started();
  assert.equal(emu.read32(0x02000004), 0xC0FFEE42);
  assert.equal(emu.read16(0x02000006), 0xC0FF);
  assert.equal(emu.read8(0x02000004), 0x42);
  assert.equal(emu.read16(0x02000008) & 0x3ff, 0x3ff, 'no buttons held');
});

test('the picture is the game\'s own 240 x 160 frame', async () => {
  const emu = await started();
  const rgba = emu.pixels();
  assert.equal(rgba.length, 240 * 160 * 4);
  const [r, g, b] = px(rgba, 120, 80);
  assert.ok(b > 200 && r < 40 && g < 40, `middle should be blue, got ${[r, g, b]}`);
  const [r0, g0, b0] = px(rgba, 0, 0);
  assert.ok(r0 > 200 && g0 < 40 && b0 < 40, `top-left should be red, got ${[r0, g0, b0]}`);
});

test('button presses reach the game', async () => {
  const emu = await started();
  emu.press('A');
  emu.frame(); emu.frame(); emu.frame();
  assert.equal(emu.read16(0x02000008) & 1, 0, 'game sees A held');
  const [r, g, b] = px(emu.pixels(), 120, 80);
  assert.ok(g > 200 && r < 40 && b < 40, `screen should turn green, got ${[r, g, b]}`);
  emu.release('A');
  emu.frame(); emu.frame(); emu.frame();
  assert.equal(emu.read16(0x02000008) & 1, 1);
  emu.setHeld(['LEFT', 'START']);
  emu.frame(); emu.frame();
  assert.equal(emu.read16(0x02000008) & 0x3ff, 0x3ff & ~((1 << 5) | (1 << 3)));
});

test('runs faster than the console', async () => {
  const emu = await started();
  const t = performance.now();
  for (let i = 0; i < 600; i++) { emu.frame(); emu.pixels(); }
  const ms = (performance.now() - t) / 600;
  console.log(`  ${ms.toFixed(2)} ms a frame here (the console needs 16.7 ms)`);
  assert.ok(ms < 16.7);
});

test('makes sound samples at the core\'s rate', async () => {
  const emu = await started();
  assert.ok(emu.sampleRate() > 0);
  emu.frame();
  assert.ok(emu.audio().length > 0);
});
