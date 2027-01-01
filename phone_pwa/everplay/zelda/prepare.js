// The player's own Ocarina of Time file -> the engine's format, kept on the phone. Once, in a worker, so the page stays alive.
import { readRom } from './rom.js';
import * as keep from './keep.js';

/** Answers the file's version. Throws an Error the player can read, with what the engine said in `detail`. */
export async function prepare(bytes, progress, said) {
  const { rom, version } = readRom(bytes);
  said(`preparing ${version}`);
  const talk = new BroadcastChannel('everplay-extract'), worker = new Worker('/zelda/extract.js');
  talk.onmessage = ({ data: [n, of] }) => { if (of) progress(Math.min(1, n / of)); };
  progress(0);
  try {
    const { name, out } = await new Promise((ok, no) => {
      const fail = (text, detail) => no(Object.assign(new Error(text), { detail }));
      worker.onmessage = ({ data }) => (data.error ? fail(data.error, data.detail) : ok(data));
      worker.onerror = (e) => fail('The game file couldn’t be prepared.', e.message);
      worker.postMessage({ rom, version }, [rom.buffer]);
    });
    await navigator.storage.persist?.();
    try { await keep.put(name, out); } catch (e) { throw e.name === 'QuotaExceededError' ? new Error('The phone is too full. Free some space, then try again.') : e; }
    return version;
  } finally { worker.terminate(); talk.close(); }
}
