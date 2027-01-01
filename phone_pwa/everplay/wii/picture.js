// Pictures from Dolphin texture packs, made to fit a phone: no side over SIDE, and never one of the compressed kinds (BC1, 2, 3 and 7 in
// .dds files), which the Wii engine can't show in a browser. Colours are kept as they are where a picture is see-through, which a canvas
// wouldn't do. Also a worker: { key, source, files, smaller } in, { key, files } or { key, error } out.
import { bytes, read } from './unzip.js';
export const SIDE = 512;       // the game's picture is 640 by 480, and each picture in use takes twice its size of the engine's fixed memory

// ---- .dds. The compressed kinds are described in Khronos's Data Format Specification; each block is 4 by 4 pixels
const W = { 2: [0, 21, 43, 64], 3: [0, 9, 18, 27, 37, 46, 55, 64], 4: [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64] };
// parts, partition bits, rotation bits, index choice, colour bits, alpha bits, low bit per end, low bit per part, index bits, second index bits
const MODES = [[3, 4, 0, 0, 4, 0, 1, 0, 3, 0], [2, 6, 0, 0, 6, 0, 0, 1, 3, 0], [3, 6, 0, 0, 5, 0, 0, 0, 2, 0], [2, 6, 0, 0, 7, 0, 1, 0, 2, 0], [1, 0, 2, 1, 5, 6, 0, 0, 2, 3], [1, 0, 2, 0, 7, 8, 0, 0, 2, 2], [1, 0, 0, 0, 7, 7, 1, 0, 4, 0], [2, 6, 0, 0, 5, 5, 1, 0, 2, 0]];
const TWO = 'cccc8888eeeeecc8c880feecfec8ec80c800ffecfe80e800ffe8ff00fff0f000f710008e710008ce008c731031008cce088c31106666366c17e80ff0718e399caaaaf0f05a5a33cc3c3c55aa9696a55a73ce13c8324c3bdc6996c33c99660660027204e44e402720c936936c39c6639c93369cc6817ee718ccf00fcc7744ee22'.match(/.{4}/g).map((x) => parseInt(x, 16));
const THREE = 'aa6850506a5a50405a5a42005450a0a8a5a50000a0a050505555a0a05a5a5050aa550000aa555500aaaa55009090909094949494a4a4a4a4a9a594502a0a4250a59450400a425054a5a5a50055a0a0a0a8a854546a6a4040a4a450001a1a05000050a4a4aaa590901469691469691400a08585a0aa82141450a4a4506a5a0200a9a580005090a0a8a8a090502424242400aa5500249249242449922450a50a50500aa550aaaa444466660000a5a0a5a050a050a06928692844aaaa4466666600aa44444454a854a89580958096969600a85454a880959580aa14141496960000aaaa1414a05050a0a0a5a5a09600000040804080a9a8a9a8aaaaaa442a4a5254'.match(/.{8}/g).map((x) => parseInt(x, 16));
const END2 = 'fffffffffffffffff282288f28228822ff6828ff28222ff66268ff22fffff22f', END3A = '33ff83ff88666533338f336a588685ff8f356a8ff3f5ffff3f55585a5a8dfc33', END3B = 'f883ff38fffffff8f8f3f8f83f6affa8f3faa89a6f8f3668f3ffffffffff3ff8';
const at = (s, i) => parseInt(s[i], 16);

let bits, bit;
const take = (n) => { let v = 0; for (let i = 0; i < n; i++, bit++) v |= (bits[bit >> 3] >> (bit & 7) & 1) << i; return v; };
const full = (v, n) => { v <<= 8 - n; return v | v >> n; };
const ends = new Uint8Array(24), first = new Uint8Array(16), second = new Uint8Array(16);
function bc7(src, out) {
  bits = src; bit = 0;
  while (bit < 8 && !take(1));
  if (!(src[0])) { for (let i = 0; i < 64; i++) out[i] = i % 4 === 3 ? 255 : 0; return; }
  const [parts, pb, rb, cb_, c0, a0, each, per, ib, ib2] = MODES[bit - 1], part = take(pb), turn = take(rb), swap = take(cb_), n = parts * 2;
  for (let c = 0; c < 4; c++) for (let e = 0; e < n; e++) ends[e * 4 + c] = c < 3 ? take(c0) : a0 ? take(a0) : 255;
  let c = c0, a = a0;
  if (each || per) {
    for (let e = 0, low = 0; e < n; e++) { if (each || e % 2 === 0) low = take(1); for (let k = 0; k < (a0 ? 4 : 3); k++) ends[e * 4 + k] = ends[e * 4 + k] << 1 | low; }
    c++; if (a) a++;
  }
  for (let e = 0; e < n; e++) { for (let k = 0; k < 3; k++) ends[e * 4 + k] = full(ends[e * 4 + k], c); if (a) ends[e * 4 + 3] = full(ends[e * 4 + 3], a); }
  const x = parts > 1 ? at(parts === 2 ? END2 : END3A, part) : 0, y = parts === 3 ? at(END3B, part) : 0;
  for (let i = 0; i < 16; i++) first[i] = take(ib - (i === 0 || i === x && parts > 1 || i === y && parts > 2 ? 1 : 0));
  if (ib2) for (let i = 0; i < 16; i++) second[i] = take(ib2 - (i ? 0 : 1));
  for (let i = 0; i < 16; i++) {
    const e = (parts === 2 ? TWO[part] >> i & 1 : parts === 3 ? THREE[part] >>> 2 * i & 3 : 0) * 8, one = W[ib][first[i]], two = ib2 ? W[ib2][second[i]] : one, wc = swap ? two : one, wa = swap ? one : two, o = i * 4;
    for (let k = 0; k < 4; k++) { const w = k < 3 ? wc : wa; out[o + k] = (64 - w) * ends[e + k] + w * ends[e + 4 + k] + 32 >> 6; }
    if (turn) { const t = out[o + 3]; out[o + 3] = out[o + turn - 1]; out[o + turn - 1] = t; }
  }
}
function colours(s, o, out, four) {
  const a = s[o] | s[o + 1] << 8, b = s[o + 2] | s[o + 3] << 8, p = [];
  for (const v of [a, b]) p.push([full(v >> 11, 5), full(v >> 5 & 63, 6), full(v & 31, 5), 255]);
  const mix = (m, n, d) => [0, 1, 2].map((k) => (m * p[0][k] + n * p[1][k]) / d | 0);
  if (a > b || four) p.push([...mix(2, 1, 3), 255], [...mix(1, 2, 3), 255]); else p.push([...mix(1, 1, 2), 255], [0, 0, 0, 0]);
  for (let i = 0; i < 16; i++) { const c = p[s[o + 4 + (i >> 2)] >> 2 * (i & 3) & 3]; for (let k = 0; k < 4; k++) out[i * 4 + k] = c[k]; }
}
const BLOCK = {
  1: (s, out) => colours(s, 0, out),
  2: (s, out) => { colours(s, 8, out, true); for (let i = 0; i < 16; i++) out[i * 4 + 3] = (s[i >> 1] >> 4 * (i & 1) & 15) * 17; },
  3(s, out) {
    colours(s, 8, out, true);
    const a = s[0], b = s[1], v = [a, b]; bits = s; bit = 16;
    if (a > b) for (let i = 1; i < 7; i++) v.push(((7 - i) * a + i * b) / 7 | 0); else { for (let i = 1; i < 5; i++) v.push(((5 - i) * a + i * b) / 5 | 0); v.push(0, 255); }
    for (let i = 0; i < 16; i++) out[i * 4 + 3] = v[take(3)];
  },
  7: bc7,
};
const CODES = { DXT1: 1, DXT2: 2, DXT3: 2, DXT4: 3, DXT5: 3 }, DX10 = { 28: 'rgba', 29: 'rgba', 87: 'bgra', 91: 'bgra', 71: 1, 72: 1, 74: 2, 75: 2, 77: 3, 78: 3, 98: 7, 99: 7 };
/** [{ w, h, px }]: the picture and its smaller copies, from the first that fits in `side`. */
export function dds(b, side = SIDE) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = (o) => v.getUint32(o, true);
  if (b.length < 128 || n(0) !== 0x20534444) throw new Error('not a .dds picture');
  const code = String.fromCharCode(...b.subarray(84, 88));
  let kind = CODES[code], from = 128, h = n(12), w = n(16);
  if (code === 'DX10') { kind = DX10[n(128)]; from = 148; } else if (!kind && n(88) === 32) kind = n(92) === 0xFF ? 'rgba' : 'bgra';
  if (!kind || !w || !h || w > 16384 || h > 16384) throw new Error('a kind of .dds picture that isn’t known');
  const solid = code !== 'DX10' && !(n(80) & 1) && typeof kind === 'string', size = kind === 1 ? 8 : 16, levels = [];
  for (let left = Math.max(1, n(28)); left > 0 && from < b.length; left--, w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    const packed = typeof kind === 'number', wide = w + 3 >> 2, much = packed ? wide * (h + 3 >> 2) * size : w * h * 4;
    if (from + much > b.length) break;
    if (Math.max(w, h) <= side || left === 1) {
      const px = new Uint8Array(w * h * 4);
      if (packed) {
        const out = new Uint8Array(64);
        for (let y = 0, o = from; y < h; y += 4) for (let x = 0; x < w; x += 4, o += size) {
          BLOCK[kind](b.subarray(o, o + size), out);
          for (let j = 0; j < 4 && y + j < h; j++) px.set(out.subarray(j * 16, j * 16 + Math.min(4, w - x) * 4), ((y + j) * w + x) * 4);
        }
      } else {
        px.set(b.subarray(from, from + much));
        if (kind === 'bgra') for (let i = 0; i < much; i += 4) { const t = px[i]; px[i] = px[i + 2]; px[i + 2] = t; }
        if (solid) for (let i = 3; i < much; i += 4) px[i] = 255;
      }
      levels.push({ w, h, px });
    }
    from += much;
  }
  if (!levels.length) throw new Error('not a whole .dds picture');
  return levels;
}

// ---- .png
const deflate = async (b) => bytes(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))), inflate = async (b) => bytes((b instanceof Blob ? b : new Blob([b])).stream().pipeThrough(new DecompressionStream('deflate')));
const MARK = [137, 80, 78, 71, 13, 10, 26, 10], isPng = (b) => MARK.every((x, i) => b[i] === x);
const word = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
const near = (a, b, c) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
export const size = (b) => { if (!isPng(b) || b.length < 33) throw new Error('not a .png picture'); return { w: word(b, 16), h: word(b, 20) }; };
export async function png(b) {
  const { w, h } = size(b), [deep, colour, , , laced] = b.subarray(24), many = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colour];
  if (!w || !h || w > 16384 || h > 16384 || laced || !many || !(deep === 8 || deep === 16 && colour !== 3 || deep < 8 && (colour === 3 || colour === 0))) throw new Error('a kind of .png picture that isn’t known');
  const parts = []; let map, clear;
  for (let o = 8; o + 8 <= b.length;) { const n = word(b, o), t = String.fromCharCode(...b.subarray(o + 4, o + 8)), d = b.subarray(o + 8, o + 8 + n); if (t === 'IDAT') parts.push(d); if (t === 'PLTE') map = d; if (t === 'tRNS') clear = d; if (t === 'IEND') break; o += n + 12; }
  const raw = await inflate(new Blob(parts)), step = Math.max(1, many * deep >> 3), row = Math.ceil(w * many * deep / 8), px = new Uint8Array(w * h * 4);
  if (raw.length < (row + 1) * h) throw new Error('not a whole .png picture');
  let was = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const how = raw[y * (row + 1)], r = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let i = 0; i < row; i++) { const a = i < step ? 0 : r[i - step], u = was[i], c = i < step ? 0 : was[i - step]; r[i] += how === 1 ? a : how === 2 ? u : how === 3 ? a + u >> 1 : how === 4 ? near(a, u, c) : 0; }
    was = r;
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
      if (deep < 8) {
        const k = r[x * deep >> 3] >> 8 - deep - (x * deep & 7) & (1 << deep) - 1;
        if (colour === 3) { px[o] = map[k * 3]; px[o + 1] = map[k * 3 + 1]; px[o + 2] = map[k * 3 + 2]; px[o + 3] = clear?.[k] ?? 255; }
        else { px[o] = px[o + 1] = px[o + 2] = k * 255 / ((1 << deep) - 1); px[o + 3] = clear && (clear[0] << 8 | clear[1]) === k ? 0 : 255; }
        continue;
      }
      const s = x * step, d = deep >> 3;
      if (colour === 3) { const k = r[s]; px[o] = map[k * 3]; px[o + 1] = map[k * 3 + 1]; px[o + 2] = map[k * 3 + 2]; px[o + 3] = clear?.[k] ?? 255; continue; }
      if (colour === 2 || colour === 6) { px[o] = r[s]; px[o + 1] = r[s + d]; px[o + 2] = r[s + 2 * d]; } else px[o] = px[o + 1] = px[o + 2] = r[s];
      px[o + 3] = colour === 6 ? r[s + 3 * d] : colour === 4 ? r[s + d] : 255;
      if (clear && colour < 3 && Array.from({ length: many }, (_, k) => (deep === 16 ? r[s + 2 * k] << 8 | r[s + 2 * k + 1] : r[s + k]) === (clear[2 * k] << 8 | clear[2 * k + 1])).every(Boolean)) px[o + 3] = 0;
    }
  }
  return { w, h, px };
}
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
export async function toPng({ w, h, px }) {
  const row = w * 4, raw = new Uint8Array((row + 1) * h);
  for (let y = 0; y < h; y++) {       // each row as the difference from the left or from above, whichever is smaller
    const o = y * row, t = y * (row + 1); let left = 0, up = 0;
    for (let i = 0; i < row; i++) { const v = px[o + i]; left += Math.abs(v - (i < 4 ? 0 : px[o + i - 4]) << 24 >> 24); up += Math.abs(v - (y ? px[o + i - row] : 0) << 24 >> 24); }
    const above = up <= left; raw[t] = above ? 2 : 1;
    for (let i = 0; i < row; i++) raw[t + 1 + i] = px[o + i] - (above ? (y ? px[o + i - row] : 0) : i < 4 ? 0 : px[o + i - 4]);
  }
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = 6;
  const chunk = (name, d) => { const c = new Uint8Array(d.length + 12), x = new DataView(c.buffer); x.setUint32(0, d.length); for (let i = 0; i < 4; i++) c[4 + i] = name.charCodeAt(i); c.set(d, 8); let k = ~0; for (let i = 4; i < d.length + 8; i++) k = CRC[(k ^ c[i]) & 255] ^ k >>> 8; x.setUint32(d.length + 8, ~k); return c; };
  return new Uint8Array(await new Blob([new Uint8Array(MARK), chunk('IHDR', head), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0))]).arrayBuffer());
}

/** Half as wide and high: each pixel the middle of four. */
export function half({ w, h, px }) {
  const W2 = Math.max(1, w >> 1), H2 = Math.max(1, h >> 1), out = new Uint8Array(W2 * H2 * 4);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const a = (y * 2 * w + x * 2) * 4, r = w > 1 ? 4 : 0, d = h > 1 ? w * 4 : 0; for (let k = 0; k < 4; k++) out[(y * W2 + x) * 4 + k] = px[a + k] + px[a + r + k] + px[a + d + k] + px[a + d + r + k] + 2 >> 2; }
  return { w: W2, h: H2, px: out };
}

/** One picture of a pack and its smaller copies (files[0] the picture, files[n] its copy n) as the .png files the engine can use. */
export async function fit(files, smaller) {
  if (!isPng(files[0])) {
    let levels = dds(files[0]);
    while (Math.max(levels[0].w, levels[0].h) > SIDE) levels = [half(levels[0])];
    if (smaller) while (levels.at(-1).w > 1 || levels.at(-1).h > 1) levels.push(half(levels.at(-1)));      // the game expects copies; without them far things shimmer
    return Promise.all((smaller ? levels : levels.slice(0, 1)).map(toPng));
  }
  const { w, h } = size(files[0]);
  let skip = 0; while (Math.max(w, h) >> skip > SIDE) skip++;
  if (!skip) return files;
  if (files.length > skip) return files.slice(skip);      // one of its own copies is small enough
  let p = await png(files[0]); while (skip--) p = half(p);
  return [await toPng(p)];
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data: { key, source, files, smaller } }) => {
    try {
      const b = []; for (const f of files) b.push(await read(source, f));
      const out = await fit(b, smaller); postMessage({ key, files: out }, [...new Set(out.map((x) => x.buffer))]);
    } catch (e) { postMessage({ key, error: e.message }); }
  };
}
