// What a Wii game file is, from its first bytes: { id, title, kind }. Throws a sentence for the player when it isn't one.
const text = (b, from, n) => new TextDecoder().decode(b.subarray(from, from + n)).replace(/\0.*$/s, '').trim();
const WII = 0x5D1C9EA3, CUBE = 0xC2339F3D;
// Where each kind of file keeps the disc's own header.
const KINDS = [['wbfs', 'WBFS', 0x200], ['rvz', 'RVZ\x01', 0x58], ['wia', 'WIA\x01', 0x58], ['ciso', 'CISO', 0x8000]];

/** read(from, length) answers a Uint8Array. */
export async function look(read, size) {
  const head = await read(0, Math.min(size, 256)), v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (head.length < 256) throw new Error('That file is too small to be a Wii game.');
  if (head[0] === 0x50 && head[1] === 0x4B) throw new Error('That file is zipped. Extract it in My Files, then choose the file inside.');
  const magic = String.fromCharCode(...head.subarray(0, 4));
  if (magic === '\x7FELF') return { id: '', title: '', kind: 'program' };
  const [kind, , at] = KINDS.find(([, m]) => m === magic) || ['iso', '', 0];
  const d = at ? await read(at, 0x80) : head, w = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (d.length >= 0x80) {
    if (w.getUint32(0x18) === WII) return { id: text(d, 0, 6).replace(/[^A-Z0-9]/gi, ''), title: text(d, 0x20, 0x60), kind };
    if (w.getUint32(0x1C) === CUBE) throw new Error('That’s a GameCube game. Only Wii games work here.');
  }
  // A Wii program without a disc: where its code starts in the file, how much there is, and where it runs
  if (v.getUint32(0) >= 0x100 && v.getUint32(0) < size && v.getUint32(0x90) > 0 && v.getUint32(0xE0) >= 0x80000000 && v.getUint32(0xE0) < 0x81800000) return { id: '', title: '', kind: 'program' };
  throw new Error('That isn’t a Wii game file. It should end in .rvz, .wbfs or .iso.');
}
