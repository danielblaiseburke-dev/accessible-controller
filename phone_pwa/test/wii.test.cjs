// Wii games in Everplay: Dolphin runs test/testwii.dol (our own little program, engine/wii-test), and Everplay's pad reaches the Wii Remote
// inside it, seen in the picture itself. node test/wii.test.cjs (after build.sh). PICTURES=<folder> keeps pictures; RENDERER=webgpu uses the
// graphics card's way, as a phone does (README.md has the BROWSER_ARGS for a computer without a card).
// SOUND=<wav: plus, one, then quiet> checks spoken words and nothing else.
const assert = require('assert'), fs = require('fs'), path = require('path'), { serve, browser, installed } = require('./serve.cjs');
const { PICTURES, SOUND, RENDERER = 'software' } = process.env, KEYS = ['A', 'B', '1', '2', '-', '+', 'Home', 'Up', 'Down', 'Left', 'Right', 'C', 'Z'];
(async () => {
  const s = await serve('dist-everplay'), b = await browser(SOUND), errors = [];
  const c = await b.newContext({ viewport: { width: 990, height: 412 }, hasTouch: true, isMobile: true, permissions: ['camera', 'microphone'] });
  await installed(c);
  const g = await c.newPage(), pic = (n) => PICTURES && g.screenshot({ path: `${PICTURES}/${n}.png` }); g.on('pageerror', (e) => errors.push(e.message));
  await g.addInitScript((voice) => { localStorage.setItem('everplay.setup', '"done"'); localStorage.setItem('everSeen', '1'); localStorage.setItem('everplay.player', JSON.stringify({ onboarded: true, useFace: false, useVoice: voice, gestures: {} })); }, !!SOUND);
  await g.goto(s.at); await g.waitForURL('**/everplay/index.html', { timeout: 60000 }); await g.waitForTimeout(1500);
  const log = () => g.evaluate(async () => { await new Promise((ok) => setTimeout(ok, 5200)); return (await import('/play/files.js')).get('log'); });

  // ---- adding games
  const add = (bytes, name) => g.evaluate(async ([b, n]) => { try { return await Native.wii.add(new File([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], n)); } catch (e) { return e.message; } }, [bytes.toString('base64'), name]);
  const disc = (at, magic, kind = '') => { const d = Buffer.alloc(0x9000); d.write(kind, 0, 'latin1'); d.write('SB4E01', at, 'latin1'); d.write('A GAME', at + 0x20, 'latin1'); d.writeUInt32BE(magic, at + (magic === 0xC2339F3D ? 0x1C : 0x18)); return d; };
  assert.match(await add(Buffer.alloc(5000), 'x.iso'), /isn’t a Wii game/);
  assert.match(await add(Buffer.concat([Buffer.from('PK'), Buffer.alloc(5000)]), 'x.zip'), /zipped/);
  assert.match(await add(disc(0, 0xC2339F3D), 'cube.iso'), /GameCube/);
  for (const [at, kind] of [[0, ''], [0x200, 'WBFS'], [0x58, 'RVZ\x01'], [0x8000, 'CISO']]) { assert.equal(await add(disc(at, 0x5D1C9EA3, kind), 'x'), 'wii-sb4e01', kind); assert.equal((await g.evaluate(() => Native.wii.games()))['wii-sb4e01'].title, 'A GAME'); await g.evaluate(() => Native.wii.remove('wii-sb4e01')); }
  const id = await add(fs.readFileSync(path.join(__dirname, 'testwii.dol')), 'testwii.dol');
  assert.deepEqual(Object.keys(await g.evaluate(() => Native.wii.games())), [id]);
  console.log('games are told apart, kept and removed');

  // ---- playing: what the picture shows
  const frame = 'document.querySelector(".ev-game iframe").contentWindow';
  const see = () => g.evaluate(`(() => { const c = ${frame}.document.querySelector('canvas'), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, px = (x, y) => { const i = ((y * h / 480 | 0) * w + (x * w / 640 | 0)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const lit = []; for (let i = 0; i < 13; i++) { const [r, gr] = px(32 + i * 46, 40); if (gr > r + 60) lit.push(i); }
    const mid = (is) => { let n = 0, X = 0, Y = 0; for (let y = 60; y < 480; y += 2) for (let x = 0; x < 640; x += 2) if (is(...px(x, y))) { n++; X += x; Y += y; } return n ? [Math.round(X / n), Math.round(Y / n)] : null; };
    return { lit, man: mid((r, gr, bl) => r > 180 && gr < 110 && bl < 110), point: mid((r, gr, bl) => r > 200 && gr > 200 && bl > 200) }; })()`);
  const until = async (what, ok, ms = 8000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await see(); if (ok(v)) return v; await g.waitForTimeout(40); } throw new Error(`${what}: ${JSON.stringify(v)}`); };
  const lights = (v) => v.lit.map((i) => KEYS[i]).join(' ');
  const play = async (held) => { await g.evaluate(([i, h, r]) => { window.left = Native.wii.play(i, h, { renderer: r }).then(() => { window.left = 'yes'; }); }, [id, held, RENDERER]); await g.waitForFunction(() => document.querySelector('.ev-game') && !document.querySelector('.ev-wait'), null, { timeout: 150000 }); };
  const leave = async () => { await g.click('.ev-line'); await g.click('[data-word=exit]'); if (await g.locator('text=Not saved yet').count()) await g.click('[data-word=exit]'); await g.waitForSelector('.ev-game', { state: 'detached', timeout: 8000 }); };
  const press = async (key, want) => { await g.keyboard.down(key); await until(`${key} should light ${want}`, (v) => lights(v) === want); await g.keyboard.up(key); await until(`${key} let go`, (v) => !v.lit.length); };
  let t = Date.now(); await play('nunchuk'); console.log('first picture after', ((Date.now() - t) / 1000).toFixed(1), 's');
  await until('the program draws and is pointed at', (v) => v.man && v.point && !v.lit.length, 40000); await pic('w1-start');
  if (SOUND) { for (const [w, k] of [['plus', '+'], ['one', '1']]) { await until(`the word “${w}”`, (v) => lights(v) === k, 25000); console.log(`the word “${w}” presses ${k} in the game`); } await b.close(); s.close(); return; }
  s.down = true;          // from here on without internet
  const before = await g.evaluate(`${frame}.Frame.pictures()`); t = Date.now(); await g.waitForTimeout(3000); console.log(((await g.evaluate(`${frame}.Frame.pictures()`) - before) * 1000 / (Date.now() - t)).toFixed(0), 'frames a second here');
  for (const [k, w] of [['x', 'A'], ['z', 'B'], ['a', 'C'], ['q', 'Z'], ['Enter', '+'], ['Backspace', '-']]) await press(k, w);
  console.log('every button arrives');
  const box = await g.locator('.ev-game iframe').boundingBox(), spot = async (x, y) => { await g.mouse.move(box.x + box.width * x, box.y + box.height * y); await g.mouse.down(); const v = await until('points', (w) => lights(w) === 'A' && w.point && Math.abs(w.point[0] / 640 - x) < .12 && Math.abs(w.point[1] / 480 - y) < .15); await g.mouse.up(); await until('A let go', (w) => !w.lit.length); return v.point; };
  console.log('points at', await spot(.35, .4), await spot(.65, .7)); await pic('w2-point');
  const was = (await see()).man; await g.keyboard.down('ArrowRight'); const there = await until('walks right', (v) => v.man[0] > was[0] + 60); await g.keyboard.up('ArrowRight'); await g.waitForTimeout(300); const kept = (await see()).man; console.log('walks from', was, 'to', kept); await pic('w3-walked');
  assert(there);

  // ---- menu, saving, leaving, coming back
  await g.click('.ev-line'); await g.waitForTimeout(700); const still = await g.evaluate(`${frame}.Frame.pictures()`); await g.waitForTimeout(700); assert(await g.evaluate(`${frame}.Frame.pictures()`) - still <= 1, 'the menu holds the game still'); await pic('w4-menu');
  t = Date.now(); await g.click('[data-word=save]'); await g.waitForFunction(() => /Saved|Couldn/.test(document.querySelector('.ev-line').textContent), null, { timeout: 20000, polling: 50 }); assert.equal(await g.textContent('.ev-line'), 'Saved'); console.log('saved in', ((Date.now() - t) / 1000).toFixed(1), 's,', await g.evaluate(async (i) => Math.round((await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wii')).getFileHandle(`${i}.place`)).getFile()).size / 1024), id), 'KB');
  await g.keyboard.down('ArrowLeft'); await until('goes on after saving', (v) => v.man[0] < kept[0] - 40); await g.keyboard.up('ArrowLeft');
  await leave(); assert.equal(await g.evaluate(() => window.left), 'yes');
  await play('nunchuk'); const back = await until('is back at the saved place', (v) => v.man, 20000); assert(Math.abs(back.man[0] - kept[0]) <= 8, `${back.man} is not ${kept}`); await press('x', 'A'); await leave();
  console.log('comes back at the saved place, offline');

  // ---- held sideways, a new start
  await g.evaluate((i) => import('/wii/keep.js').then((k) => k.save(i, 'place', new Uint8Array([1, 2, 3]))), id);
  await g.evaluate(([i, r]) => Native.wii.play(i, 'sideways', { renderer: r }), [id, RENDERER]); assert.match((await log()).split('\n').filter((x) => x.includes('error')).at(-1), /saved place couldn’t be opened/);
  await g.evaluate(async (i) => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('wii'); await d.removeEntry(`${i}.place`); }, id);
  await play('sideways'); await until('the program draws', (v) => v.man && !v.lit.length, 40000);
  for (const [k, w] of [['x', '2'], ['z', '1']]) await press(k, w);
  const ways = []; for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) { await g.keyboard.down(k); ways.push(`${k.slice(5)}: ${lights(await until(k, (v) => v.lit.length === 1))}`); await g.keyboard.up(k); await until(k, (v) => !v.lit.length); } console.log('sideways,', ways.join(', '));
  await leave();

  // ---- the head points, with a pretend camera part that says how the head is turned
  await g.evaluate(async () => {
    for (const k of await caches.keys()) { const c = await caches.open(k); if (await c.match('/play/eye.js')) await c.put('/play/eye.js', new Response('export class Eye { constructor(on) { this.on = on; this.video = document.createElement("i"); } show() {} start() { this.stop(); this.t = setInterval(() => this.on.frame({ yaw: window.head[0], pitch: window.head[1], roll: 0, values: {} }, 1), 33); } stop() { clearInterval(this.t); } }', { headers: { 'Content-Type': 'text/javascript' } })); }
  });
  await c.addInitScript(() => { window.head = [0, 0]; localStorage.setItem('everplay.player', JSON.stringify({ onboarded: true, useFace: true, useVoice: false, gestures: {}, head_neutral: [0, 0, 0] })); });
  await g.reload(); await g.waitForTimeout(1500); await play('nunchuk'); const rest = (await until('points to the middle', (v) => v.point, 40000)).point;
  const turn = async (yaw, pitch) => { await g.evaluate((h) => { window.head = h; }, [yaw, pitch]); await g.waitForTimeout(700); return (await see()).point; };
  const turned = [await turn(8, 0), await turn(-8, 0), await turn(0, 8), await turn(0, 0)]; console.log('the head points: middle', rest, 'yaw 8, -8, pitch 8, back', turned); await pic('w5-head');
  assert(turned[0][0] - rest[0] > 100 && rest[0] - turned[1][0] > 100 && Math.abs(turned[2][1] - rest[1]) > 80 && Math.hypot(turned[3][0] - rest[0], turned[3][1] - rest[1]) < 12);
  await leave();
  assert.deepEqual(errors, []);
  if (PICTURES) fs.writeFileSync(`${PICTURES}/log.txt`, await log());
  await b.close(); s.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
