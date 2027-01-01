// Updates from Google Cloud: files.json lists every file with its fingerprint. Only changed files are fetched.
const META = 'everplay-meta';

const pointer = async () => (await (await (await caches.open(META)).match('/current'))?.text()) || '';
const list = async (cache) => { const r = cache && await (await caches.open(cache)).match('/files.json'); return r ? r.json() : null; };

export const version = async () => (await list(await pointer()))?.version || '';

/** Fetches a newer version if there is one. Answers true when one is ready to use. progress(0..1). */
export async function update(progress = () => {}) {
  const res = await fetch('/files.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`the server answered ${res.status}`);
  const copy = res.clone(), next = await res.json();
  const from = await pointer(), had = await list(from), to = `everplay-${next.version}`;
  if (had?.version === next.version) return false;
  const old = from && await caches.open(from), cache = await caches.open(to);
  const changed = next.files.filter((f) => had?.files.find((h) => h.path === f.path)?.hash !== f.hash);
  const total = changed.reduce((n, f) => n + f.size, 0) || 1;
  let got = 0;
  for (const f of next.files) {
    if (!changed.includes(f)) {
      const kept = await old.match(f.path);
      if (kept) { await cache.put(f.path, kept); continue; }
    }
    const r = await fetch(`${f.path}?${f.hash}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${f.path}: ${r.status}`);
    const parts = [], reader = r.body.getReader();
    for (let x; !(x = await reader.read()).done;) { parts.push(x.value); got += x.value.length; progress(Math.min(1, got / total)); }
    const bytes = await new Blob(parts).arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hash !== f.hash) throw new Error(`${f.path} didn't arrive whole`);
    const headers = new Headers(r.headers);
    headers.delete('content-encoding'); headers.delete('content-length');
    await cache.put(f.path, new Response(bytes, { headers }));
  }
  await cache.put('/files.json', copy);
  await (await caches.open(META)).put('/current', new Response(to));
  const sw = navigator.serviceWorker.controller;
  if (sw) await new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; sw.postMessage('moved', [c.port2]); setTimeout(ok, 1000); });
  for (const k of await caches.keys()) if (k !== META && k !== to && !k.startsWith('everplay-engine-')) await caches.delete(k);
  return true;
}
