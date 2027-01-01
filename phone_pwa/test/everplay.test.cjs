// Everplay as an installed app: opens, takes a game file, plays by touch and voice, saves, reopens offline. No game is used: a
// stand-in cartridge colours the screen by the pressed buttons. node test/everplay.test.cjs (after build.sh).
// SOUND=<wav: up, stop, left, stop, start, controller, exit, exit> tests the voice too, FACE=<mjpeg of a face> the camera. PICTURES=<folder> keeps pictures.
const assert = require('assert'), { serve, browser, installed, cartridge } = require('./serve.cjs');
const { SOUND, FACE, PICTURES } = process.env;
(async () => {
  const s = await serve('dist-everplay'), b = await browser(SOUND, FACE), errors = [];
  const c = await b.newContext({ viewport: { width: 412, height: 990 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ['camera', 'microphone'] });
  const tab = await c.newPage(); await tab.goto(`${s.at}/everplay/index.html`); await tab.waitForURL(`${s.at}/`); await tab.waitForSelector('h1');
  const wrong = (await (await c.newCDPSession(tab)).send('Page.getInstallabilityErrors')).installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  assert.deepEqual(wrong, [], 'can be installed'); await tab.close(); console.log('in a browser tab there is only Install');

  await installed(c);
  const g = await c.newPage(), pic = (n) => PICTURES && g.screenshot({ path: `${PICTURES}/${n}.png` }); g.on('pageerror', (e) => errors.push(e.message));
  const open = async () => { await g.goto(s.at); await g.waitForURL('**/everplay/index.html', { timeout: 60000 }); };
  await g.addInitScript(([face]) => {        // a player who has been through set-up, whose head is turned well to one side of its resting place
    localStorage.setItem('everplay.setup', '"done"'); localStorage.setItem('everSeen', '1');
    if (!localStorage.getItem('everplay.player')) localStorage.setItem('everplay.player', JSON.stringify({ onboarded: true, useFace: face, useVoice: true, head: { deadzoneDeg: 5, rangeDeg: 14 }, head_neutral: [-60, 0, 0], head_signs: { x: 1, y: 1, r: 1 }, gestures: {} }));
  }, [!!FACE]);
  await open(); await g.waitForTimeout(2500); await pic('1-home');
  const log = () => g.evaluate(async () => (await import('/play/files.js')).get('log'));
  const state = () => g.evaluate(() => JSON.parse(Native.state()));
  assert((await state()).camera && (await state()).mic);

  const choose = async (code, name) => { const [f] = await Promise.all([g.waitForEvent('filechooser'), g.click('[data-ph=add]')]); await f.setFiles({ name, mimeType: 'application/octet-stream', buffer: cartridge(code) }); };
  const toGame = async () => { await g.evaluate(() => [...document.querySelectorAll('#view-play *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Pokémon FireRed Version').click()); await g.waitForSelector('[data-native=firered]', { timeout: 15000 }); await pic('2-profile'); await g.click('[data-native=firered]'); await g.waitForSelector('[data-ph=add]', { timeout: 15000 }); };
  await toGame(); await pic('3-file');
  await choose('BZME', 'other.gba'); await g.waitForSelector('text=That’s a different game (BZME)');
  await choose('BPRE', 'firered.gba'); await g.waitForSelector('.ev-game', { timeout: 15000 }); await g.waitForTimeout(600);
  const colour = () => g.evaluate(() => [...document.querySelector('.ev-screen').getContext('2d').getImageData(9, 9, 1, 1).data].slice(0, 3).map((v) => v >> 3));
  if (!SOUND && !FACE) {
    assert.deepEqual(await colour(), [31, 31, 31], 'nothing pressed, nothing saved');
    const key = (b) => g.evaluate((b) => { const W = innerWidth, H = innerHeight, e = W * .075, y0 = e + (W - 2 * e) * 2 / 3 + W * .1, h = H - y0, u = Math.min(W / 7.2, h / 7.2), cy = y0 + h * .47, cx = Math.max(W / 4, u * 1.9); return b === 'up' ? [cx, cy - u] : b === 'menu' ? [W / 2, y0 + u * .5] : [W - cx + u * .9, cy - u * .1]; }, b);
    await g.mouse.move(...await key('up')); await g.mouse.down(); await g.waitForTimeout(200); assert.deepEqual(await colour(), [31, 29, 31], 'up, by touch'); await pic('4-playing'); await g.mouse.up();
    await g.mouse.move(...await key('a')); await g.mouse.down(); await g.waitForTimeout(200); await g.mouse.up(); await g.waitForTimeout(200); assert.deepEqual(await colour(), [31, 31, 0], 'the game wrote its save');
    await g.mouse.click(...await key('menu')); await g.waitForSelector('.ev-menu:not([hidden])'); await pic('5-menu');
    await g.click('[data-word=game]'); await g.waitForTimeout(3300); await g.goBack(); await g.waitForSelector('.ev-menu:not([hidden])'); await g.click('[data-word=exit]');
    await g.waitForSelector('text=Not saved yet'); await g.click('[data-word=exit]'); await g.waitForSelector('.ev-game', { state: 'detached' }); await g.waitForTimeout(500); await pic('6-after');
    s.down = true; await open(); await g.waitForTimeout(1500); await toGame(); await g.click('[data-ph=play]'); await g.waitForSelector('.ev-game'); await g.waitForTimeout(600);
    assert.deepEqual(await colour(), [31, 31, 0], "offline, the game's own save is still there");
    await g.setViewportSize({ width: 990, height: 412 }); await g.waitForTimeout(400); await pic('7-sideways');
    await g.click('.ev-line'); await g.click('[data-word="save and exit"]'); await g.waitForSelector('.ev-game', { state: 'detached' });
    assert((await g.evaluate(async () => (await (await import('/play/files.js')).get('place:firered')).length)) > 100000, 'the exact place is kept');
  } else {
    const t = Date.now(); let held = false;
    while (Date.now() - t < 60000 && await g.locator('.ev-game').count()) { held ||= await g.evaluate(() => document.querySelector('.ev-line')?.textContent === 'up'); await g.waitForTimeout(100); if (held === true) { await pic('8-voice'); held = 1; } }
    await g.waitForTimeout(6000); const l = await log(); console.log(l.split('\n').filter((x) => /word|menu|camera|voice|face|speed|pad|error/.test(x) && !/controls/.test(x)).map((x) => x.slice(11)).join('\n'));
  }
  assert.deepEqual(errors, []); console.log('missing', s.missing);
  await b.close(); s.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
