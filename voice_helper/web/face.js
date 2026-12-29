// Face and head input (Stage 2): Calibrate page card, Controls "Face" tab, Play page card.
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
  const move = (sig) => sig && sig.startsWith("learned:") ? ["", "🧠", `Trained: ${sig.slice(8).replace(/_/g, " ")}`, sig.slice(8).replace(/_/g, " ")]
    : (MOVES.find(([s]) => s === sig) || [sig, "🙂", sig, sig]);
  const moveLabel = (sig) => `${move(sig)[1]} ${move(sig)[2]}`;
  let labels = {};         // this game's names for buttons, e.g. A = "Action"
  // Shared with app.js so the Controls page can show face movements next to each button.
  window.FaceUI = { paint: () => paintTab(), showOnly: () => { showAllMoves = false; } };
  window.FaceMoves = { label: moveLabel, gestures: () => (F && F.config ? F.config.gestures : null) };
  const btnName = (b) => { try { return C.buttonName(consoleId, b); } catch { return b; } };
  const short = (b) => { try { return C.shortLabel(consoleId, b); } catch { return b; } };
  // "A · Action": the controller button and, if the game names it, what it does there.
  // Face-only "buttons": they steer the head instead of pressing the game's controller.
  const FACE_ONLY = { HEAD_LOOK: "👀 Look around (head moves the camera while held)", HEAD_CENTER: "🎯 Re-centre the head (now is its resting position)" };
  const btnWhat = (b) => FACE_ONLY[b] || (labels[b] ? `${short(b)} · ${labels[b]}` : btnName(b));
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
            el("button", { class: "link-btn", text: "Controls → Face", onclick: () => window.openFaceTab && window.openFaceTab() })),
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
  let showAllMoves = false;   // false = only the movements for the button selected in Controls
  function paintTab() {
    const box = $("faceTab"); if (!box || !F) return;
    if (!faceDirty) faceDraft = JSON.parse(JSON.stringify(F.config));
    const sel = window.selectedButton ? window.selectedButton() : null;
    if (sel !== paintTab.lastSel) { paintTab.lastSel = sel; showAllMoves = false; }   // a new button: filter again
    const key = JSON.stringify([faceDraft, consoleId, labels, sel, showAllMoves]);
    if (box.dataset.key === key || box.contains(document.activeElement) && faceDirty) return;
    box.dataset.key = key; box.innerHTML = "";
    const h = faceDraft.head;
    const seg = el("div", { class: "seg four" });
    for (const [m, t, d] of [["stick", "🕹️ Left stick", "Turn and nod to walk, any speed. For 3D games."], ["camera", "🎥 Right stick", "Turn and nod to move the camera."], ["dpad", "✛ D-pad", "4 directions, one at a time. For FireRed."], ["off", "⛔ Off", "The head presses nothing."]]) {
      seg.append(el("button", { class: h.mode === m ? "on" : "", onclick: () => { h.mode = m; changed(); } }, el("b", { text: t }), el("span", { text: d })));
    }
    if (F.paused) box.append(el("p", { class: "hint", style: "margin-top:0", text: "Switched off for now: only spoken buttons press anything." }));
    box.append(el("p", { class: "hint", style: "margin-top:0", text: "What the player's face and head press on the controller in this game. Changes save by themselves. After changing a movement, calibrate it on the Calibrate page." }));
    // Two parts: Face triggers (top, what each movement presses) and Face config (bottom, head settings).
    const cfg = el("div", { class: "face-config" });
    // Which way the head steers belongs only to the D-pad and the sticks; the fine-tuning below it
    // (dead zone, range, smoothing, swaps) always sits at the bottom of the Face tab.
    const selNow = window.selectedButton ? window.selectedButton() : null;
    if (!selNow || /^(LSTICK|RSTICK|DPAD)_/.test(selNow)) cfg.append(el("div", { class: "field" }, el("div", { class: "label", text: "Head turns and nods press" }), seg));
    const slider = (key, label, min, max, step, unit, help) => {
      const out = el("span", { text: `${h[key]}${unit}` });
      return el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", { text: label }), out),
        el("input", { type: "range", min, max, step, value: String(h[key]), oninput: (e) => { h[key] = +e.target.value; out.textContent = `${h[key]}${unit}`; changed(false); } }),
        el("small", { text: help }));
    };
    if (h.mode !== "off") {
      cfg.append(slider("deadzone_deg", "Dead zone", 0, 15, 0.5, "°", "Head movement smaller than this does nothing, so the character stands still while the head rests."),
        slider("range_deg", "Range", 4, 35, 1, "°", "How far past the dead zone to turn for full speed (running). Lower = less turning needed."),
        slider("smoothing", "Smoothing", 0, 0.9, 0.05, "", "More = steadier walking but reacts a little later."),
        slider("curve", "Fine control", 1, 2.5, 0.1, "×", "Above 1, small head moves walk slowly and only bigger turns run. Good for 3D games."),
        el("label", { class: "row", style: "gap:8px" }, el("input", { type: "checkbox", ...(h.roll === "camera" ? { checked: "" } : {}), onchange: (e) => { h.roll = e.target.checked ? "camera" : "off"; changed(); } }),
          " Tilt the head (ear to shoulder) to turn the camera"),
        el("div", { class: "row", style: "gap:16px" },
          el("label", {}, el("input", { type: "checkbox", ...(h.invert_x ? { checked: "" } : {}), onchange: (e) => { h.invert_x = e.target.checked; changed(); } }), " Swap left and right"),
          el("label", {}, el("input", { type: "checkbox", ...(h.invert_y ? { checked: "" } : {}), onchange: (e) => { h.invert_y = e.target.checked; changed(); } }), " Swap up and down")));
    }
    // Only the movements for the selected button, unless "Show all movements" is on.
    const only = sel && !showAllMoves ? sel : null;
    const allG = Object.entries(faceDraft.gestures);
    const shownG = only ? allG.filter(([, g]) => g.button === only) : allG;
    box.append(el("div", { class: "row face-filter", style: "justify-content:space-between; margin-top:4px; gap:8px; flex-wrap:wrap" },
      only ? el("b", {}, btnNode(only, "😏 Face triggers for ", "")) : el("b", { text: "😏 Face triggers" }),
      sel ? el("button", { class: "chip-btn", text: only ? `Show all movements (${allG.length})` : "Show only this button", onclick: () => { showAllMoves = !only ? false : true; paintTab(); } }) : ""));
    if (only && !shownG.length) box.append(el("p", { class: "muted", text: "No face movement presses this button yet. Add one below." }));
    // Only the buttons this console's pad has (an N64 or Game Boy has fewer than an Xbox pad).
    const buttons = C.buttonGroups ? C.buttonGroups(consoleId).flatMap(([, bs]) => bs) : C.BUTTON_GROUPS.flatMap(([, bs]) => bs);
    for (const g of Object.values(faceDraft.gestures)) if (g.button && !buttons.includes(g.button)) buttons.push(g.button);
    for (const b of Object.keys(FACE_ONLY)) if (h.mode !== "off" && !buttons.includes(b)) buttons.push(b);
    for (const [name, g] of shownG) {
      // A new movement also gets its calibration instruction, so calibration asks for the right thing.
      const moveSel = el("select", { class: "select", onchange: (e) => { g.signal = e.target.value; g.prompt = move(g.signal)[3]; changed(); } });
      const known = MOVES.some(([s]) => s === g.signal);
      for (const [s, em, l] of MOVES) moveSel.append(el("option", { value: s, text: `${em} ${l}` }));
      if (!known) moveSel.append(el("option", { value: g.signal, text: moveLabel(g.signal) }));
      moveSel.value = g.signal;
      const btnSel = el("select", { class: "select", onchange: (e) => { g.button = e.target.value; changed(); } });
      for (const b of buttons) btnSel.append(el("option", { value: b, text: btnWhat(b) }));
      btnSel.value = g.button;
      const modeSel = el("select", { class: "select", onchange: (e) => { g.mode = e.target.value; changed(); } },
        el("option", { value: "tap", text: "👆 Tap: one press each time" }), el("option", { value: "hold", text: "✊ Hold: pressed for as long as the face holds it" }));
      modeSel.value = g.mode || "tap";
      const ms = el("span", { text: `${g.min_ms ?? 80} ms` });
      box.append(el("div", { class: "card face-gesture" },
        el("div", { class: "row", style: "justify-content:space-between" },
          el("b", {}, btnNode(g.button, `${moveLabel(g.signal)} → `, (g.mode || "tap") === "hold" ? " (held)" : "")),
          el("button", { class: "ghost-btn small danger", text: "Remove", onclick: () => { delete faceDraft.gestures[name]; changed(); } })),
        el("div", { class: "face-gesture-grid" }, el("label", { text: "Movement" }), moveSel, el("label", { text: "Presses button" }), btnSel, el("label", { text: "How" }), modeSel),
        el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", { text: "Must last at least" }), ms),
          el("input", { type: "range", min: "0", max: "600", step: "10", value: String(g.min_ms ?? 80), oninput: (e) => { g.min_ms = +e.target.value; ms.textContent = `${g.min_ms} ms`; changed(false); } }),
          el("small", { text: "Raise it if blinks or twitches press it by accident." }))));
    }
    box.append(el("div", { class: "row", style: "gap:8px; margin-top:10px" },
      el("button", { class: "ghost-btn small", text: "➕ Add a movement", onclick: () => {
        // Starts with a movement and a button not used yet; change both in the new card.
        const usedSig = new Set(Object.values(faceDraft.gestures).map((g) => g.signal));
        const usedBtn = new Set(Object.values(faceDraft.gestures).map((g) => g.button));
        const [sig, , label, prompt] = MOVES.find(([s2]) => !usedSig.has(s2)) || MOVES[7];
        let n = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
        while (n in faceDraft.gestures) n += "_2";
        faceDraft.gestures[n] = { signal: sig, button: only || buttons.find((x) => !usedBtn.has(x)) || "X", mode: "tap", min_ms: 120, prompt };
        changed();
      } })));
    box.append(el("p", { class: "hint", text: "Trained movements: after Teach it the player's own movements on the Calibrate page, type the movement's name here." }));
    const learned = el("input", { class: "input", placeholder: "trained movement name, e.g. cheek_twitch" });
    box.append(el("div", { class: "row", style: "gap:8px" }, learned, el("button", { class: "ghost-btn small", text: "➕ Add trained movement", onclick: () => {
      const n = learned.value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_"); if (!n) return;
      faceDraft.gestures[n] = { signal: `learned:${n}`, button: only || "X", mode: "tap", min_ms: 120, prompt: n.replace(/_/g, " ") }; changed();
    } })));
    box.append(el("h3", { class: "face-config-head", text: "⚙️ Face config" }), cfg);
    box.append(el("div", { class: "form-error hidden", id: "faceTabError" }));
  }

  function changed(repaint = true) {
    faceDirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const j = await post("config", { face: faceDraft });
      const e = $("faceTabError"); if (e) { e.textContent = j.error || ""; e.classList.toggle("hidden", !j.error); }
      faceDirty = !!j.error;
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
    if (g !== lastGestures) { lastGestures = g; try { if (typeof paintControls === "function" && document.getElementById("buttonStrip")) paintControls(); } catch (e) { /* page not ready */ } }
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
