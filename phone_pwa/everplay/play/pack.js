// Zip files the player adds by hand: a game engine we may not put online (an "engine pack"), or a zipped game file.
// A pack has a pack.json: { game, version, files: [{ path, hash }] }. Its files go in a cache of their own, and sw.js answers
// /engine/<game>/... from there, so the engine finds them at ordinary addresses, offline too.
const TYPES = { js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' };
const HEADERS = { 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin' };
const cacheOf = (game) => `everplay-engine-${game}`;

/** What is in a zip: [{ name, size, read() }]. */
export async function unzip(file) {
  const bytes = async (from, to) => new DataView(await file.slice(from, to).arrayBuffer());
  const start = Math.max(0, file.size - 65557), tail = await bytes(start, file.size);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That file didn’t arrive whole. Download it again, then choose it once more.');
  const at = tail.getUint32(e + 16, true), list = await bytes(at, at + tail.getUint32(e + 12, true)), out = [];
  for (let o = 0; o + 46 <= list.byteLength && list.getUint32(o, true) === 0x02014b50;) {
    const how = list.getUint16(o + 10, true), packed = list.getUint32(o + 20, true), size = list.getUint32(o + 24, true), n = list.getUint16(o + 28, true), head = list.getUint32(o + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, o + 46, n));
    o += 46 + n + list.getUint16(o + 30, true) + list.getUint16(o + 32, true);
    if (name.endsWith('/')) continue;
    out.push({ name, size, async read() {
      const h = await bytes(head, head + 30), from = head + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = file.slice(from, from + packed);
      if (how !== 0 && how !== 8) throw new Error('That zip file is packed in a way Everplay can’t open. Extract it in My Files, then choose the file inside.');
      return new Uint8Array(await (how ? new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : part).arrayBuffer());
    } });
  }
  return out;
}

/** Keeps an engine pack. Nothing of an older one is lost unless the whole new one is in. */
export async function keep(files, game) {
  const find = (name) => files.find((f) => f.name === name);
  const about = JSON.parse(new TextDecoder().decode(await find('pack.json').read()));
  if (about.game !== game) throw new Error('That engine is for another game.');
  const ready = [];
  for (const { path, hash } of about.files) {
    const bytes = await find(path)?.read().catch(() => null);
    const got = bytes && [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (got !== hash) throw new Error('That file didn’t arrive whole. Download it again, then choose it once more.');
    ready.push([path, new Response(bytes, { headers: { ...HEADERS, 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' } })]);
  }
  await caches.delete(cacheOf(game));
  const c = await caches.open(cacheOf(game));
  for (const [path, r] of ready) await c.put(`/engine/${game}/${path}`, r);
  await c.put(`/engine/${game}/pack.json`, new Response(JSON.stringify(about), { headers: { ...HEADERS, 'Content-Type': TYPES.json } }));      // last: it says the rest is there
  return about.version;
}
/** The version of the engine that is in, or ''. */
export const version = async (game) => { const r = await caches.match(`/engine/${game}/pack.json`, { cacheName: cacheOf(game) }); return r ? (await r.json()).version : ''; };
