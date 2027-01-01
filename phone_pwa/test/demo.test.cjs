// The first demo leaves the whole hexagon in view, and a game turns the phone sideways and back. node test/demo.test.cjs (after build.sh)
const assert = require('assert'), { serve, browser, installed, cartridge } = require('./serve.cjs'), { PICTURES } = process.env;
(async () => {
  const s = await serve('dist-everplay'), b = await browser();
  for (const [width, height] of [[360, 840], [412, 990]]) for (const allowed of width === 360 ? [true, false] : [true]) {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, permissions: ['camera', 'microphone'] }); await installed(c);
    const g = await c.newPage();
    await g.addInitScript((allowed) => {
      localStorage.setItem('everplay.setup', '"done"'); localStorage.setItem('everSeen', '1'); localStorage.setItem('everplay.player', JSON.stringify({ onboarded: true, useFace: false, useVoice: false }));
      window.turned = [];       // as a phone does: some let the app turn itself, some only in Chrome's own full screen
      ScreenOrientation.prototype.lock = async (w) => { if (!allowed && !document.fullscreenElement) { turned.push('refused'); throw new DOMException('full screen only', 'SecurityError'); } turned.push(w); };
      ScreenOrientation.prototype.unlock = () => turned.push('free');
    }, allowed);
    await g.goto(s.at); await g.waitForURL('**/everplay/index.html'); await g.waitForTimeout(2500);
    if (allowed) {
      await g.evaluate(() => { scrollTo(0, 400); Guide.demo('play', 'tour'); });
      const seen = new Set(); let step = '';
      for (let i = 0; i < 80 && !step.startsWith('Profiles'); i++) {
        await g.waitForTimeout(250); const now = await g.evaluate(() => [document.querySelector('#tourBubble b')?.textContent || '', scrollY, !!document.querySelector('#view-play.active')]); step = now[0];
        if (PICTURES && !seen.has(step)) { await g.waitForTimeout(900); await g.screenshot({ path: `${PICTURES}/demo-${width}-${seen.size}.png` }); }
        if (seen.has(step) && i > 5 && now[2]) assert(now[1] < 5, `${step}: the page moved ${now[1]} px over the hexagon`); seen.add(step);
      }
      assert(step.startsWith('Profiles'), 'the demo goes on'); console.log(width, [...seen].join(', ')); await g.evaluate(() => Guide.stop());
    }
    if (width === 360) {
      await g.evaluate(async (rom) => (await import('/play/files.js')).put({ 'rom:firered': new Uint8Array(rom) }), [...cartridge('BPRE')]);
      await g.evaluate(() => localStorage.setItem('everplay.have', JSON.stringify({ firered: true })));
      await g.evaluate(() => { const x = document.createElement('button'); x.id = 'go'; x.style.cssText = 'position:fixed;inset:0;z-index:9999'; x.onclick = () => { x.remove(); Native.play('firered'); }; document.body.append(x); });
      await g.click('#go'); await g.waitForSelector('.ev-game'); await g.waitForTimeout(600);
      assert.deepEqual(await g.evaluate(() => [turned.at(-1), !!document.fullscreenElement]), ['landscape', !allowed]);
      await g.evaluate(() => EverplayBack()); await g.click('[data-word="save and exit"]'); await g.waitForSelector('.ev-game', { state: 'detached' }); await g.waitForTimeout(300);
      assert.deepEqual(await g.evaluate(() => [turned.at(-1), !!document.fullscreenElement]), ['free', false]); console.log('sideways', allowed ? 'by itself' : 'in Chrome’s full screen', 'and back');
    }
    await c.close();
  }
  await b.close(); s.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
