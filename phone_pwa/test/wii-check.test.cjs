// Everplay Test's Wii speed check, with our own small program (or GAME=<file>) as the game. node test/wii-check.test.cjs (after build.sh).
// PICTURES=<folder> keeps pictures; RENDERER=webgpu and its BROWSER_ARGS as in README.md, "Wii games".
const assert = require('assert'), path = require('path'), { serve, browser, installed } = require('./serve.cjs');
const { PICTURES, RENDERER = 'software', GAME = path.join(__dirname, 'testwii.dol') } = process.env;
(async () => {
  const s = await serve('dist'), b = await browser(), errors = [];
  const c = await b.newContext({ viewport: { width: 412, height: 990 }, hasTouch: true, isMobile: true });
  await installed(c);
  const g = await c.newPage(), pic = (n) => PICTURES && g.screenshot({ path: `${PICTURES}/${n}.png` }); g.on('pageerror', (e) => errors.push(e.message));
  await g.goto(`${s.at}/?app`); await g.click('#wii', { timeout: 60000 }); await g.waitForSelector('text=Choose a Wii game file'); await pic('c1-front');
  await g.goto(`${s.at}/wii.html?renderer=${RENDERER}`);
  await g.setInputFiles('#file', { name: 'x.iso', mimeType: '', buffer: Buffer.alloc(5000) }); await g.waitForSelector('text=isn’t a Wii game');
  await g.setInputFiles('#file', GAME);
  await g.waitForFunction(() => /speed/.test(document.getElementById('rate').textContent), null, { timeout: 90000 }); await pic('c2-play');
  console.log('reads', (await g.textContent('#rate')).replace('\n', ', '));

  const see = () => g.evaluate(() => { const c = document.getElementById('screen').contentDocument.querySelector('canvas'), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data; const lit = []; for (let i = 0; i < 13; i++) { const k = ((40 * h / 480 | 0) * w + ((32 + i * 46) * w / 640 | 0)) * 4; if (d[k + 1] > d[k] + 60) lit.push(i); } let n = 0, X = 0; for (let y = 60; y < 480; y += 2) for (let x = 0; x < 640; x += 2) { const k = ((y * h / 480 | 0) * w + (x * w / 640 | 0)) * 4; if (d[k] > 180 && d[k + 1] < 110 && d[k + 2] < 110) { n++; X += x; } } return { lit, man: X / n }; });
  const until = async (what, ok) => { const t = Date.now(); let v; while (Date.now() - t < 8000) { v = await see(); if (ok(v)) return v; await g.waitForTimeout(40); } throw new Error(`${what}: ${JSON.stringify(v)}`); };
  if (!process.env.GAME) {
    const hold = async (to, ok) => { const r = await g.locator(to).boundingBox(); await g.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await g.mouse.down(); await until(to, ok); await g.mouse.up(); await until(`${to} let go`, (v) => !v.lit.length); };
    await until('the Nunchuk is there', (v) => v.man); await g.waitForTimeout(3000);
    for (const [b_, i] of [['A', 0], ['B', 1], ['X', 2], ['Y', 3], ['BACK', 4], ['START', 5], ['LEFT_SHOULDER', 11], ['LEFT_TRIGGER', 12]]) await hold(`[data-b=${b_}]`, (v) => v.lit.join() === `${i}`);
    await hold('#touch', (v) => v.lit.join() === '0');
    const was = (await see()).man; await hold('[data-s="1,0"]', (v) => v.man > was + 30); console.log('the buttons, the picture and the stick reach the game');
  }
  await g.click('#menu'); await g.waitForSelector('#sheet[open]'); const said = await g.textContent('#results'); console.log(said); assert.match(said, /\d+% of a real Wii’s speed/); await pic('c3-result');
  const clock = () => g.evaluate(() => document.getElementById('screen').contentWindow.Frame.clock()); await g.waitForTimeout(500); const a = await clock(); await g.waitForTimeout(700); assert(await clock() - a < .05, 'the menu holds the game still');
  await g.click('#back'); await g.waitForTimeout(700); const m = await clock(); await g.waitForTimeout(2000); const speed = (await clock() - m) / 2; console.log('goes on at', speed.toFixed(2)); assert(speed > .3);
  await g.click('#menu'); await g.click('#leave'); await g.waitForSelector('text=Choose again', { timeout: 8000 }); await pic('c4-left');
  assert.deepEqual(errors, []); await b.close(); s.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
