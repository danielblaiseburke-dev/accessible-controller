// Reads files out of a .zip of any size, one at a time, without unpacking the rest.
export const bytes = async (stream) => new Uint8Array(await new Response(stream).arrayBuffer());
const text = new TextDecoder();

/** [{ name, how, at, packed, size }] */
export async function list(file) {
  const get = async (from, to) => new DataView(await file.slice(from, to).arrayBuffer()), n8 = (v, o) => Number(v.getBigUint64(o, true));
  const back = Math.max(0, file.size - 65557), tail = await get(back, file.size);
  let end = tail.byteLength - 22; while (end >= 0 && tail.getUint32(end, true) !== 0x06054B50) end--;
  if (end < 0) throw new Error('That .zip isn’t whole. Download it again.');
  let size = tail.getUint32(end + 12, true), from = tail.getUint32(end + 16, true), many = tail.getUint16(end + 10, true);
  if (end >= 20 && tail.getUint32(end - 20, true) === 0x07064B50) { const z = await get(n8(tail, end - 12), n8(tail, end - 12) + 56); many = n8(z, 32); size = n8(z, 40); from = n8(z, 48); }      // over 4 GB
  const v = await get(from, from + size), out = [];
  for (let o = 0; many-- > 0 && o + 46 <= v.byteLength && v.getUint32(o, true) === 0x02014B50;) {
    const [nameLong, more, note] = [28, 30, 32].map((k) => v.getUint16(o + k, true)), f = { name: text.decode(new Uint8Array(v.buffer, o + 46, nameLong)).replace(/\\/g, '/'), how: v.getUint16(o + 8, true) & 1 ? -1 : v.getUint16(o + 10, true), packed: v.getUint32(o + 20, true), size: v.getUint32(o + 24, true), at: v.getUint32(o + 42, true) };
    for (let x = o + 46 + nameLong, stop = x + more; x + 4 <= stop; x += 4 + v.getUint16(x + 2, true)) if (v.getUint16(x, true) === 1) { let y = x + 4; for (const k of ['size', 'packed', 'at']) if (f[k] === 0xFFFFFFFF) { f[k] = n8(v, y); y += 8; } }
    out.push(f); o += 46 + nameLong + more + note;
  }
  return out;
}

/** source: the .zip, or nothing when f.file is the file itself. */
export async function read(source, f) {
  if (f.file) return new Uint8Array(await f.file.arrayBuffer());
  if (f.how !== 0 && f.how !== 8) throw new Error(f.how === -1 ? 'it has a password' : 'it is zipped in a way that isn’t known');
  if (f.size > 400 * 1048576) throw new Error('it is too big');
  const head = new DataView(await source.slice(f.at, f.at + 30).arrayBuffer()), from = f.at + 30 + head.getUint16(26, true) + head.getUint16(28, true), part = source.slice(from, from + f.packed);
  return f.how ? bytes(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : new Uint8Array(await part.arrayBuffer());
}
