// Installs, tests, and updates the built app in Chromium. node test/app.test.cjs (after build.sh). PICTURES=<folder> keeps pictures.
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, '../dist'), PICS = process.env.PICTURES;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const extra = {}, asked = [], told = []; let down = false;
for (const h of require('../hosting.json').headers) Object.assign(extra, h.headers);
const over = {};
const server = http.createServer((q, r) => {
  const p = q.url.split('?')[0], f = path.join(DIST, p === '/' ? 'index.html' : p);
  if (down) return q.socket.destroy();
  if (p === '/report') { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { told.push(...JSON.parse(b)); r.writeHead(204); r.end(); }); return; }
  asked.push(p);
  if (!over[p] && !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { ...extra, 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  r.end(over[p] || fs.readFileSync(f));
});
(async () => {
  await new Promise((ok) => server.listen(0, ok));
  const at = `http://localhost:${server.address().port}`;
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(process.env.SOUND ? [`--use-file-for-fake-audio-capture=${process.env.SOUND}`] : [])] });
  const c = await b.newContext({ viewport: { width: 412, height: 990 }, deviceScaleFactor: 2, permissions: ['microphone', 'camera'] });
  const pic = async (pg, n) => PICS && pg.screenshot({ path: `${PICS}/${n}.png` });
  const tab = await c.newPage(); tab.on('pageerror', (e) => console.log('tab error', e.message));
  await tab.goto(at); await tab.waitForSelector('h1');
  const installErrors = (await (await c.newCDPSession(tab)).send('Page.getInstallabilityErrors')).installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  assert.deepEqual(installErrors, [], 'can be installed');
  assert.equal(await tab.locator('text=Test this phone').count(), 0, 'in a browser tab there is no app');
  await tab.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => {}; e.userChoice = Promise.resolve(); dispatchEvent(e); });
  await tab.waitForSelector('text=Install >> nth=0'); await pic(tab, '1-install'); await tab.close();

  const app = await c.newPage(); app.on('pageerror', (e) => console.log('app error', e.message)); app.on('console', (m) => ['warning', 'error'].includes(m.type()) && console.log(m.text().slice(0, 200)));
  await app.addInitScript(() => { const real = matchMedia; window.matchMedia = (q) => (q.includes('fullscreen') ? { matches: true } : real(q)); });      // as when opened from its icon
  await app.goto(`${at}/?app`); await app.waitForSelector('text=Test this phone', { timeout: 60000 }); await pic(app, '2-home');
  assert(await app.evaluate(() => crossOriginIsolated), 'may use several processor cores');

  // A new version: one small file changed, so only that one is fetched
  const list = JSON.parse(fs.readFileSync(path.join(DIST, 'files.json'))), css = fs.readFileSync(path.join(DIST, 'app.css')) + '\n/* new */';
  Object.assign(list.files.find((f) => f.path === '/app.css'), { hash: require('crypto').createHash('sha256').update(css).digest('hex'), size: css.length });
  list.version = 'newer'; over['/app.css'] = css; over['/files.json'] = JSON.stringify(list);
  asked.length = 0; await app.reload(); await app.waitForSelector('text=Version newer');
  assert.deepEqual(asked.filter((p) => !['/files.json', '/sw.js'].includes(p)), ['/app.css'], 'only the changed file is fetched');
  down = true; await app.reload(); await app.waitForSelector('text=Test this phone'); console.log('installs, updates and opens offline');
  await app.evaluate(() => { setTimeout(() => { throw new Error('made up'); }); localStorage.setItem('everplay-doing', 'AI Assist'); }); await app.waitForTimeout(300);
  assert(!told.some((t) => t.text?.includes('made up')), 'nothing can be sent offline');
  // An engine that crashes inside WebAssembly: a tiny module that only fails
  await app.evaluate(() => { setTimeout(async () => { const { instance } = await WebAssembly.instantiate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,7,5,1,1,102,0,0,10,5,1,3,0,0,11])); instance.exports.f(); }); }); await app.waitForTimeout(300);
  down = false;
  await app.evaluate(() => { const set = Storage.prototype.removeItem; Storage.prototype.removeItem = function (k) { if (k !== 'everplay-doing') set.call(this, k); }; });      // as when the phone stops the app without a word
  await app.reload(); await app.waitForSelector('text=Test this phone'); await app.waitForTimeout(500);
  assert(told.some((t) => t.kind === 'error' && t.text.includes('made up')), 'an error made offline arrives later');
  assert(told.some((t) => t.text === 'Everplay closed by itself during: AI Assist'), 'a sudden stop is told'); console.log('reports arrive, also after being offline');

  if (process.env.SOUND) {
    await app.click('text=Start'); await app.waitForSelector('canvas'); await app.waitForTimeout(1500); await pic(app, '3-gba');
    await app.waitForSelector('text=Say the word', { timeout: 60000 }); await pic(app, '4-voice');
    await app.waitForSelector('text=Results', { timeout: 90000 }); await pic(app, '5-results');
    console.log(await app.locator('li').allInnerTexts());
  }
  await b.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
