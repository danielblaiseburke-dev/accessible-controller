// Everplay on the phone: what the Android app (and its preview) adds to the app's pages.
//
// - First run: Face, Voice and Both stand in the middle of the hexagon. Once results are saved,
//   the middle holds a 7th icon, Quick calibration, which opens Face, Voice and Both again.
// - Calibration: run face, voice or both; save the results; retry only what failed; add your own
//   words from the start. The Voice page has the same.
// - Launch game is greyed unless the game plays inside the app (mGBA consoles: "Launch Emulator";
//   Ship of Harkinian) or its console is linked through the Stage 4/5 dongle.
// - Launch Emulator: the cartridge goes in, the player adds their own .gba file, the view zooms into
//   the console and the emulator opens: picture on top, the handheld's lower half below, with a
//   menu for Save, Save and exit, and Exit.
//
// Only on the phone: the Android app sets window.EVERPLAY_PHONE (and window.EverplayNative, its
// bridge to the camera, microphone and games); the phone preview sets EVERPLAY_PHONE too. The
// Windows app is unchanged. Without the bridge (the preview) camera and microphone results are
// made up, and that is said on the page.
(() => {
  if (!window.EVERPLAY_PHONE) return;
  const NATIVE = window.EverplayNative || null;
  const BASE = document.currentScript?.src || location.href;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = {
    get: (k, d = null) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } },
  };
  const CAL = "everplay.calibration", LINKED = "everplay.linked";
  const EMULATED = new Set(["gba", "gbasp"]);          // consoles mGBA plays inside the app (Game Boy Color: not built in yet)
  const inApp = (name) => /ship of harkinian/i.test(name || "");   // the cel-shaded Ocarina of Time engine

  const ICON = {
    face: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.2 2.1 1.8 3.5 1.8s2.5-.6 3.5-1.8"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>`,
    voice: `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`,
    both: `<svg viewBox="0 0 24 24"><circle cx="9" cy="11" r="6"/><path d="M7 12.6c.6.7 1.2 1 2 1s1.4-.3 2-1"/><rect x="16" y="5" width="4" height="8" rx="2"/><path d="M14 11a4 4 0 0 0 8 0M18 15v3"/></svg>`,
    tune: `<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>`,
  };
  const KIND_NAME = { face: "Face", voice: "Voice", both: "Both" };

  // ------------------------------------------------------------------ what gets checked
  const FACE_STEPS = [
    { id: "scan", name: "Face scan", how: "Hold the phone at arm's length and look at it" },
    { id: "smile_left", name: "Half smile, left", how: "Pull the left corner of your mouth up" },
    { id: "smile_right", name: "Half smile, right", how: "Pull the right corner of your mouth up" },
    { id: "brows_up", name: "Raise your eyebrows", how: "Raise them and hold" },
    { id: "pucker", name: "Pucker your lips", how: "Like a kiss" },
    { id: "head", name: "Head range", how: "Turn left, right, up and down, as far as is comfortable" },
  ];
  const WORDS = ["a", "b", "up", "down", "left", "right", "start", "select", "go", "stop"];
  const TRIES = 3;

  const saved = () => store.get(CAL, null);
  const customWords = () => saved()?.custom || [];

  // One check. The Android app asks its camera and microphone; the preview makes results up
  // (one face movement and one word fail the first time, so "retry only what failed" can be seen).
  const tried = new Set();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function checkFace(id) {
    if (NATIVE?.faceCheck) return JSON.parse(await NATIVE.faceCheck(id));
    await wait(1100);
    const ok = !(id === "pucker" && !tried.has(id));
    tried.add(id);
    return { ok, note: ok ? "" : "Not seen clearly. Try a bigger movement." };
  }
  async function hearWord(word, attempt) {
    if (NATIVE?.hearWord) return JSON.parse(await NATIVE.hearWord(word));
    await wait(650);
    const first = !tried.has(`w:${word}`);
    if (attempt === TRIES) tried.add(`w:${word}`);
    return { heard: !(word === "select" && first && attempt > 1) };     // "select": heard once in three, the first time
  }

  // ------------------------------------------------------------------ calibration sheet
  let sheet = null;
  function openSheet(title, back) {
    closeSheet();
    sheet = document.createElement("div");
    sheet.className = "ph-sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", title);
    sheet.innerHTML = `<div class="ph-top"><button class="ghost-btn small" data-ph="close" aria-label="Close">✕</button><h2>${esc(title)}</h2></div><div class="ph-body"></div><div class="ph-foot"></div>`;
    sheet.addEventListener("click", (e) => { if (e.target.closest("[data-ph=close]")) (back || closeSheet)(); });
    document.body.append(sheet);
    return sheet;
  }
  function closeSheet() { sheet?.remove(); sheet = null; }
  const body = () => $(".ph-body", sheet), foot = () => $(".ph-foot", sheet);

  function calibrate(kind, only = null) {
    const run = { kind, faceOnly: only?.face || null, voiceOnly: only?.voice || null, face: {}, voice: {}, custom: [...customWords()] };
    openSheet(only ? `Retry: ${KIND_NAME[kind]}` : `Quick calibration: ${KIND_NAME[kind]}`);
    drawStart(run);
  }

  const faceList = (run) => FACE_STEPS.filter((s) => !run.faceOnly || run.faceOnly.includes(s.id));
  const wordList = (run) => [...WORDS, ...run.custom].filter((w) => !run.voiceOnly || run.voiceOnly.includes(w));
  const doesFace = (run) => run.kind !== "voice", doesVoice = (run) => run.kind !== "face";

  function drawStart(run) {
    const parts = [];
    if (!NATIVE) parts.push(`<p class="ph-note">Preview: the camera and microphone are off here, so the results are made up.</p>`);
    if (doesFace(run)) parts.push(`<h3>Face</h3><ul class="ph-steps">${faceList(run).map((s) => `<li><i class="ph-mark">•</i><span>${esc(s.name)}<small>${esc(s.how)}</small></span></li>`).join("")}</ul>`);
    if (doesVoice(run)) {
      parts.push(`<h3>Voice</h3><p class="ph-note">You'll say each word ${TRIES} times.</p><div class="ph-chips" id="phWords">${wordList(run).map((w) => chip(w, run.custom.includes(w))).join("")}</div>`);
      if (!run.voiceOnly) parts.push(`<form class="ph-add" id="phAdd"><input class="text-input" id="phNewWord" maxlength="24" placeholder="Add your own word" aria-label="Add your own word" autocomplete="off"><button class="ghost-btn">Add</button></form>`);
    }
    body().innerHTML = parts.join("");
    foot().innerHTML = `<button class="primary-btn" id="phGo">Start</button>`;
    $("#phAdd", sheet)?.addEventListener("submit", (e) => {
      e.preventDefault();
      const w = $("#phNewWord", sheet).value.trim().toLowerCase().replace(/[^a-z0-9 ]/g, "");
      if (w && !wordList(run).includes(w)) run.custom.push(w);
      drawStart(run);
      $("#phNewWord", sheet)?.focus();
    });
    $("#phWords", sheet)?.addEventListener("click", (e) => {
      const x = e.target.closest("[data-unword]");
      if (x) { run.custom = run.custom.filter((w) => w !== x.dataset.unword); drawStart(run); }
    });
    $("#phGo", sheet).onclick = () => go(run);
  }
  const chip = (w, mine) => `<span class="ph-chip">${esc(w)}${mine ? `<button data-unword="${esc(w)}" aria-label="Remove ${esc(w)}">×</button>` : ""}</span>`;

  async function go(run) {
    foot().innerHTML = `<button class="ghost-btn" data-ph="close">Stop</button>`;
    if (doesFace(run)) {
      for (const s of faceList(run)) {
        if (!sheet) return;
        body().innerHTML = `<div class="ph-prompt">${esc(s.name)}<small>${esc(s.how)}</small></div>${progress(run)}`;
        run.face[s.id] = await checkFace(s.id);
      }
    }
    if (doesVoice(run)) {
      for (const w of wordList(run)) {
        let heard = 0;
        for (let i = 1; i <= TRIES; i++) {
          if (!sheet) return;
          body().innerHTML = `<div class="ph-prompt">Say "${esc(w)}"<small>${i} of ${TRIES}</small></div>${progress(run)}`;
          if ((await hearWord(w, i)).heard) heard++;
        }
        run.voice[w] = { heard, of: TRIES, ok: heard * 3 >= TRIES * 2 };
      }
    }
    if (sheet) drawResults(run);
  }

  function progress(run) {
    const rows = [];
    if (doesFace(run)) for (const s of faceList(run)) rows.push(row(s.name, run.face[s.id], run.face[s.id] && (run.face[s.id].ok ? "" : run.face[s.id].note)));
    if (doesVoice(run)) for (const w of wordList(run)) rows.push(row(`"${w}"`, run.voice[w], run.voice[w] && `heard ${run.voice[w].heard} of ${run.voice[w].of}`));
    return `<ul class="ph-steps">${rows.join("")}</ul>`;
  }
  const row = (name, r, note) => `<li><i class="ph-mark ${r ? (r.ok ? "ok" : "bad") : ""}">${r ? (r.ok ? "✓" : "✕") : "•"}</i><span>${esc(name)}${note ? `<small>${esc(note)}</small>` : ""}</span></li>`;

  function failed(run) {
    return {
      face: Object.entries(run.face).filter(([, r]) => !r.ok).map(([id]) => id),
      voice: Object.entries(run.voice).filter(([, r]) => !r.ok).map(([w]) => w),
    };
  }

  function drawResults(run) {
    const f = failed(run), n = f.face.length + f.voice.length;
    body().innerHTML = `<div class="ph-prompt">${n ? `${n} to try again` : "All done"}<small>${n ? "Save what worked now, and retry only the rest." : "Everything was recognised."}</small></div>${progress(run)}`;
    foot().innerHTML = `${n ? `<button class="ghost-btn" id="phRetry">Retry only those ${n}</button>` : ""}<button class="primary-btn" id="phSave">Save results</button>`;
    $("#phSave", sheet).onclick = () => { keep(run); closeSheet(); paintMid(); paintVoicePage(); toast("Calibration saved"); };
    const r = $("#phRetry", sheet);
    if (r) r.onclick = () => {
      keep(run);
      const kind = f.face.length && f.voice.length ? "both" : f.face.length ? "face" : "voice";
      calibrate(kind, { face: f.face, voice: f.voice });
    };
  }

  // Results add up: a retry only replaces what it checked again.
  function keep(run) {
    const old = saved() || { face: {}, voice: {}, custom: [] };
    const now = { face: { ...old.face, ...run.face }, voice: { ...old.voice, ...run.voice }, custom: run.custom, savedAt: new Date().toISOString() };
    store.set(CAL, now);
    if (NATIVE?.saveCalibration) NATIVE.saveCalibration(JSON.stringify(now));
  }

  // ------------------------------------------------------------------ the middle of the hexagon
  const mid = document.createElement("div");
  mid.className = "qc-mid";
  function paintMid() {
    const s = saved();
    if (!s) {
      mid.innerHTML = `<div class="qc-first"><b>Set up first</b><div class="qc-row">${["face", "voice", "both"].map((k) => `<button class="qc-icon" data-cal="${k}" aria-label="Calibrate ${KIND_NAME[k]}">${ICON[k]}<span>${KIND_NAME[k]}</span></button>`).join("")}</div></div>`;
    } else {
      mid.innerHTML = `<button class="qc-icon qc-seven" data-qc aria-expanded="false" aria-label="Quick calibration">${ICON.tune}<span>Quick<br>calibration</span></button>
        <div class="qc-subs">${["face", "voice", "both"].map((k) => `<button class="qc-icon" data-cal="${k}" aria-label="Calibrate ${KIND_NAME[k]}" tabindex="-1">${ICON[k]}<span>${KIND_NAME[k]}</span></button>`).join("")}</div>`;
    }
    mid.classList.remove("open");
  }
  mid.addEventListener("click", (e) => {
    const c = e.target.closest("[data-cal]");
    if (c) { mid.classList.remove("open"); calibrate(c.dataset.cal); return; }
    if (e.target.closest("[data-qc]")) {
      const open = mid.classList.toggle("open");
      $("[data-qc]", mid).setAttribute("aria-expanded", open);
      mid.querySelectorAll(".qc-subs .qc-icon").forEach((b) => (b.tabIndex = open ? 0 : -1));
    }
  });
  let placed = "", queued = false;
  function placeMid() {
    queued = false;
    const hm = $(".hex-mid");
    const view = $("#view-play");
    if (!hm || !view) return;
    if (mid.parentNode !== view) hm.after(mid);
    const l = parseFloat(hm.style.left), t = parseFloat(hm.style.top), w = parseFloat(hm.style.width);
    const css = Number.isFinite(l) ? `left:${l}px;top:${t}px;width:${w}px;height:${w}px` : "";
    if (css && css !== placed) { placed = css; mid.style.cssText = css; }
    const busy = hm.classList.contains("on") || !!$(".hex-spots .held") || !!window.Skins?.choice;
    if (mid.classList.contains("away") !== busy) mid.classList.toggle("away", busy);
  }
  const later = (records) => {
    if (queued || records.every((r) => mid.contains(r.target))) return;      // our own changes don't count
    queued = true;
    requestAnimationFrame(placeMid);
  };
  new MutationObserver(later).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["style", "class"], childList: true });
  addEventListener("resize", () => later([{ target: document.body }]));

  // ------------------------------------------------------------------ the Voice page: the same
  function paintVoicePage() {
    const grid = $("#view-calibrate .cal-grid");
    if (!grid) return;
    let card = $("#phQuick");
    if (!card) { card = document.createElement("div"); card.className = "card wide"; card.id = "phQuick"; grid.prepend(card); }
    const s = saved(), f = s ? { face: Object.entries(s.face).filter(([, r]) => !r.ok).map(([k]) => k), voice: Object.entries(s.voice).filter(([, r]) => !r.ok).map(([k]) => k) } : null;
    const nf = f ? f.face.length + f.voice.length : 0;
    card.innerHTML = `<div class="card-head"><h2>Quick calibration</h2>${s ? `<span class="badge">${nf ? `${nf} to retry` : "All saved"}</span>` : ""}</div>
      <div class="qc-row">${["face", "voice", "both"].map((k) => `<button class="qc-icon" data-cal="${k}" aria-label="Calibrate ${KIND_NAME[k]}">${ICON[k]}<span>${KIND_NAME[k]}</span></button>`).join("")}</div>
      ${s?.custom?.length ? `<p class="hint">Your own words: ${s.custom.map(esc).join(", ")}</p>` : ""}
      ${nf ? `<button class="ghost-btn" id="phRetryPage" style="margin-top:10px">Retry only the ${nf} that failed</button>` : ""}`;
    card.onclick = (e) => {
      const c = e.target.closest("[data-cal]");
      if (c) calibrate(c.dataset.cal);
      if (e.target.closest("#phRetryPage")) calibrate(f.face.length && f.voice.length ? "both" : f.face.length ? "face" : "voice", f);
    };
  }

  // ------------------------------------------------------------------ Launch game rules
  const linked = (key) => { const l = store.get(LINKED, {}); return !!(l[key] || (window.PREVIEW && l.preview_all)); };
  function launchButton(p, g, ready, fallback) {
    const con = (p.consoles && p.consoles[0]) || p.console;
    if (EMULATED.has(con)) return `<button class="primary-btn" data-emu="${esc(p.id)}" data-ofgame="${esc(g.key)}" data-name="${esc(g.name)}">▶ Launch Emulator</button>`;
    if (inApp(g.name) || linked(g.key)) return fallback;
    const why = con === "gbc" ? "Game Boy Color games aren't in the emulator yet." : "Link this console with the Everplay dongle to play.";
    return `<button class="primary-btn ph-off" disabled aria-describedby="why-${esc(p.id)}">▶ Launch game</button><p class="ph-why" id="why-${esc(p.id)}">${why}</p>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-emu]");
    if (b) { e.preventDefault(); e.stopPropagation(); cartridge(b.dataset.ofgame, b.dataset.name); }
  }, true);

  // ------------------------------------------------------------------ cartridge, file, zoom
  function coverOf() {
    const img = $("#profGameArt img");
    return img?.src || "";
  }
  function cartridge(gameKey, name) {
    const s = openSheet(name || "Launch Emulator");
    const art = coverOf();
    body().innerHTML = `<div class="ph-cart-stage" id="phStage"><div class="ph-console">${window.Controllers?.renderController("gba") || ""}</div>
        <div class="ph-cart" style="${art ? `--cart-art:url('${esc(art)}')` : ""}"></div></div>
      <div class="ph-pick" id="phPick" hidden>
        <label class="primary-btn"><input type="file" id="phRom" accept=".gba" hidden> Add your .gba file</label>
        <p class="ph-note">Use your own copy of ${esc(name || "the game")}, from your phone. Nothing is downloaded.</p>
        <p class="ph-err" id="phErr" role="alert"></p></div>`;
    foot().innerHTML = "";
    const cart = $(".ph-cart", s);
    cart.addEventListener("animationend", () => { cart.classList.add("in"); $("#phPick", s).hidden = false; }, { once: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { cart.classList.add("in"); $("#phPick", s).hidden = false; }
    $("#phRom", s).addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const rom = new Uint8Array(await file.arrayBuffer());
      if (!looksLikeGba(rom)) { $("#phErr", s).textContent = "That file isn't a Game Boy Advance game. Pick the .gba file of your own copy."; return; }
      $("#phPick", s).hidden = true;
      $("#phStage", s).classList.add("ph-zoom");
      await wait(matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 950);
      emulator(gameKey, name, rom);
    });
  }
  // A GBA game starts with a jump (byte 3 is 0xEA) and has 0x96 at 0xB2.
  const looksLikeGba = (rom) => rom.length >= 0xC0 && rom[3] === 0xEA && rom[0xB2] === 0x96;

  // ------------------------------------------------------------------ the emulator
  async function emulator(gameKey, name, rom) {
    const s = openSheet(name, () => ask());
    s.classList.add("ph-emu");
    $(".ph-top", s).remove();
    body().remove();
    foot().remove();
    s.insertAdjacentHTML("beforeend", `<div class="ph-screen"><canvas width="240" height="160" aria-label="Game screen"></canvas><button class="ph-menu-btn" data-ph="menu">Menu</button></div>
      <div class="ph-pad">
        <div class="ph-shoulders"><button data-key="L" aria-label="L">L</button><button data-key="R" aria-label="R">R</button></div>
        <div class="ph-dpad"><button class="u" data-key="UP" aria-label="Up">▲</button><button class="l" data-key="LEFT" aria-label="Left">◀</button><button class="r" data-key="RIGHT" aria-label="Right">▶</button><button class="d" data-key="DOWN" aria-label="Down">▼</button></div>
        <div class="ph-ab"><button class="b" data-key="B" aria-label="B"><span>B</span></button><button class="a" data-key="A" aria-label="A"><span>A</span></button></div>
        <div class="ph-ss"><button data-key="SELECT" aria-label="Select"></button><button data-key="START" aria-label="Start"></button></div>
        <i class="ph-grille"></i>
      </div>`);
    const canvas = $("canvas", s), ctx = canvas.getContext("2d"), image = ctx.createImageData(240, 160);
    let emu = null;
    try {
      const { Emulator } = await import(new URL("emulator.mjs", BASE));
      const { default: createCore } = await import(new URL("avc_core.mjs", BASE));
      emu = await Emulator.create(createCore);
    } catch (err) {
      ctx.fillStyle = "#222"; ctx.fillRect(0, 0, 240, 160); ctx.fillStyle = "#ccc"; ctx.font = "10px sans-serif"; ctx.fillText("The emulator can't start here.", 40, 80);
    }
    if (emu && !emu.load(rom)) emu = null;
    const old = emu && await loadSave(gameKey);
    if (old?.length) emu.restore(old);
    let running = !!emu, savedAt = 0, frames = 0, t = performance.now(), owed = 0;
    const FPS = 16777216 / 280896;
    const tick = (now) => {
      if (!sheet || sheet !== s) return;
      if (running) {
        owed += Math.min(100, now - t) * FPS / 1000;
        let n = 0;
        while (owed >= 1 && n < 4) { emu.frame(); owed--; n++; frames++; }
        if (n) { image.data.set(emu.pixels()); ctx.putImageData(image, 0, 0); }
      }
      t = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    // buttons: touch and hold; keys on a keyboard too
    const pad = $(".ph-pad", s);
    const down = (b) => { if (!emu || !b) return; b.classList.add("down"); emu.press(b.dataset.key); };
    const up = (b) => { if (!emu || !b) return; b.classList.remove("down"); emu.release(b.dataset.key); };
    pad.addEventListener("pointerdown", (e) => { const b = e.target.closest("[data-key]"); if (b) { b.setPointerCapture(e.pointerId); down(b); } });
    pad.addEventListener("pointerup", (e) => up(e.target.closest("[data-key]")));
    pad.addEventListener("pointercancel", (e) => up(e.target.closest("[data-key]")));
    const KEYS = { ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT", x: "A", z: "B", Enter: "START", Shift: "SELECT", a: "L", s: "R" };
    const onKey = (e) => { const k = KEYS[e.key]; if (!k || !emu) return; e.preventDefault(); e.type === "keydown" ? emu.press(k) : emu.release(k); };
    addEventListener("keydown", onKey); addEventListener("keyup", onKey);

    const save = async () => { if (!emu) return; await keepSave(gameKey, emu.save()); savedAt = frames; toast("Saved"); };
    const exit = () => { running = false; removeEventListener("keydown", onKey); removeEventListener("keyup", onKey); closeSheet(); };
    function menu() {
      running = false;
      const m = document.createElement("div");
      m.className = "ph-menu";
      m.innerHTML = `<div class="card" role="dialog" aria-label="Menu"><button class="primary-btn" data-m="resume">Resume</button><button class="ghost-btn" data-m="save">Save</button><button class="ghost-btn" data-m="saveexit">Save and exit</button><button class="ghost-btn danger" data-m="exit">Exit</button></div>`;
      m.addEventListener("click", async (e) => {
        const a = e.target.closest("[data-m]")?.dataset.m;
        if (!a && e.target !== m) return;
        m.remove();
        if (a === "save") await save();
        if (a === "saveexit") { await save(); return exit(); }
        if (a === "exit") return ask();
        running = !!emu; t = performance.now();
      });
      s.append(m);
    }
    function ask() {
      if (!emu || frames === savedAt) return exit();
      running = false;
      const m = document.createElement("div");
      m.className = "ph-menu";
      m.innerHTML = `<div class="card" role="dialog" aria-label="Exit without saving?"><h3 style="margin:4px 0">Exit without saving?</h3><p class="ph-note">Play since your last save will be lost.</p>
        <button class="primary-btn" data-m="saveexit">Save and exit</button><button class="ghost-btn danger" data-m="exit">Exit without saving</button><button class="ghost-btn" data-m="back">Keep playing</button></div>`;
      m.addEventListener("click", async (e) => {
        const a = e.target.closest("[data-m]")?.dataset.m;
        if (!a) return;
        m.remove();
        if (a === "saveexit") { await save(); return exit(); }
        if (a === "exit") return exit();
        running = !!emu; t = performance.now();
      });
      s.append(m);
    }
    s.addEventListener("click", (e) => { if (e.target.closest("[data-ph=menu]")) menu(); });
  }

  // The game's own save, kept on the phone (the browser's storage in the preview).
  function db() { return new Promise((ok, no) => { const r = indexedDB.open("everplay-saves", 1); r.onupgradeneeded = () => r.result.createObjectStore("saves"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
  async function loadSave(key) { try { const d = await db(); return await new Promise((ok) => { const q = d.transaction("saves").objectStore("saves").get(key); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); } catch { return null; } }
  async function keepSave(key, bytes) { try { const d = await db(); await new Promise((ok) => { const t = d.transaction("saves", "readwrite"); t.objectStore("saves").put(bytes, key); t.oncomplete = ok; t.onerror = ok; }); } catch { /* no storage */ } }

  function toast(text) {
    const t = document.createElement("div");
    t.className = "ph-toast"; t.setAttribute("role", "status"); t.textContent = text;
    document.body.append(t);
    setTimeout(() => t.remove(), 1600);
  }

  // ------------------------------------------------------------------ preview-only controls
  function previewPanel() {
    if (!window.PREVIEW || $("#phPreview")) return;
    const box = document.createElement("div");
    box.className = "ph-preview"; box.id = "phPreview";
    const draw = () => {
      const on = !!store.get(LINKED, {}).preview_all;
      box.innerHTML = `<span>Phone preview.</span><button class="ghost-btn small" data-p="new">Start as a new player</button><button class="ghost-btn small" data-p="link">${on ? "Unlink the dongle" : "Pretend every console is linked by dongle"}</button>`;
    };
    box.addEventListener("click", (e) => {
      const a = e.target.closest("[data-p]")?.dataset.p;
      if (a === "new") { store.set(CAL, null); try { localStorage.removeItem(CAL); } catch { /* none */ } paintMid(); paintVoicePage(); }
      if (a === "link") {
        const l = store.get(LINKED, {}), on = !l.preview_all;
        l.preview_all = on;
        store.set(LINKED, l);
        toast(on ? "Every console counts as linked" : "Dongle unlinked");
      }
      draw();
    });
    draw();
    $("#view-settings .cal-grid")?.before(box);
  }

  // The preview can't load box art from the internet: hide a picture that doesn't load.
  if (window.PREVIEW) document.addEventListener("error", (e) => { if (e.target.tagName === "IMG") e.target.style.visibility = "hidden"; }, true);

  window.Phone = { launchButton, calibrate };
  paintMid(); placeMid(); paintVoicePage(); previewPanel();
})();
