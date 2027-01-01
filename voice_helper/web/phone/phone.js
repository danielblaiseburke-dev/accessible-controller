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
  // The Android app's bridge (HomeActivity.java, "Native"). Its answers come back as window.everplay.on(what, data).
  const N = window.Native || null;
  const ears = {};
  const hear = (what, fn) => { (ears[what] ||= new Set()).add(fn); return () => ears[what].delete(fn); };
  if (N) window.everplay = { on(what, d) { for (const fn of [...(ears[what] || [])]) { try { fn(d); } catch (e) { N.log("page", `${what}: ${e}`); } } } };
  // The games the phone app plays itself, by the name the home page gives them.
  const nativeId = (name) => (/fire ?red/i.test(name || "") ? "firered" : /leaf ?green/i.test(name || "") ? "leafgreen" : /minish cap/i.test(name || "") ? "minish"
    : /ship of harkinian|ocarina of time(?! 3d)/i.test(name || "") ? "oot" : /echoes of wisdom/i.test(name || "") ? "echoes" : null);
  const nativeState = () => { try { return JSON.parse(N.state()); } catch { return { profile: {}, games: {}, have: {} }; } };
  const BASE = document.currentScript?.src || location.href;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = {
    get: (k, d = null) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } },
  };
  const CAL = "everplay.calibration", LINKED = "everplay.linked";
  const SETUP = "everplay.setup";      // first-launch set-up: unset until it ends, "voice" once face is done, "done"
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
    steer();
    return sheet;
  }
  function closeSheet() { if (!sheet) return; sheet.remove(); sheet = null; steer(); }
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
  const TRIES = N ? 2 : 3;          // good readings of each word (the phone app measures two, as its voice check always has)

  const saved = () => store.get(CAL, null);
  const customWords = () => saved()?.custom || [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------------ live tips
  // From what the camera and microphone measure. The app's bridge sends the same numbers.
  //   face: { size: face width / picture width, light: 0..1, yaw: degrees, found }
  //   voice: { level: 0..1 while speaking, peak: 0..1, noise: 0..1 before speaking }
  function faceTip(m) {
    if (typeof m.text === "string") return m.text;        // the phone app's own checks word their tips
    if (!m.found) return "Look at the phone so it can find your face";
    if (m.size < 0.3) return "Move a little closer";
    if (m.size > 0.62) return "Move back a little";
    if (m.light < 0.25) return "More light on your face, please";
    if (Math.abs(m.yaw) > 22 && !m.turning) return "Face the phone";
    return "";
  }
  // The short error shown with the orange blink, before "Let's try that again".
  function faceMiss(note = "") {
    if (/camera|see your face|eye level/i.test(note)) return "Face not read";
    if (/further|turn/i.test(note)) return "Turn not big enough";
    if (/clear|bigger|more/i.test(note)) return "Move too small";
    return "Not read";
  }
  function voiceMiss(note = "") {
    if (/noise/i.test(note)) return "Too noisy";
    if (/sounded like/i.test(note)) return "Different word heard";
    if (/louder/i.test(note)) return "Too quiet";
    if (/softer/i.test(note)) return "Too loud";
    return "Word not heard";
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
    // The lines share the points, so they follow the real face when the phone sends it.
    const edges = new Set();
    for (let i = 0; i < TRIANGLES.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const x = TRIANGLES[i + a], y = TRIANGLES[i + b]; edges.add(x < y ? x * 1000 + y : y * 1000 + x); }
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute("position", geo.attributes.position);
    edgeGeo.setIndex([...edges].flatMap((e) => [Math.floor(e / 1000), e % 1000]));
    const lines = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dots = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.34, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    const skin = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1d2a55, transparent: true, opacity: 0.35, depthWrite: true, side: THREE.DoubleSide }));
    const focusGeo = new THREE.BufferGeometry();
    const focus = new THREE.Points(focusGeo, new THREE.PointsMaterial({ size: 1.8, color: 0xfff6c2, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    head.add(skin, lines, dots, focus);
    head.position.y = -0.4;
    scene.add(head);
    const state = { yaw: 0, pitch: 0, roll: 0, scale: 1, focus: [], scan: -1, done: false };
    // The player's real face, from the phone's camera: 468 points (x, y in the picture, and depth),
    // shown as in a mirror and sized like the model, so its shape, mouth and brows are theirs.
    const pos = geo.attributes.position, model = Float32Array.from(POINTS);
    let real = null, realAt = 0, wasReal = false;
    function takeReal(pts, aspect) {
      const k = Math.min(pts.length / 3, n);
      let cx = 0, cy = 0, lo = 9, hi = -9;
      for (let i = 0; i < k; i++) { cx += pts[i * 3]; cy += pts[i * 3 + 1]; lo = Math.min(lo, pts[i * 3 + 1]); hi = Math.max(hi, pts[i * 3 + 1]); }
      cx /= k; cy /= k;
      const s = 17.7 / Math.max(0.01, hi - lo);
      for (let i = 0; i < k; i++) {
        pos.array[i * 3] = (cx - pts[i * 3]) * aspect * s;
        pos.array[i * 3 + 1] = (cy - pts[i * 3 + 1]) * s;
        pos.array[i * 3 + 2] = -pts[i * 3 + 2] * aspect * s;
      }
      pos.needsUpdate = true;
      geo.computeBoundingSphere();
    }
    let on = true, t0 = performance.now();
    const fit = () => { const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(canvas);
    const draw = (now) => {
      if (!on) return;
      const t = (now - t0) / 1000;
      const isReal = real && now - realAt < 700;
      if (isReal) { takeReal(real.pts, real.aspect); real = null; wasReal = true; }
      else if (wasReal && now - realAt >= 700) { pos.array.set(model); pos.needsUpdate = true; wasReal = false; }      // the face left the picture
      if (wasReal) head.rotation.set(0, 0, 0);      // the real points already turn with the head
      else head.rotation.set(state.pitch * Math.PI / 180, state.yaw * Math.PI / 180 + Math.sin(t * 0.7) * 0.04, state.roll * Math.PI / 180);
      head.scale.setScalar(state.scale);
      const sweep = state.scan >= 0 ? 9 - state.scan * 18.5 : 99;
      for (let i = 0; i < n; i++) {
        const y = POINTS[i * 3 + 1], glow = Math.max(0, 1 - Math.abs(y - sweep) / 1.6), c = base[i], k = state.done ? 1 : 0.55 + glow * 1.2;
        colours[i * 3] = Math.min(1, c[0] * k + glow * 0.6); colours[i * 3 + 1] = Math.min(1, c[1] * k + glow * 0.6); colours[i * 3 + 2] = Math.min(1, c[2] * k + glow * 0.6);
      }
      geo.attributes.color.needsUpdate = true;
      focus.material.size = 1.6 + Math.sin(t * 6) * 0.6;
      if (state.focus.length) { const f = focusGeo.attributes.position; if (f) { state.focus.forEach((i, j) => { f.array[j * 3] = pos.array[i * 3]; f.array[j * 3 + 1] = pos.array[i * 3 + 1]; f.array[j * 3 + 2] = pos.array[i * 3 + 2] + 0.15; }); f.needsUpdate = true; } }
      renderer.render(scene, camera);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    return {
      set(o) {
        if (o.points) { real = { pts: o.points, aspect: o.aspect || 0.75 }; realAt = performance.now(); }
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
    if (NATIVE) return NATIVE.faceCheck(step, ui, live);
    const first = !seen.has(step.id); seen.add(step.id);
    ui.focus(step.focus); ui.camera(true);
    if (step.id === "scan") {
      ui.phase("hold");
      for (const [size, ms] of [[0.22, 900], [0.34, 600]]) { live({ size, found: true, light: 0.7, yaw: 0 }); ui.scanner?.set({ scale: 0.55 + size }); await wait(ms); }
      for (let k = 0; k <= 20; k++) { ui.scanner?.set({ scan: k / 20, scale: 0.92 }); live({ size: 0.42, found: true, light: 0.7, yaw: 0 }); await wait(55); }
      ui.scanner?.set({ scan: -1 });
      return { ok: true };
    }
    if (step.id === "head") {
      for (const [yaw, pitch, say] of [[-28, 0, "Turn left"], [28, 0, "Turn right"], [0, -18, "Look up"], [0, 16, "Look down"]]) { ui.phase("go", 900, say); ui.scanner?.set({ yaw, pitch }); live({ size: 0.42, found: true, light: 0.7, yaw, turning: true }); await wait(900); }
      ui.scanner?.set({ yaw: 0, pitch: 0 }); ui.phase("");
      return { ok: true };
    }
    live({ size: 0.42, found: true, light: 0.7, yaw: 0 });
    if (step.id === "smile_left" && first) { ui.phase("rest", 1500, "Relax your face and keep still"); await wait(1500); }
    ui.phase("ready", 1500, step.how); await wait(1500);
    ui.phase("go", 1800, step.how); await wait(1800);
    const ok = !(step.id === "pucker" && first);
    return { ok, note: ok ? "" : "Pucker a little more, like a kiss" };
  }
  async function runWord(word, reading, attempt, ui, live) {
    if (NATIVE) return NATIVE.hearWord(word, ui, live);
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


  // ------------------------------------------------------------------ the phone's camera and microphone
  // In the Android app: the real face and voice, measured the way its first screens always did
  // (webapp/js/scan.js and calibrate.js, shared with the web version), and kept in the player's
  // profile, which the games read. One movement or one word at a time, as the page asks for them.
  const NATIVE = N ? nativeChecks() : null;
  let busy = false;         // a calibration is measuring: what is heard is for it, not for steering the pages

  // Steering the pages by voice, as on Windows: the app's own words for moving around, said straight
  // away (no "controller" first, since no game is running here). Off while a sheet or a calibration is up.
  const STEER = ["up", "down", "left", "right", "next", "previous", "select", "back", "help", "home", "play", "library", "controls", "learn", "combos", "profiles", "calibrate", "settings", "playstation", "xbox", "switch", "nintendo", "gameboy", "gamecube", "stop", "sleep", "wake"];
  function steer() {
    if (!N) return;
    const on = !sheet && !busy && nativeState().mic;
    N.listen(JSON.stringify(on ? STEER : []));
  }
  // Only a word said on its own steers (build 16 on the Flip 8: talk nearby was heard as "home" or
  // "back" and left the page). The pages go into voice steering at the first word, not at start-up,
  // where it moved the highlight and scrolled My Games over the hexagon.
  if (N) hear("heard", async (d) => {
    const raw = String(d.text || "").trim();
    if (!raw || /\[[a-z]+\]/.test(raw) || raw.split(/\s+/).length > 2 || sheet || busy) return;
    try {
      if (typeof S !== "undefined" && S && !S.app_mode) await window.api?.("type", { text: "controller" });
      await window.api?.("type", { text: raw });
    } catch { /* not steering this time */ }
  });
  function nativeChecks() {
    const MOVES = { smile_left: "mouthSmileLeft", smile_right: "mouthSmileRight", brows_up: "browInnerUp", pucker: "mouthPucker" };
    let libs = null, rest = null, confirmMs = 0;
    const lib = () => (libs ||= Promise.all([import(new URL("js/calibrate.js", BASE)), import(new URL("js/scan.js", BASE))]).then(([c, sc]) => ({ ...c, ...sc })));
    const profile = () => nativeState().profile || {};
    const keepProfile = (change) => { const p = profile(); change(p); N.save(JSON.stringify(p)); };
    async function allowed() {
      const st = nativeState();
      if (st.camera && st.mic) return st;
      const answer = new Promise((ok) => { const off = hear("allowed", (d) => { off(); ok(d); }); setTimeout(() => { off(); ok(nativeState()); }, 60000); });
      N.allow();
      return answer;
    }
    // The mesh follows the head; the tip says what to change. Mirror image, as in a mirror.
    const follow = (ui, live) => hear("frame", (f) => {
      if (f.none) { live({ text: "Look at the phone so it can find your face" }); return; }
      ui.scanner?.set({ yaw: -(f.yaw || 0), pitch: f.pitch || 0, scale: 0.62 + Math.min(0.45, (f.box?.w || 0.4) * 0.8), ...(f.pts ? { points: f.pts, aspect: f.aspect } : {}) });
    });
    async function record(ms, ui, live) {
      const got = [];
      const offA = follow(ui, live), offB = hear("frame", (f) => { if (!f.none) { got.push(f); live({ text: "" }); } });
      await wait(ms);
      offA(); offB();
      return got;
    }
    async function needRest(ui, live) {
      if (rest && rest.length >= 5) return;
      ui.phase("rest", 3500, "Relax your face and keep still");
      await wait(500);
      rest = await record(3000, ui, live);
    }
    return {
      async faceCheck(step, ui, live) {
        const ok = await allowed();
        if (!ok.camera) return { ok: false, note: "Everplay needs the camera. Allow it under the app's permissions in Settings." };
        ui.camera(true);
        const L = await lib();
        if (step.id === "scan") {
          const scan = new L.FaceScan(), t0 = Date.now();
          ui.phase("hold");
          return new Promise((done) => {
            const offA = follow(ui, live);
            // The time limit runs by itself: if the camera stops sending pictures, this still ends.
            const limit = setTimeout(() => { offA(); offB(); done({ ok: false, note: "The camera couldn't see your face. Hold the phone at eye level" }); }, 25000);
            const offB = hear("frame", (f) => {
              const r = scan.feed(f.none ? null : f);
              ui.scanner?.set({ scan: r.done ? -1 : r.progress });
              const miss = L.CHECKS.map(([id]) => r.checks[id]).find((c) => !c.ok);
              live({ text: r.done ? "" : miss?.tip || "Hold still…" });
              if (r.done) {
                clearTimeout(limit); offA(); offB();
                rest = scan.result.rest;
                keepProfile((p) => { p.head_neutral = L.headNeutral(rest); p.scan = { at: new Date().toISOString(), faceWidth: scan.result.faceWidth, light: scan.result.light }; });
                N.log("scan", JSON.stringify({ faceWidth: scan.result.faceWidth, light: scan.result.light }));
                done({ ok: true });
              } else if (Date.now() - t0 > 25000) { clearTimeout(limit); offA(); offB(); done({ ok: false, note: miss?.tip || "Hold the phone at eye level and look at it" }); }
            });
          });
        }
        await needRest(ui, live);
        if (MOVES[step.id]) {
          ui.phase("ready", 1500, step.how);
          await wait(1500);
          ui.phase("go", 3000, step.how);
          const got = await record(3000, ui, live);
          ui.phase("");
          try {
            const cal = L.calibrateSignal(MOVES[step.id], rest, got);
            keepProfile((p) => { (p.gestures ||= {})[step.id] = cal; p.useFace = true; });
            N.log("cal", `${step.id} ${JSON.stringify(cal)}`);
            return { ok: true };
          } catch (e) {
            if (!(e instanceof L.CalibrationError)) throw e;
            keepProfile((p) => { if (p.gestures) delete p.gestures[step.id]; });   // a movement that isn't clear never presses a button
            N.log("cal", `${step.id} failed: ${e.message}`);
            return { ok: false, note: got.length < 5 ? "The camera couldn't see your face" : "Not clear enough yet. Make it a little bigger" };
          }
        }
        if (step.id === "head") {
          let p = profile(), head = { mode: "stick", roll: "off", deadzoneDeg: 5, rangeDeg: 14, ...(p.head || {}) }, signs = p.head_signs || { x: 1, y: 1, r: 1 };
          const plan = L.calibrationPlan({ head: { mode: "stick", roll: "off" }, gestures: {} });
          for (let i = 0; i + 1 < plan.length; i += 2) {
            const say = (k) => plan[k].prompt.replace(/\s*and hold$/, "");
            ui.phase("ready", 1000, say(i)); await wait(1000);
            ui.phase("go", plan[i].ms, say(i));
            const a = await record(plan[i].ms, ui, live);
            ui.phase("ready", 1000, say(i + 1)); await wait(1000);
            ui.phase("go", plan[i + 1].ms, say(i + 1));
            const b = await record(plan[i + 1].ms, ui, live);
            ui.phase("");
            try { ({ head, signs } = L.applyHeadItem(head, signs, plan[i].id, L.headItem(rest, a, b, plan[i].signal))); }
            catch (e) { if (!(e instanceof L.CalibrationError)) throw e; return { ok: false, note: "Turn a little further, as far as is comfortable" }; }
          }
          keepProfile((x) => { x.head = { deadzoneDeg: head.deadzoneDeg, rangeDeg: head.rangeDeg }; x.head_signs = signs; });
          return { ok: true };
        }
        return { ok: true };
      },
      async hearWord(word, ui, live) {
        const ok = await allowed();
        if (!ok.mic) return { heard: false, note: "Everplay needs the microphone. Allow it under the app's permissions in Settings." };
        ui.camera(false);
        return new Promise((done) => {
          let peak = 0;
          const t0 = performance.now();
          const offL = hear("level", (d) => {
            peak = Math.max(peak, d.v);
            ui.bars(Math.min(1, d.v * 1.6), (performance.now() - t0) / 1000);
            live({ level: d.v, peak: d.v, speaking: d.v > 0.06, noise: 0 });
          });
          // Its own time limit: a take that never ends (the microphone was taken away) can't hold up set-up.
          const limit = setTimeout(() => { offL(); offT(); ui.bars(0.04, 0); done({ heard: false, note: "I didn't catch it" }); }, 9000);
          const offT = hear("voiceTake", (d) => {
            clearTimeout(limit); offL(); offT();
            ui.bars(0.04, 0);
            if (d.ok) { confirmMs = Math.max(confirmMs, d.confirmMs || 0); return done({ heard: true }); }
            done({ heard: false, note: d.talk ? "Too much background noise" : d.heard ? `That sounded like "${d.heard}"` : peak < 0.12 ? "A little louder" : "I didn't catch it" });
          });
          N.voiceTake(word, JSON.stringify([...WORDS, ...customWords()]));
        });
      },
      stop() { N.camera(0, 0, 0, 0); busy = false; steer(); },
      saveCalibration(all, run) {
        keepProfile((p) => {
          if (Object.keys(run.face).length) { p.useFace = true; p.faceDone = true; }
          if (Object.keys(run.voice).length) {
            const hard = Object.entries(all.voice).filter(([, r]) => !r.ok).map(([w]) => w);
            p.voice = { ...(p.voice || {}), confirmMs: Math.min(600, Math.max(200, confirmMs || p.voice?.confirmMs || 200)), aliases: p.voice?.aliases || {}, hard };
            p.useVoice = true;
          }
          p.words = all.custom;
          p.onboarded = true;
        });
      },
    };
  }

  // ------------------------------------------------------------------ the calibration view
  // Face first, then voice, each on its own. One movement or one word at a time. A miss is tried
  // again there and then (Skip moves on). At the end of each part: its results, then Retry all,
  // Retry failed or Proceed. mode "first": right after the first introduction, starting by itself,
  // then the home page. mode "page": the Calibrate page, with Face and Voice to choose from.
  function calibration(host, mode, onDone, startPart = "face") {
    const run = { face: {}, voice: {}, custom: [...customWords()] };
    host.innerHTML = `<div class="ph-cal">
        ${mode === "page" ? `<div class="ph-tabs" role="tablist"><button role="tab" data-part="face">Face</button><button role="tab" data-part="voice">Voice</button></div>` : ""}
        <div class="ph-head"><b class="ph-part"></b><span class="ph-count"></span></div>
        <div class="ph-dots" aria-hidden="true"></div>
        <div class="ph-stage">
          <div class="ph-ar"><canvas class="ph-face" aria-hidden="true"></canvas><i class="ph-ring"></i>
            <svg class="ph-clock" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="100"></circle></svg></div>
          ${N ? `<div class="ph-cam" aria-hidden="true"></div>` : `<div class="ph-cam ph-cam-demo" aria-hidden="true"></div>`}
          <p class="ph-phase" aria-hidden="true"></p>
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
    let camOn = false;
    // The phone's own camera picture sits in the corner of the scanner, so the player can see themself.
    const placeCam = () => { const r = q(".ph-cam")?.getBoundingClientRect(); if (N && camOn && r && r.width) N.camera(r.left, r.top, r.width, r.height); };
    const ui = {
      focus: (ids) => scanner?.set({ focus: ids }), bars: (level, t) => setBars(q(".ph-mic"), level, t), get scanner() { return scanner; },
      say: (text) => { const el = q("#phPrompt small"); if (el) el.textContent = text; },
      camera: (on) => { q(".ph-stage").classList.toggle("cam", on); if (!N || camOn === on) return; camOn = on; N.points?.(on); if (on) requestAnimationFrame(placeCam); else N.camera(0, 0, 0, 0); },
      // What to do right now, over the face: Relax, Get ready (3, 2, 1), Now (the ring fills while it measures), or nothing.
      phase: (kind, ms = 0, text = "") => {
        clearInterval(countdown);
        const el = q(".ph-phase"), clock = q(".ph-clock"), ar = q(".ph-ar");
        ar.dataset.phase = kind;
        clock.classList.remove("run"); void clock.getBoundingClientRect();
        if (kind === "go") { clock.style.setProperty("--ms", `${ms}ms`); clock.classList.add("run"); }
        const label = { rest: "Relax", hold: "Scanning", go: "Now", ready: "Get ready" }[kind] || "";
        el.textContent = label; el.classList.toggle("on", !!label);
        if (kind === "ready" && ms >= 900) {
          let n = Math.max(1, Math.round(ms / 500));
          el.textContent = `Get ready · ${n}`;
          countdown = setInterval(() => { n--; if (n > 0) el.textContent = `Get ready · ${n}`; else clearInterval(countdown); }, ms / Math.max(1, Math.round(ms / 500)));
        }
        if (text) ui.say(text);
      },
    };
    let countdown = 0;
    if (N) { addEventListener("resize", placeCam); host.closest(".ph-body, .ph-sheet, main")?.addEventListener("scroll", placeCam, true); document.addEventListener("scroll", placeCam, true); }
    faceScanner(q(".ph-face")).then((x) => { scanner = x; if (stopped) x.stop(); }).catch(() => q(".ph-ar").classList.add("flat"));
    // A tip stays up for at least 1.6 s, so it can be read (build 16: they came and went too fast).
    let tipAt = 0, tipNext = null, tipWait = 0;
    const tip = (text, now) => {
      const el = q(".ph-tip");
      if (el.textContent === text) { tipNext = null; return; }
      const left = 1600 - (performance.now() - tipAt);
      if (!now && el.textContent && left > 0) { tipNext = text; if (!tipWait) tipWait = setTimeout(() => { tipWait = 0; if (tipNext !== null) { const t = tipNext; tipNext = null; tip(t); } }, left); return; }
      el.textContent = text; el.classList.toggle("on", !!text); tipAt = performance.now();
    };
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
      if (p !== "face" || !n) ui.camera(false);
      host.querySelectorAll("[data-part]").forEach((b) => b.setAttribute("aria-selected", b.dataset.part === p));
    }
    let current = null;
    // Waits ms, or less if Skip is pressed: true when skipped.
    const SKIP = {};
    const skipNow = () => new Promise((ok) => { skip = () => { skip = null; ok(SKIP); }; });
    const orSkip = (ms) => new Promise((ok) => { const t = setTimeout(() => { skip = null; ok(false); }, ms); skip = () => { clearTimeout(t); skip = null; ok(true); }; });

    let runId = 0;          // a run that was left (another started, or the page closed) stops at its next step
    async function face(id, i, n, left) {
      const step = FACE_STEPS.find((x) => x.id === id);
      for (let attempt = 1; ; attempt++) {
        if (left()) return;
        head("face", i, n);
        prompt(step.name, step.how);
        foot(attempt > 1 ? `<button class="ghost-btn" data-cal="skip">Skip</button>` : "");
        // On a try again, Skip works at once, also while the camera is still looking. A first try that
        // runs long gets it too, so nothing can hold the player there.
        const late = setTimeout(() => { if (!left() && !q("[data-cal=skip]")) foot(`<button class="ghost-btn" data-cal="skip">Skip</button>`); }, step.id === "head" ? 35000 : 15000);
        const r = await Promise.race([runFace(step, ui, (m) => { if (!left()) tip(faceTip(m)); }), skipNow()]);
        clearTimeout(late);
        if (left()) return;
        tip("", true); ui.phase("");
        if (r === SKIP) { run.face[id] = { ok: false, skipped: true, tries: attempt, note: "Skipped" }; return; }
        if (r.ok) { run.face[id] = { ok: true, tries: attempt }; prompt("✓ " + step.name, "Got it", "good"); foot(""); q(".ph-ar").dataset.phase = "done"; await wait(1400); return; }
        // A miss: a short orange blink with what went wrong, then the retry (Daniel, 30 Dec).
        await miss(faceMiss(r.note));
        if (left()) return;
        prompt("Let's try that again", r.note || step.how, "again");
        foot(`<button class="ghost-btn" data-cal="skip">Skip</button>`);
        if (await orSkip(2800)) { run.face[id] = { ok: false, skipped: true, tries: attempt, note: "Skipped" }; return; }
      }
    }
    async function word(w, i, n, left) {
      let readings = 0, attempt = 0;
      while (readings < TRIES) {
        if (left()) return;
        attempt++;
        head("voice", i, n);
        prompt(`Say "${w}"`, `${readings + 1} of ${TRIES}`);
        foot(attempt > readings + 1 ? `<button class="ghost-btn" data-cal="skip">Skip</button>` : "");
        const late = setTimeout(() => { if (!left() && !q("[data-cal=skip]")) foot(`<button class="ghost-btn" data-cal="skip">Skip</button>`); }, 8000);
        const r = await Promise.race([runWord(w, readings + 1, attempt, ui, (m) => { if (!left()) tip(voiceTip(m)); }), skipNow()]);
        clearTimeout(late);
        if (left()) return;
        tip("", true);
        if (r === SKIP) { run.voice[w] = { ok: false, skipped: true, heard: readings, of: TRIES, note: "Skipped" }; return; }
        if (r.heard) { readings++; prompt(`✓ "${w}"`, `${readings} of ${TRIES}`, "good"); foot(""); await wait(1100); continue; }
        await miss(voiceMiss(r.note));
        if (left()) return;
        prompt("Say it again", r.note || `"${w}"`, "again");
        foot(`<button class="ghost-btn" data-cal="skip">Skip</button>`);
        if (await orSkip(2600)) { run.voice[w] = { ok: false, skipped: true, heard: readings, of: TRIES, note: "Skipped" }; return; }
      }
      run.voice[w] = { ok: true, heard: TRIES, of: TRIES, tries: attempt };
    }
    async function go(p, only) {
      stopped = false;
      const me = ++runId, left = () => stopped || me !== runId;
      busy = true;
      N?.log("screen", `calibrate ${p}`);
      if (p === "voice") voiceRuns++;
      const list = only || items(p);
      for (const id of list) delete run[p][id];
      extra("");
      for (let i = 0; i < list.length; i++) {
        current = list[i]; at = { p, rest: list.slice(i) };
        await (p === "face" ? face(list[i], i, list.length, left) : word(list[i], i, list.length, left));
        if (left()) return;
      }
      current = null; at = null;
      results(p);
    }
    let at = null;
    async function miss(what) {
      q(".ph-phase").classList.remove("on");
      q(".ph-stage").classList.add("miss"); q(".ph-ar").dataset.phase = "miss";
      prompt(what, "", "missed");
      await wait(quiet() ? 900 : 1300);
      q(".ph-stage").classList.remove("miss"); q(".ph-ar").dataset.phase = "";
    }
    // The app was in the background (a pop-up, a call): the step it was on starts again, the ones done stay.
    function again() { if (!at || stopped) return false; const { p, rest } = at; skip?.(); runId++; go(p, rest); return true; }
    const failed = (p) => items(p).filter((id) => run[p][id] && !run[p][id].ok);
    function results(p) {
      head(p, 0, 0);
      NATIVE?.stop();
      N?.log("screen", `results ${p}`);
      scanner?.set({ done: p === "face", focus: [] });
      const bad = failed(p);
      prompt(p === "face" ? "Face results" : "Voice results", bad.length ? `${bad.length} not done` : "Everything was recognised");
      extra(`<ul class="ph-steps">${items(p).map((id) => { const r = run[p][id]; return row(nameOf(p, id), r, r && (r.skipped ? "Skipped" : r.tries > (p === "face" ? 1 : TRIES) ? "Needed another try" : "")); }).join("")}</ul>`);
      foot(`<button class="ghost-btn" data-cal="all">Retry all</button><button class="ghost-btn" data-cal="failed" ${bad.length ? "" : "disabled"}>Retry failed</button><button class="primary-btn" data-cal="proceed">Proceed</button>`);
    }
    function intro(p) {
      stopped = true; skip?.(); runId++; stopped = false;
      ui.camera(false); NATIVE?.stop(); ui.phase("");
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
        if (part === "face") { if (mode === "first") store.set(SETUP, "voice"); return intro("voice"); }
        if (mode === "first") { finish(); return onDone?.(); }
        toast("Calibration saved"); intro("face");
      }
    };
    function finish() { stopped = true; skip?.(); scanner?.stop(); ui.camera(false); NATIVE?.stop(); }
    intro(startPart);
    // Leaving the Calibrate page: stop the camera and microphone and start over next time.
    const leave = () => { if (q("[data-cal=start]") && !camOn) return; stopped = true; skip?.(); ui.camera(false); NATIVE?.stop(); runId++; intro(part); };
    return { stop: finish, leave, again, get running() { return !!at; } };
  }
  const chip = (w, mine) => `<span class="ph-chip">${esc(w)}${mine ? `<button data-unword="${esc(w)}" aria-label="Remove ${esc(w)}">×</button>` : ""}</span>`;
  const row = (name, r, note) => `<li><i class="ph-mark ${r ? (r.ok ? "ok" : "bad") : ""}">${r ? (r.ok ? "✓" : "✕") : "•"}</i><span>${esc(name)}${note ? `<small>${esc(note)}</small>` : ""}</span></li>`;

  // Results add up: a retry only replaces what it checked again.
  function keep(run) {
    const old = saved() || { face: {}, voice: {}, custom: [] };
    const now = { face: { ...old.face, ...run.face }, voice: { ...old.voice, ...run.voice }, custom: run.custom, savedAt: new Date().toISOString() };
    store.set(CAL, now);
    NATIVE?.saveCalibration(now, run);
  }

  // ------------------------------------------------------------------ first launch
  // After the first introduction: face and voice, straight away, full screen; then the home page as
  // usual, and the home page's first demo plays by itself.
  function firstRun(showHome) {
    let shown = false;
    const showOnce = async () => { if (!shown) { shown = true; await showHome(); } };
    if (mustSignIn()) return void showOnce().then(() => signInScreen()).then(() => setUp(showOnce));
    return setUp(showOnce);
  }
  function setUp(showHome) {
    let cal = null;
    // Smooth hand-overs: the set-up fades in over the end of the introduction, fades out over the home
    // page, the home page finishes its own loading, and only then does the demo begin.
    const home = async (demo) => {
      store.set(SETUP, "done");      // ended, or closed on purpose: the Calibrate page has it any time
      cal?.stop(); cal = null;
      const s = sheet;
      s?.classList.add("ph-leave");
      await wait(quiet() ? 0 : 750);
      if (sheet === s) closeSheet();
      try { await showHome(); } catch { /* the home page is there anyway */ }
      if (demo) { await wait(quiet() ? 200 : 1400); window.Guide?.demo("play", "tour"); }
    };
    N?.log("screen", "setup");
    const s = openSheet("Set up", () => home(false));
    s.classList.add("ph-first");
    $(".ph-foot", s).remove();
    const start = () => { cal = calibration(body(), "first", () => home(true), store.get(SETUP) === "voice" ? "voice" : "face"); firstCal = cal; };
    // The camera and microphone are asked for first, on their own screen, so the phone's own pop-up
    // never lands in the middle of a step (build 16: it did, and set-up stopped there).
    const st = N ? nativeState() : { camera: true, mic: true };
    if (st.camera && st.mic) return start();
    body().innerHTML = `<div class="ph-cal ph-allow"><div class="ph-allow-art" aria-hidden="true">${ALLOW_ART}</div>
        <div class="ph-prompt">Set up your face and voice<small>Everplay uses the camera to read your face and the microphone to hear your words. Your phone will ask you to allow both.</small></div>
        <div class="ph-foot"><button class="ghost-btn" data-ph="later">Not now</button><button class="primary-btn" data-ph="allow">Allow and start</button></div></div>`;
    body().onclick = async (e) => {
      const a = e.target.closest("[data-ph]")?.dataset.ph;
      if (a === "later") return home(false);
      if (a !== "allow") return;
      e.target.disabled = true;
      const answer = new Promise((ok) => { const off = hear("allowed", (d) => { off(); ok(d); }); setTimeout(() => { off(); ok(nativeState()); }, 60000); });
      N.allow();
      await answer;
      if (sheet !== s) return;
      body().onclick = null;
      start();
    };
  }
  let firstCal = null;

  // Sign-in is required, by Google or by signing up with first name, last name and email (Daniel, 31 Dec:
  // "It should be mandatory", "We should always have this basic User info"). It stands over the home page
  // itself, so it looks just like it ("identical to homepage look"). Only builds that carry the cloud settings ask.
  const cloud = () => { try { return N?.cloudState ? JSON.parse(N.cloudState()) : { on: false }; } catch { return { on: false }; } };
  const mustSignIn = () => { const c = cloud(); return !!c.on && (!c.signedIn || c.needName); };
  const G_LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
  let signingIn = null;
  function signInScreen() {
    if (signingIn) return signingIn.done;
    let finish; const done = new Promise((ok) => (finish = ok));
    const el = document.createElement("div");
    el.className = "ph-signin"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "phSignTitle");
    document.body.append(el);
    document.body.classList.add("ph-signing-in");
    window.Skins?.keep?.(true);       // the shapes behind keep turning and tilting
    N?.log("screen", "sign-in");
    let mode = "start";        // start | email | sent | name
    const f = { first: "", last: "", email: "" };
    const keep = () => { for (const k of ["first", "last", "email"]) { const i = el.querySelector(`[name=${k}]`); if (i) f[k] = i.value; } };
    const close = () => { off(); el.classList.add("ph-leave"); setTimeout(() => el.remove(), quiet() ? 0 : 400); document.body.classList.remove("ph-signing-in"); window.Skins?.keep?.(false); signingIn = null; finish(); };
    const field = (k, label, type, auto) => `<label class="ph-sign-field"><span>${label}</span><input class="text-input" name="${k}" type="${type}" autocomplete="${auto}" ${type === "email" ? 'inputmode="email"' : 'autocapitalize="words"'} value="${esc(f[k])}" required></label>`;
    function paint() {
      const c = cloud();
      if (c.on && c.signedIn && !c.needName) return close();
      if (c.signedIn && c.needName) { mode = "name"; f.first ||= c.first || ""; f.last ||= c.last || ""; f.email = c.email || f.email; }
      else if (c.sent && mode !== "email") { mode = "sent"; f.email = c.email || f.email; }
      const google = (c.providers || []).includes("google.com");
      const msg = c.message && !/^Signed in/.test(c.message) ? `<p class="ph-sign-msg" role="status">${esc(c.message)}</p>` : "";
      const busy = c.busy ? "disabled" : "";
      let inner;
      if (mode === "name") inner = `
        <h2 id="phSignTitle">Almost there</h2>
        <p class="muted">Signed in as <b>${esc(f.email)}</b>. Add your name to finish.</p>
        <div class="ph-sign-two">${field("first", "First name", "text", "given-name")}${field("last", "Last name", "text", "family-name")}</div>${msg}
        <button class="primary-btn ph-sign-main" data-sign="name" ${busy}>${c.busy ? "Saving…" : "Continue"}</button>`;
      else if (mode === "sent") inner = `
        <h2 id="phSignTitle">Check your email</h2>
        <p class="muted">We sent a sign-in link to <b>${esc(f.email)}</b>. Open it on this phone and it brings you straight back here.</p>${msg}
        <div class="ph-sign-row"><button class="ghost-btn" data-sign="resend" ${busy}>Send a new link</button><button class="ghost-btn" data-sign="email">Use a different email</button></div>`;
      else if (mode === "email") inner = `
        <h2 id="phSignTitle">Sign up with email</h2>
        <p class="muted">We'll email you a link. No password needed.</p>
        <div class="ph-sign-two">${field("first", "First name", "text", "given-name")}${field("last", "Last name", "text", "family-name")}</div>
        ${field("email", "Email", "email", "email")}${msg}
        <button class="primary-btn ph-sign-main" data-sign="send" ${busy}>${c.busy ? "Sending…" : "Email me a sign-in link"}</button>
        ${google ? `<button class="link-btn" data-sign="start">Back</button>` : ""}`;
      else inner = `
        <h2 id="phSignTitle">Welcome to Everplay</h2>
        <p class="muted">Sign in to keep your profiles and get new versions inside the app.</p>
        ${google ? `<button class="ph-google" data-sign="google" ${busy}>${G_LOGO}<span>Continue with Google</span></button>
        <div class="ph-sign-or"><span>or</span></div>` : ""}
        <button class="${google ? "ghost-btn" : "primary-btn"} ph-sign-main" data-sign="email">Sign up with email</button>${msg}`;
      el.innerHTML = `<div class="ph-sign-sky" aria-hidden="true"></div><div class="card my-games-card ph-sign-card">${inner}</div>`;
      ([...el.querySelectorAll("input")].find((i) => !i.value) || el.querySelector("input"))?.focus({ preventScroll: true });
    }
    el.addEventListener("click", (e) => {
      const a = e.target.closest("[data-sign]")?.dataset.sign;
      if (!a) return;
      keep();
      const bad = (msg) => { const m = el.querySelector(".ph-sign-msg") || Object.assign(document.createElement("p"), { className: "ph-sign-msg" }); m.textContent = msg; m.setAttribute("role", "alert"); el.querySelector(".ph-sign-main")?.before(m); };
      if (a === "google") return N.cloudGoogle();
      if (a === "email" || a === "start") { mode = a; return paint(); }
      if (a === "send" || a === "resend") {
        if (!f.first.trim() || !f.last.trim()) return bad("Add your first and last name.");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return bad("That doesn't look like an email address.");
        mode = "sent"; return N.cloudSignUp(f.first.trim(), f.last.trim(), f.email.trim());
      }
      if (a === "name") { if (!f.first.trim() || !f.last.trim()) return bad("Add your first and last name."); return N.cloudName(f.first.trim(), f.last.trim()); }
    });
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) el.querySelector(".ph-sign-main")?.click(); });
    const offs = [hear("cloud", () => { keep(); paint(); }), hear("resume", () => { keep(); paint(); })];
    const off = () => offs.forEach((o) => o());
    signingIn = { done };
    paint();
    return done;
  }
  const ALLOW_ART = `<svg viewBox="0 0 160 80"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="20" width="56" height="40" rx="10"/><circle cx="42" cy="40" r="11"/><path d="M58 24h6"/><rect x="104" y="14" width="22" height="34" rx="11"/><path d="M96 38a19 19 0 0 0 38 0M115 57v9M106 66h18"/></g></svg>`;
  // Set-up that was cut off (the app closed in the middle) starts again on the next launch.
  const unfinished = () => !!N && store.get(SETUP) !== "done";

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
    if (!host.dataset.on) { host.dataset.on = "1"; pageCal = calibration(host, "page"); }
  }
  let pageCal = null;
  // Called by app.js each time a page opens.
  function view(v) { if (v !== "calibrate") pageCal?.leave(); N?.track?.("screen", JSON.stringify({ screen: v })); }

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
    if (N) {
      // The phone app plays FireRed and The Minish Cap in its own emulator, and Ship of Harkinian itself.
      const id = nativeId(g.name);
      if (id && id !== "oot" && id !== "echoes") return `<button class="primary-btn" data-emu="${esc(p.id)}" data-ofgame="${esc(g.key)}" data-name="${esc(g.name)}" data-native="${id}">▶ Launch Emulator</button>`;
      if (id === "oot") return `<button class="primary-btn" data-emu="${esc(p.id)}" data-ofgame="${esc(g.key)}" data-name="${esc(g.name)}" data-native="oot">▶ Launch game</button>`;
      // Echoes of Wisdom runs on the Switch: the phone sends the presses to it through the Everplay dongle.
      if (id === "echoes") return `<button class="primary-btn" data-switch="echoes">▶ Play on the Switch</button><p class="ph-why">The Switch plays it; the Everplay dongle in the Switch takes your voice and face.</p>`;
      if (linked(g.key)) return fallback;
      const why = EMULATED.has(con) ? "This game isn't in the phone app yet. FireRed, LeafGreen and The Minish Cap are." : con === "gbc" ? "Game Boy Color games aren't in the emulator yet." : "Link this console with the Everplay dongle to play.";
      return `<button class="primary-btn ph-off" disabled aria-describedby="why-${esc(p.id)}">▶ Launch game</button><p class="ph-why" id="why-${esc(p.id)}">${why}</p>`;
    }
    if (EMULATED.has(con)) return `<button class="primary-btn" data-emu="${esc(p.id)}" data-ofgame="${esc(g.key)}" data-name="${esc(g.name)}">▶ Launch Emulator</button>`;
    if (inApp(g.name) || linked(g.key)) return fallback;
    const why = con === "gbc" ? "Game Boy Color games aren't in the emulator yet." : "Link this console with the Everplay dongle to play.";
    return `<button class="primary-btn ph-off" disabled aria-describedby="why-${esc(p.id)}">▶ Launch game</button><p class="ph-why" id="why-${esc(p.id)}">${why}</p>`;
  }
  document.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-switch]");
    if (sw && N) { e.preventDefault(); e.stopPropagation(); document.body.classList.remove("ph-none"); N.play(sw.dataset.switch); }
  }, true);
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-emu]");
    if (b) { e.preventDefault(); e.stopPropagation(); document.body.classList.remove("ph-none"); window.useProfile?.(b.dataset.emu); cartridge(b.dataset.ofgame, b.dataset.name, b.dataset.native); }
  }, true);

  // ------------------------------------------------------------------ cartridge, file, zoom
  function coverOf() {
    const img = $("#profGameArt img");
    return img?.src || "";
  }
  let playing = false;       // a game was opened from a sheet: close it when the player comes back
  function cartridge(gameKey, name, nid) {
    if (N && nid === "oot") return zelda(name);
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
    if (N && nid) nativePick(s, nid, name);
    else $("#phRom", s).addEventListener("change", async (e) => {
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
  // In the phone app the file is copied in by the app (it checks it is the right game), and the game
  // opens in its own emulator, with voice and face control. A file added once stays for next time.
  function nativePick(s, nid, name) {
    const pick = $("#phPick", s);
    const err = (t) => { const e = $("#phErr", s); if (e) e.textContent = t; };
    const draw = () => {
      const have = !!nativeState().have?.[nid];
      pick.innerHTML = `${have ? `<button class="primary-btn" data-ph="play">▶ Play</button>` : ""}
        <button class="${have ? "ghost-btn" : "primary-btn"}" data-ph="add">${have ? "Use another .gba file" : "Add your .gba file"}</button>
        <p class="ph-note">${have ? `Your copy of ${esc(name)} is in.` : `Use your own copy of ${esc(name || "the game")}, from your phone. Nothing is downloaded.`}</p>
        <p class="ph-err" id="phErr" role="alert"></p>`;
    };
    draw();
    const go = async () => {
      pick.style.visibility = "hidden";
      $("#phStage", s).classList.add("ph-zoom");
      await wait(quiet() ? 0 : 950);
      if (sheet !== s) return;
      playing = true;
      N.play(nid);
    };
    pick.onclick = (e) => {
      const a = e.target.closest("[data-ph]")?.dataset.ph;
      if (a === "play") go();
      if (a === "add") { err(""); N.pick(nid); }
    };
    const offA = hear("added", (d) => { if (sheet !== s) return offA(); if (d.id === nid) { offA(); draw(); go(); } });
    const offP = hear("problem", (d) => { if (sheet !== s) return offP(); if (d.id === nid) err(d.text); });
  }
  // Ship of Harkinian: the player's own Ocarina of Time file, then the game.
  function zelda(name) {
    const s = openSheet(name || "Ship of Harkinian");
    s.classList.add("ph-zelda");
    let status = "";
    const draw = (problem = "") => {
      const now = nativeState(), have = !!now.have?.oot, web = now.zelda;       // the installed web app adds the engine as a file of its own
      body().innerHTML = `<div class="ph-cal"><div class="ph-prompt">${esc(name || "Ship of Harkinian")}<small>${have
        ? web ? "Your Ocarina of Time file is in." : "Your Ocarina of Time file is in. The first start takes a few minutes, once."
        : web && !web.pack ? "Step 1 of 2: add the engine, the file Everplay-Ocarina.zip. It stays on this phone."
        : web ? "Step 2 of 2: add your own copy of Ocarina of Time, an unchanged Nintendo 64 or GameCube version. It stays on this phone. Getting it ready takes a few minutes, once."
        : "Ship of Harkinian plays your own copy of Ocarina of Time. Add its file: an unchanged Nintendo 64 or GameCube version, not zipped."}</small></div>
        <div class="ph-pick">${have ? `<button class="primary-btn" data-ph="play">▶ Play</button>` : ""}
          <button class="${have ? "ghost-btn" : "primary-btn"}" data-ph="add">${have ? "Use another file" : web && !web.pack ? "Add the engine" : "Add your game file"}</button>
          <p class="ph-note" id="phBusy" role="status">${esc(status)}</p><p class="ph-err" role="alert">${esc(problem)}</p></div></div>`;
    };
    draw();
    body().onclick = (e) => {
      const a = e.target.closest("[data-ph]")?.dataset.ph;
      if (a === "play") { playing = true; N.play("oot"); }
      if (a === "add") N.pick("oot");
    };
    const off = [hear("added", (d) => { if (sheet !== s) return off.forEach((f) => f()); if (d.id === "oot") draw(); }),
      hear("problem", (d) => { if (sheet !== s) return off.forEach((f) => f()); if (d.id === "oot" || !d.id) { playing = false; draw(d.text); } }),
      hear("busy", (d) => { if (sheet !== s) return; status = d.text || ""; const b = $("#phBusy", s); if (b) b.textContent = status; })];
  }
  if (N) {
    // Back from the background (a pop-up, a call, the home screen): a set-up step that was running
    // starts again; nothing else is touched, since steer() would end a take that is still listening.
    hear("resume", () => {
      if (playing) { playing = false; closeSheet(); }
      const cal = (firstCal && sheet?.classList.contains("ph-first")) ? firstCal : pageCal;
      if (busy && cal?.running) { cal.again(); return; }
      steer();
    });
    hear("busy", (d) => { if (d.text && !sheet) toast(d.text); });
    hear("allowed", () => steer());
    hear("insets", (d) => { document.documentElement.style.setProperty("--ph-top", `${d.top}px`); document.documentElement.style.setProperty("--ph-bottom", `${d.bottom}px`); });
    hear("back", () => {
      if (sheet) return $("[data-ph=close]", sheet)?.click();
      const home = $("#view-play")?.classList.contains("active") && !window.Skins?.choice && $("#dialog")?.classList.contains("hidden") !== false;
      if (home && !window.Guide?.active?.()) return N.close();
      window.goBack?.();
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
    s.insertAdjacentHTML("beforeend", `<div class="ph-screen"><div class="ph-glass"><canvas width="240" height="160" aria-label="Game screen"></canvas><button class="ph-menu-btn" data-ph="menu">Menu</button></div></div>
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

  // ------------------------------------------------------------------ the Controls page, played by the phone's games
  // Each time a profile of FireRed, The Minish Cap or Ocarina of Time is saved, the phone app keeps its controls
  // and the game plays with them (Daniel, 30 Dec: "Connect them"). In the app's own words for them (controls.json).
  const PAD = new Set(["A", "B", "X", "Y", "START", "BACK", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER",
    "LEFT_TRIGGER", "RIGHT_TRIGGER", "LEFT_THUMB", "RIGHT_THUMB", "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT"]);
  // The phone calibrates four face movements in set-up; these are their names there.
  const CALIBRATED = { mouthSmileLeft: "smile_left", mouthSmileRight: "smile_right", browInnerUp: "brows_up", mouthPucker: "pucker" };
  function phoneControls(cfg) {
    const g = cfg.general || {}, voice = g.voice !== false, face = g.face !== false, out = {};
    out.words = {};
    if (voice) for (const [w, b] of Object.entries(cfg.buttons || {})) if (PAD.has(b) && /^[a-z' ]+$/.test(w)) out.words[w] = b;
    if (cfg.modes && typeof cfg.modes === "object" && !Array.isArray(cfg.modes)) out.modes = Object.fromEntries(Object.entries(cfg.modes).filter(([b, m]) => PAD.has(b) && typeof m === "string"));
    const head = cfg.face?.head || {}, gestures = {}, used = {};
    const add = (signal, button, mode, ms) => {
      const id = CALIBRATED[signal]; if (!id) return;
      used[id] = (used[id] || 0) + 1;
      gestures[used[id] > 1 ? `${id}#${used[id]}` : id] = { button, mode: mode === "hold" ? "hold" : "tap", minMs: ms ?? 120 };
    };
    if (face) {
      for (const x of Object.values(cfg.face?.gestures || {})) if (PAD.has(x.button) || /^(COMBO:|HEAD_LOOK$|HEAD_CENTER$)/.test(String(x.button))) add(x.signal, x.button, x.mode, x.min_ms);
      if (g.face_ways?.stop) add(g.face_ways.stop, "STOP", "tap", 150);
    }
    out.face = { head: { mode: face ? head.mode || "off" : "off", roll: head.roll || "off", invertX: !!head.invert_x, invertY: !!head.invert_y,
      deadzoneDeg: head.deadzone_deg ?? 5, rangeDeg: head.range_deg ?? 14, smoothing: head.smoothing ?? 0.5, curve: head.curve ?? 1, dpadLevel: head.dpad_level ?? 0.6 }, gestures };
    const combos = {};
    if (cfg.combos && !Array.isArray(cfg.combos)) for (const [w, k] of Object.entries(cfg.combos)) {
      const byFace = k.trigger === "face";
      if (byFace ? !face : !voice) continue;
      combos[w] = { mode: k.mode || "sequence", trigger: byFace ? "face" : "voice", buttons: (k.buttons || []).filter((b) => PAD.has(b)),
        steps: (k.steps || []).map((s) => ({ buttons: (s.buttons || []).filter((b) => PAD.has(b)), ms: s.ms || 120 })) };
    }
    out.combos = combos;
    if (cfg.hold?.word) out.hold_word = cfg.hold.word;
    if (cfg.special?.repeat) out.repeat_word = cfg.special.repeat;
    if (Array.isArray(cfg.hold?.stop_words) && cfg.hold.stop_words.length) out.stop_words = cfg.hold.stop_words;
    out.swap = g.swap?.on ? { on: true, word: g.swap.word || "swap", confirm: g.swap.confirm || "confirm", cancel: g.swap.cancel || "cancel" } : { on: false };
    out.lips = voice && !["voice", "soundless"].includes(g.hear);      // Voice + Lip Assist, the default
    return out;
  }
  function controlsSaved(profile, cfg) {
    const id = nativeId(profile?.game || profile?.name);
    if (!N?.saveControls || !id || !cfg) return;
    try { N.saveControls(id, JSON.stringify(phoneControls(cfg))); N.log?.("controls", `${id} from the Controls page`); } catch { /* the game keeps what it had */ }
  }

  // Settings: send the app's log (what was heard, pressed and measured), as Stage 2's tools could.
  function logButton() {
    if (!N?.sendLog || $("#phLog")) return;
    const box = document.createElement("div");
    box.className = "card"; box.id = "phLog";
    box.innerHTML = `<h3 style="margin-top:0">Help us fix a problem</h3><p class="muted">Sends the app's log: what it heard, what it pressed and how the camera did. No pictures or sound are in it.</p><button class="ghost-btn" id="phLogSend">Send the log</button>`;
    box.querySelector("#phLogSend").onclick = () => N.sendLog();
    ($("#view-settings .cal-grid") || $("#view-settings"))?.before?.(box);
  }
  logButton();

  // Updates inside the app, from Daniel's GCP project (Daniel, 31 Dec). Shown only when the build carries its settings.
  function updatesCard() {
    if (!N?.cloudState) return;
    let st; try { st = JSON.parse(N.cloudState()); } catch { return; }
    if (!st.on) return;
    let box = $("#phUpdates");
    if (!box) {
      box = document.createElement("div");
      box.className = "card ph-updates"; box.id = "phUpdates";
      ($("#phLog") || $("#view-settings .cal-grid") || $("#view-settings"))?.before?.(box);
      box.addEventListener("click", (e) => {
        const a = e.target.closest("[data-up]")?.dataset.up;
        if (a === "signin") signInScreen();
        if (a === "check") N.cloudCheck();
        if (a === "out") N.cloudSignOut();
        if (a === "allow") N.cloudAllowInstalls();
        if (a === "reload") N.reload();
      });
      hear("cloud", () => updatesCard());
      hear("resume", () => updatesCard());
    }
    const when = st.checked ? new Date(st.checked).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "not yet";
    const msg = st.message ? `<p class="ph-up-msg" role="status">${esc(st.message)}</p>` : "";
    box.innerHTML = st.signedIn
      ? `<h3 style="margin-top:0">Updates</h3>
         <p class="muted">New versions come in by themselves when Everplay opens.</p>
         <ul class="ph-up-facts"><li><b>Signed in:</b> ${esc([st.first, st.last].filter(Boolean).join(" ") || st.email)}${st.first ? ` · ${esc(st.email)}` : ""}</li><li><b>This version:</b> 0.1.${st.app}</li><li><b>Last checked:</b> ${esc(when)}</li></ul>${msg}
         <div class="ph-up-row">
           ${st.pagesReady ? `<button class="primary-btn" data-up="reload">Use the new version</button>` : `<button class="primary-btn" data-up="check" ${st.busy ? "disabled" : ""}>${st.busy ? "Checking…" : "Check now"}</button>`}
           ${st.installsAllowed ? "" : `<button class="ghost-btn" data-up="allow">Allow updates to install</button>`}
           </div>`
      : `<h3 style="margin-top:0">Updates</h3><p class="muted">Sign in to get new versions inside the app.</p>
         <div class="ph-up-row"><button class="primary-btn" data-up="signin">Sign in</button></div>`;
  }
  updatesCard();

  // Your account (Daniel, 31 Dec): first and last name can be changed at once; a new email only once its owner
  // opens the check sent to it. Admins also get the Admin page.
  function accountCard() {
    const st = cloud();
    let box = $("#phAccount");
    if (!st.on || !st.signedIn || st.needName) { box?.remove(); return; }
    if (!box) {
      box = document.createElement("div");
      box.className = "card ph-account"; box.id = "phAccount";
      ($("#phUpdates") || $("#phLog") || $("#view-settings .cal-grid") || $("#view-settings"))?.before?.(box);
      box.addEventListener("click", (e) => {
        const a = e.target.closest("[data-acc]")?.dataset.acc;
        const v = (n) => $(`[name=${n}]`, box)?.value.trim() || "";
        if (a === "save") { if (!v("first") || !v("last")) return say("Add your first and last name."); N.cloudSaveName(v("first"), v("last")); }
        if (a === "email") { box.dataset.changing = "1"; accountCard(); $("[name=newEmail]", box)?.focus(); }
        if (a === "cancel") { delete box.dataset.changing; accountCard(); }
        if (a === "send") { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("newEmail"))) return say("That doesn't look like an email address."); delete box.dataset.changing; N.cloudChangeEmail(v("newEmail")); }
        if (a === "admin") adminPage();
      });
      const say = (m) => { const el = $(".ph-acc-msg", box); if (el) { el.textContent = m; el.setAttribute("role", "alert"); } };
      hear("cloud", () => accountCard());
    }
    const changing = box.dataset.changing === "1";
    const msg = st.message && !/^(Signed in|Everplay is up to date|New pages|Installing|Version)/.test(st.message) ? esc(st.message) : "";
    box.innerHTML = `<div class="ph-acc-head"><h3 style="margin:0">Your account</h3>${st.role === "admin" ? `<span class="ph-badge">Admin</span>` : ""}</div>
      <div class="ph-sign-two"><label class="ph-sign-field"><span>First name</span><input class="text-input" name="first" autocomplete="given-name" value="${esc(st.first)}"></label>
        <label class="ph-sign-field"><span>Last name</span><input class="text-input" name="last" autocomplete="family-name" value="${esc(st.last)}"></label></div>
      <button class="ghost-btn ph-acc-save" data-acc="save" ${st.busy ? "disabled" : ""}>Save name</button>
      <div class="ph-acc-email"><span class="ph-acc-label">Email</span><b>${esc(st.email)}</b>
        ${st.newEmail ? `<small>Waiting for you to open the check sent to ${esc(st.newEmail)}.</small>` : ""}</div>
      ${changing ? `<label class="ph-sign-field"><span>New email</span><input class="text-input" name="newEmail" type="email" inputmode="email" autocomplete="email"></label>
        <p class="muted" style="margin:0">We'll send a check to the new address. Your email changes once you open it, and then you sign in again.</p>
        <div class="ph-up-row"><button class="primary-btn" data-acc="send">Send the check</button><button class="ghost-btn" data-acc="cancel">Cancel</button></div>`
        : `<div class="ph-up-row"><button class="ghost-btn" data-acc="email">Change email</button>${st.role === "admin" ? `<button class="primary-btn" data-acc="admin">Open Admin</button>` : ""}</div>`}
      <p class="ph-acc-msg" role="status">${msg}</p>`;
  }
  accountCard();

  // The Admin page (Daniel, 31 Dec): what people do in the app, links for new people, crashes and errors with how many
  // people each one reached, and how the AI agents' jobs go. Read from PostHog, Crashlytics and New Relic by the server.
  const ADMIN_TABS = [["analytics", "People"], ["invites", "Invite"], ["errors", "Errors"], ["agents", "AI agents"]];
  let adminData = {};
  function adminPage(tab = "analytics") {
    const s = openSheet("Admin", () => closeSheet());
    s.classList.add("ph-admin");
    $(".ph-foot", s).remove();
    const paint = () => {
      const d = adminData[tab];
      body().innerHTML = `<div class="ph-tabs" role="tablist">${ADMIN_TABS.map(([id, name]) => `<button role="tab" aria-selected="${id === tab}" class="ph-tab${id === tab ? " on" : ""}" data-tab="${id}">${name}</button>`).join("")}</div>
        <div class="ph-admin-body">${d === undefined ? `<p class="muted">Loading…</p>` : ADMIN_PAINT[tab](d)}</div>`;
    };
    body().onclick = (e) => {
      const t = e.target.closest("[data-tab]")?.dataset.tab;
      if (t) { tab = t; paint(); return N.cloudAdmin(t === "invites" ? "invites" : t); }
      const act = e.target.closest("[data-adm]")?.dataset.adm;
      if (act === "invite") {
        const email = $("[name=invEmail]", body())?.value.trim() || "", first = $("[name=invFirst]", body())?.value.trim() || "";
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { const m = $(".ph-adm-msg", body()); if (m) m.textContent = "That doesn't look like an email address."; return; }
        N.cloudInvite(email, first);
      }
      if (act === "share") N.share(e.target.closest("[data-link]").dataset.link);
    };
    const off = hear("admin", (a) => {
      if (!sheet || sheet !== s) return off();
      if (a.part === "invite") { adminData.lastInvite = a.data; N.cloudAdmin("invites"); return; }
      adminData[a.part] = a.data; if (a.part === tab) paint();
    });
    paint();
    N.cloudAdmin(tab);
  }
  const num = (n) => Number(n || 0).toLocaleString();
  const offNote = (o, what) => o?.off ? `<p class="ph-adm-off"><b>${esc(what)}:</b> ${esc(o.off)}. Its keys go in the set-up script.</p>` : o?.error ? `<p class="ph-adm-off"><b>${esc(what)}:</b> couldn't be read just now.</p>` : "";
  const ADMIN_PAINT = {
    analytics(d) {
      const a = d.analytics || {}, people = d.people || [];
      const stats = a.active ? `<div class="ph-stats"><div><b>${num(a.active.day)}</b><span>today</span></div><div><b>${num(a.active.week)}</b><span>this week</span></div><div><b>${num(a.active.month)}</b><span>this month</span></div></div>` : "";
      const bars = (rows, label, val) => { const max = Math.max(1, ...rows.map((r) => r[val])); return rows.map((r) => `<div class="ph-bar"><span>${esc(r[label])}</span><i style="--w:${(100 * r[val] / max).toFixed(0)}%"></i><b>${num(r[val])}</b></div>`).join(""); };
      const names = nativeState().games || {};
      const games = (a.games || []).map((g) => ({ ...g, game: names[g.game]?.name || g.game }));
      return `${offNote(a, "PostHog")}${stats}
        ${games.length ? `<h4>Games started this week</h4>${bars(games, "game", "starts")}` : ""}
        ${a.screens?.length ? `<h4>Pages opened this week</h4>${bars(a.screens, "name", "views")}` : ""}
        <h4>People (${people.length})</h4>
        <ul class="ph-list">${people.map((p) => `<li><b>${esc(p.first)} ${esc(p.last)}</b>${p.role === "admin" ? ` <span class="ph-badge">Admin</span>` : ""}<small>${esc(p.email)} · ${p.provider === "google.com" ? "Google" : "Email"} · last seen ${esc((p.seen || p.created || "").slice(0, 10) || "never")}</small></li>`).join("") || `<li class="muted">Nobody yet.</li>`}</ul>`;
    },
    invites(d) {
      const last = adminData.lastInvite;
      return `<h4 style="margin-top:0">Invite someone</h4>
        <p class="muted">They get a link to download Everplay. Their email is let in for new versions.</p>
        <div class="ph-sign-two"><label class="ph-sign-field"><span>First name</span><input class="text-input" name="invFirst" autocomplete="off"></label>
          <label class="ph-sign-field"><span>Email</span><input class="text-input" name="invEmail" type="email" inputmode="email" autocomplete="off"></label></div>
        <button class="primary-btn ph-sign-main" data-adm="invite">Make an invite link</button><p class="ph-adm-msg" role="status"></p>
        ${last?.link ? `<div class="ph-invite-new"><b>Link for ${esc(last.email)}</b><code>${esc(last.link)}</code><button class="ghost-btn" data-adm="share" data-link="${esc(last.link)}">Share the link</button></div>` : ""}
        <h4>Invites</h4><ul class="ph-list">${(d.invites || []).map((i) => `<li><b>${esc(i.first || i.email)}</b><small>${esc(i.email)} · ${i.opened ? "opened " + esc(i.opened.slice(0, 10)) : "not opened yet"} · ends ${esc((i.expires || "").slice(0, 10))}</small>
          <button class="link-btn" data-adm="share" data-link="${esc(i.link)}">Share again</button></li>`).join("") || `<li class="muted">No invites yet.</li>`}</ul>`;
    },
    errors(d) {
      const rows = (list, src) => list.map((r) => `<li class="ph-crash"><b>${esc(r.title)}</b><small>${esc(src)}${r.detail ? " · " + esc(r.detail) : ""}${r.version ? " · version " + esc(r.version) : ""}</small><span class="ph-err-n"><b>${num(r.users)}</b> people · ${num(r.count)} times</span></li>`).join("");
      const c = d.crashlytics || {}, n = d.newrelic || {};
      const all = rows(c.issues || [], "Crashlytics") + rows(n.crashes || [], "New Relic crash") + rows(n.errors || [], "New Relic error");
      return `${offNote(c, "Crashlytics")}${offNote(n, "New Relic")}<h4 style="margin-top:0">Crashes and critical errors, last 7 days</h4>
        <ul class="ph-list">${all || `<li class="muted">None in the last 7 days.</li>`}</ul>`;
    },
    agents(d) {
      return `${offNote(d, "PostHog")}<h4 style="margin-top:0">AI agents, last 7 days</h4>
        ${(d.agents || []).map((a) => `<div class="ph-agent"><b>${esc(a.agent.replace(/_/g, " "))}</b><div class="ph-stats"><div><b>${num(a.jobs)}</b><span>jobs</span></div><div><b class="${a.success >= 90 ? "good" : a.success >= 70 ? "warn" : "bad"}">${a.success}%</b><span>worked</span></div><div><b>${(a.avgMs / 1000).toFixed(1)} s</b><span>average</span></div></div><small>Last job ${esc((a.last || "").slice(0, 16))}</small></div>`).join("") || (d.off ? "" : `<p class="muted">No jobs yet.</p>`)}
        ${d.failures?.length ? `<h4>What went wrong most</h4><ul class="ph-list">${d.failures.map((f) => `<li><b>${esc(f.error || "Unknown")}</b><small>${esc(f.agent.replace(/_/g, " "))} · ${num(f.count)} times</small></li>`).join("")}</ul>` : ""}`;
    },
  };
  if (N && store.get(SETUP) === "done" && mustSignIn()) setTimeout(() => { if (!sheet) signInScreen(); }, 1200);
  if (N) hear("cloud", () => { if (store.get(SETUP) === "done" && mustSignIn() && !signingIn && !sheet) signInScreen(); });
  // On the phone the pages listen all the time; "controller" opens the Everplay menu inside a game.
  if (N) { const li = $("#hfWord")?.closest("li"); if (li) li.innerHTML = `Inside a game, <b id="hfWord">“controller”</b> opens the Everplay menu · <b>game</b> goes back to playing`; }

  window.Phone = { launchButton, firstRun, home, view, unfinished, saved: controlsSaved, phoneControls, signIn: signInScreen, admin: adminPage };
  if (N) document.body.classList.add("ph-native");
  paintPage(); if (!N) previewPanel(); home(); steer();
})();
