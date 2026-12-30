// Face and head input (Stage 2): Voice page card, Controls "Face" tab, Play page card.
// Talks to /api/face/* (voice_helper/face_input.py). Kept separate from app.js on purpose.
(() => {
  const C = window.Controllers;
  const TOKEN = window.APP_TOKEN;
  const $ = (id) => document.getElementById(id);
  let F = null;            // face snapshot
  let consoleId = "xbox";
  let faceDraft = null;    // Controls tab edits
  let faceDirty = false;
  let saveTimer = null;
  let videoOn = false;

  // [signal, emoji, name, what the calibration asks the player to do]
  const MOVES = [
    ["mouthSmileLeft", "😏", "Left half smile", "Pull the LEFT corner of your mouth up (half smile)"],
    ["mouthSmileRight", "😏", "Right half smile", "Pull the RIGHT corner of your mouth up (half smile)"],
    ["browInnerUp", "🤨", "Eyebrows up", "Raise your eyebrows"],
    ["browDownLeft", "😠", "Left brow down (frown)", "Frown with your left eyebrow"],
    ["browDownRight", "😠", "Right brow down (frown)", "Frown with your right eyebrow"],
    ["browOuterUpLeft", "🤨", "Left brow up", "Raise your left eyebrow"],
    ["browOuterUpRight", "🤨", "Right brow up", "Raise your right eyebrow"],
    ["jawOpen", "😮", "Open mouth", "Open your mouth"],
    ["mouthPucker", "😗", "Pucker lips (kiss)", "Pucker your lips, like a kiss"],
    ["mouthFunnel", "😯", "Lips to an O", "Make an O with your lips"],
    ["mouthLeft", "👄", "Mouth to the left", "Move your mouth to the left"],
    ["mouthRight", "👄", "Mouth to the right", "Move your mouth to the right"],
    ["mouthShrugUpper", "😬", "Upper lip up", "Lift your upper lip"],
    ["mouthRollLower", "🫢", "Lower lip in", "Roll your lower lip in"],
    ["mouthPressLeft", "😶", "Press lips, left", "Press your lips together on the left"],
    ["mouthPressRight", "😶", "Press lips, right", "Press your lips together on the right"],
    ["cheekPuff", "😤", "Puff cheeks", "Puff out your cheeks"],
    ["jawLeft", "🫤", "Jaw to the left", "Move your jaw to the left"],
    ["jawRight", "🫤", "Jaw to the right", "Move your jaw to the right"],
    ["noseSneerLeft", "😖", "Nose wrinkle", "Wrinkle your nose"],
    ["eyeBlinkLeft", "😉", "Close left eye", "Close your left eye"],
    ["eyeBlinkRight", "😉", "Close right eye", "Close your right eye"],
    ["eyeSquintLeft", "😑", "Squint left eye", "Squint your left eye"],
    ["eyeSquintRight", "😑", "Squint right eye", "Squint your right eye"],
    ["eyeWideLeft", "😳", "Eyes wide", "Open your eyes wide"],
  ];
  // The phone app calibrates these four in set-up, and only these reach its games: it offers no others (UI check, 30 Dec).
  const PHONE_MOVES = ["mouthSmileLeft", "mouthSmileRight", "browInnerUp", "mouthPucker"];
  const offered = () => (window.EverplayNative || window.Native ? MOVES.filter(([sg]) => PHONE_MOVES.includes(sg)) : MOVES);
  const move = (sig) => sig && sig.startsWith("learned:") ? ["", "🧠", `Trained: ${sig.slice(8).replace(/_/g, " ")}`, sig.slice(8).replace(/_/g, " ")]
    : (MOVES.find(([s]) => s === sig) || [sig, "🙂", sig, sig]);
  const moveLabel = (sig) => `${move(sig)[1]} ${move(sig)[2]}`;
  let labels = {};         // this game's names for buttons, e.g. A = "Action"
  // Shared with app.js so the Controls page can show face movements next to each button.
  // Shared with app.js: each button's face moves sit beside its words, edited the same way (Daniel, 30 Dec).
  const draftNow = () => { if (!faceDraft && F) faceDraft = JSON.parse(JSON.stringify(F.config)); return faceDraft; };
  const nameFor = (label) => { const d = draftNow(); let n = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); while (n in d.gestures) n += "_2"; return n; };
  window.FaceUI = { paint: () => paintTab(), showOnly: () => { showAllMoves = false; },
    ready: () => !!(F && F.config),
    movesFor: (b) => Object.entries(draftNow()?.gestures || {}).filter(([, g]) => g.button === b).map(([name, g]) => ({ name, signal: g.signal, label: moveLabel(g.signal), hold: g.mode === "hold" })),
    all: () => Object.entries(draftNow()?.gestures || {}).map(([name, g]) => ({ name, signal: g.signal, button: g.button, label: moveLabel(g.signal) })),
    unused: () => { const used = new Set(Object.values(draftNow()?.gestures || {}).map((g) => g.signal)); return offered().filter(([sg]) => !used.has(sg)).map(([sg, em, l]) => [sg, `${em} ${l}`]); },
    moves: () => offered().map(([sg, em, l]) => [sg, `${em} ${l}`]),
    add: (signal, b) => { const d = draftNow(); if (!d) return; d.gestures[nameFor(move(signal)[2])] = { signal, button: b, mode: "tap", min_ms: 120, prompt: move(signal)[3] }; changed(); },
    remove: (name) => { const d = draftNow(); if (!d?.gestures[name]) return; delete d.gestures[name]; changed(); },
    setHold: (name, hold) => { const d = draftNow(); if (!d?.gestures[name]) return; d.gestures[name].mode = hold ? "hold" : "tap"; changed(); },
    label: (signal) => moveLabel(signal),
    draft: () => draftNow(),
    headOn: (stick) => { const m = draftNow()?.head?.mode; return m === (stick === "LSTICK" ? "stick" : stick === "DPAD" ? "dpad" : "camera"); } };
  // Live head tracking goes on the stick that walks, by itself (Daniel, 30 Dec), unless the profile is voice
  // only or was imported, where the player's own choice stays. The d-pad is used only where the controller
  // has no stick (Game Boy: FireRed and The Minish Cap).
  function autoHead() {
    const h = faceDraft?.head; if (!h) return;
    const sticks = (() => { try { return C.buttonsFor(consoleId); } catch { return []; } })();
    const hasL = sticks.includes("LSTICK_UP"), hasR = sticks.includes("RSTICK_UP");
    const prof = (typeof S !== "undefined" && S?.profile) || {}, cfg = prof.config || {};
    const keep = cfg.face?.enabled === false || prof.imported || cfg.imported || cfg.source === "imported";
    let want = h.mode;
    // The d-pad stays only where there is no stick: FireRed and The Minish Cap (Daniel, 30 Dec).
    const none = !hasL && !hasR;
    if ((want === "dpad" && !none) || (want === "stick" && !hasL) || (want === "camera" && !hasR)) want = hasL ? "stick" : hasR ? "camera" : "dpad";
    if (!want) want = keep ? "off" : hasR ? "camera" : hasL ? "stick" : "dpad";   // a right stick: a 3D game's camera (Daniel, 30 Dec)
    if (want !== h.mode) { h.mode = want; changed(false); }
  }
  window.FaceMoves = { label: moveLabel, gestures: () => (F && F.config ? F.config.gestures : null) };
  const btnName = (b) => { try { return C.buttonName(consoleId, b); } catch { return b; } };
  const short = (b) => { try { return C.shortLabel(consoleId, b); } catch { return b; } };
  // "A · Action": the controller button and, if the game names it, what it does there.
  // Face-only "buttons": they steer the head instead of pressing the game's controller.
  const FACE_ONLY = { HEAD_LOOK: "👀 Look around (head moves the camera while held)", HEAD_CENTER: "🎯 Re-centre the head (now is its resting position)" };
  const camHead = () => draftNow()?.head?.mode === "camera";
  const faceOnly = (b) => (b === "HEAD_LOOK" && camHead() ? "🚶 Walk with the head (while held)" : FACE_ONLY[b]);
  const btnWhat = (b) => faceOnly(b) || (labels[b] ? `${short(b)} · ${labels[b]}` : btnName(b));
  // The button's icon followed by its name, for labels shown on the page.
  const btnNode = (b, before = "", after = "") => {
    const span = document.createElement("span");
    span.className = "bn";
    let icon = "";
    try { icon = C.buttonIcon(consoleId, b); } catch { icon = ""; }
    span.innerHTML = icon;
    span.append(document.createTextNode(btnWhat(b)));
    const out = document.createDocumentFragment();
    if (before) out.append(before);
    out.append(span);
    if (after) out.append(after);
    return out;
  };
  const gestureLabel = (n) => F && F.config.gestures[n] ? moveLabel(F.config.gestures[n].signal) : n.replace(/_/g, " ");
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };

  const $$s = (q) => [...document.querySelectorAll(q)];
  async function post(path, body = {}) {
    const r = await fetch(`/api/face/${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Token": TOKEN }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    const err = $("faceError"); if (err) { err.textContent = j.error || ""; err.classList.toggle("hidden", !j.error); }
    return j;
  }
  async function get(path) {
    const r = await fetch(`/api/face/${path}`, { headers: { "X-Token": TOKEN } });
    return r.json();
  }

  // ------------------------------------------------------------------ Calibrate card
  function buildCard() {
    const card = $("faceCard");
    if (!card || card.dataset.built) return;
    card.dataset.built = "1";
    card.innerHTML = "";
    card.append(
      el("div", { class: "card-head" }, el("h2", { text: "Face and head movements" }), el("span", { class: "badge", id: "faceBadge", text: "Off" })),
      el("ol", { class: "face-steps", id: "faceSteps" },
        el("li", { "data-step": "camera" }, el("b", { text: "Camera" }), el("span", { text: "Pick it, press Show camera, see the face" })),
        el("li", { "data-step": "cal" }, el("b", { text: "Calibrate" }), el("span", { text: "About 2 minutes, once per player" })),
        el("li", { "data-step": "on" }, el("b", { text: "Turn on" }), el("span", { text: "Then play: voice keeps working too" }))),
      el("div", { class: "face-grid" },
        el("div", {},
          el("div", { class: "face-video" }, el("img", { id: "faceVideo", alt: "Camera picture with face points", onerror: videoFailed }),
            el("div", { class: "face-video-off", id: "faceVideoOff" }, el("button", { class: "ghost-btn", id: "faceShow", text: "Show camera", onclick: showVideo }))),
          el("div", { class: "face-cue", id: "faceCue", "aria-live": "assertive" }),
          el("div", { class: "form-error hidden", id: "faceError" }),
          el("div", { class: "hint hidden", id: "faceNotice" })),
        el("div", {},
          el("label", { class: "toggle-row" }, el("span", {}, el("b", { text: "Use face and head" }), el("small", { id: "faceOnHelp", text: "Head and face press buttons. Voice keeps working." })),
            el("input", { type: "checkbox", id: "faceOn", onchange: (e) => post("on", { on: e.target.checked }) }), el("i", { class: "switch" })),
          el("p", { class: "hint", style: "margin:0 0 10px" }, "What each movement presses is set per game: ",
            el("button", { class: "link-btn", text: "Controls", onclick: () => window.openFaceTab && window.openFaceTab() })),
          el("div", { class: "field" }, el("label", { text: "Camera" }),
            el("div", { class: "row", style: "gap:8px" }, el("select", { class: "select", id: "faceCamera", onchange: async (e) => { await post("camera", { camera: e.target.value }); if (videoOn) { videoOn = false; showVideo(); } } }),
              el("button", { class: "ghost-btn small", text: "Find cameras", onclick: findCameras })),
            el("details", { class: "cam-help" }, el("summary", { text: "Camera help, or a phone over Wi-Fi" }),
              el("small", { html: "" , id: "faceCamHint" }),
              el("div", { class: "field", style: "margin-top:8px" }, el("label", { text: "📶 Phone app over Wi-Fi (paste the DroidCam address)" }),
                el("div", { class: "row", style: "gap:8px" }, el("input", { class: "input", id: "faceUrl", placeholder: "http://192.168.1.20:4747/video" }),
                  el("button", { class: "ghost-btn small", text: "Use", onclick: async () => { const v = $("faceUrl").value.trim(); if (v) { await post("camera", { camera: v }); videoOn = false; showVideo(); } } }))))),
          el("div", { class: "row", style: "gap:10px; flex-wrap:wrap" },
            el("button", { class: "primary-btn", id: "faceCalBtn", text: "Calibrate face and head", onclick: () => { showVideo(); post("job", { job: "calibrate" }); } }),
            el("button", { class: "ghost-btn hidden", id: "faceCalNewBtn", text: "Calibrate only the new movements", onclick: () => { showVideo(); post("job", { job: "calibrate", only: (F.missing || []).join(",") }); } }),
            el("button", { class: "ghost-btn", id: "faceStopBtn", text: "⏹ Stop", onclick: () => post("cancel") })),
          el("p", { class: "hint", text: "Sit as when playing, relax, then make each movement when asked. Small movements are fine." }),
          el("div", { id: "faceMeters" }),
          el("div", { id: "faceSens" }))),
      el("details", { class: "face-train" },
        el("summary", { text: "Teach it the player's own movements (optional)" }),
        el("p", { class: "hint", text: "For a movement the list doesn't have, like a cheek twitch. ① Record: 9-second clips of each movement. ② Ask the coach (optional): an online AI reviews the clips. ③ Train: builds the player's own model on this computer. Then add it on Controls → Face → Add trained movement. Clips stay on this computer unless you ask the coach." }),
        el("div", { class: "row", style: "gap:8px; flex-wrap:wrap" },
          el("label", { text: "Clips per movement " }), el("input", { class: "input", id: "faceClips", type: "number", min: "1", max: "20", value: "3", style: "width:80px" }),
          el("input", { class: "input", id: "faceNewName", placeholder: "new movement name, e.g. cheek_twitch" }),
          el("input", { class: "input", id: "faceNewPrompt", placeholder: "what to do, e.g. Twitch your left cheek" })),
        el("div", { class: "row", style: "gap:10px; margin-top:10px; flex-wrap:wrap" },
          el("button", { class: "primary-btn", text: "⏺ Record", onclick: record }),
          el("button", { class: "ghost-btn", text: "Train", onclick: () => post("job", { job: "train" }) }),
          el("label", { class: "row", style: "gap:6px" }, el("input", { type: "checkbox", id: "faceConsent" }),
            el("span", { text: "Send recorded clips to OpenAI GPT-6.3 Astra for review (deleted after each review)" })),
          el("button", { class: "ghost-btn", text: "💬 Ask the coach", onclick: () => post("job", { job: "coach", consent: $("faceConsent").checked }) })),
        el("div", { id: "faceReport" })),
    );
    findCameras();
  }

  function showVideo() {
    if (videoOn) return;
    videoOn = true;
    post("preview");
    $("faceVideo").src = `/api/face/video?token=${encodeURIComponent(TOKEN)}&t=${Date.now()}`;
    $("faceVideoOff").classList.add("hidden");
  }

  function videoFailed() {   // no picture (camera busy, wrong number or none): say so instead of a broken image
    if (!videoOn) return;
    videoOn = false;
    $("faceVideo").removeAttribute("src");
    $("faceVideoOff").classList.remove("hidden");
    $("faceShow").textContent = "No picture yet. Try again";
  }

  async function findCameras() {
    const sel = $("faceCamera"); if (!sel) return;
    const j = await get("cameras").catch(() => ({ cameras: [] }));
    const cur = F ? String(F.camera) : "0";
    sel.innerHTML = "";
    const cams = j.cameras || [];
    if (!cams.length) sel.append(el("option", { value: "0", text: "Camera 0 (none found yet)" }));
    for (const c of cams) sel.append(el("option", { value: String(c.index), text: c.label }));
    if (cur.includes("://")) sel.append(el("option", { value: cur, text: "📶 Phone over Wi-Fi" }));
    if (videoOn) $("faceVideo").src = `/api/face/video?token=${encodeURIComponent(TOKEN)}&t=${Date.now()}`;
    sel.value = cur;
    $("faceCamHint").textContent = "📱 A phone works as the camera: plug it in by USB and choose Webcam in its USB setting (Android 14+), or use DroidCam / Iriun. Not sure which number is the phone? Pick one and look at the picture. Eye level, an arm's length away.";
  }

  function record() {
    const name = $("faceNewName").value.trim(), prompt = $("faceNewPrompt").value.trim();
    showVideo();
    post("job", { job: "record", clips: +$("faceClips").value || 3, movement: name ? `${name}=${prompt || name}` : "" });
  }

  function paintCard() {
    if (!F || !$("faceCard")) return;
    buildCard();
    const badge = $("faceBadge");
    badge.textContent = F.paused ? "Off for now" : !F.available ? "Not in this build" : F.job ? { calibrate: "Calibrating", record: "Recording", train: "Training", coach: "Coach reviewing" }[F.job]
      : F.running ? (F.face_seen ? `On · ${F.fps} fps` : "On · no face in view") : F.calibrated ? "Off" : "Not calibrated";
    badge.classList.toggle("soft", !F.running && !F.job);
    $("faceOn").checked = !!F.on;
    $("faceOn").disabled = !!F.paused;
    if (F.paused) $("faceOnHelp").textContent = "Switched off for now: only spoken buttons press anything.";
    if (document.activeElement !== $("faceCamera") && $("faceCamera").value !== String(F.camera)) $("faceCamera").value = String(F.camera);
    $("faceCue").textContent = F.job ? F.cue : "";
    $("faceStopBtn").disabled = !F.job;
    $("faceCalBtn").disabled = !!F.job;
    const miss = F.missing || [];
    $("faceCalNewBtn").classList.toggle("hidden", !miss.length || !!F.job);
    $("faceCalNewBtn").textContent = `Calibrate only the new: ${miss.map(gestureLabel).join(", ")}`;
    const done = { camera: !!F.face_seen, cal: F.calibrated && !miss.length, on: !!F.running };
    $$s("#faceSteps li").forEach((li) => li.classList.toggle("done", !!done[li.dataset.step]));
    const err = $("faceError"); err.textContent = F.error || ""; err.classList.toggle("hidden", !F.error);
    const note = $("faceNotice");
    note.textContent = miss.length && F.running ? `⚠️ Not calibrated yet for this game: ${miss.map(gestureLabel).join(", ")}. Everything else works. Press “Calibrate only the new” to add it (about 30 seconds).` : "";
    note.classList.toggle("hidden", !note.textContent || !!F.error);
    paintMeters($("faceMeters"));
    paintSens();
    paintReport();
  }

  function paintMeters(box) {
    if (!box || !F) return;
    const levels = F.levels || {}, names = Object.keys(levels);
    if (!names.length) { if (box.dataset.names !== "") { box.innerHTML = ""; box.dataset.names = ""; } return; }
    if (box.dataset.names !== names.join()) {
      box.innerHTML = ""; box.dataset.names = names.join();
      for (const n of names) {
        box.append(el("div", { class: "face-meter", "data-n": n, title: "The bar fills as the movement grows. Past the yellow line, the button is pressed." },
          el("span", { text: gestureLabel(n) }),
          el("div", { class: "face-bar" }, el("i", { class: "fill" }), el("i", { class: "thr" })),
          el("b", { class: "face-btn" }, btnNode(levels[n].button))));
      }
    }
    for (const n of names) {
      const L = levels[n], row = box.querySelector(`[data-n="${n}"]`); if (!row) continue;
      row.querySelector(".fill").style.width = `${Math.max(0, Math.min(1, L.level / 1.2)) * 100}%`;
      row.querySelector(".thr").style.left = `${(L.on / 1.2) * 100}%`;
      row.classList.toggle("active", !!L.active);
    }
  }

  function paintSens() {
    const box = $("faceSens"); if (!box || !F) return;
    const key = JSON.stringify([F.sensitivity, Object.keys(F.config.gestures)]);
    if (box.dataset.key === key || box.contains(document.activeElement)) return;
    box.dataset.key = key; box.innerHTML = "";
    const names = Object.keys(F.sensitivity || {}).filter((n) => n in F.config.gestures);
    if (!names.length) return;
    box.append(el("h3", { text: "🎚️ Sensitivity", style: "margin:16px 0 4px" }), el("p", { class: "hint", text: "◀ Left: a smaller movement presses it. ▶ Right: needs a bigger movement (fewer accidental presses). The yellow line on each bar above moves with it." }));
    for (const n of names) {
      const v = F.sensitivity[n];
      const out = el("span", { text: `${Math.round(v * 100)}%` });
      box.append(el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", {}, btnNode(F.config.gestures[n].button, `${gestureLabel(n)} → `)), out),
        el("input", { type: "range", min: "0.15", max: "0.95", step: "0.05", value: String(v),
          oninput: (e) => { out.textContent = `${Math.round(e.target.value * 100)}%`; },
          onchange: (e) => post("sensitivity", { name: n, on_level: +e.target.value }) })));
    }
  }

  function paintReport() {
    const box = $("faceReport"); if (!box || !F) return;
    const key = JSON.stringify([F.train_report, F.coach_reports, F.sessions]);
    if (box.dataset.key === key) return;
    box.dataset.key = key; box.innerHTML = "";
    box.append(el("p", { class: "hint", text: `${F.sessions} recorded session(s).` }));
    const r = F.train_report;
    if (r && r.movements && Object.keys(r.movements).length) {
      const t = el("table", { class: "face-table" }, el("tr", {}, el("th", { text: "Movement" }), el("th", { text: "Caught" }), el("th", { text: "Delay" })));
      for (const [m, v] of Object.entries(r.movements)) {
        t.append(el("tr", {}, el("td", { text: m.replace(/_/g, " ") }), el("td", { text: `${v.hits} of ${v.cues} (${Math.round(v.hit_rate * 100)}%)` }),
          el("td", { text: v.median_delay_s == null ? "–" : `${v.median_delay_s.toFixed(1)} s` })));
      }
      box.append(el("h3", { text: `Trained model (${r.clips} clips, tested on clips it didn't learn from)` }), t);
      if (r.false_triggers_per_min != null) box.append(el("p", { class: "hint", text: `Accidental presses while resting: ${r.false_triggers_per_min} per minute (aim for under 1). Use a trained movement on Controls → Face.` }));
    } else if (r) {
      box.append(el("p", { class: "hint", text: `Trained on ${r.clips} clip(s). Record at least 4 to see how well it works.` }));
    }
    for (const c of F.coach_reports || []) box.append(el("h3", { text: `Coach report ${c.session}` }), el("pre", { class: "face-pre", text: c.text }));
  }

  // ------------------------------------------------------------------ Controls "Face" tab
  let showAllMoves = false, draftGen = 0;   // draftGen: a fresh copy of the settings gets fresh buttons, which edit it   // false = only the movements for the button selected in Controls
  function paintTab() {
    const box = $("faceTab"); if (!box || !F) return;
    if (!faceDirty) { faceDraft = JSON.parse(JSON.stringify(F.config)); draftGen++; autoHead(); }
    const sel = window.selectedButton ? window.selectedButton() : null;
    if (sel !== paintTab.lastSel) { paintTab.lastSel = sel; showAllMoves = false; }   // a new button: filter again
    const key = JSON.stringify([draftGen, faceDraft, consoleId, labels, sel, showAllMoves, box.dataset.stick]);
    if (box.dataset.key === key || box.contains(document.activeElement) && faceDirty) return;
    box.dataset.key = key; box.innerHTML = "";
    const h = faceDraft.head;
    // Live head tracking steers one stick; the d-pad only on a controller with no stick (Daniel, 30 Dec). This box sits in a stick's own editor.
    const stick = box.dataset.stick || "LSTICK", mine = stick === "LSTICK" ? "stick" : stick === "DPAD" ? "dpad" : "camera", on = h.mode === mine;
    if (F.paused) box.append(el("p", { class: "hint", style: "margin-top:0", text: "Switched off for now: only spoken buttons press anything." }));
    const cfg = el("div", { class: "face-config" });
    const other = mine !== "dpad" && h.mode === (mine === "stick" ? "camera" : "stick");
    cfg.append(el("div", { class: "seg two head-on" },
      el("button", { class: on ? "on" : "", "aria-pressed": String(on), onclick: () => { h.mode = mine; changed(); } }, el("b", { text: "On" }), el("span", { text: mine === "stick" ? "Turn and nod to walk, any speed" : mine === "dpad" ? "Turn and nod to walk, one way at a time" : "Turn and nod to move the camera" })),
      el("button", { class: on ? "" : "on", "aria-pressed": String(!on), onclick: () => { if (on) { h.mode = "off"; changed(); } } }, el("b", { text: "Off" }), el("span", { text: other ? `The head steers the ${mine === "stick" ? "right" : "left"} stick` : "The head steers nothing" }))));
    const slider = (key, label, min, max, step, unit, help) => {
      const out = el("span", { text: `${h[key]}${unit}` });
      return el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", { text: label }), out),
        el("input", { type: "range", min, max, step, value: String(h[key]), "aria-label": label, oninput: (e) => { h[key] = +e.target.value; out.textContent = `${h[key]}${unit}`; changed(false); } }),
        el("small", { text: help }));
    };
    if (on) {
      cfg.append(slider("deadzone_deg", "Dead zone", 0, 15, 0.5, "°", mine === "camera" ? "Head movement smaller than this does nothing, so the camera stays still while the head rests." : "Head movement smaller than this does nothing, so the character stands still while the head rests."),
        slider("range_deg", "Range", 4, 35, 1, "°", mine === "camera" ? "How far past the dead zone to turn for the camera's full speed. Lower = less turning needed." : "How far past the dead zone to turn for full speed. Lower = less turning needed."),
        el("button", { class: "ghost-btn small", text: "Calibrate your head", onclick: () => window.show?.("calibrate") }),
        // Stage 2 (Ship of Harkinian): a face move can make the head look around while held, or re-centre it.
        ...[mine === "camera" ? ["HEAD_LOOK", "Walk with the head", "While this move is held, the head walks instead of moving the camera"] : ["HEAD_LOOK", "Look around", "While this move is held, the head moves the camera instead"], ["HEAD_CENTER", "Re-centre", "This move makes where your head is now its resting place"]].map(([b, label, help]) => {
          const now = Object.entries(faceDraft.gestures).find(([, g]) => g.button === b);
          const sel = el("select", { class: "select", "aria-label": `Face move for ${label}`, onchange: (e) => {
            if (now) delete faceDraft.gestures[now[0]];
            if (e.target.value) { let n = `${b.toLowerCase()}`; while (n in faceDraft.gestures) n += "_2"; faceDraft.gestures[n] = { signal: e.target.value, button: b, mode: b === "HEAD_LOOK" ? "hold" : "tap", min_ms: 150, prompt: move(e.target.value)[3] }; }
            changed();
          } }, el("option", { value: "", text: "No face move" }), ...offered().map(([sg, em, l]) => el("option", { value: sg, text: `${em} ${l}`, ...(now && now[1].signal === sg ? { selected: "" } : {}) })));
          return el("div", { class: "head-extra" }, el("b", { text: label }), el("small", { text: help }), sel);
        }),
        el("details", { class: "head-more" }, el("summary", { text: "More" }),
          slider("smoothing", "Smoothing", 0, 0.9, 0.05, "", "More = steadier but reacts a little later."),
          slider("curve", "Fine control", 1, 2.5, 0.1, "×", "Above 1, small head moves go slowly and only bigger turns go fast."),
          el("label", { class: "row", style: "gap:8px" }, el("input", { type: "checkbox", ...(h.roll === "camera" ? { checked: "" } : {}), onchange: (e) => { h.roll = e.target.checked ? "camera" : "off"; changed(); } }), " Tilt the head (ear to shoulder) to turn the camera"),
          el("div", { class: "row", style: "gap:16px" },
            el("label", {}, el("input", { type: "checkbox", ...(h.invert_x ? { checked: "" } : {}), onchange: (e) => { h.invert_x = e.target.checked; changed(); } }), " Swap left and right"),
            el("label", {}, el("input", { type: "checkbox", ...(h.invert_y ? { checked: "" } : {}), onchange: (e) => { h.invert_y = e.target.checked; changed(); } }), " Swap up and down"))));
    }
    box.append(el("span", { class: "label face-config-head" }, el("span", { class: "by-tag face", text: "🙂 Head" }), " Live head tracking"), cfg);
    box.append(el("div", { class: "form-error hidden", id: "faceTabError" }));
  }

  function changed(repaint = true) {
    faceDirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const j = await post("config", { face: faceDraft });
      const e = $("faceTabError"); if (e) { e.textContent = j.error || ""; e.classList.toggle("hidden", !j.error); }
      faceDirty = !!j.error;
      if (!j.error) window.scheduleSave?.();      // the profile, and the phone's games, get the newest face moves
    }, 400);
    if (repaint) { const b = $("faceTab"); if (b) b.dataset.key = ""; paintTab(); }
  }

  // ------------------------------------------------------------------ Play page card
  function paintPlay() {
    const box = $("facePlay"); if (!box || !F) return;
    box.classList.toggle("hidden", !F.on && !F.running);
    const st = $("facePlayState");
    st.textContent = F.error ? F.error : F.running ? (F.face_seen ? "Watching" : "Face not in view") : "Starting…";
    st.classList.toggle("bad", !!F.error || (F.running && !F.face_seen));
    const c = $("faceStick"); if (c) {
      const g = c.getContext("2d"), r = c.width / 2, [x, y] = F.stick || [0, 0];
      g.clearRect(0, 0, c.width, c.height);
      g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 2; g.beginPath(); g.arc(r, r, r - 4, 0, 7); g.stroke();
      g.fillStyle = Math.abs(x) + Math.abs(y) > 0.02 ? "#7ee2a8" : "#e2805f";
      g.beginPath(); g.arc(r + x * (r - 14), r - y * (r - 14), 9, 0, 7); g.fill();
    }
    paintMeters($("facePlayMeters"));
  }

  let lastGestures = "";
  function paintAll() {
    paintCard(); paintTab(); paintPlay();
    // The Controls page lists face movements next to each button: repaint it when they change.
    const g = JSON.stringify(F && F.config ? F.config.gestures : null);
    if (g !== lastGestures) { lastGestures = g; try { if (typeof paintControls === "function" && document.getElementById("tab-button")) paintControls(); } catch (e) { /* page not ready */ } }
  }

  // ------------------------------------------------------------------ events
  const es = new EventSource(`/api/events?token=${encodeURIComponent(TOKEN)}`);
  es.addEventListener("state", (e) => {
    const s = JSON.parse(e.data);
    consoleId = s.profile?.config?.output?.console || "xbox";
    labels = s.profile?.config?.labels || {};
    if (s.face) { F = s.face; paintAll(); }
  });
  es.addEventListener("face", (e) => {
    const d = JSON.parse(e.data);
    if (d.partial) { if (F) { Object.assign(F, d); paintMeters($("faceMeters")); paintPlay(); } }
    else { F = d; paintAll(); }
  });
  es.addEventListener("face_cue", (e) => { const d = JSON.parse(e.data); const c = $("faceCue"); if (c) c.textContent = d.text; });
})();
