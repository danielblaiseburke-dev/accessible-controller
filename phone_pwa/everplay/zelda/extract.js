// Turns the player's game file into the engine's own format, off the page so the progress bar keeps moving.
// The engine starts its own helper threads from this same file: those only need the engine.
const ENGINE = '/engine/oot/';
// It wants helper threads by the number of cores, but has 8 ready and can't start more while it is busy: a phone with 10 cores would hang.
Object.defineProperty(navigator, 'hardwareConcurrency', { value: Math.min(navigator.hardwareConcurrency || 4, 5) });
if (self.name.startsWith('em-pthread')) importScripts(`${ENGINE}soh.js`);
else self.onmessage = async ({ data: { rom, version } }) => {
  try {
    const r = await fetch(`${ENGINE}assets/${version}.tar.gz`);
    if (!r.ok) throw new Error('A part of the engine is missing. Add the engine file again.');
    let body = new Uint8Array(await r.arrayBuffer());
    if (body[0] === 0x1f) body = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const said = [];
    self.Module = {
      locateFile: (f) => ENGINE + f,
      print: (t) => { said.push(t); if (said.length > 30) said.shift(); }, printErr: (t) => { said.push(t); if (said.length > 30) said.shift(); },
      onAbort: (e) => self.postMessage({ error: 'The game file couldn’t be prepared.', detail: [...said, e].join('\n') }),
      onRuntimeInitialized: async () => {
        try {
          const FS = Module.FS;
          FS.mkdirTree('/assets'); untar(body, FS); FS.writeFile('/rom.z64', rom);
          const code = await Module._everplay_extract();
          if (code === -1) return self.postMessage({ error: 'That file has been changed or is damaged, so the game can’t use it. Try another copy.' });
          if (code < 0) throw new Error('extract');
          const name = code === 1 ? 'oot-mq.o2r' : 'oot.o2r', out = FS.readFile(`/${name}`);
          self.postMessage({ name, out }, [out.buffer]);
        } catch (e) { self.postMessage({ error: 'The game file couldn’t be prepared.', detail: [...said, e?.stack || e].join('\n') }); }
      },
    };
    importScripts(`${ENGINE}soh.js`);
  } catch (e) { self.postMessage({ error: e.message }); }
};

function untar(b, FS) {
  const text = (o, n) => { let e = o; while (e < o + n && b[e]) e++; return new TextDecoder().decode(b.subarray(o, e)); };
  for (let o = 0; o + 512 <= b.length && b[o];) {
    const pre = text(o + 345, 155), path = `/assets/${pre ? `${pre}/` : ''}${text(o, 100)}`, size = parseInt(text(o + 124, 12), 8) || 0;
    if (b[o + 156] === 53) FS.mkdirTree(path); else { FS.mkdirTree(path.slice(0, path.lastIndexOf('/'))); FS.writeFile(path, b.slice(o + 512, o + 512 + size)); }
    o += 512 + Math.ceil(size / 512) * 512;
  }
}
