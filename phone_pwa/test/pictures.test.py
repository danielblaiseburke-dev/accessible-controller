"""everplay/wii/picture.js against Pillow, which reads the same pictures with code of its own: python3 test/pictures.test.py"""
import io, os, random, struct, subprocess, tempfile
from pathlib import Path
from PIL import Image

HERE, N, rnd = Path(__file__).resolve().parent.parent, 256, random.Random(7)
JS = """import fs from 'fs'; const m = await import(process.argv[1]), d = process.argv[2];
for (const f of fs.readdirSync(d).filter((x) => x.startsWith('in-'))) { const b = new Uint8Array(fs.readFileSync(`${d}/${f}`)), p = f.endsWith('.dds') ? m.dds(b)[0] : await m.png(b); fs.writeFileSync(`${d}/raw-${f}`, p.px); fs.writeFileSync(`${d}/out-${f}.png`, await m.toPng(p)); }
const big = new Uint8Array(fs.readFileSync(`${d}/big.png`)), [small] = await m.fit([big], false); fs.writeFileSync(`${d}/small.png`, small);
const copies = await m.fit([new Uint8Array(fs.readFileSync(`${d}/in-bc7.dds`))], true); console.log(copies.length, copies.map((c) => m.size(c).w).join(' '));"""


def dds(code, block, blocks, dxgi=None):
    head = struct.pack("<4s7I44x", b"DDS ", 124, 0x1007, N, N, 0, 0, 1) + struct.pack("<2I4s5I", 32, 4, code, 0, 0, 0, 0, 0) + bytes(20)
    return head + (struct.pack("<5I", dxgi, 3, 0, 1, 0) if dxgi else b"") + b"".join(blocks(i) for i in range(N * N // 16))


with tempfile.TemporaryDirectory() as t:
    d, noise = Path(t), lambda n: rnd.randbytes(n)
    def seven(i):       # every mode as often as the others
        b = bytearray(noise(16)); m = i % 8; b[0] = (b[0] & ~((1 << m + 1) - 1) & 255) | 1 << m; return bytes(b)
    (d / "in-bc1.dds").write_bytes(dds(b"DXT1", 8, lambda i: noise(8)))
    (d / "in-bc2.dds").write_bytes(dds(b"DXT3", 16, lambda i: noise(16)))
    (d / "in-bc3.dds").write_bytes(dds(b"DXT5", 16, lambda i: noise(16)))
    (d / "in-bc7.dds").write_bytes(dds(b"DX10", 16, seven, 98))
    soft = Image.frombytes("RGBA", (37, 21), noise(37 * 21 * 4)).resize((90, 61))
    for mode in ("RGBA", "RGB", "L", "LA", "P", "1"):
        soft.convert(mode).save(d / f"in-{mode}.png")
    soft.convert("RGB").quantize(7).save(d / "in-few.png")
    soft.convert("L").convert("I;16").save(d / "in-deep.png")
    soft.resize((1100, 700)).save(d / "big.png")
    print(subprocess.run(["node", "--input-type=module", "-e", JS, str(HERE / "everplay/wii/picture.js"), t], check=True, capture_output=True, text=True).stdout.strip())
    for f in sorted(d.glob("in-*")):
        want = Image.open(f); want = want.convert("RGBA") if "deep" not in f.name else Image.merge("RGBA", [Image.frombytes("L", want.size, want.convert("I").tobytes()[1::4])] * 3 + [Image.new("L", want.size, 255)])
        for got in ((d / f"raw-{f.name}").read_bytes(), Image.open(d / f"out-{f.name}.png").convert("RGBA").tobytes()):
            off = max(abs(a - b) for a, b in zip(got, want.tobytes()))
            assert len(got) == len(want.tobytes()) and off == 0, f"{f.name}: differs by up to {off}"
    small = Image.open(d / "small.png"); assert small.size == (275, 175), small.size
print("ok: the same pictures as Pillow's")
