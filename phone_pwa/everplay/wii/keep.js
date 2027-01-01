// Wii games and the places the player saved, in the app's own storage on the phone; nothing here is ever uploaded. Also the engine
// (Dolphin), which is fetched from Everplay's own address the first time and kept, so that playing works offline.
import { look } from './disc.js';
export const ROOM = 300 * 1048576;
const LIST = 'games.json', CACHE = 'everplay-engine-wii';
const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('wii', { create: true });
export const open = async (name) => { try { return await (await (await folder()).getFileHandle(name)).getFile(); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; } };
export const drop = async (name) => (await folder()).removeEntry(name).catch(() => {});

/** Only a whole file gets the real name, so a full phone or a closed app never leaves half a game or half a save. */
export async function put(name, stream) {
  const d = await folder(), part = await d.getFileHandle(`${name}.part`, { create: true });
  try { await stream.pipeTo(await part.createWritable()); await part.move(name); } catch (e) { await drop(`${name}.part`); throw e; }
}
export const full = (e) => (e.name === 'QuotaExceededError' ? new Error('The phone is out of room. Free some, then try again.') : e);
const counted = (size, progress) => { let n = 0; return new TransformStream({ transform(b, c) { n += b.length; progress(n / size); c.enqueue(b); } }); };

/** { id: { title, kind, size, textures: how many pictures its texture pack has } } */
export async function games() { const f = await open(LIST); return f ? JSON.parse(await f.text()) : {}; }
export const setGames = (all) => put(LIST, new Blob([JSON.stringify(all)]).stream());

/** Copies a game file in. Answers its id. */
export async function add(file, progress = () => {}) {
  const about = await look(async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer()), file.size);
  const id = `wii-${(about.id || file.name.replace(/\.\w+$/, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 40)).toLowerCase()}`, { quota, usage } = await navigator.storage.estimate();
  if (quota - usage < file.size + ROOM) throw new Error(`The phone needs ${((file.size + ROOM) / 1e9).toFixed(1)} GB free for this game.`);
  try {
    await put(`${id}.game`, file.stream().pipeThrough(counted(file.size, progress)));
    await setGames({ ...await games(), [id]: { ...(await games())[id], title: about.title || file.name.replace(/\.\w+$/, ''), kind: about.kind, size: file.size } });
  } catch (e) { throw full(e); }
  navigator.storage.persist?.();
  return id;
}
export async function remove(id) { const all = await games(); delete all[id]; await setGames(all); for (const x of ['game', 'place', 'auto', 'textures', 'textures.json']) await drop(`${id}.${x}`); }
export const game = (id) => open(`${id}.game`);

// ---- places: "place" is what the player saved, "auto" is what the app kept when it went to the background
const zip = (bytes) => new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
export async function save(id, which, bytes) { try { await put(`${id}.${which}`, zip(bytes)); } catch (e) { throw full(e); } if (which === 'place') await drop(`${id}.auto`); }
/** The newest place, or null. */
export async function place(id) {
  const [p, a] = [await open(`${id}.place`), await open(`${id}.auto`)], f = a && (!p || a.lastModified >= p.lastModified) ? a : p;
  return f && new Uint8Array(await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
export const dropAuto = (id) => drop(`${id}.auto`);

// ---- the engine
const sum = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Answers { file name: address } for the engine's parts, fetching the ones that aren't here yet. */
export async function engine(progress = () => {}) {
  const { files } = await (await fetch('/wii/engine.json')).json(), cache = await caches.open(CACHE), key = (f) => `/engine/wii/${f.hash}/${f.name}`, at = {};
  const total = files.reduce((n, f) => n + f.size, 0);
  let done = 0;
  for (const f of files) {
    let r = await cache.match(key(f));
    if (!r) {
      const got = await fetch(`/wii/engine/${f.name}?${f.hash}`, { cache: 'no-store' }).catch(() => null);
      if (!got?.ok) throw new Error('Getting the Wii part of Everplay needs the internet, the first time only.');
      const bytes = await got.arrayBuffer();
      if (await sum(bytes) !== f.hash) throw new Error('The Wii part of Everplay didn’t arrive whole. Try again.');
      r = new Response(bytes, { headers: { 'Content-Type': f.name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' } });
      await cache.put(key(f), r.clone());
    }
    at[f.name] = URL.createObjectURL(await r.blob());
    progress((done += f.size) / total);
  }
  const wanted = new Set(files.map(key));
  for (const k of await cache.keys()) if (!wanted.has(new URL(k.url).pathname)) await cache.delete(k);      // an older version's
  return at;
}
