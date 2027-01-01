// Texture packs for Wii games: made to fit, kept, and seen in the picture of our own little disc (engine/wii-test/textures.c), whose two squares
// are red and blue. The engine only swaps textures when it draws with WebGPU, so this needs the BROWSER_ARGS in README.md, "Wii games".
// node test/wii-packs.test.cjs (after build.sh). PICTURES=<folder> keeps pictures.
const assert = require('assert'), fs = require('fs'), path = require('path'), zlib = require('zlib'), { serve, browser, installed } = require('./serve.cjs');
const RED = 'tex1_64x64_853564a32f88d402_6', BLUE = 'tex1_64x64_153b428b43705a71_6', { PICTURES } = process.env;
const zip = (files) => {
  const parts = [], index = []; let at = 0;
  for (const [name, data, how = 8] of files) {
    const b = how === 8 ? zlib.deflateRawSync(data) : data, n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034B50, 0); h.writeUInt16LE(how, 8); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014B50, 0); c.writeUInt16LE(how, 10); c.writeUInt32LE(b.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, b); index.push(c, n); at += 30 + n.length + b.length;
  }
  const i = Buffer.concat(index), e = Buffer.alloc(22); e.writeUInt32LE(0x06054B50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(i.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, i, e]);
};
// A plain .dds of one colour (DXT1), with its smaller copies, like the packs' own
const dds = (side, c565) => { const h = Buffer.alloc(128); h.write('DDS ', 0); h.writeUInt32LE(124, 4); h.writeUInt32LE(side, 12); h.writeUInt32LE(side, 16); h.writeUInt32LE(Math.log2(side) + 1, 28); h.writeUInt32LE(32, 76); h.writeUInt32LE(4, 80); h.write('DXT1', 84); const b = Buffer.alloc(8); b.writeUInt16LE(c565, 0); const levels = []; for (let s = side; s; s >>= 1) for (let n = ((s + 3) >> 2) ** 2; n; n--) levels.push(b); return Buffer.concat([h, ...levels]); };
(async () => {
  const s = await serve('dist-everplay'), b = await browser(), errors = [], c = await b.newContext({ viewport: { width: 990, height: 412 }, hasTouch: true, isMobile: true });
  await installed(c);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(e.message));
  await g.addInitScript(() => { localStorage.setItem('everplay.setup', '"done"'); localStorage.setItem('everSeen', '1'); localStorage.setItem('everplay.player', JSON.stringify({ onboarded: true, useFace: false, useVoice: false, gestures: {} })); });
  await g.goto(s.at); await g.waitForURL('**/everplay/index.html', { timeout: 60000 }); await g.waitForTimeout(1000);
  const b64 = (x) => x.toString('base64');
  await g.evaluate(() => { window.file = (b, n) => new File([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], n); });
  const disc = fs.readFileSync(path.join(__dirname, 'testdisc.wbfs.gz')), id = await g.evaluate(async (x) => Native.wii.add(new File([await new Response(file(x, 'd').stream().pipeThrough(new DecompressionStream('gzip'))).blob()], 'd.wbfs')), b64(disc));
  assert.equal(id, 'wii-evte01');
  const add = (x, n = 'pack.zip') => g.evaluate(async ([i, d, name]) => { try { return await Native.wii.textures.add(i, file(d, name), (p) => { window.far = p; }); } catch (e) { return e.message; } }, [id, b64(x), n]);
  assert.match(await add(Buffer.from('7z\xBC\xAF\x27\x1C', 'latin1')), /\.7z/); assert.match(await add(Buffer.alloc(99)), /isn’t a texture pack/); assert.match(await add(zip([['readme.txt', Buffer.from('hi')]])), /no textures/);

  const colours = () => g.evaluate(() => { const c = document.querySelector('.ev-game iframe').contentDocument.querySelector('canvas'), x = c.getContext('2d'), at = (X) => [...x.getImageData(X * c.width / 640, 200 * c.height / 480, 1, 1).data].slice(0, 3); return [at(180), at(460)].map(([r, gr, bl]) => (gr > 120 && r < 90 ? 'green' : r > 150 && gr > 150 ? 'yellow' : r > 150 ? 'red' : bl > 150 ? 'blue' : `${r},${gr},${bl}`)).join(' '); });
  const play = async (want, name) => {
    await g.evaluate((i) => { Native.wii.play(i, 'nunchuk', { renderer: 'webgpu' }); }, id); await g.waitForFunction(() => document.querySelector('.ev-game') && !document.querySelector('.ev-wait'), null, { timeout: 60000 });
    let got; for (const t = Date.now(); Date.now() - t < 15000 && got !== want;) { got = await colours(); await g.waitForTimeout(100); } if (want === 'red blue') { await g.waitForTimeout(2000); got = await colours(); }
    if (PICTURES) await g.screenshot({ path: `${PICTURES}/${name}.png` }); assert.equal(got, want); console.log(name, 'shows', got);
    await g.click('.ev-line'); await g.click('[data-word=exit]'); if (await g.locator('text=Not saved yet').count()) await g.click('[data-word=exit]'); await g.waitForSelector('.ev-game', { state: 'detached', timeout: 8000 });
  };
  await play('red blue', 'without a pack');
  const big = dds(2048, 0x07E0), made = await add(zip([['Pack/EVT/a/' + RED + '.dds', big], ['Pack/EVT/' + BLUE + '.dds', dds(64, 0xFFE0), 0], ['Pack/EVT/tex1_8x8_0000000000000001_6.png', Buffer.from('broken')], ['Pack/RMG/' + RED + '.dds', dds(64, 0x001F)], ['Pack/readme.txt', Buffer.from('hi')]]));
  console.log('pack:', made); assert.deepEqual([made.added, made.left], [2, 1]); assert.equal(await g.evaluate(() => window.far), 1);
  assert.equal((await g.evaluate(() => Native.wii.games()))[id].textures, 2);
  s.down = true; await play('green yellow', 'with a pack, offline');
  await g.evaluate((i) => Native.wii.textures.remove(i), id); await play('red blue', 'after removing it');
  const many = await g.evaluate(async ([i, d]) => { const t = performance.now(), f = []; for (let n = 0; n < 60; n++) f.push(new File([Uint8Array.from(atob(d), (x) => x.charCodeAt(0))], `tex1_64x64_${n.toString(16).padStart(16, '0')}_6.dds`)); const r = await Native.wii.textures.add(i, f); return { ...r, each: Math.round((performance.now() - t) / 60) }; }, [id, b64(big)]);
  console.log('a folder of 60 pictures of 2048 by 2048:', many); assert.equal(many.added, 60);
  await g.evaluate((i) => Native.wii.remove(i), id);
  assert.deepEqual(await g.evaluate(async () => { const n = []; for await (const k of (await (await navigator.storage.getDirectory()).getDirectoryHandle('wii')).keys()) n.push(k); return n; }), ['games.json'], 'removing a game removes its pack');
  assert.deepEqual(errors, []); await b.close(); s.close(); console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
