// Everplay on the phone: what the Android app (and its preview) adds to the app's pages.
//
// - First launch: the introduction (20 seconds on the phone), then straight into face calibration,
//   then voice calibration, full screen. One movement or word at a time; a miss is tried again there
//   and then, with Skip. Each part ends with its results and Retry all, Retry failed or Proceed.
//   Then the home page arrives as usual and its first demo plays by itself.
// - The Voice page becomes Calibrate: the same face and voice calibration, in the chosen game's look,
//   with Face and Voice to choose from and the player's own words.
// - Face: an AR scanner, MediaPipe's face mesh in the home page's colours. Voice: live microphone
//   bars. Both give tips as they go (closer, further, louder, softer, too noisy).
// - The home page holds no profile: going home clears the one in use; launching a game picks it.
// - Launch game is greyed unless the game plays inside the app (Game Boy Advance: "Launch Emulator";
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

  // ------------------------------------------------------------------ full-screen sheets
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

  const KIND_NAME = { face: "Face", voice: "Voice", both: "Face and voice" };

  // ------------------------------------------------------------------ what gets checked
  const FACE_STEPS = [
    { id: "scan", name: "Face scan", how: "Hold the phone at arm's length and look at it", focus: [] },
    { id: "smile_left", name: "Half smile, left", how: "Pull the left corner of your mouth up", focus: [61, 40, 39, 185, 146] },
    { id: "smile_right", name: "Half smile, right", how: "Pull the right corner of your mouth up", focus: [291, 270, 269, 409, 375] },
    { id: "brows_up", name: "Raise your eyebrows", how: "Raise them and hold", focus: [105, 66, 107, 334, 296, 336, 70, 300] },
    { id: "pucker", name: "Pucker your lips", how: "Like a kiss", focus: [0, 17, 13, 14, 61, 291, 37, 267, 84, 314] },
    { id: "head", name: "Head range", how: "Turn left, right, up and down, as far as is comfortable", focus: [1, 4, 5] },
  ];
  // One small set of words that means the same on every console the app supports.
  const WORDS = ["up", "down", "left", "right", "a", "b", "start", "go", "stop"];
  const TRIES = 3;

  const saved = () => store.get(CAL, null);
  const customWords = () => saved()?.custom || [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------------ live tips
  // From what the camera and microphone measure. The app's bridge sends the same numbers.
  //   face: { size: face width / picture width, light: 0..1, yaw: degrees, found }
  //   voice: { level: 0..1 while speaking, peak: 0..1, noise: 0..1 before speaking }
  function faceTip(m) {
    if (!m.found) return "Look at the phone so it can find your face";
    if (m.size < 0.3) return "Move a little closer";
    if (m.size > 0.62) return "Move back a little";
    if (m.light < 0.25) return "More light on your face, please";
    if (Math.abs(m.yaw) > 22 && !m.turning) return "Face the phone";
    return "";
  }
  function voiceTip(m) {
    if (m.noise > 0.3) return "Too much background noise";
    if (m.peak > 0.96) return "A little softer";
    if (m.speaking && m.level < 0.18) return "A little louder";
    return "";
  }

  // ------------------------------------------------------------------ the AR face scanner
  // MediaPipe's face mesh (478 points in the app; its 468-point canonical model here), drawn in the
  // home page's colours: glowing lines and points, a band of light that sweeps the face, and the
  // points that matter for the current movement pulsing.
  async function faceScanner(canvas) {
    const THREE = await import(new URL("../everplay/three.module.min.js", BASE));
    const { POINTS, TRIANGLES } = await import(new URL("face_mesh.js", BASE));
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
    camera.position.set(0, 0, 46);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(POINTS, 3));
    geo.setIndex(TRIANGLES);
    const n = POINTS.length / 3, colours = new Float32Array(n * 3), base = [];
    const ring = [[0.36, 0.83, 1], [0.66, 0.55, 1], [1, 0.48, 0.74], [1, 0.72, 0.36], [0.45, 0.9, 0.62]];      // the hexagon's colours
    for (let i = 0; i < n; i++) {
      const y = (POINTS[i * 3 + 1] + 9.4) / 17.7, k = y * (ring.length - 1), a = ring[Math.floor(k)], b = ring[Math.min(ring.length - 1, Math.floor(k) + 1)], f = k % 1;
      base.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    const head = new THREE.Group();
    const lines = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dots = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.34, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    const skin = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1d2a55, transparent: true, opacity: 0.35, depthWrite: true }));
    const focusGeo = new THREE.BufferGeometry();
    const focus = new THREE.Points(focusGeo, new THREE.PointsMaterial({ size: 1.8, color: 0xfff6c2, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    head.add(skin, lines, dots, focus);
    head.position.y = -0.4;
    scene.add(head);
    const state = { yaw: 0, pitch: 0, roll: 0, scale: 1, focus: [], scan: -1, done: false };
    let on = true, t0 = performance.now();
    const fit = () => { const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(canvas);
    const draw = (now) => {
      if (!on) return;
      const t = (now - t0) / 1000;
      head.rotation.set(state.pitch * Math.PI / 180, state.yaw * Math.PI / 180 + Math.sin(t * 0.7) * 0.04, state.roll * Math.PI / 180);
      head.scale.setScalar(state.scale);
      const sweep = state.scan >= 0 ? 9 - state.scan * 18.5 : 99;
      for (let i = 0; i < n; i++) {
        const y = POINTS[i * 3 + 1], glow = Math.max(0, 1 - Math.abs(y - sweep) / 1.6), c = base[i], k = state.done ? 1 : 0.55 + glow * 1.2;
        colours[i * 3] = Math.min(1, c[0] * k + glow * 0.6); colours[i * 3 + 1] = Math.min(1, c[1] * k + glow * 0.6); colours[i * 3 + 2] = Math.min(1, c[2] * k + glow * 0.6);
      }
      geo.attributes.color.needsUpdate = true;
      focus.material.size = 1.6 + Math.sin(t * 6) * 0.6;
      renderer.render(scene, camera);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    return {
      set(o) {
        Object.assign(state, o);
        if (o.focus) focusGeo.setAttribute("position", new THREE.Float32BufferAttribute(o.focus.flatMap((i) => [POINTS[i * 3], POINTS[i * 3 + 1], POINTS[i * 3 + 2] + 0.15]), 3));
      },
      stop() { on = false; ro.disconnect(); renderer.dispose(); },
    };
  }

  // ------------------------------------------------------------------ the microphone bars
  const BARS = 24;
  const barsHtml = () => `<div class="ph-bars" aria-hidden="true">${Array.from({ length: BARS }, (_, i) => `<i style="--h:${(i / (BARS - 1)) * 300}"></i>`).join("")}</div>`;
  function setBars(el, level, t) {
    const bars = el.querySelectorAll(".ph-bars i");
    bars.forEach((b, i) => {
      const mid = 1 - Math.abs(i - (BARS - 1) / 2) / (BARS / 2);
      const v = Math.max(0.06, Math.min(1, level * (0.45 + 0.55 * mid) * (0.75 + 0.25 * Math.sin(t * 13 + i * 1.7))));
      b.style.transform = `scaleY(${v.toFixed(3)})`;
    });
  }

  // ------------------------------------------------------------------ one check
  // The Android app measures with its camera and microphone (window.EverplayNative). The preview
  // plays the same steps with made-up numbers, so the tips, a miss, a try-again and a skip can be seen:
  // the pucker misses once, the first "b" is too quiet, and "stop" is drowned by noise the first time.
  const seen = new Set();
  let voiceRuns = 0;
  async function runFace(step, ui, live) {
    if (NATIVE?.faceCheck) return JSON.parse(await NATIVE.faceCheck(step.id));
    const first = !seen.has(step.id); seen.add(step.id);
    ui.focus(step.focus);
    if (step.id === "scan") {
      for (const [size, ms] of [[0.22, 900], [0.34, 600]]) { live({ size, found: true, light: 0.7, yaw: 0 }); ui.scanner?.set({ scale: 0.55 + size }); await wait(ms); }
      for (let k = 0; k <= 20; k++) { ui.scanner?.set({ scan: k / 20, scale: 0.92 }); live({ size: 0.42, found: true, light: 0.7, yaw: 0 }); await wait(55); }
      ui.scanner?.set({ scan: -1 });
      return { ok: true };
    }
    if (step.id === "head") {
      for (const [yaw, pitch] of [[-28, 0], [28, 0], [0, -18], [0, 16], [0, 0]]) { ui.scanner?.set({ yaw, pitch }); live({ size: 0.42, found: true, light: 0.7, yaw, turning: true }); await wait(520); }
      return { ok: true };
    }
    live({ size: 0.42, found: true, light: 0.7, yaw: 0 });
    await wait(1300);
    const ok = !(step.id === "pucker" && first);
    return { ok, note: ok ? "" : "Pucker a little more, like a kiss" };
  }
  async function runWord(word, reading, attempt, ui, live) {
    if (NATIVE?.hearWord) return JSON.parse(await NATIVE.hearWord(word));
    const quietOnce = word === "b" && reading === 1 && attempt === 1 && !seen.has("w:b");
    if (quietOnce) seen.add("w:b");
    const noisy = word === "stop" && voiceRuns === 1;
    const t0 = performance.now();
    while (performance.now() - t0 < 900) {
      const t = (performance.now() - t0) / 1000, speaking = t > 0.15 && t < 0.7;
      const level = noisy ? 0.45 + Math.random() * 0.15 : speaking ? (quietOnce ? 0.12 : 0.6) * (0.7 + Math.random() * 0.5) : 0.04;
      ui.bars(level, t);
      live({ level, peak: level, speaking, noise: noisy ? 0.5 : 0.05 });
      await wait(40);
    }
    ui.bars(0.04, 0);
    return { heard: !noisy && !quietOnce, note: noisy ? "Too much background noise" : quietOnce ? "A little louder" : "" };
  }

  // ------------------------------------------------------------------ the calibration view
  // Face first, then voice, each on its own. One movement or one word at a time. A miss is tried
  // again there and then (Skip moves on). At the end of each part: its results, then Retry all,
  // Retry failed or Proceed. mode "first": right after the first introduction, starting by itself,
  // then the home page. mode "page": the Calibrate page, with Face and Voice to choose from.
  function calibration(host, mode, onDone) {
    const run = { face: {}, voice: {}, custom: [...customWords()] };
    host.innerHTML = `<div class="ph-cal">
        ${mode === "page" ? `<div class="ph-tabs" role="tablist"><button role="tab" data-part="face">Face</button><button role="tab" data-part="voice">Voice</button></div>` : ""}
        <div class="ph-head"><b class="ph-part"></b><span class="ph-count"></span></div>
        <div class="ph-dots" aria-hidden="true"></div>
        <div class="ph-stage">
          <div class="ph-ar"><canvas class="ph-face" aria-hidden="true"></canvas><i class="ph-ring"></i><i class="ph-corners"></i></div>
          <div class="ph-mic" hidden>${barsHtml()}</div>
          <p class="ph-tip" role="status" aria-live="polite"></p>
        </div>
        <div class="ph-prompt" id="phPrompt" aria-live="polite"></div>
        <div class="ph-extra"></div>
        <div class="ph-foot"></div>
        ${NATIVE ? "" : `<p class="ph-note">Preview: the camera and microphone are off here, so what they see and hear is made up.</p>`}
      </div>`;
    const q = (sel) => host.querySelector(sel);
    let scanner = null, stopped = false, part = "face", skip = null;
    const ui = { focus: (ids) => scanner?.set({ focus: ids }), bars: (level, t) => setBars(q(".ph-mic"), level, t), get scanner() { return scanner; } };
    faceScanner(q(".ph-face")).then((x) => { scanner = x; if (stopped) x.stop(); }).catch(() => q(".ph-ar").classList.add("flat"));
    const tip = (text) => { const el = q(".ph-tip"); if (el.textContent !== text) el.textContent = text; el.classList.toggle("on", !!text); };
    const prompt = (big, small = "", kind = "") => { const el = q("#phPrompt"); el.className = `ph-prompt ${kind}`; el.innerHTML = `${esc(big)}${small ? `<small>${esc(small)}</small>` : ""}`; };
    const foot = (html) => { q(".ph-foot").innerHTML = html; };
    const extra = (html) => { q(".ph-extra").innerHTML = html; };
    const items = (p) => (p === "face" ? FACE_STEPS.map((x) => x.id) : [...WORDS, ...run.custom]);
    const nameOf = (p, id) => (p === "face" ? FACE_STEPS.find((x) => x.id === id).name : `"${id}"`);
    function head(p, i, n) {
      part = p;
      q(".ph-part").textContent = p === "face" ? "Face" : "Voice";
      q(".ph-count").textContent = n ? `${i + 1} of ${n}` : "";
      q(".ph-dots").innerHTML = items(p).map((id) => { const r = run[p][id]; return `<i class="${r ? (r.ok ? "ok" : "bad") : ""}${n && id === current ? " now" : ""}"></i>`; }).join("");
      q(".ph-ar").hidden = p !== "face"; q(".ph-mic").hidden = p !== "voice";
      host.querySelectorAll("[data-part]").forEach((b) => b.setAttribute("aria-selected", b.dataset.part === p));
    }
    let current = null;
    // Waits ms, or less if Skip is pressed: true when skipped.
    const orSkip = (ms) => new Promise((ok) => { const t = setTimeout(() => { skip = null; ok(false); }, ms); skip = () => { clearTimeout(t); skip = null; ok(true); }; });

    async function face(id, i, n) {
      const step = FACE_STEPS.find((x) => x.id === id);
      for (let attempt = 1; ; attempt++) {
        if (stopped) return;
        head("face", i, n);
        prompt(step.name, step.how);
        foot(attempt > 1 ? `<button class="ghost-btn" data-cal="skip">Skip</button>` : "");
        const r = await runFace(step, ui, (m) => tip(faceTip(m)));
        tip("");
        if (r.ok) { run.face[id] = { ok: true, tries: attempt }; prompt("✓ " + step.name, "Got it", "good"); foot(""); await wait(650); return; }
        prompt("Let's try that again", r.note || step.how, "again");
        foot(`<button class="ghost-btn" data-cal="skip">Skip</button>`);
        if (await orSkip(1600)) { run.face[id] = { ok: false, skipped: true, tries: attempt, note: "Skipped" }; return; }
      }
    }
    async function word(w, i, n) {
      let readings = 0, attempt = 0;
      while (readings < TRIES) {
        if (stopped) return;
        attempt++;
        head("voice", i, n);
        prompt(`Say "${w}"`, `${readings + 1} of ${TRIES}`);
        foot(attempt > readings + 1 ? `<button class="ghost-btn" data-cal="skip">Skip</button>` : "");
        const r = await runWord(w, readings + 1, attempt, ui, (m) => tip(voiceTip(m)));
        tip("");
        if (r.heard) { readings++; prompt(`✓ "${w}"`, `${readings} of ${TRIES}`, "good"); foot(""); await wait(350); continue; }
        prompt("Say it again", r.note || `"${w}"`, "again");
        foot(`<button class="ghost-btn" data-cal="skip">Skip</button>`);
        if (await orSkip(1500)) { run.voice[w] = { ok: false, skipped: true, heard: readings, of: TRIES, note: "Skipped" }; return; }
      }
      run.voice[w] = { ok: true, heard: TRIES, of: TRIES, tries: attempt };
    }
    async function go(p, only) {
      stopped = false;
      if (p === "voice") voiceRuns++;
      const list = only || items(p);
      for (const id of list) delete run[p][id];
      extra("");
      for (let i = 0; i < list.length; i++) {
        current = list[i];
        await (p === "face" ? face(list[i], i, list.length) : word(list[i], i, list.length));
        if (stopped) return;
      }
      current = null;
      results(p);
    }
    const failed = (p) => items(p).filter((id) => run[p][id] && !run[p][id].ok);
    function results(p) {
      head(p, 0, 0);
      scanner?.set({ done: p === "face", focus: [] });
      const bad = failed(p);
      prompt(p === "face" ? "Face results" : "Voice results", bad.length ? `${bad.length} not done` : "Everything was recognised");
      extra(`<ul class="ph-steps">${items(p).map((id) => { const r = run[p][id]; return row(nameOf(p, id), r, r && (r.skipped ? "Skipped" : r.tries > (p === "face" ? 1 : TRIES) ? "Needed another try" : "")); }).join("")}</ul>`);
      foot(`<button class="ghost-btn" data-cal="all">Retry all</button><button class="ghost-btn" data-cal="failed" ${bad.length ? "" : "disabled"}>Retry failed</button><button class="primary-btn" data-cal="proceed">Proceed</button>`);
    }
    function intro(p) {
      stopped = true; skip?.(); stopped = false;
      head(p, 0, 0);
      scanner?.set({ done: false, focus: [] });
      if (p === "face") {
        prompt(mode === "first" ? "First, your face" : "Face calibration", `${FACE_STEPS.length} movements, one at a time`);
        extra("");
        foot(`<button class="primary-btn" data-cal="start">Start</button>`);
        if (mode === "first") setTimeout(() => { if (part === "face" && q("[data-cal=start]")) go("face"); }, 1200);      // straight away on first launch
        return;
      }
      prompt(mode === "first" ? "Now, your voice" : "Voice calibration", `${items("voice").length} words, one at a time, each said ${TRIES} times`);
      extra(`<div class="ph-chips">${items("voice").map((w) => chip(w, run.custom.includes(w))).join("")}</div>
        <form class="ph-add"><input class="text-input" maxlength="24" placeholder="Add your own word" aria-label="Add your own word" autocomplete="off"><button class="ghost-btn">Add</button></form>`);
      foot(`<button class="primary-btn" data-cal="start">Start</button>`);
      const f = q(".ph-add");
      f.onsubmit = (e) => { e.preventDefault(); const w = f.querySelector("input").value.trim().toLowerCase().replace(/[^a-z0-9 ]/g, ""); if (w && !items("voice").includes(w)) run.custom.push(w); intro("voice"); q(".ph-add input")?.focus(); };
      q(".ph-chips").onclick = (e) => { const x = e.target.closest("[data-unword]"); if (x) { run.custom = run.custom.filter((w) => w !== x.dataset.unword); intro("voice"); } };
    }
    host.onclick = (e) => {
      const tab = e.target.closest("[data-part]");
      if (tab) { intro(tab.dataset.part); return; }
      const a = e.target.closest("[data-cal]")?.dataset.cal;
      if (a === "skip") skip?.();
      if (a === "start") go(part);
      if (a === "all") go(part);
      if (a === "failed") go(part, failed(part));
      if (a === "proceed") {
        keep(run);
        if (part === "face") return intro("voice");
        if (mode === "first") { finish(); return onDone?.(); }
        toast("Calibration saved"); intro("face");
      }
    };
    function finish() { stopped = true; skip?.(); scanner?.stop(); }
    intro("face");
    return { stop: finish };
  }
  const chip = (w, mine) => `<span class="ph-chip">${esc(w)}${mine ? `<button data-unword="${esc(w)}" aria-label="Remove ${esc(w)}">×</button>` : ""}</span>`;
  const row = (name, r, note) => `<li><i class="ph-mark ${r ? (r.ok ? "ok" : "bad") : ""}">${r ? (r.ok ? "✓" : "✕") : "•"}</i><span>${esc(name)}${note ? `<small>${esc(note)}</small>` : ""}</span></li>`;

  // Results add up: a retry only replaces what it checked again.
  function keep(run) {
    const old = saved() || { face: {}, voice: {}, custom: [] };
    const now = { face: { ...old.face, ...run.face }, voice: { ...old.voice, ...run.voice }, custom: run.custom, savedAt: new Date().toISOString() };
    store.set(CAL, now);
    if (NATIVE?.saveCalibration) NATIVE.saveCalibration(JSON.stringify(now));
  }

  // ------------------------------------------------------------------ first launch
  // After the first introduction: face and voice, straight away, full screen; then the home page as
  // usual, and the home page's first demo plays by itself.
  function firstRun(showHome) {
    let cal = null;
    // Smooth hand-overs: the set-up fades in over the end of the introduction, fades out over the home
    // page, the home page finishes its own loading, and only then does the demo begin.
    const home = async (demo) => {
      cal?.stop();
      const s = sheet;
      s?.classList.add("ph-leave");
      await wait(quiet() ? 0 : 750);
      if (sheet === s) closeSheet();
      try { await showHome(); } catch { /* the home page is there anyway */ }
      if (demo) { await wait(quiet() ? 200 : 1400); window.Guide?.demo("play", "tour"); }
    };
    const s = openSheet("Set up", () => home(false));      // closing it skips set-up; the Calibrate page has it any time
    s.classList.add("ph-first");
    $(".ph-foot", s).remove();
    cal = calibration(body(), "first", () => home(true));
  }

  // ------------------------------------------------------------------ the Voice page: calibration
  function paintPage() {
    const view = $("#view-calibrate");
    if (!view) return;
    let host = $("#phCalPage");
    if (!host) {
      view.classList.add("ph-calpage");
      host = document.createElement("div"); host.id = "phCalPage";
      view.append(host);
      const nav = $('.nav-item[data-view="calibrate"] span'); if (nav) nav.textContent = "Calibrate";
      $("#view-calibrate .page-head h1") && ($("#view-calibrate .page-head h1").textContent = "Calibrate");
    }
    if (!host.dataset.on) { host.dataset.on = "1"; calibration(host, "page"); }
  }

  // ------------------------------------------------------------------ the home page holds no profile
  function home() {
    document.body.classList.add("ph-none");      // nothing reads as in use until a game is launched
  }
  document.addEventListener("click", (e) => {
    const l = e.target.closest("[data-launch]");
    if (l) document.body.classList.remove("ph-none");
  }, true);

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
    if (b) { e.preventDefault(); e.stopPropagation(); document.body.classList.remove("ph-none"); window.useProfile?.(b.dataset.emu); cartridge(b.dataset.ofgame, b.dataset.name); }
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
        <i class="ph-grille"></i><i class="ph-led"></i>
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
      if (a === "new") { try { localStorage.removeItem(CAL); localStorage.removeItem("everSeen"); } catch { /* none */ } location.reload(); }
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

  window.Phone = { launchButton, firstRun, home };
  paintPage(); previewPanel(); home();
})();
