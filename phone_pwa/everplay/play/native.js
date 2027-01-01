// Gives Everplay's pages (voice_helper/web/phone/phone.js) what the Android app gives them: window.Native. The pages are the
// same ones, unchanged. What HomeActivity.java and Store.java do there, this does in the installed web app.
// Loaded before the pages, since they ask for the state at once; the camera, voice and games come in when first needed.
(() => {
  const top = window.matchMedia;
  if (!['fullscreen', 'standalone', 'minimal-ui'].some((m) => top(`(display-mode: ${m})`).matches)) { location.replace('/'); return; }      // an app, never a web page
  const GAMES = window.EVERPLAY_GAMES, OWN = ['words', 'modes', 'face', 'combos', 'hold_word', 'repeat_word', 'stop_words', 'swap', 'soundless'];
  const keep = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(`everplay.${k}`)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(`everplay.${k}`, JSON.stringify(v)) };
  const tell = (what, data = {}) => setTimeout(() => window.everplay?.on(what, data));
  const part = (name) => import(`/play/${name}.js`);

  // ---- the log: one line an event, to find out why something didn't work. Kept on the phone until it is sent by hand.
  const lines = [];
  const stamp = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 23).replace('T', ' ');
  let unsaved = false;
  function log(what, detail = '') { lines.push(`${stamp()} ${what} ${detail}`); if (lines.length > 20000) lines.splice(0, 5000); unsaved = true; }
  const saveLog = async () => { if (!unsaved) return; unsaved = false; (await part('files')).put({ log: lines.join('\n') }).catch(() => {}); };
  const earlier = part('files').then((f) => f.get('log')).then((old) => { if (old) lines.unshift(...old.split('\n').slice(-15000)); }, () => {});
  earlier.then(() => setInterval(saveLog, 5000));
  addEventListener('error', (e) => log('error', `page: ${e.message} ${e.filename}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => log('error', `page: ${e.reason?.stack || e.reason}`));
  part('../report').then((r) => r.start(keep.get('version', ''))).catch(() => {});

  // ---- games and the player's own controls for them
  function games() {
    const all = structuredClone(GAMES), own = keep.get('controls', {});
    for (const [id, g] of Object.entries(all)) for (const k of OWN) if (own[id] && k in own[id]) g[k] = own[id][k];
    return all;
  }
  const profile = () => keep.get('player', {});

  // ---- permissions: the pages ask in the middle of things, so the last known answer is at hand
  const may = keep.get('allowed', { camera: false, mic: false });
  const setMay = (k, v) => { if (may[k] === v) return; may[k] = v; keep.set('allowed', may); };
  for (const [k, name] of [['camera', 'camera'], ['mic', 'microphone']]) {
    navigator.permissions?.query({ name }).then((p) => { const look = () => setMay(k, p.state === 'granted'); look(); p.onchange = () => { look(); follow(); }; }, () => {});
  }
  async function ask(what) {
    try { (await navigator.mediaDevices.getUserMedia(what)).getTracks().forEach((t) => t.stop()); return true; } catch (e) { log('allow', `${Object.keys(what)}: ${e.name}`); return false; }
  }

  // ---- camera and microphone: on only while a screen that needs them is open
  let eye, ear, view = null, points = false, want = [], take = null, every = 0, playing = null;
  const shown = () => document.visibilityState === 'visible';
  async function follow() {
    if (view && may.camera && shown() && !playing) {
      const { Eye } = await part('eye');
      eye ??= new Eye({ frame: (f) => tell('frame', f), status: (s) => { log('camera', s); tell('camera', { status: s }); } });
      if (!view || playing) return;
      eye.points = points;
      await eye.start();
      if (view && eye.wanted) eye.show(...view);
    } else eye?.stop();
    if ((want.length || take) && may.mic && shown() && !playing) {
      const e = await theEar();
      if ((want.length || take) && !playing && shown()) e.start();
    } else ear?.stop(playing !== null || !shown());
  }
  async function theEar() {
    const { Ear } = await part('ear');
    return (ear ??= new Ear({
      partial: (t) => hear(t, false), done: (t) => hear(t, true),
      level: (v) => { if (take && every++ % 2 === 0) tell('level', { v: Math.round(v * 100) / 100 }); },
      status: (s) => { log('voice', s); tell('mic', { status: s }); },
    }));
  }
  // One take of one word for the set-up page: what was heard, and whether it was the word. Otherwise: steering the pages.
  async function hear(text, done) {
    if (!take) { if (done && text) tell('heard', { text }); return; }
    const t = take, said = text.replaceAll('[talk]', '').replaceAll('[unk]', '').trim(), late = ++t.blocks > 120;       // six seconds without a word
    if (!done && !late) { if (said) t.guesses.push(said); return; }
    if (!said && !late) return;
    take = null;
    const { judge } = await part('core'), r = judge(t.word, t.guesses, text);
    log('voicetake', `${t.word} heard '${r.heard}' ${r.ok}`);
    tell('voiceTake', { word: t.word, ...r, talk: !said && !!text });
  }

  // ---- the player's own game files: checked first, so a wrong file is told at once
  const box = Object.assign(document.createElement('input'), { type: 'file', hidden: true });
  let picking;
  box.onchange = () => { const f = box.files[0]; box.value = ''; if (f && picking) add(picking, f); };
  // Ocarina of Time takes two files, in any order: its engine (a pack we may not put online), then the player's own game file,
  // which is turned into the engine's own format once. Only that is kept, on this phone.
  const zelda = { pack: keep.get('engine:oot', ''), game: !!keep.get('have', {}).oot };
  async function addZelda(file) {
    const { unzip, keep: keepPack } = await part('pack'), head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    let rom = file;
    if (head[0] === 0x50 && head[1] === 0x4B) {
      const inside = await unzip(file);
      if (inside.some((f) => f.name === 'pack.json')) {
        tell('busy', { text: 'Adding the engine…' });
        await (await navigator.serviceWorker?.getRegistration())?.update().catch(() => {});       // older copies of sw.js don't know engines
        zelda.pack = await keepPack(inside, 'oot');
        keep.set('engine:oot', zelda.pack);
        navigator.storage?.persist?.();
        log('add', `oot engine ${zelda.pack}`);
        tell('busy', { text: '' }); tell('added', { id: 'oot' });
        return;
      }
      rom = inside.find((f) => /\.[zvn]64$/i.test(f.name));
      if (!rom) throw new Error('There is no Nintendo 64 game in that zip file.');
    }
    if (!zelda.pack) throw new Error('First add the engine file, Everplay-Ocarina.zip.');
    if (rom.size > 80 * 1048576) throw new Error('That file is too big to be Ocarina of Time.');
    const { prepare } = await import('/zelda/prepare.js');
    const version = await prepare(rom === file ? new Uint8Array(await file.arrayBuffer()) : await rom.read(), (p) => tell('busy', { text: `Getting the game ready: ${Math.round(p * 100)}%. Keep Everplay open. This happens once.` }), (l) => log('engine', l));
    zelda.game = true;
    keep.set('have', { ...keep.get('have', {}), oot: true });
    log('add', `oot ${version}`);
    tell('busy', { text: '' }); tell('added', { id: 'oot' });
  }

  async function add(id, file) {
    tell('busy', { text: 'Copying your game…' });
    let problem = '';
    try {
      if (id === 'oot') return await addZelda(file);
      const files = await part('files'), save = id.endsWith(':save'), game = save ? id.slice(0, -5) : id, bytes = new Uint8Array(await file.arrayBuffer());
      if (save) {
        // The usual sizes of a Game Boy Advance save, with a clock's few extra bytes.
        if (bytes.length < 512 || bytes.length > 131072 + 64) problem = 'That isn’t a Game Boy Advance save file.';
        else await files.put({ [`save:${game}:before`]: await files.get(`save:${game}`), [`place:${game}:before`]: await files.get(`place:${game}`), [`save:${game}`]: bytes, [`place:${game}`]: null });
      } else {
        const code = String.fromCharCode(...bytes.slice(0xAC, 0xB0));
        if (bytes[0] === 0x50 && bytes[1] === 0x4B) problem = 'That file is zipped. Unzip it first.';
        else if (bytes[0xB2] !== 0x96) problem = 'That isn’t a Game Boy Advance game file.';
        else if (!GAMES[game].codes.includes(code)) problem = `That’s a different game (${code.replace(/[^A-Z0-9]/g, '?')}).`;
        else { await files.put({ [`rom:${game}`]: bytes }); keep.set('have', { ...keep.get('have', {}), [game]: true }); navigator.storage?.persist?.(); }
      }
    } catch (e) { problem = id === 'oot' ? e.message : `The file couldn’t be copied: ${e.message}`; if (e.detail) log('error', e.detail); }
    log('add', `${id} ${problem || 'ok'}`);
    tell('busy', { text: '' });
    tell(problem ? 'problem' : 'added', { id, text: problem });
  }

  /** Games are played sideways, full screen, whichever way the phone is held (as GbaActivity and ZeldaActivity). Answers how to undo it.
   *  An installed full-screen app may turn itself; where Chrome wants its own full screen for that, it gets it, which takes a tap. */
  function sideways() {
    const turn = screen.orientation, page = document.documentElement;
    let over = false, said = '', full = false;
    const note = (s) => { if (s !== said) log('screen', said = s); };
    async function go() {
      if (over || document.hidden) return;
      try { await turn.lock('landscape'); } catch (first) {
        try {
          if (!document.fullscreenElement) { await page.requestFullscreen({ navigationUI: 'hide' }); full = true; }
          if (!over) await turn.lock('landscape');
        } catch { if (!over) note(`can't be turned sideways: ${first.name} ${first.message}`); return; }
      }
      if (over) undo(); else note('sideways');
    }
    const undo = () => { try { turn.unlock(); } catch { /* wasn't locked */ } if (full && document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
    const again = () => { if (said !== 'sideways' || (full && !document.fullscreenElement)) go(); };
    const back = () => { if (!document.hidden) go(); };
    addEventListener('pointerup', again, true); document.addEventListener('visibilitychange', back);
    go();
    return () => { over = true; removeEventListener('pointerup', again, true); document.removeEventListener('visibilitychange', back); undo(); };
  }

  async function start(id) {
    if (!keep.get('have', {})[id] || (id === 'oot' && !zelda.pack)) return;
    await run(id, id === 'oot' ? 'zelda' : 'game', games()[id]);
  }
  async function run(id, kind, game, more = {}) {
    if (playing) return;
    playing = id;
    const upright = sideways();         // first, while the tap on Play still counts
    await follow();
    try { await (await part(kind)).play(id, { game, profile: profile(), may, log, ...more }); } catch (e) {
      log('error', `game: ${e.stack || e}`);
      tell('problem', { id, text: `The game couldn’t start: ${e.message}` });
    }
    playing = null;
    upright();
    saveLog();
    follow();
    tell('resume');
  }

  // Wii games: the part underneath, which no page of Everplay uses yet. Controls changed for one game are kept as for any other.
  const wii = {
    games: async () => (await import('/wii/keep.js')).games(),
    async add(file, progress) { const id = await (await import('/wii/keep.js')).add(file, progress); log('add', `${id} ok`); return id; },
    remove: async (id) => (await import('/wii/keep.js')).remove(id),
    /** A texture pack for a game that was added: a .zip, or the Files of a folder. */
    textures: { add: async (id, source, progress) => { const r = await (await import('/wii/packs.js')).add(id, source, progress); log('add', `${id} ${r.added} textures, ${r.left} left out, ${(r.size / 1048576).toFixed(0)} MB`); return r; }, remove: async (id) => (await import('/wii/packs.js')).remove(id) },
    async play(id, held = 'nunchuk', more = {}) {
      const { WII } = await import('/wii/controls.js'), { [id]: about } = await wii.games();
      if (about) await run(id, 'wii', { ...WII[held], name: about.title, ...keep.get('controls', {})[id] }, more);
    },
  };

  const LATER = { echoes: 'Playing on the Switch isn’t in this version of Everplay yet.' };
  let leaving = false;
  window.Native = {
    state: () => JSON.stringify({ profile: profile(), games: games(), have: Object.fromEntries(Object.keys(GAMES).map((g) => [g, !!keep.get('have', {})[g] && (g !== 'oot' || !!zelda.pack)])), zelda, version: keep.get('version', ''), ...may }),
    save: (p) => keep.set('player', JSON.parse(p)),
    async saveControls(id, controls) {
      if (!GAMES[id]) return;
      const given = JSON.parse(controls), own = Object.fromEntries(OWN.filter((k) => k in given).map((k) => [k, given[k]]));
      // The Controls page knows Ocarina of Time as any Nintendo 64 game, without words for its shield, items or moves: those stay.
      if (id === 'oot') for (const k of ['words', 'modes', 'combos']) if (own[k] && Object.keys(given.words || {}).length) own[k] = { ...GAMES.oot[k], ...own[k] };
      try { new (await part('core')).Controls({ ...GAMES[id], ...own }); } catch (e) { log('error', `controls for ${id}: ${e.message}`); return; }      // names a button the game can't press
      keep.set('controls', { ...keep.get('controls', {}), [id]: own });
    },
    cloudState: () => JSON.stringify({ on: false }),          // accounts come with their server
    track: (event, props) => log('event', `${event} ${props || ''}`),
    share: (text) => navigator.share?.({ text }).catch(() => {}),
    reload: () => location.reload(),
    async allow() {
      if (await ask({ video: { facingMode: 'user' }, audio: true })) { setMay('camera', true); setMay('mic', true); } else { setMay('camera', await ask({ video: true })); setMay('mic', await ask({ audio: true })); }
      tell('allowed', { ...may });
      follow();
    },
    settings() {},
    camera(x, y, w, h) { view = w > 0 ? [x, y, w, h] : null; if (view && eye?.wanted) eye.show(...view); follow(); },
    points(on) { points = on; if (eye) eye.points = on; },
    async listen(list) {
      want = JSON.parse(list); take = null;
      if (want.length && may.mic && shown()) (await theEar()).words(want);
      follow();
    },
    async voiceTake(word, list) {
      const { Controls } = await part('core');
      // Listens for every word a game can use, as when playing, or the test would be too easy.
      want = [...new Set([...JSON.parse(list), word, ...Object.values(games()).flatMap((g) => new Controls(g).vocabulary())])];
      const e = await theEar();
      e.words(want);
      take = { word, guesses: [], blocks: 0 };
      follow();
    },
    play(id) { if (LATER[id]) tell('problem', { id, text: LATER[id] }); else start(id); },
    pick(id) { if (LATER[id]) { tell('problem', { id, text: LATER[id] }); return; } picking = id; box.click(); },
    log, wii,
    async sendLog() {
      const file = new File([lines.join('\n')], 'everplay-log.txt', { type: 'text/plain' });
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
    },
    close() { leaving = true; },         // a web app can't close itself: the next back gesture leaves it
  };

  // ---- the phone's back gesture goes one page back inside Everplay; on the home page it leaves
  const trap = () => { if (history.state !== 'in') history.pushState('in', ''); };
  addEventListener('pointerdown', trap);
  addEventListener('popstate', () => {
    leaving = false;
    if (window.EverplayBack) window.EverplayBack(); else tell('back');
    setTimeout(() => { if (!leaving) trap(); }, 50);
  });

  let lock;
  const awake = async () => { try { if (shown()) lock = await navigator.wakeLock?.request('screen'); } catch { /* low battery */ } };
  document.addEventListener('visibilitychange', () => { follow(); saveLog(); if (shown()) { awake(); if (!playing) tell('resume'); } });
  addEventListener('DOMContentLoaded', () => {
    document.body.append(box);
    awake();
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
    const insets = () => { const s = getComputedStyle(probe), n = (k) => parseFloat(s[`padding${k}`]) || 0; tell('insets', { top: n('Top'), bottom: n('Bottom'), left: n('Left'), right: n('Right') }); };
    insets(); addEventListener('resize', insets);
  });
  log('open', `${keep.get('version', '')} ${navigator.userAgent}`);
})();
