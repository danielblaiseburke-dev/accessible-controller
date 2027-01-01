// The 3D screen's frame counter: time in the menu or away from the app is not a slow frame, a real freeze is.
// The 3D view is made to answer "drawn" (a real game is needed for the picture itself). node test/emerald-pause.test.cjs [emerald.js]
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, '../dist'), screen = process.argv[2] || path.join(DIST, 'emerald/emerald.js');
const source = fs.readFileSync(path.join(__dirname, 'emerald.test.cjs'), 'utf8'), cartridge = new Function(`${source.match(/function cartridge[\s\S]*?\n}/)[0]}; return cartridge`)();
const headers = Object.assign({}, ...require('../hosting.json').headers.map((h) => h.headers)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const js = fs.readFileSync(screen, 'utf8'), faked = js.replace(/(\n\s*|[;}])draw\(\)\s*\{(?=[^}]*?connect\()/, '$1draw(){return true;');
assert.notEqual(js, faked, 'found the 3D view');
const server = http.createServer((q, r) => { const p = q.url.split('?')[0], f = path.join(DIST, p); if (!fs.existsSync(f) || p === '/') { r.writeHead(404); return r.end(); } r.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(p === '/emerald/emerald.js' ? faked : fs.readFileSync(f)); });
(async () => {
  await new Promise((ok) => server.listen(0, ok));
  const b = await chromium.launch(), g = await b.newPage({ viewport: { width: 360, height: 840 } });
  // As on a phone: a hidden page is asked for no frames until it is shown again.
  await g.addInitScript(() => {
    let hidden = false, kept = []; const real = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => real((t) => (hidden ? kept.push(f) : f(t)));
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    window.away = (on) => { hidden = on; document.dispatchEvent(new Event('visibilitychange')); if (!on) { const k = kept; kept = []; k.forEach((f) => requestAnimationFrame(f)); } };
  });
  await g.goto(`http://localhost:${server.address().port}/emerald.html`); await g.waitForSelector('text=Choose your Pokémon Emerald file');
  await g.setInputFiles('#file', { name: 'emerald.gba', mimeType: 'application/octet-stream', buffer: cartridge('BPEE') }); await g.waitForSelector('#menu'); await g.waitForTimeout(5000);
  const read = async () => { await g.click('#menu'); const t = await g.textContent('#results'); await g.click('#back'); console.log(t); return { pause: +t.match(/longest pause (\d+)/)[1], freezes: +(t.match(/(\d+) freezes/) || [])[1], left: +(t.match(/left the app (\d+)/) || [])[1] }; };
  const first = await read(); await g.waitForTimeout(500);
  await g.evaluate(() => away(true)); await g.waitForTimeout(3000); await g.evaluate(() => away(false)); await g.waitForTimeout(500);
  const back = await read(); assert(back.pause < Math.max(1500, first.pause + 1), 'time away is not a pause'); assert.equal(back.left, 1);
  await g.click('#menu'); await g.waitForTimeout(3000); await g.click('#back'); await g.waitForTimeout(300);
  assert((await read()).pause < Math.max(1500, first.pause + 1), 'nor is the menu');
  await g.evaluate(() => { const t = performance.now(); while (performance.now() - t < 2500); }); await g.waitForTimeout(500);
  const froze = await read(); assert(froze.pause >= 2400, 'a real freeze still shows'); assert(froze.freezes > back.freezes);
  await b.close(); server.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
