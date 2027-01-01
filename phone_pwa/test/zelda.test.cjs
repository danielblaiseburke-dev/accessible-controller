// Ocarina of Time in Everplay: adds the engine pack and refuses wrong files, then runs the engine under Everplay's pad and menu.
// PACK=<engine pack> FILES=<folder with notgame.z64, damaged.z64 and fake.o2r, a game without a scene> node test/zelda.test.cjs (after build.sh). There is no
// game in those files, so the engine gets no further than its own "no game found" window: picture, sound and play need the real one.
// SOUND=<wav: up, stop, sword, one, controller, exit, exit> says it instead. PICTURES=<folder> keeps pictures.
const assert = require('assert'), fs = require('fs'), { serve, browser, installed } = require('./serve.cjs');
const { PACK, FILES, SOUND, PICTURES } = process.env;
(async () => {
  const s = await serve('dist-everplay'), b = await browser(SOUND), errors = [];
  const c = await b.newContext({ viewport: { width: 412, height: 990 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ['camera', 'microphone'] });
  await installed(c);
  const g = await c.newPage(), pic = (n) => PICTURES && g.screenshot({ path: `${PICTURES}/${n}.png` }); g.on('pageerror', (e) => errors.push(e.message));
  await g.addInitScript(() => { localStorage.setItem('everplay.setup', '"done"'); localStorage.setItem('everSeen', '1'); if (!localStorage.getItem('everplay.player')) localStorage.setItem('everplay.player', JSON.stringify({ onboarded: true, useFace: false, useVoice: true, gestures: {} })); });
  await g.goto(s.at); await g.waitForURL('**/everplay/index.html', { timeout: 60000 }); await g.waitForTimeout(2500);
  const state = () => g.evaluate(() => JSON.parse(Native.state())), log = () => g.evaluate(async () => (await import('/play/files.js')).get('log'));
  const files = () => g.evaluate(async () => [...(await (await import('/zelda/keep.js')).all())].map(([n, d]) => [n, d.length]));
  const choose = async (path) => { const [f] = await Promise.all([g.waitForEvent('filechooser'), g.click('[data-ph=add]')]); await f.setFiles(path); };
  const says = (t, ms = 30000) => g.waitForSelector(`text=${t}`, { timeout: ms });
  const sheet = async () => { await g.evaluate(() => [...document.querySelectorAll('#myGames .mg-main')].find((e) => /Ocarina of Time.*Nintendo 64/s.test(e.textContent)).click()); await g.waitForSelector('[data-native=oot]', { timeout: 15000 }); await pic('z1-profile'); await g.click('[data-native=oot]'); await g.waitForSelector('[data-ph=add]', { timeout: 15000 }); };

  await sheet(); await says('Step 1 of 2'); await pic('z2-engine');
  await choose(`${FILES}/notgame.z64`); await says('First add the engine file');
  fs.writeFileSync('/tmp/half.zip', fs.readFileSync(PACK).subarray(0, 9e6)); await choose('/tmp/half.zip'); await says('didn’t arrive whole');
  await choose(PACK); await says('Step 2 of 2'); await pic('z3-game');
  assert.equal((await state()).have.oot, false);
  await choose(`${FILES}/notgame.z64`); await says('That isn’t a Nintendo 64 game file');
  await choose(`${FILES}/damaged.z64`); await says('has been changed or is damaged', 60000);
  console.log('the engine is in, wrong files are refused');

  // Past the preparing, as if a game were in: the engine opens its window about the missing game, which is a living picture.
  await g.evaluate(() => localStorage.setItem('everplay.have', '{"oot":true}')); s.down = true;
  await g.reload(); await g.waitForTimeout(2500); await sheet(); await says('Your Ocarina of Time file is in'); await g.click('[data-ph=play]');
  const pictures = () => g.evaluate(() => document.querySelector('.ev-game iframe').contentWindow.Frame.pictures());
  await g.waitForFunction(() => document.querySelector('.ev-game iframe')?.contentWindow.Frame?.pictures() > 20, null, { timeout: 40000 }); await pic('z4-upright');
  console.log('the engine runs, offline');
  const before = await pictures(), t0 = Date.now(); await g.waitForTimeout(3000); console.log(((await pictures() - before) * 1000 / (Date.now() - t0)).toFixed(1), 'pictures a second here');
  if (!SOUND) {
    const seen = () => g.evaluate(() => { const p = document.querySelector('.ev-game iframe').contentWindow.navigator.getGamepads()[0]; return [p.buttons.map((b, i) => (b.pressed ? i : -1)).filter((i) => i >= 0), p.axes]; });
    await g.setViewportSize({ width: 990, height: 412 }); await g.waitForTimeout(800); await pic('z5-sideways');
    const u = 412 / 7, edge = u * .9, right = 990 - edge;
    await g.mouse.move(right - u * .75, 412 - u * 1.2); await g.mouse.down(); assert.deepEqual(await seen(), [[0], [0, 0, 0, 0]], 'A, by touch'); await g.mouse.up();
    await g.mouse.move(150, 250); await g.mouse.down(); await g.mouse.move(150, 150); assert.deepEqual(await seen(), [[], [0, -1, 0, 0]], 'the stick, forward'); await pic('z6-walking'); await g.mouse.up();
    await g.keyboard.down('q'); assert.deepEqual((await seen())[0], [6], 'Z'); await g.keyboard.up('q'); assert.deepEqual(await seen(), [[], [0, 0, 0, 0]]);
    await g.click('.ev-line'); await g.waitForTimeout(300); const a = await pictures(); await g.waitForTimeout(700); assert(await pictures() - a <= 1, 'the menu holds the game still'); await pic('z7-menu');
    await g.click('[data-word=save]'); await says('can’t be saved at this spot'); for (let i = 0; i < 50 && await pictures() <= a + 2; i++) await g.waitForTimeout(100); assert(await pictures() > a + 2, 'and it goes on');
    await g.waitForTimeout(3000); await g.click('.ev-line'); await g.click('[data-word=exit]'); await says('Not saved yet'); await g.click('[data-word=exit]');
  } else for (const t = Date.now(); Date.now() - t < 60000 && await g.locator('.ev-game').count();) await g.waitForTimeout(200);
  await g.waitForSelector('.ev-game', { state: 'detached', timeout: 5000 }); await g.waitForTimeout(5500);
  console.log('kept on the phone:', await files()); console.log((await log()).split('\n').filter((x) => /word|menu|speed|pad|error|engine/.test(x) && !/controls/.test(x)).slice(-40).map((x) => x.slice(11, 240)).join('\n'));
  // A game that stops by itself says so, and Everplay goes on.
  await g.evaluate(async (b) => (await import('/zelda/keep.js')).put('oot.o2r', Uint8Array.from(b)), [...fs.readFileSync(`${FILES}/fake.o2r`)]);
  if (!await g.locator('[data-ph=play]').count()) { await g.click('[data-native=oot]'); await says('Your Ocarina of Time file is in'); }
  await g.click('[data-ph=play]'); await says('stopped by itself', 40000); await pic('z8-stopped');
  assert.deepEqual(errors, []);
  await b.close(); s.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
