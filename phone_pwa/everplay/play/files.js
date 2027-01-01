// The player's files, kept inside the installed app and nowhere else: games, saves and places ("rom:firered", "save:firered",
// "place:firered", and ":before" copies of what a brought-in save replaced).
let opened;
const db = () => (opened ??= new Promise((ok, no) => {
  const r = indexedDB.open('everplay-files', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opened = null; no(r.error); };
}));
export async function get(name) {
  const d = await db();
  return new Promise((ok, no) => { const q = d.transaction('files').objectStore('files').get(name); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => no(q.error); });
}
/** Several files in one go: all of them are kept, or none. A null is removed. */
export async function put(files) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('files', 'readwrite', { durability: 'strict' }), s = t.objectStore('files');
    for (const [name, data] of Object.entries(files)) { if (data === null) s.delete(name); else s.put(data, name); }
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => no(t.error || new Error('the phone is out of room'));
  });
}
