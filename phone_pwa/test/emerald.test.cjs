// The 3D Emerald screen with a stand-in cartridge that holds no game (it only colours the screen by the pressed buttons).
// So this checks the file picker, saving the place, buttons and offline use, not the 3D view. node test/emerald.test.cjs (after build.sh)
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, '../dist'), PICS = process.env.PICTURES;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const headers = Object.assign({}, ...require('../hosting.json').headers.map((h) => h.headers));
let down = false;
const server = http.createServer((q, r) => { const p = q.url.split('?')[0], f = path.join(DIST, p === '/' ? 'index.html' : p); if (down) return q.socket.destroy(); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
function cartridge(code, whole = true) {
  const rom = Buffer.alloc(0x1000000); rom.writeUInt32LE(0xea00002e, 0); rom.write('STANDIN', 0xa0, 'latin1'); rom.write(code, 0xac, 'latin1'); rom[0xb2] = 0x96;
  let sum = 0; for (let i = 0xa0; i < 0xbd; i++) sum = (sum - rom[i]) & 0xff; rom[0xbd] = (sum - 0x19) & 0xff;
  [0xe3a00301, 0xe3a01b01, 0xe2811003, 0xe1c010b0, 0xe2805e13, 0xe1d540b0, 0xe3a02406, 0xe3a03c96, 0xe0c240b2, 0xe2533001, 0x1afffffc, 0xeafffff8].forEach((op, i) => rom.writeUInt32LE(op, 0xc0 + i * 4));
  if (whole) for (const [at, picture] of [[0xd61a30, 71], [0xd61d58, 72]]) { rom[at] = 0x10; rom[at + 1] = 0x20; rom.writeUInt32LE((0x800 | picture << 16) >>> 0, 0x305654 + picture * 8 + 4); }
  return rom;
}
(async () => {
  await new Promise((ok) => server.listen(0, ok));
  const at = `http://localhost:${server.address().port}`, b = await chromium.launch(), c = await b.newContext({ viewport: { width: 360, height: 840 }, hasTouch: true, deviceScaleFactor: 2 });
  await c.addInitScript(() => { const real = matchMedia; window.matchMedia = (q) => (q.includes('fullscreen') ? { matches: true } : real(q)); });
  const g = await c.newPage(); g.on('pageerror', (e) => console.log('page error', e.message)); g.on('console', (m) => m.type() === 'error' && console.log('  |', m.text().slice(0, 200)));
  const pic = (n) => PICS && g.screenshot({ path: `${PICS}/${n}.png` }), put = (rom, name) => g.setInputFiles('#file', { name, mimeType: 'application/octet-stream', buffer: rom });
  await g.goto(at); await g.waitForSelector('text=Pokémon Emerald in 3D', { timeout: 60000 }); await pic('e0'); await g.click('#emerald');
  await g.waitForSelector('text=Choose your Pokémon Emerald file'); await pic('e1');
  await put(cartridge('BPRE'), 'other.gba'); await g.waitForSelector('text=That is a different game');
  await put(cartridge('BPEE', false), 'changed.gba'); await g.waitForSelector('text=That Emerald file has been changed');
  await put(cartridge('BPEE'), 'emerald.gba'); await g.waitForSelector('#menu', { timeout: 20000 }); await g.waitForTimeout(9000);
  const colour = async () => { const s = await g.locator('#screen').screenshot(); return require('crypto').createHash('md5').update(s).digest('hex'); };
  const before = await colour(); await g.evaluate(() => everplay.press('A', true)); await g.waitForTimeout(400); const held = await colour(); await g.evaluate(() => everplay.press('A', false)); await g.waitForTimeout(400);
  assert.notEqual(before, held, 'a button reaches the game'); assert.equal(await colour(), before, 'and is let go');
  const box = await g.locator('[data-b=Up]').boundingBox(); await g.mouse.move(box.x + 20, box.y + 20); await g.mouse.down(); await g.waitForTimeout(300); assert.notEqual(await colour(), before, 'the buttons on the screen work'); await pic('e2'); await g.mouse.up();
  await g.waitForTimeout(3500); await g.click('#menu'); await g.waitForSelector('text=Share the results'); await pic('e3'); await g.click('#back');
  await g.setViewportSize({ width: 840, height: 360 }); await g.waitForTimeout(500); await pic('e4'); await g.setViewportSize({ width: 360, height: 840 });
  down = true; await g.reload(); await g.waitForSelector('text=Carry on'); await g.click('#go'); await g.waitForSelector('#menu', { timeout: 20000 });
  const files = await g.evaluate(() => new Promise((ok) => { indexedDB.databases().then((d) => ok(d.map((x) => x.name))); })); console.log('opens again offline; kept in', files.join(', '));
  await b.close(); server.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
