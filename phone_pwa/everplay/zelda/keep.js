// The prepared game and the saves stay on the phone, in the app's own storage. Nothing here is ever uploaded.
const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('ocarina', { create: true });

export async function put(name, bytes) {
  const d = await folder(), part = await d.getFileHandle(`${name}.part`, { create: true }), w = await part.createWritable();
  await w.write(bytes); await w.close();
  // Only a whole file gets the real name, so a full phone or a closed app never leaves half a save.
  if (part.move) return part.move(name);
  const f = await d.getFileHandle(name, { create: true }), o = await f.createWritable();
  await o.write(await part.getFile()); await o.close(); await d.removeEntry(`${name}.part`);
}
export async function all() {
  const out = new Map();
  for await (const [name, h] of (await folder()).entries()) if (!name.endsWith('.part')) out.set(name, new Uint8Array(await (await h.getFile()).arrayBuffer()));
  return out;
}
export async function remove(name) { await (await folder()).removeEntry(name).catch(() => {}); }
