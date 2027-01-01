// Texture packs (HD textures) a player adds to a Wii game, from a .zip or a folder on their phone: the pictures Dolphin's own packs have,
// named tex1_…, as .png or .dds. They are made to fit a phone (picture.js) and kept in one file, with a list of where each one is.
import { drop, full, games, open, put, ROOM, setGames } from './keep.js';
import { list } from './unzip.js';
const NAME = /^(tex1_\d+x\d+(_m)?(?:_(?:[0-9a-f]+|\$))+?)(?:_mip(\d+))?\.(png|dds)$/i, ID = /^[A-Z0-9]{3}(?:[A-Z0-9]{3})?$/;
const WORKERS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));

/** The pack's pictures: { its name: { smaller: is it followed by smaller copies, files: [the picture, copy 1, ...] } }. */
function pick(files, game) {
  const found = [];
  for (const f of files) {
    const path = f.name.split('/'), m = NAME.exec(path.pop());
    if (m) found.push({ f, base: m[1], smaller: !!m[2], copy: +(m[3] || 0), kind: m[4].toLowerCase(), game: path.reverse().find((x) => ID.test(x)) });
  }
  const own = found.filter((x) => x.game && game.startsWith(x.game.slice(0, 3))), all = {};
  for (const x of own.length ? own : found) {       // several games in one file: this one's. Otherwise all: packs are also shared between versions of a game
    const key = x.base.toLowerCase(), p = all[key] ??= { name: x.base, smaller: x.smaller, kind: x.kind, files: [] };
    if (x.kind === p.kind) p.files[x.copy] ??= x.f;
  }
  for (const [k, p] of Object.entries(all)) { if (!p.files[0]) delete all[k]; else { const gap = p.files.findIndex((x) => !x); if (gap > 0) p.files.length = gap; } }
  return Object.values(all);
}

/** source: a .zip File, or the Files of a folder. Answers { added, left: how many couldn't be used, size }. */
export async function add(id, source, progress = () => {}) {
  const game = (await games())[id];
  if (!game) throw new Error('Add the game first, then its textures.');
  if (game.kind === 'program') throw new Error('Textures only work with a game from a disc.');
  let zip = null, files;
  if (source instanceof Blob) {
    const start = String.fromCharCode(...new Uint8Array(await source.slice(0, 4).arrayBuffer()));
    if (!start.startsWith('PK')) throw new Error(/^(7z|Rar)/.test(start) ? 'That pack is a .7z or .rar file. Extract it in My Files, then choose its folder.' : 'That isn’t a texture pack. It should be a .zip file.');
    files = await list(zip = source);
  } else files = [...source].map((file) => ({ name: file.webkitRelativePath || file.name, file }));
  const pictures = pick(files, id.replace(/^wii-/, '').toUpperCase());
  if (!pictures.length) throw new Error('There are no textures for Dolphin in that file. Their names start with “tex1_”.');

  const index = [], workers = []; let at = 0, next = 0, done = 0, left = 0;
  const waiting = [];        // workers, while the phone writes slower than they make pictures
  const made = new ReadableStream({
    start(to) {
      const give = (w) => {
        if (next === pictures.length) { if (done === next) to.close(); return; }
        if (to.desiredSize <= 0) { waiting.push(w); return; }
        const key = next++, p = pictures[key]; w.postMessage({ key, source: zip, files: p.files, smaller: p.smaller && p.kind === 'dds' });
      };
      this.more = () => { while (waiting.length && next < pictures.length && to.desiredSize > 0) give(waiting.pop()); };
      for (let i = 0; i < Math.min(WORKERS, pictures.length); i++) {
        const w = new Worker('/wii/picture.js', { type: 'module' }); workers.push(w);
        w.onerror = (e) => to.error(new Error(e.message || 'its pictures couldn’t be read'));
        w.onmessage = ({ data: { key, files: out, error } }) => {
          progress(++done / pictures.length);
          if (error) left++; else out.forEach((b, n) => { index.push([`${pictures[key].name}${n ? `_mip${n}` : ''}.png`, at, at += b.length]); to.enqueue(b); });
          give(w);
        };
        give(w);
      }
    },
    pull() { this.more?.(); },
  }, { highWaterMark: 16 * 1048576, size: (b) => b.length });
  const { quota, usage } = await navigator.storage.estimate(), room = quota - usage - ROOM;
  const check = new TransformStream({ transform(b, c) { if (at > room) throw new DOMException('', 'QuotaExceededError'); c.enqueue(b); } });
  try {
    await put(`${id}.textures`, made.pipeThrough(check));
    if (!index.length) throw new Error('None of the pictures in that pack could be read.');
    await put(`${id}.textures.json`, new Blob([JSON.stringify({ size: at, files: index })]).stream());
  } catch (e) { if (!index.length) await remove(id); throw full(e); } finally { for (const w of workers) w.terminate(); }
  const added = pictures.length - left, all = await games();
  await setGames({ ...all, [id]: { ...all[id], textures: added } });
  navigator.storage.persist?.();
  return { added, left, size: at };
}

export async function remove(id) {
  const all = await games();
  if (all[id]?.textures) { delete all[id].textures; await setGames(all); }
  for (const x of ['textures.json', 'textures']) await drop(`${id}.${x}`);
}

/** What the engine takes (engine.patch), or nothing when the game has no whole pack. */
export async function textures(id) {
  const [blob, index] = [await open(`${id}.textures`), await open(`${id}.textures.json`)];
  if (!blob || !index) return undefined;
  const { size, files } = JSON.parse(await index.text());
  return size === blob.size ? { id: id.replace(/^wii-/, '').toUpperCase(), blob, files } : undefined;
}
