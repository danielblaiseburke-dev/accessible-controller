// Preview only: stands in for the local engine so the app runs as a plain web page.
// Speech, the virtual controller and updates are simulated; typed words act like spoken ones.
"use strict";
(() => {
  const DATA = window.PREVIEW_DATA;
  const profiles = DATA.profiles;                 // id -> {id, name, config}
  const app = { active_profile: DATA.active, auto_listen: true, mic: null, auto_update: true, open_at_login: false, big_text: false, rom_folder: "C:\\Games\\ROM", mgba_path: "", rom_links: {}, save_screens: true };
  // The phone app (Daniel, 30 Dec, UI check): these pages are its own, so the profiles are kept on the phone between
  // launches, and a game the phone plays itself starts from that game's own controls, so its first save changes nothing.
  const PHONE = !!(window.EVERPLAY_PHONE && window.Native);
  const KEPT = "everplay.phone.profiles";
  if (PHONE) {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(KEPT)); } catch { kept = null; }
    if (kept?.profiles) { for (const k of Object.keys(profiles)) delete profiles[k]; Object.assign(profiles, kept.profiles); if (profiles[kept.active]) app.active_profile = kept.active; }
    else {
      let games = {};
      try { games = JSON.parse(window.Native.state()).games || {}; } catch { games = {}; }
      const idOf = (n) => (/fire ?red/i.test(n || "") ? "firered" : /leaf ?green/i.test(n || "") ? "leafgreen" : /minish cap/i.test(n || "") ? "minish" : /ship of harkinian/i.test(n || "") ? "oot" : null);
      const SIGNAL = { smile_left: "mouthSmileLeft", smile_right: "mouthSmileRight", brows_up: "browInnerUp", pucker: "mouthPucker" };
      for (const pr of Object.values(profiles)) {
        const g = games[idOf(pr.config.game?.name)];
        if (!g?.words) continue;
        pr.config.buttons = { ...g.words };
        if (g.modes) pr.config.modes = { ...g.modes };
        const h = g.face?.head || {}, gs = g.face?.gestures || {};
        pr.config.face = { ...(pr.config.face || {}), head: { ...(pr.config.face?.head || {}), mode: h.mode || "off", roll: h.roll || "off", invert_x: !!h.invertX, invert_y: !!h.invertY,
          deadzone_deg: h.deadzoneDeg ?? 5, range_deg: h.rangeDeg ?? 14, smoothing: h.smoothing ?? 0.5, curve: h.curve ?? 1, dpad_level: h.dpadLevel ?? 0.6 },
          gestures: Object.fromEntries(Object.entries(gs).filter(([n]) => SIGNAL[n.split("#")[0]]).map(([n, x]) => [n, { signal: SIGNAL[n.split("#")[0]], button: x.button, mode: x.mode || "tap", min_ms: x.minMs ?? 120, prompt: x.does || "" }])) };
        if (g.combos) pr.config.combos = Object.fromEntries(Object.entries(g.combos).map(([w, k]) => [w, { mode: k.mode || "sequence", trigger: k.trigger || "voice", label: k.does || "",
          source: "official", does: k.does || "", buttons: [...new Set((k.steps || []).flatMap((x) => x.buttons || []))], steps: (k.steps || []).map((x) => ({ buttons: x.buttons || [], ms: x.ms || 120 })) }]));
      }
    }
  }
  const keepProfiles = () => { if (PHONE) try { localStorage.setItem(KEPT, JSON.stringify({ profiles, active: app.active_profile })); } catch { /* full */ } };
  const st = { listening: true, asleep: false, app_mode: false, down: new Set(), held: new Set(), repeating: null, training: false };
  const NAV = ["up", "down", "left", "right", "next", "previous", "select", "back", "help", "home", "play", "library", "controls", "learn", "combos", "profiles", "voice", "calibrate", "settings", "admin", "game"];
  const SHAPES = { playstation: "playstation", xbox: "xbox", switch: "switch", nintendo: "n64", gameboy: "gameboy", gamecube: "gamecube", cube: "gamecube" };
  const listeners = {};
  const emit = (kind, data) => (listeners[kind] || []).forEach((f) => f({ data: JSON.stringify(data) }));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const prof = () => profiles[app.active_profile];
  const cfg = () => prof().config;

  const consolesFor = (p) => { const pid = p.config.game?.platform_id, all = Object.entries(DATA.console_platforms);
    return pid === undefined ? [p.config.output?.console || "xbox"] : all.filter(([, ids]) => ids.includes(pid)).map(([c]) => c); };
  function list() {
    return Object.values(profiles).map((p) => ({ id: p.id, name: p.name, console: p.config.output?.console || "xbox", consoles: consolesFor(p),
      words: Object.keys(p.config.buttons || {}).length + Object.keys(p.config.combos || {}).length, combos: Object.keys(p.config.combos || {}).length, updated: 0,
      game: p.config.game?.name, platform: p.config.game?.platform_short, controller: p.config.game?.controller_name, cover: p.config.game?.cover || null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  function vocab() {
    const c = cfg(), l = c.listening || {}, h = c.hold || {};
    return [...Object.keys(c.buttons || {}), ...Object.keys(c.combos || {}), h.word ?? "go", ...(h.stop_words || ["stop"]),
      (c.movement || {}).step_word ?? "step", (c.repeat || {}).word ?? "skip", l.sleep_word ?? "sleep", l.wake_word ?? "wake", l.app_word ?? "controller", aiWord()].filter(Boolean).sort();
  }
  // AI Assist, pretended: walks right, up, then presses A. Any other word takes over, as in the app.
  const ai = { state: "idle", text: "" };
  let aiSteps = [];
  function aiWord() { const c = cfg(); return /firered|leafgreen/.test(String(c.game?.name || "").toLowerCase().replace(/[^a-z]/g, "")) ? (c.listening || {}).assist_word ?? "assist" : ""; }
  function aiSay(s, text) { ai.state = s; ai.text = text; emit("assist", { word: aiWord(), ...ai }); }
  function aiCancel() { aiSteps.forEach(clearTimeout); aiSteps = []; if (ai.state === "working" || ai.state === "listening") { releaseAll(); aiSay("stopped", ai.state === "working" ? "You took over" : "Stopped"); } }
  function aiDo(text) {
    if (/defeat|beat|fight|win|attack|combo|move/.test(text)) {
      const n = (text.match(/\b(one|two|three|four|[1-4])\b/g) || []).map((w) => ({ one: 1, two: 2, three: 3, four: 4 }[w] || w));
      aiSay("working", n.length ? `Fighting with ${n.length > 1 ? "combos" : "combo"} ${n.join(" and ")}` : "Fighting");
      aiSteps = [600, 1400, 2600, 3400].map((ms) => setTimeout(() => tap("A"), ms)).concat(setTimeout(() => { aiSteps = []; aiSay("done", "The battle is over"); }, 4400));
      return;
    }
    const m = text.match(/^(?:go (?:and )?)?(talk|speak|walk|go)? ?(?:to )?(that person|this person|the person.*|him|her|them|(?:the|that) (?:man|woman|boy|girl|nurse|clerk)|(?:the )?other one)$/);
    if (!m) return aiSay("failed", "I didn't understand that");
    aiSay("working", `${/talk|speak/.test(text) || !m[1] ? "Talking" : "Going"} to ${/nurse|clerk|man|woman|boy|girl/.test(m[2]) ? m[2] : "that person"}`);
    aiSteps = [setTimeout(() => hold("DPAD_RIGHT"), 300), setTimeout(() => hold("DPAD_UP"), 1900), setTimeout(() => { releaseAll(); tap("A"); }, 3100), setTimeout(() => { aiSteps = []; aiSay("done", "Talking"); }, 3500)];
  }
  // Combos by game progress, pretended: only ticks, as there is no game to look at.
  const had = {};       // profile -> what was ticked
  function progress() {
    const p = (DATA.progress || {})[app.active_profile];
    if (!p) return null;
    const mine = new Set(had[app.active_profile] || []);
    for (const u of [...mine]) p.earlier[u].forEach((e) => mine.add(e));
    return { items: p.items.map((i) => ({ ...i, have: mine.has(i.id) })), combos: p.combos.map((c) => {
      const missing = p.needs[c.id].filter((n) => !mine.has(n)).map((n) => p.items.find((i) => i.id === n).name);
      return { ...c, missing, unlocked: !missing.length, on: !missing.length && c.own_word && !c.clash };
    }) };
  }
  function snapshot() {
    return { listening: st.listening, asleep: st.asleep, app_mode: st.app_mode, dictating: !!st.dictating, nav_words: NAV, listen_error: null, pad_error: null,
      progress: progress(), assist: { word: aiWord(), ...ai }, profile: clone(prof()), profiles: list(), app: { ...app }, down: [...st.down], held: [...st.held], repeating: st.repeating,
      vocabulary: vocab(), training: st.training, face: faceSnap(), update: { state: "current", latest: "app-v1.0.0-b27" }, library: romLibrary() };
  }
  // Preview: every game with a profile has its file in the games folder, plus two files not set up yet.
  // Like the Surface's games folder: seven game files, all with profiles; plus (to show the rule)
  // one file that has no profile yet, which "needs to be added". Empty when no folder is chosen.
  const SURFACE = ["Pokémon FireRed Version", "Pokémon LeafGreen Version", "The Legend of Zelda: The Minish Cap",
    "The Legend of Zelda: A Link to the Past & Four Swords", "Kirby: Nightmare in Dream Land",
    "The Legend of Zelda: Oracle of Seasons", "Super Mario World: Super Mario Advance 2", ...(DATA.extra || [])];
  function romLibrary() {
    const ok = !!app.rom_folder, have = new Set(list().map((p) => p.game).filter(Boolean));
    const names = ok ? SURFACE.filter((n) => have.has(n)) : [];
    const now = Date.now() / 1000;
    return { folder: app.rom_folder || "", folder_ok: ok, mgba: "C:\\Program Files\\mGBA\\mGBA.exe", count: ok ? SURFACE.length + 1 : 0,
      games: Object.fromEntries(names.map((n, i) => [n, { file: `${n}.gba`, system: "gba", states: i === 0 ? [{ slot: 1, time: now - 3600 }] : [], save_time: i === 0 ? now - 5 * 86400 : null }])),
      unmatched: ok ? [{ file: "Metroid Fusion (USA).gba", title: "METROID4USA", code: "AMTE", name: "Metroid Fusion" }] : [] };
  }
  const state = () => { keepProfiles(); emit("state", snapshot()); };
  const pad = () => emit("pad", { down: [...st.down], held: [...st.held], repeating: st.repeating });
  const groupOf = (b) => (/^(DPAD|LSTICK|RSTICK)_/.exec(b) || [])[1];

  let jobs = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); jobs.push(t); };
  function releaseAll() { jobs.forEach(clearTimeout); jobs = []; st.down.clear(); st.held.clear(); st.repeating = null; pad(); }
  function tap(b, ms = 180) {
    const g = groupOf(b);
    if (g) for (const o of [...st.held]) if (groupOf(o) === g && o !== b) { st.held.delete(o); st.down.delete(o); }
    st.down.add(b); pad();
    later(() => { if (!st.held.has(b)) { st.down.delete(b); pad(); } }, ms);
  }
  function hold(b) {
    const g = groupOf(b);
    if (g) for (const o of [...st.held]) if (groupOf(o) === g) { st.held.delete(o); st.down.delete(o); }
    st.down.add(b); st.held.add(b); pad();
  }
  function action(text) { emit("action", { text, source: "typed", t: Date.now() / 1000 }); }

  let pending = null, lead = null, said = null, saidHeld = false, joined = null, count = 0, last = null;
  function word(w) {
    const c = cfg(), l = c.listening || {}, h = c.hold || {};
    const join = joined; joined = null;      // what "a hold" just did; "a hold b" in one go means "hold b"
    const stops = h.stop_words || ["stop"];
    if (st.app_mode) {
      if (w === "game" || w === (l.app_word ?? "controller")) { st.app_mode = false; action("back to the game"); return state(); }
      if (NAV.includes(w)) emit("nav", { cmd: w });
      else if (SHAPES[w]) emit("nav", { cmd: "console", shape: SHAPES[w] });
      return;
    }
    if (st.asleep) { if (w === (l.wake_word ?? "wake")) { st.asleep = false; action("listening again"); state(); } return; }
    if (w === (l.app_word ?? "controller")) { releaseAll(); st.app_mode = true; action("steering the app"); return state(); }
    if (w === (l.sleep_word ?? "sleep")) { releaseAll(); st.asleep = true; action("paused"); return state(); }
    const own = new Set([...Object.keys(c.buttons || {}), ...Object.keys(c.combos || {})]), x = c.special || {};
    const sw = (k, d) => { const v = k in x ? x[k] : d; return v && !(own.has(v) && !(k in x)) ? v : ""; };
    const NUM = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
    const countFor = (b) => (c.counts || {})[b] || x.count || "off";
    const repeatN = (b, times, wait = false) => {
      const o = (c.repeat_buttons || {})[b] || {}, every = Math.max(o.every_ms ?? (c.repeat || {}).every_ms ?? 300, 200);
      let n = 0; st.repeating = b;
      const loop = () => { if (st.repeating !== b) return; tap(b, 140); n += 1; if (times && n >= times) { st.repeating = null; return pad(); } later(loop, every); };
      if (wait || st.down.has(b)) later(loop, every); else loop();   // just pressed: leave a gap so each press counts
      return action(times ? `press ${b} ×${times}` : `repeat ${b}`);
    };
    const letGo = (b) => { if (st.repeating === b) st.repeating = null; st.held.delete(b); st.down.delete(b); pad(); return action(`let go of ${b}`); };
    if (stops.includes(w)) { pending = said = null; count = 0; last = null; releaseAll(); return action("release all"); }
    const ew = (c.end_words || {})[w];
    if (ew) { pending = said = last = null; return letGo(typeof ew === "string" ? ew : ew.button); }
    if (NUM.includes(w) && !(c.buttons || {})[w]) {
      const n = NUM.indexOf(w) + 1;
      if (last) { const [lb, done] = last; last = null; return done === 0 ? repeatN(lb, n) : n > done ? repeatN(lb, n - done, true) : undefined; }
      count = n; return;
    }
    const doWay = (way, b) => {
      if (way === "release") return letGo(b);
      const ms = ((c.timing || {})[b] || {}).hold_ms;
      if (way === "hold") { hold(b); if (ms) later(() => { if (st.held.has(b)) { st.held.delete(b); st.down.delete(b); pad(); } }, ms); return action(`hold ${b}${ms ? ` for ${ms} ms` : ""}`); }
      if (["after", "both"].includes(countFor(b))) last = [b, 0];
      return repeatN(b, ((c.repeat_buttons || {})[b] || {}).times || 0);
    };
    const shared = (w) => (c.phrases || {})[w] || { [sw("release", "release")]: { way: "release" }, [sw("repeat", "repeat")]: { way: "repeat" }, [sw("hold", "hold")]: { way: "hold" }, [h.word ?? "go"]: { way: "hold" } }[w];
    const all = c.button_words || {}, words = Object.values(all).flatMap((own) => Object.entries(own).flatMap(([way, ws]) => Object.entries(ws).map(([x, order]) => ({ x, way, order }))));
    const phraseFor = (w, b) => {      // what a word does with this button: its own words, else the ones for every button
      for (const [way, ws] of Object.entries(all[b] || {})) if (ws[w]) return { way, order: ws[w] };
      const p = shared(w); return p && (!p.button || p.button === b) && !(all[b] || {})[p.way] ? { way: p.way, order: p.order || "both" } : null;
    };
    const goesBefore = (w, b) => { const p = phraseFor(w, b); return !!p && p.order !== "after"; };
    if (shared(w) || words.some((p) => p.x === w)) {
      const p = said && phraseFor(w, said);
      if (p && p.order !== "before") { const b = said; pending = said = null; if (p.order === "both") joined = [w, p.way, b, p.way !== "release" && !saidHeld]; return doWay(p.way, b); }
      const first = shared(w) && shared(w).order !== "after" ? shared(w).way : words.find((p) => p.x === w && p.order !== "after")?.way;
      if (first) { pending = first; lead = w; }
      return;
    }
    if (w === ((c.movement || {}).step_word ?? "step")) { pending = "step"; lead = null; return; }
    if (w === ((c.repeat || {}).word ?? "skip")) {
      const b = ((c.repeat || {}).button || "A").toUpperCase(), every = (c.repeat || {}).every_ms || 300;
      releaseAll(); st.repeating = b;
      const loop = () => { if (st.repeating !== b) return; tap(b, 140); later(loop, Math.max(every, 200)); };
      loop(); return action(`repeat ${b}`);
    }
    const known = progress()?.combos.find((x) => x.on && x.word === w);
    const combo = (c.combos || {})[w] || known?.combo;
    if (combo) {
      pending = said = null;
      if (combo.mode === "sequence") {
        let t = 0;
        for (const s of combo.steps) { const bs = s.buttons || []; const ms = Math.max(s.ms, 120);
          later(() => { bs.forEach((b) => st.down.add(b)); pad(); }, t);
          later(() => { bs.forEach((b) => st.held.has(b) || st.down.delete(b)); pad(); }, t + ms); t += ms + 40; }
        return action(`sequence ${w}`);
      }
      combo.buttons.forEach((b) => (combo.mode === "hold" ? hold(b) : tap(b)));
      return action(`${combo.mode === "hold" ? "hold" : "press"} ${combo.buttons.join(" + ")}`);
    }
    const b = (c.buttons || {})[w];
    if (!b) return;
    let p = pending; pending = null;
    if (p && lead && !goesBefore(lead, b)) p = null;
    if (join && goesBefore(join[0], b)) { p = join[1]; if (join[3] && join[2] !== b) letGo(join[2]); }
    lead = null; said = p ? null : b; saidHeld = false;
    const cnt = count; count = 0; last = null;
    if (p === "release") return doWay("release", b);
    if (cnt && ["before", "both"].includes(countFor(b))) return repeatN(b, cnt);
    const walk = (c.movement || {}).directions_walk ?? true;
    let mode = p === "step" ? "tap" : p || (c.word_modes || {})[w] || (c.modes || {})[b] || (walk && groupOf(b) ? "hold" : "tap");
    if (mode === "toggle") mode = "hold";
    saidHeld = mode === "hold";
    if (mode === "hold" || mode === "repeat") return doWay(mode, b);
    const tm = (c.timing || {})[b] || {};
    const len = tm.press_ms || 180, times = tm.times || 1, gap = tm.gap_ms || 200;
    if (["after", "both"].includes(countFor(b))) last = [b, times];
    for (let i = 0; i < times; i++) later(() => tap(b, len), i * (len + gap));
    action(times > 1 ? `press ${b} ×${times}` : `press ${b}`);
  }
  function typed(text) {
    text = String(text || "").toLowerCase().trim();
    emit("heard", { kind: "final", text, typed: true });
    if (st.app_mode && st.dictating) {
      const CMD = { done: "done", finished: "done", cancel: "cancel", delete: "delete", clear: "clear" };
      let buf = [];
      for (const w of text.split(/\s+/).filter(Boolean)) {
        if (!CMD[w]) { buf.push(w); continue; }
        if (buf.length) { emit("dictation", { text: buf.join(" ") }); buf = []; }
        emit("dictation", { cmd: CMD[w] });
        if (CMD[w] === "done" || CMD[w] === "cancel") { st.dictating = false; state(); return; }
      }
      if (buf.length) emit("dictation", { text: buf.join(" ") });
      return;
    }
    pending = lead = said = joined = last = null; count = 0;
    if (!st.app_mode && !st.asleep) {
      const w = aiWord(), t = text.replace(/[,.]/g, "").trim();
      const waiting = ai.state === "listening";
      if (w && (t === w || t.startsWith(w + " "))) {
        aiCancel(); releaseAll();
        if (t === w) return aiSay("listening", "What should I do?");
        return aiDo(t.slice(w.length + 1));
      }
      if (waiting && t !== "stop") return aiDo(t);
      aiCancel();
    }
    if (st.app_mode) { text = text.replace("game boy", "gameboy").replace("game cube", "gamecube").replace(/nintendo switch/, "switch"); }
    text.split(/\s+/).filter(Boolean).forEach(word);
  }

  // A gently moving microphone meter while "listening".
  setInterval(() => { if (st.listening) emit("level", st.asleep ? 0.03 : Math.max(0, 0.15 + Math.sin(Date.now() / 300) * 0.1 + Math.random() * 0.15)); }, 120);

  function slug(name) { let s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "profile", n = 2, b = s; while (profiles[s]) s = `${b}-${n++}`; return s; }

  const fold = (t) => String(t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const GAMES = DATA.games || [];
  const mgba = { found: true, done: false, running: false, path: "C:\\Users\\you\\AppData\\Roaming\\mGBA\\config.ini",
    mapping: "Xbox A → GBA A, B → B, LB → L, RB → R, Back → Select, Start → Start, d-pad → d-pad" };
  const gstatus = { ready: false, games: 0, updated: null, origin: "built-in list", stale: true, error: "No game catalog published yet." };
  const vkeys = {}; let vprov = "groq";
  const vstatus = () => ({ provider: vprov, ready: !!vkeys[vprov], providers: [
    { id: "groq", name: "Groq (free)", saved: !!vkeys.groq, hint: vkeys.groq ? "gsk_ab…wxyz" : "", get_key: "https://console.groq.com/keys" },
    { id: "anthropic", name: "Claude (paid, most accurate)", saved: !!vkeys.anthropic, hint: vkeys.anthropic ? "sk-ant…wxyz" : "", get_key: "https://console.anthropic.com/settings/keys" }] });
  const library = { controls: [], combos: [], references: [] };
  const C2 = (button, shown_as, action, context, how = "press", word = "", with_buttons = []) => ({ button, shown_as, action, context, how, with_buttons, word });
  const SAMPLE_READING = { readable: true, thumb: "", summary: "The Tears of the Kingdom controls screen: moving around, combat and abilities.",
    reference: { file: "references/preview.jpg", taken: "preview" },
    controls: [C2("X", "X", "Jump", "On foot", "press", "jump"), C2("A", "B", "Run", "On foot", "hold", "run"), C2("B", "A", "Talk / pick up", "On foot", "press", "talk"),
      C2("Y", "Y", "Attack", "Combat", "press", "attack"), C2("LEFT_TRIGGER", "ZL", "Shield / lock on", "Combat", "hold", "shield"), C2("RIGHT_SHOULDER", "R", "Throw", "Combat", "hold", "throw"),
      C2("LEFT_SHOULDER", "L", "Abilities", "Abilities", "hold", "power"), C2("LEFT_TRIGGER", "ZL + R", "Shield then throw", "Combat", "press", "", ["RIGHT_SHOULDER"]),
      C2("BACK", "-", "Map", "Menus", "press", "map"), C2("START", "+", "Menu", "Menus", "press", "menu")],
    combos: [{ word: "parry", does: "Lock on and shield-bash at the right moment", buttons: ["LEFT_TRIGGER", "B"], mode: "tap", context: "Combat" },
      { word: "sprint", does: "Run while moving forward", buttons: ["A", "LSTICK_UP"], mode: "hold", context: "On foot" }] };
  function gameSection(g, p, c) {
    return { id: String(g.id), name: g.name, year: g.year, cover: g.cover, platform_id: p.id, platform: p.name, platform_short: p.short,
      reach: p.reach, controller: c.id, controller_name: c.name, controllers: clone(p.controllers) };
  }
  function choice(b) {
    const g = GAMES.find((x) => String(x.id) === String(b.game_id));
    if (!g) throw new Error("Pick the game again.");
    const p = g.platforms.find((x) => x.id === b.platform_id && x.supported);
    if (!p) throw new Error(`${g.name} isn't on that platform here.`);
    const c = p.controllers.find((x) => x.id === b.controller);
    if (!c) throw new Error(`That controller doesn't exist for ${p.name}.`);
    return [g, p, c];
  }
  // A new profile starts with its console's own words, as the app does (words follow the labels).
  const starter = (con) => clone((DATA.starters || {})[con] || (DATA.starters || {}).xbox || prof().config);
  function rematch(cf, from, to) {
    if (from === to) return;
    const was = starter(from).buttons || {}, now = starter(to).buttons || {}, w = cf.buttons || {};
    for (const [k, b] of Object.entries(w)) if (was[k] === b) { if (k in now) w[k] = now[k]; else delete w[k]; }
    for (const [k, b] of Object.entries(now)) if (!(k in w)) w[k] = b;
    cf.buttons = w;
  }
  function applyGame(config, g, p, c) {
    config.output = { ...(config.output || {}), console: c.console, controller: c.outputs[0] };
    config.game = gameSection(g, p, c);
  }

  const adminRole = { admin: false, has_pin: false };
  const insightsFor = {};
  const SAMPLE_INSIGHTS = { provider: "anthropic", updated: Math.floor(Date.now() / 1000),
    summary: "Fast real-time combat with lock-on, shield and ability buttons often held together. Building and fusing use long button holds.",
    challenges: [
      { title: "Shield while locked on", context: "Combat", why: "Blocking needs ZL held while you press other buttons, which is slow to say word by word.", tip: "Add “guard”: one word holds ZL until you say stop." },
      { title: "Perfect parry timing", context: "Combat", why: "The parry window is short; saying two words is too slow by voice only.", tip: "Add “parry” so lock-on and shield-bash fire together." },
      { title: "Long Ultrahand holds", context: "Abilities", why: "Moving objects needs L held while steering.", tip: "Use the hold word, then directions; stop lets go." } ],
    recommendations: [
      { word: "guard", video: "shield lock on", does: "Hold shield while locked on", mode: "hold", buttons: ["LEFT_TRIGGER"], steps: [], context: "Combat", why: "Voice only: one word instead of holding and pressing." },
      { word: "flurry", video: "flurry attack", does: "Three quick sword swings", mode: "sequence", buttons: ["Y"], steps: [{ buttons: ["Y"], ms: 90 }, { buttons: ["Y"], ms: 90 }, { buttons: ["Y"], ms: 90 }], context: "Combat", why: "Fast repeated presses are hard to say in time." },
      { word: "bash", video: "shield parry", does: "Lock on and shield-bash", mode: "tap", buttons: ["LEFT_TRIGGER", "B"], steps: [], context: "Combat", why: "Both buttons at once, in the short parry window." },
      { word: "glide", video: "paraglider jump", does: "Jump and open the paraglider", mode: "sequence", buttons: ["X"], steps: [{ buttons: ["X"], ms: 120 }, { buttons: [], ms: 250 }, { buttons: ["X"], ms: 120 }], context: "On foot", why: "Two well-timed presses become one word." },
      { word: "fuse", video: "fuse ability", does: "Open Fuse and attach", mode: "hold", buttons: ["LEFT_SHOULDER", "A"], steps: [], context: "Abilities", why: "Holds L while you pick, no second word needed." } ],
    sources: ["https://zelda.fandom.com/wiki/Controls_(Tears_of_the_Kingdom)"] };
  function sampleFor(p) {
    const game = p.config.game?.name || p.name;
    if (/tears of the kingdom/i.test(game)) return { ...clone(SAMPLE_INSIGHTS), game };
    const lab = p.config.labels || {}, has = new Set(window.Controllers.buttonsFor(p.config.output?.console || "xbox"));
    const named = Object.keys(lab).filter((b) => has.has(b) && !/^DPAD_/.test(b));
    const [a, b] = [named[0] || "A", named[1] || "B"];
    const recs = [
      { word: "charge", does: `Hold ${lab[a] || a} until stop`, mode: "hold", buttons: [a], steps: [], context: "General", why: "Holding by voice: one word holds, stop lets go." },
      { word: "twice", does: `${lab[a] || a} twice, quickly`, mode: "sequence", buttons: [a], steps: [{ buttons: [a], ms: 90 }, { buttons: [a], ms: 90 }], context: "General", why: "Two quick presses are hard to say in time." },
      { word: "both", does: `${lab[a] || a} and ${lab[b] || b} together`, mode: "tap", buttons: [a, b], steps: [], context: "General", why: "Two buttons at the same moment." },
    ].filter((r) => [...r.buttons, ...r.steps.flatMap((s) => s.buttons)].every((x) => has.has(x)));
    return { provider: "basic", updated: Math.floor(Date.now() / 1000), game, summary: `Preview only: the app researches ${game} on the web with the admin's Claude key. These ideas use only this controller's buttons.`,
      challenges: [], recommendations: recs, sources: [] };
  }
  // Google sign-in, simulated: the real app opens Google's page in the browser.
  const cloudSt = { configured: true, signed_in: false, email: null, name: null, role: null, synced: null, syncing: false, error: null, pending: false,
    config: { project_id: true, api_key: true, client_id: true, client_secret: true }, project_id: "accessible-controller" };
  const members = [];
  const cloudOut = () => { emit("cloud", { ...cloudSt }); return { ...cloudSt }; };
  const routes = {
    "cloud/status": () => ({ ...cloudSt }),
    "cloud/members": () => ({ members: cloudSt.signed_in ? [...members] : [] }),
    "cloud/signin": () => {
      cloudSt.pending = true;
      setTimeout(() => {
        Object.assign(cloudSt, { pending: false, signed_in: true, email: "admin@gmail.com", name: "Admin (preview)", role: "admin", synced: Date.now() / 1000 });
        if (!members.length) members.push({ email: "admin@gmail.com", name: "Admin (preview)", role: "admin" });
        cloudOut();
      }, 1800);
      return { url: "https://accounts.google.com/" };
    },
    "cloud/signout": () => { Object.assign(cloudSt, { signed_in: false, email: null, name: null, role: null, synced: null }); return cloudOut(); },
    "cloud/sync": () => { cloudSt.syncing = true; cloudOut(); setTimeout(() => { cloudSt.syncing = false; cloudSt.synced = Date.now() / 1000; cloudOut(); }, 900); },
    "cloud/config": () => ({ ...cloudSt }),
    "cloud/invite": (b) => {
      const email = String(b.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Type the player's Gmail address.");
      if (!members.some((m) => m.email === email)) members.push({ email, name: "", role: "player" });
      return { invited: email, members: [...members] };
    },
    "admin/status": () => ({ ...adminRole }),
    "admin/unlock": () => { adminRole.admin = true; return { ...adminRole }; },
    "admin/lock": () => { adminRole.admin = false; return { ...adminRole }; },
    "admin/pin": (b) => { adminRole.has_pin = !!b.pin; return { ...adminRole }; },
    "insights": () => ({ id: prof().id, running: false, result: insightsFor[prof().id] || (/tears of the kingdom/i.test(prof().config.game?.name || "") ? sampleFor(prof()) : null) }),
    "insights/refresh": () => {
      const id = prof().id;
      emit("insights", { id, running: true });
      // The real app researches the profile's own game; the preview has one worked example (Tears of the
      // Kingdom) and, for other games, ideas built only from that profile's own buttons and labels.
      setTimeout(() => { insightsFor[id] = sampleFor(prof()); emit("insights", { id, running: false, result: insightsFor[id] }); }, 1800);
    },
    "games/search": () => {
      const q = fold(decodeURIComponent((/[?&]q=([^&]*)/.exec(lastUrl) || [, ""])[1]));
      const plat = (/[?&]platform=(-?\d+)/.exec(lastUrl) || [])[1];
      const words = q.split(" ").filter(Boolean);
      const cons = (/[?&]console=([a-z0-9_]+)/.exec(lastUrl) || [])[1];
      const want = DATA.console_platforms[cons] || [];
      let hits = plat ? GAMES.filter((g) => g.platforms.some((p) => String(p.id) === plat)) : GAMES;
      if (cons) hits = hits.filter((g) => g.platforms.some((p) => want.includes(p.id)));
      hits = words.length ? hits.filter((g) => words.every((w) => fold(g.name).includes(w))) : plat || cons ? hits : hits.filter((g) => [119388, 270000, 1029, 1559, 200000].includes(g.id));
      return { ...gstatus, source: "igdb", results: clone(hits.slice(0, plat ? 30 : cons ? 24 : 12)) };
    },
    "games/platforms": () => ({ platforms: clone(DATA.platforms || []) }),
    "games/status": () => gstatus,
    "vision/status": () => vstatus(),
    "vision/key": (b) => { if (!String(b.key || "").startsWith(b.provider === "anthropic" ? "sk-ant-" : "gsk_")) throw new Error("That doesn't look like a key."); vkeys[b.provider] = true; vprov = b.provider; return vstatus(); },
    "vision/use": (b) => { vprov = b.provider; return vstatus(); },
    "vision/forget": (b) => { delete vkeys[b.provider || vprov]; return vstatus(); },
    "controls/windows": () => ({ windows: [{ id: 1, title: "The Legend of Zelda: Tears of the Kingdom" }, { id: 2, title: "mGBA - Pokemon FireRed" }] }),
    "controls/library": () => clone(library),
    "controls/read": () => new Promise((ok) => setTimeout(() => ok(clone(SAMPLE_READING)), 1500)),
    "controls/apply": (b) => {
      const cf = prof().config, words = [], combos = [];
      cf.labels = cf.labels || {}; cf.buttons = cf.buttons || {}; cf.combos = cf.combos || {}; cf.groups = cf.groups || {};
      cf.learned = cf.learned || { controls: [], references: [] };
      for (const c of b.picks.controls) { cf.learned.controls.push(c); if (c.with_buttons.length || c.button === "UNKNOWN") continue;
        cf.labels[c.button] = c.action; if (c.context !== "General") cf.groups[c.button] = c.context;
        if (c.word && !cf.buttons[c.word]) { cf.buttons[c.word] = c.button; words.push(c.word); } }
      for (const c of b.picks.combos) if (!cf.combos[c.word]) { cf.combos[c.word] = { buttons: c.buttons, mode: c.mode, group: c.context, does: c.does, source: "official" }; combos.push(c.word); }
      if (b.share !== false) { library.controls.push(...b.picks.controls); library.references.push(b.reference); }
      state(); return { words, combos };
    },
    "emulator/mgba": () => ({ ...mgba }),
    "emulator/mgba/setup": () => { mgba.done = true; mgba.found = true; return { ...mgba }; },
    "games/refresh": () => {},
    "profile/create_for_game": (b) => {
      const [g, p, c] = choice(b);
      const name = b.name || g.name, id = slug(name), config = starter(c.console);
      applyGame(config, g, p, c);
      profiles[id] = { id, name, config }; app.active_profile = id; state(); return { id };
    },
    "profile/set_game": (b) => { const [g, p, c] = choice(b), cf = profiles[b.id].config; rematch(cf, cf.output?.console || "xbox", c.console); applyGame(cf, g, p, c); state(); },
    "profile/set_controller": (b) => {
      const cf = profiles[b.id].config, c = (cf.game?.controllers || []).find((x) => x.id === b.controller);
      if (!c) throw new Error("That controller doesn't exist for this platform.");
      rematch(cf, cf.output?.console || "xbox", c.console);
      cf.output = { ...(cf.output || {}), console: c.console, controller: c.outputs[0] };
      cf.game = { ...cf.game, controller: c.id, controller_name: c.name }; state();
    },
    state: () => snapshot(),
    about: () => ({ version: "1.0.0 (build 27)", tag: "app-v1.0.0-b27", installed: true, frozen: true, platform: "win32", data_folder: "C:\\Users\\you\\AppData\\Roaming\\VoiceHelper", driver_installer: true }),
    mics: () => ({ mics: [{ index: 1, name: "Headset microphone", default: true }, { index: 2, name: "Surface microphone array", default: false }] }),
    listen: (b) => { st.listening = !!b.on; if (!st.listening) { releaseAll(); emit("level", 0); } state(); },
    type: (b) => typed(b.text),
    try: (b) => tap(String(b.button || "").toUpperCase()),
    release: () => { releaseAll(); action("release all"); },
    dictate: (b) => { st.dictating = !!b.on && st.app_mode; state(); },
    appmode: (b) => { if (b.on) releaseAll(); st.app_mode = !!b.on; if (!b.on) st.dictating = false; state(); },
    "profile/use": (b) => { app.active_profile = b.id; releaseAll(); state(); },
    "game/launch": (b) => {
      // Preview: the first time, another game seems open, to show "Save and switch".
      if (!b.switch && !st.mgbaShown && !DATA.extra?.length) { st.mgbaShown = true; return { ok: false, state: "other_game_open", can_switch: true, open_game: "The Legend of Zelda: The Minish Cap", message: "mGBA has The Minish Cap open." }; }
      if (b.check) return { ok: true, state: "ready", message: "" };
      // like the app: the profile asked for, else the game's (the app reopens the one last used)
      const own = Object.values(profiles).find((x) => x.config?.game?.name === b.game);
      if (b.profile || own) app.active_profile = b.profile || own.id;
      st.app_mode = false; state();   // like the app: the game is in front, words play it
      return { ok: true, state: "launched", message: b.switch ? `Saved and switched to ${b.game}` : `Opening ${b.game} in mGBA` }; },
    "roms/settings": (b) => { for (const k of ["rom_folder", "mgba_path"]) if (k in b) app[k] = b[k];
      if (b.link) app.rom_links = { ...(app.rom_links || {}), [b.link.file]: b.link.game }; state(); },
    "progress/set": (b) => {
      const mine = new Set(had[b.id] || []);
      if (b.on) mine.add(b.unlock);
      else for (const u of [...mine]) if (u === b.unlock || DATA.progress[b.id].earlier[u].includes(b.unlock)) mine.delete(u);
      had[b.id] = [...mine]; state();
    },
    "progress/reset": (b) => { had[b.id] = []; state(); },
    // The real app asks its speech engine; here a word without a vowel or with a run of consonants counts as unknown.
    "words/check": (b) => ({ heard: /[aeiouy]/.test(b.word) && !/[^aeiouy']{5}|q[^u]/.test(b.word), everyday: DATA.small_words.includes(b.word) }),
    "profile/save": (b) => { profiles[b.id].config = clone(b.config); profiles[b.id].name = b.name; state(); },
    "profile/create": (b) => {
      const id = slug(b.name); profiles[id] = { id, name: b.name, config: starter(b.console) }; app.active_profile = id; state(); return { id }; },
    "profile/duplicate": (b) => { const p = profiles[b.id], name = b.name ?? p.name + " copy"; let id = slug(name); for (let n = 2; profiles[id]; n++) id = `${slug(name)}-${n}`; profiles[id] = { id, name, config: clone(p.config) }; state(); return { id }; },
    "profile/rename": (b) => { profiles[b.id].name = b.name; state(); },
    "profile/delete": (b) => { if (Object.keys(profiles).length <= 1) throw new Error("Keep at least one profile."); delete profiles[b.id];
      if (app.active_profile === b.id) app.active_profile = Object.keys(profiles)[0]; state(); },
    "profile/import": () => { throw new Error("Importing files works in the app on Windows."); },
    "app/set": (b) => { Object.assign(app, b); state(); },
    "train/start": (b) => {
      const words = b.words || [], rounds = b.rounds || 3; st.training = true; state();
      let i = 0; const results = {};
      st.trainStop = () => {   // like the app: stopping early keeps what was done and lists what is left
        st.training = false;
        const per = {}; for (const w of words) if (results[w]) per[w] = results[w];
        const left = words.filter((w) => !results[w] || results[w].total < rounds);
        emit("train", i ? { step: "done", samples: i, confirm_ms: 300, weak: Object.keys(per).filter((w) => per[w].right / per[w].total < 0.8), words: per, left }
          : { step: "done", samples: 0, left });
        state();
      };
      const next = () => {
        if (i >= words.length * rounds) {
          st.training = false;
          const per = {}; for (const w of words) per[w] = results[w];
          emit("train", { step: "done", samples: i, confirm_ms: 300, weak: words.filter((w) => results[w].right / results[w].total < 0.8), words: per, folder: "C:\\Users\\you\\AppData\\Roaming\\VoiceHelper\\training\\preview" });
          return state();
        }
        const w = words[Math.floor(i / rounds)], n = (i % rounds) + 1;
        if (n === 1 && next.shown !== i) {   // each new word is previewed first (a pause, nothing recorded)
          next.shown = i;
          emit("train", { step: "preview", word: w, rounds, index: Math.floor(i / rounds), count: words.length });
          return later(next, 2000);
        }
        emit("train", { step: "prompt", word: w, n, rounds, index: Math.floor(i / rounds), count: words.length });
        later(() => {
          const ok = !(w === "a" && n === 2) && !(w === "b" && n === 1);
          results[w] = results[w] || { right: 0, total: 0, instead: [] };
          results[w].total++; if (ok) results[w].right++; else results[w].instead.push(w === "a" ? "up" : "b");
          emit("train", { step: "result", word: w, n, correct: ok, heard: ok ? w : "up" });
          i++; later(next, 500);
        }, 900);
      };
      next();
    },
    "train/stop": () => { jobs.forEach(clearTimeout); jobs = []; if (st.training && st.trainStop) st.trainStop(); },
    "update/check": () => emit("update", { state: "current", latest: "app-v1.0.0-b27" }),
    "update/install": () => {}, "update/restart": () => {}, install: () => {}, "driver/install": () => {}, "pad/retry": () => {}, "open/folder": () => {}, "logs/collect": () => ({ ok: true }),
  };

  // Face and head (simulated camera): calibration runs through its cues, then movements get levels.
  const FACE_GESTURES = () => {
    const sw = ["switch", "switch2"].includes(cfg().output?.console);
    return { smile_left: { signal: "mouthSmileLeft", button: sw ? "B" : "A", mode: "tap", min_ms: 80, prompt: "Pull the LEFT corner of your mouth up (half smile)" },
      smile_right: { signal: "mouthSmileRight", button: sw ? "A" : "B", mode: "tap", min_ms: 80, prompt: "Pull the RIGHT corner of your mouth up (half smile)" },
      brows_up: { signal: "browInnerUp", button: "START", mode: "tap", min_ms: 150, prompt: "Raise your eyebrows" } };
  };
  // 3D consoles start with the 3D face controls, as voice_helper/face_input.py FACE_3D.
  const THREE_D = ["xbox", "playstation", "switch", "switch2", "gamecube", "n64"];
  const FACE_3D = () => {
    const g = FACE_GESTURES();
    if (cfg().output?.console === "n64") g.smile_right.button = "X";
    return { smile_left: g.smile_left, smile_right: g.smile_right,
      brows_up: { signal: "browInnerUp", button: "HEAD_LOOK", mode: "hold", min_ms: 150, prompt: "Raise your eyebrows and hold (look around)" },
      pucker: { signal: "mouthPucker", button: "HEAD_CENTER", mode: "tap", min_ms: 250, prompt: "Pucker your lips (like a kiss) with your head at rest" } };
  };
  const faceSet = { on: false, camera: 0 }, faceRun = { job: null, cue: "", calibrated: false, sensitivity: {} };
  function faceConfig() {
    const sec = cfg().face || {}, three = THREE_D.includes(cfg().output?.console);
    const base = three ? { mode: "stick", deadzone_deg: 5, range_deg: 14, smoothing: 0.5, curve: 1.5, roll: "camera", roll_deadzone_deg: 6, roll_range_deg: 14 }
      : { mode: "stick", deadzone_deg: 5, range_deg: 15, smoothing: 0.5, curve: 1, roll: "off" };
    return { head: { ...base, invert_x: false, invert_y: false, dpad_level: 0.6, ...(sec.head || {}) },
      gestures: sec.gestures || (three ? FACE_3D() : FACE_GESTURES()), safety: { talk_mute_ms: 600, lost_face_ms: 300, ...(sec.safety || {}) } };
  }
  function faceSnap() {
    const c = faceConfig(), missing = faceRun.calibrated ? Object.keys(c.gestures).filter((n) => !(n in faceRun.sensitivity)) : [];
    return { ...faceSet, available: true, running: faceSet.on, error: null, notice: null, job: faceRun.job, cue: faceRun.cue,
      face_seen: faceSet.on || !!faceRun.job, fps: faceSet.on || faceRun.job ? 24 : 0, calibrated: faceRun.calibrated, missing,
      sensitivity: { ...faceRun.sensitivity }, config: c, levels: {}, stick: [0, 0], sessions: 0, train_report: null, coach_reports: [] };
  }
  const facePub = () => emit("face", faceSnap());
  function faceJob(b) {
    if (b.job !== "calibrate") { faceRun.job = b.job; facePub(); later(() => { faceRun.job = null; facePub(); }, 1500); return; }
    const names = b.only ? String(b.only).split(",").filter(Boolean) : Object.keys(faceConfig().gestures);
    const cues = ["Look straight at the camera and relax", "Turn your head left", "Turn your head right", "Look up", "Look down",
      ...names.map((n) => faceConfig().gestures[n]?.prompt || n)];
    faceRun.job = "calibrate"; let i = 0;
    const step = () => {
      if (i >= cues.length) { faceRun.job = null; faceRun.cue = ""; faceRun.calibrated = true; for (const n of names) faceRun.sensitivity[n] = 0.45; emit("face_cue", { text: "Done" }); return facePub(); }
      faceRun.cue = cues[i++]; emit("face_cue", { text: faceRun.cue }); facePub(); later(step, 700);
    };
    step();
  }
  Object.assign(routes, {
    "face/state": () => faceSnap(),
    "face/cameras": () => ({ cameras: [{ index: 0, label: "Phone camera (USB webcam)" }, { index: 1, label: "Surface front camera" }] }),
    "face/on": (b) => { faceSet.on = !!b.on; facePub(); },
    "face/camera": (b) => { faceSet.camera = b.camera; facePub(); },
    "face/job": (b) => faceJob(b),
    "face/cancel": () => { jobs.forEach(clearTimeout); jobs = []; faceRun.job = null; faceRun.cue = ""; facePub(); },
    "face/sensitivity": (b) => { faceRun.sensitivity[b.name] = b.on_level; facePub(); },
    "face/config": (b) => { cfg().face = clone(b.face); facePub(); state(); },
    "face/preview": () => facePub(),
  });

  const realFetch = window.fetch.bind(window);
  let lastUrl = "";
  window.fetch = async (url, opts = {}) => {
    lastUrl = String(url);
    const m = /^\/api\/([^?]+)/.exec(String(url));
    if (!m) return realFetch(url, opts);
    const route = routes[m[1]];
    let status = 200, body;
    try {
      body = route ? ((await route(opts.body ? JSON.parse(opts.body) : {})) ?? { ok: true }) : { error: "Not in the preview" };
      if (!route) status = 404;
    } catch (e) { status = 400; body = { error: e.message }; }
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  window.EventSource = class {
    constructor() { setTimeout(() => state(), 0); }
    addEventListener(kind, fn) { (listeners[kind] = listeners[kind] || []).push(fn); }
    close() {}
  };
})();
