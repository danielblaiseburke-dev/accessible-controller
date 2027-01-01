// Everplay's own screen around Emerald Lab's 3D view (github.com/NathanMabasa/emerald-lab, MIT). Your game file is used unchanged.
import type mGBA from '@thenick775/mgba-wasm';
import type { mGBAEmulator } from '@thenick775/mgba-wasm';
import { Black } from './black';
import { DepthView } from './depth';
import { loadLook, supportsHero } from './hero';
import { identify, readRom } from './rom';
import { claimTab, lastGame, shelve } from './shelf';

type Button = 'A' | 'B' | 'L' | 'R' | 'Start' | 'Select' | 'Up' | 'Down' | 'Left' | 'Right';
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const look = loadLook(); look.art = 'game';
const view = $<HTMLCanvasElement>('view'), game = $<HTMLCanvasElement>('screen'), camera = new DepthView(view, new Black(), look);
let gba: mGBAEmulator | null = null, running = false, begun = 0, saving = Promise.resolve();

const store = (m: mGBAEmulator) => { saving = saving.then(() => m.FSSync()).catch(() => say('The phone couldn’t keep your save. Free some space.')); return saving; };
function say(text: string): void { $('note').textContent = text; $('note').hidden = !text; }

async function boot(): Promise<mGBAEmulator> {
  if (gba) return gba;
  const { default: create } = (await import(/* @vite-ignore */ `${location.origin}/emerald/mgba.wrapper.js`)) as { default: typeof mGBA };
  const m = await create({
    canvas: game,
    instantiateWasm: (imports: WebAssembly.Imports, ready: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
      const memory = Object.values(imports).flatMap((g) => Object.values(g)).find((v) => v instanceof WebAssembly.Memory);
      WebAssembly.instantiateStreaming(fetch('/emerald/mgba.wasm'), imports).then((r) => { if (memory instanceof WebAssembly.Memory) camera.attach(memory); ready(r.instance, r.module); }).catch(stopped);
      return {};
    },
  } as Parameters<typeof mGBA>[0]);
  await m.FSInit();
  m.toggleInput(false);
  m.setCoreSettings({ autoSaveStateTimerIntervalSeconds: 10 });
  m.addCoreCallbacks({
    saveDataUpdatedCallback: () => { void store(m); },
    autoSaveStateCapturedCallback: () => {
      const a = m.getAutoSaveState(), name = a?.autoSaveStateName.split('/').pop();
      if (a && name) { m.FS.writeFile(`${m.filePaths().autosave}/${name}`, a.data); void store(m); }
    },
    coreCrashedCallback: () => stopped(new Error('The game stopped.')),
  });
  return gba = m;
}

function stopped(e: unknown): void { console.error(e); running = false; front('The game stopped', 'Your saves are kept.', 'Open it again', () => location.reload()); }

function front(title: string, text: string, button: string, go: () => void, second = false): void {
  $('front').hidden = false; $('play').hidden = true;
  $('title').textContent = title; $('text').textContent = text; $('go').textContent = button; $('go').onclick = go; $('other').hidden = !second;
}
const pick = () => $<HTMLInputElement>('file').click();
const choose = (title = 'Choose your Pokémon Emerald file', text = 'You only do this once. The file stays on this phone.') => front(title, text, 'Choose file', pick);

async function start(file: File): Promise<void> {
  const rom = await readRom(file), info = await identify(rom);
  if (info.code !== 'BPEE') throw new Error('That is a different game. This needs the US version of Pokémon Emerald.');
  if (!supportsHero(rom)) throw new Error('That Emerald file has been changed. The 3D view needs an unchanged US copy.');
  await run(rom, info.code, info.sha1);
  await shelve(file).catch(() => say('The phone couldn’t keep the game file, so you’ll choose it again next time.'));
  await navigator.storage?.persist?.();
}

async function run(rom: Uint8Array<ArrayBuffer>, code: string, sha1: string): Promise<void> {
  const m = await boot(), name = `${code}-${sha1.slice(0, 8)}.gba`;
  await new Promise<void>((done) => { m.uploadRom(new File([rom], name), done); });
  const { gamePath, autosave } = m.filePaths();
  m.setCoreSettings({ restoreAutoSaveStateOnLoad: m.FS.analyzePath(`${autosave}/${name.replace('.gba', '_auto.ss')}`).exists });
  if (!m.loadGame(`${gamePath}/${name}`)) throw new Error('The game couldn’t start.');
  running = true; begun = performance.now();
  camera.reset(); setTimeout(() => camera.reset(), 1500);
  $('front').hidden = true; $('play').hidden = false; say('');
}

// Buttons: several fingers at once, and a finger may slide from one direction to the next.
const held = new Map<number | string, Button[]>(), down = new Set<Button>();
function press(): void {
  const want = new Set([...held.values()].flat());
  for (const b of down) if (!want.has(b)) { down.delete(b); gba?.buttonUnpress(b); }
  for (const b of want) if (!down.has(b) && running) { down.add(b); gba?.buttonPress(b); }
  for (const el of document.querySelectorAll<HTMLElement>('[data-b]')) el.classList.toggle('on', down.has(el.dataset.b as Button));
}
function under(e: PointerEvent): void {
  const b = (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-b]') as HTMLElement | null)?.dataset.b as Button | undefined;
  if (b) held.set(e.pointerId, [b]); else if (e.type !== 'pointermove') held.delete(e.pointerId);
  press();
}
$('pad').addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.target instanceof Element && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); under(e); });
$('pad').addEventListener('pointermove', (e) => { if (held.has(e.pointerId)) under(e); });
for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, (e) => { held.delete(e.pointerId); press(); });
addEventListener('contextmenu', (e) => e.preventDefault());
const KEYS: Record<string, Button> = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', KeyX: 'A', KeyZ: 'B', KeyA: 'L', KeyS: 'R', Enter: 'Start', Backspace: 'Select' };
addEventListener('keydown', (e) => { const b = KEYS[e.code]; if (b && running && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); held.set(e.code, [b]); press(); } });
addEventListener('keyup', (e) => { if (held.delete(e.code)) press(); });
/** For voice and face: Everplay presses the same buttons. */
Object.assign(window, { everplay: { press: (b: Button, on: boolean) => { if (on) held.set(`v-${b}`, [b]); else held.delete(`v-${b}`); press(); } } });

// How well the 3D view runs here. Only time spent playing in it is counted: not the menu, and not time away from the app.
const marks = { work: [] as number[], gaps: [] as number[], away: 0 }, FREEZE = 250;
let last = 0, count = 0, since = 0;
function paint(now: number): void {
  requestAnimationFrame(paint);
  if (!running || document.hidden) { last = 0; return; }
  const t = performance.now(), drawn = camera.draw(), took = performance.now() - t;
  view.hidden = !drawn;
  game.style.visibility = camera.searching && now - begun < 8000 ? 'hidden' : '';
  if (drawn && last && !$<HTMLDialogElement>('sheet').open) { marks.work.push(took); marks.gaps.push(now - last); if (marks.work.length > 7200) { marks.work.shift(); marks.gaps.shift(); } }
  last = drawn ? now : 0; count++;
  if (now - since >= 1000) { $('rate').textContent = drawn ? `3D ${Math.round(count * 1000 / (now - since))}` : 'Original'; count = 0; since = now; }
}
requestAnimationFrame(paint);

function result(): string {
  const n = marks.work.length;
  if (n < 120) return 'Walk around in the game for a few seconds first.';
  const sorted = (a: number[]) => [...a].sort((x, y) => x - y), w = sorted(marks.work), g = sorted(marks.gaps), at = (a: number[], p: number) => a[Math.min(n - 1, Math.floor(n * p))] ?? 0;
  const fps = 1000 * n / marks.gaps.reduce((a, b) => a + b, 0);
  return `Emerald 3D: ${Math.round(fps)} frames a second, ${at(w, .5).toFixed(1)} ms to draw one, slowest 1 in 100: ${Math.round(at(w, .99))} ms, longest pause ${Math.round(g[n - 1] ?? 0)} ms, ${g.filter((x) => x > FREEZE).length} freezes, left the app ${marks.away} times (${n} frames)\n${navigator.hardwareConcurrency} cores, ${screen.width}x${screen.height}, ${navigator.userAgent}`;
}

$('menu').onclick = () => { held.clear(); press(); gba?.pauseGame(); $('results').textContent = result().split('\n')[0] ?? ''; $<HTMLDialogElement>('sheet').showModal(); };
$('sheet').addEventListener('close', () => { if (running) gba?.resumeGame(); last = 0; });
$('back').onclick = () => $<HTMLDialogElement>('sheet').close();
$('look').onclick = () => { camera.on = !camera.on; $('look').textContent = camera.on ? 'Show the original picture' : 'Show it in 3D'; $<HTMLDialogElement>('sheet').close(); };
$('share').onclick = async () => { try { if (navigator.share) await navigator.share({ text: result() }); else { await navigator.clipboard.writeText(result()); $('share').textContent = 'Copied'; } } catch { /* closed without sharing */ } };
$('leave').onclick = $('home').onclick = async () => { if (gba) { await store(gba); } location.href = '/'; };
// No frames are asked for while the app is hidden, so the gap has to be closed here: otherwise the time away counts as one long frame.
document.addEventListener('visibilitychange', () => { last = 0; if (!gba || !running) return; if (document.hidden) { marks.away++; held.clear(); press(); gba.pauseGame(); void store(gba); } else if (!$<HTMLDialogElement>('sheet').open) gba.resumeGame(); });

const open = (file: File) => { front('Opening Emerald', '', 'Opening…', () => {}); start(file).catch((e: unknown) => { console.error(e); choose('That file didn’t work', e instanceof Error ? e.message : 'Try another copy.'); }); };
$('other').onclick = pick;
$<HTMLInputElement>('file').onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) open(f); };
void (async () => {
  if (!await claimTab()) { front('Emerald is already open', 'Close the other one first.', 'Try again', () => location.reload()); return; }
  const kept = await lastGame().catch(() => null);
  // Sound needs a tap first, so there is always one button to press.
  if (kept) front('Pokémon Emerald', 'Carry on from where you left off.', 'Play', () => open(kept), true); else choose();
})();
