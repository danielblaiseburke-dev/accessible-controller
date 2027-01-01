// A small web server with Firebase Hosting's headers, a browser that thinks Everplay is installed, and a stand-in GBA cartridge.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const headers = Object.assign({}, ...require('../hosting.json').headers.map((h) => h.headers));
exports.serve = async (folder) => {
  const dist = path.join(__dirname, '..', folder), s = { down: false, missing: [] };
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]), f = path.join(dist, p === '/' ? 'index.html' : p);
    if (s.down) return q.socket.destroy();
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.missing.push(p); r.writeHead(404); return r.end(); }
    r.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, ok));
  return Object.assign(s, { at: `http://localhost:${server.address().port}`, close: () => server.close() });
};
// Explicit checks: without them a program reading outside its memory takes the whole headless browser down here, not just itself.
exports.browser = (sound, face) => chromium.launch({ args: [...(process.env.BROWSER_ARGS || '').split(' ').filter(Boolean), '--js-flags=--wasm-enforce-bounds-checks', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(sound ? [`--use-file-for-fake-audio-capture=${sound}`] : []), ...(face ? [`--use-file-for-fake-video-capture=${face}`] : [])] });
exports.installed = (c) => c.addInitScript(() => { const real = matchMedia; window.matchMedia = (q) => (q.includes('fullscreen') ? { matches: true } : real(q)); });
/** No game: it colours the screen by the pressed buttons (white: none), and A writes its "save" (the screen's blue goes). */
exports.cartridge = (code) => {
  const rom = Buffer.alloc(0x20000); rom.writeUInt32LE(0xea00002e, 0); rom.write('STANDIN', 0xa0, 'latin1'); rom.write(code, 0xac, 'latin1'); rom[0xb2] = 0x96;
  let sum = 0; for (let i = 0xa0; i < 0xbd; i++) sum = (sum - rom[i]) & 0xff; rom[0xbd] = (sum - 0x19) & 0xff;
  [0xe3a00301, 0xe3a01b01, 0xe2811003, 0xe1c010b0, 0xe2805e13, 0xe3a0740e, 0xe2878c55, 0xe2888055, 0xe2879c2a, 0xe28990aa,
    0xe1d540b0, 0xe3140001, 0x1a000007, 0xe3a060aa, 0xe5c86000, 0xe3a06055, 0xe5c96000, 0xe3a060a0, 0xe5c86000, 0xe3a06000, 0xe5c76000,
    0xe5d76000, 0xe206601f, 0xe1844506, 0xe3a02406, 0xe3a03c96, 0xe0c240b2, 0xe2533001, 0x1afffffc, 0xeaffffeb].forEach((op, i) => rom.writeUInt32LE(op, 0xc0 + i * 4));
  return rom;
};
