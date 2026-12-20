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

  const MOVES = [
    ["mouthSmileLeft", "Left mouth corner up"], ["mouthSmileRight", "Right mouth corner up"],
    ["browInnerUp", "Eyebrows up"], ["browDownLeft", "Left brow down (frown)"], ["browDownRight", "Right brow down (frown)"],
    ["browOuterUpLeft", "Left brow up"], ["browOuterUpRight", "Right brow up"],
    ["jawOpen", "Open mouth"], ["mouthPucker", "Pucker lips"], ["mouthFunnel", "Lips to an O"],
    ["mouthLeft", "Mouth to the left"], ["mouthRight", "Mouth to the right"],
    ["mouthShrugUpper", "Upper lip up"], ["mouthRollLower", "Lower lip in"], ["mouthPressLeft", "Press lips, left"],
    ["mouthPressRight", "Press lips, right"], ["cheekPuff", "Puff cheeks"], ["jawLeft", "Jaw to the left"],
    ["jawRight", "Jaw to the right"], ["noseSneerLeft", "Nose wrinkle"], ["eyeBlinkLeft", "Close left eye"],
    ["eyeBlinkRight", "Close right eye"], ["eyeSquintLeft", "Squint left eye"], ["eyeSquintRight", "Squint right eye"],
    ["eyeWideLeft", "Eyes wide"],
  ];
  const moveLabel = (sig) => sig.startsWith("learned:") ? `Trained: ${sig.slice(8).replace(/_/g, " ")}` :
    (MOVES.find(([s]) => s === sig) || [, sig])[1];
  const btnName = (b) => { try { return C.buttonName(consoleId, b); } catch { return b; } };
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };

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
      el("div", { class: "face-grid" },
        el("div", {},
          el("div", { class: "face-video" }, el("img", { id: "faceVideo", alt: "Camera picture with face points" }),
            el("div", { class: "face-video-off", id: "faceVideoOff" }, el("button", { class: "ghost-btn", id: "faceShow", text: "Show camera", onclick: showVideo }))),
          el("div", { class: "face-cue", id: "faceCue", "aria-live": "assertive" }),
          el("div", { class: "form-error hidden", id: "faceError" }),
          el("div", { class: "hint hidden", id: "faceNotice" })),
        el("div", {},
          el("label", { class: "toggle-row" }, el("span", {}, el("b", { text: "Use face and head" }), el("small", { text: "Head moves the stick, face movements press buttons. Works with voice at the same time." })),
            el("input", { type: "checkbox", id: "faceOn", onchange: (e) => post("on", { on: e.target.checked }) }), el("i", { class: "switch" })),
          el("div", { class: "field" }, el("label", { text: "Camera" }),
            el("div", { class: "row", style: "gap:8px" }, el("select", { class: "select", id: "faceCamera", onchange: (e) => post("camera", { camera: e.target.value }) }),
              el("button", { class: "ghost-btn small", text: "Find cameras", onclick: findCameras })),
            el("small", { html: "" , id: "faceCamHint" })),
          el("div", { class: "field" }, el("label", { text: "Or a phone app over Wi-Fi (DroidCam address)" }),
            el("div", { class: "row", style: "gap:8px" }, el("input", { class: "input", id: "faceUrl", placeholder: "http://192.168.1.20:4747/video" }),
              el("button", { class: "ghost-btn small", text: "Use", onclick: () => { const v = $("faceUrl").value.trim(); if (v) post("camera", { camera: v }); } }))),
          el("div", { class: "row", style: "gap:10px; flex-wrap:wrap" },
            el("button", { class: "primary-btn", id: "faceCalBtn", text: "Calibrate face and head", onclick: () => { showVideo(); post("job", { job: "calibrate" }); } }),
            el("button", { class: "ghost-btn", id: "faceStopBtn", text: "Stop", onclick: () => post("cancel") })),
          el("p", { class: "hint", text: "About 2 minutes: relax, then make each movement when asked. Small movements are fine — it learns this player's size of movement." }),
          el("div", { id: "faceMeters" }),
          el("div", { id: "faceSens" }))),
      el("details", { class: "face-train" },
        el("summary", { text: "Train the player's own movements (optional): record clips, coach review, train" }),
        el("p", { class: "hint", text: "Record 9-second clips of each movement. Train builds a model of the player's own face on this computer, for movements the built-in list doesn't catch. Clips stay on this computer unless you ask the coach." }),
        el("div", { class: "row", style: "gap:8px; flex-wrap:wrap" },
          el("label", { text: "Clips per movement " }), el("input", { class: "input", id: "faceClips", type: "number", min: "1", max: "20", value: "3", style: "width:80px" }),
          el("input", { class: "input", id: "faceNewName", placeholder: "new movement name, e.g. cheek_twitch" }),
          el("input", { class: "input", id: "faceNewPrompt", placeholder: "what to do, e.g. Twitch your left cheek" })),
        el("div", { class: "row", style: "gap:10px; margin-top:10px; flex-wrap:wrap" },
          el("button", { class: "primary-btn", text: "Record", onclick: record }),
          el("button", { class: "ghost-btn", text: "Train", onclick: () => post("job", { job: "train" }) }),
          el("label", { class: "row", style: "gap:6px" }, el("input", { type: "checkbox", id: "faceConsent" }),
            el("span", { text: "Send recorded clips to OpenAI GPT-6.3 Astra for review (deleted after each review)" })),
          el("button", { class: "ghost-btn", text: "Ask the coach", onclick: () => post("job", { job: "coach", consent: $("faceConsent").checked }) })),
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

  async function findCameras() {
    const sel = $("faceCamera"); if (!sel) return;
    const j = await get("cameras").catch(() => ({ cameras: [] }));
    const cur = F ? String(F.camera) : "0";
    sel.innerHTML = "";
    const cams = j.cameras || [];
    if (!cams.length) sel.append(el("option", { value: "0", text: "Camera 0 (none found yet)" }));
    for (const c of cams) sel.append(el("option", { value: String(c.index), text: c.label }));
    if (cur.includes("://")) sel.append(el("option", { value: cur, text: "Phone over Wi-Fi" }));
    sel.value = cur;
    $("faceCamHint").textContent = "A phone works as the camera: Android 14+ over USB (USB setting → Webcam), or DroidCam / Iriun. Eye level, an arm's length away.";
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
    badge.textContent = !F.available ? "Not in this build" : F.job ? { calibrate: "Calibrating", record: "Recording", train: "Training", coach: "Coach reviewing" }[F.job]
      : F.running ? (F.face_seen ? `On · ${F.fps} fps` : "On · no face in view") : F.calibrated ? "Off" : "Not calibrated";
    badge.classList.toggle("soft", !F.running && !F.job);
    $("faceOn").checked = !!F.on;
    if (document.activeElement !== $("faceCamera") && $("faceCamera").value !== String(F.camera)) $("faceCamera").value = String(F.camera);
    $("faceCue").textContent = F.job ? F.cue : "";
    $("faceStopBtn").disabled = !F.job;
    $("faceCalBtn").disabled = !!F.job;
    const err = $("faceError"); err.textContent = F.error || ""; err.classList.toggle("hidden", !F.error);
    const note = $("faceNotice"); note.textContent = F.notice || ""; note.classList.toggle("hidden", !F.notice || !!F.error);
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
        box.append(el("div", { class: "face-meter", "data-n": n }, el("span", { text: n.replace(/_/g, " ") }),
          el("div", { class: "face-bar" }, el("i", { class: "fill" }), el("i", { class: "thr" })),
          el("b", { class: "face-btn", text: C.shortLabel ? C.shortLabel(consoleId, levels[n].button) : levels[n].button })));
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
    box.append(el("h3", { text: "Sensitivity", style: "margin:16px 0 4px" }), el("p", { class: "hint", text: "Left = a smaller movement presses it. Right = needs a bigger movement (fewer accidents)." }));
    for (const n of names) {
      const v = F.sensitivity[n];
      const out = el("span", { text: `${Math.round(v * 100)}%` });
      box.append(el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", { text: `${n.replace(/_/g, " ")} → ${btnName(F.config.gestures[n].button)}` }), out),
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
  function paintTab() {
    const box = $("tab-face"); if (!box || !F) return;
    if (!faceDirty) faceDraft = JSON.parse(JSON.stringify(F.config));
    const key = JSON.stringify([faceDraft, consoleId]);
    if (box.dataset.key === key || box.contains(document.activeElement) && faceDirty) return;
    box.dataset.key = key; box.innerHTML = "";
    const h = faceDraft.head;
    const seg = el("div", { class: "seg three" });
    for (const [m, t, d] of [["stick", "Stick", "turn and nod: 3D games"], ["dpad", "D-pad", "4 directions: FireRed"], ["off", "Off", "head does nothing"]]) {
      seg.append(el("button", { class: h.mode === m ? "on" : "", onclick: () => { h.mode = m; changed(); } }, el("b", { text: t }), el("span", { text: d })));
    }
    box.append(el("div", { class: "field" }, el("div", { class: "label", text: "Head" }), seg));
    const slider = (key, label, min, max, step, unit, help) => {
      const out = el("span", { text: `${h[key]}${unit}` });
      return el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", { text: label }), out),
        el("input", { type: "range", min, max, step, value: String(h[key]), oninput: (e) => { h[key] = +e.target.value; out.textContent = `${h[key]}${unit}`; changed(false); } }),
        el("small", { text: help }));
    };
    if (h.mode !== "off") {
      box.append(slider("deadzone_deg", "Dead zone", 0, 15, 0.5, "°", "Head movement smaller than this does nothing."),
        slider("range_deg", "Range", 4, 35, 1, "°", "Turn this far past the dead zone for full speed."),
        slider("smoothing", "Smoothing", 0, 0.9, 0.05, "", "More = steadier but a little slower."),
        el("div", { class: "row", style: "gap:16px" },
          el("label", {}, el("input", { type: "checkbox", ...(h.invert_x ? { checked: "" } : {}), onchange: (e) => { h.invert_x = e.target.checked; changed(); } }), " Swap left and right"),
          el("label", {}, el("input", { type: "checkbox", ...(h.invert_y ? { checked: "" } : {}), onchange: (e) => { h.invert_y = e.target.checked; changed(); } }), " Swap up and down")));
    }
    box.append(el("div", { class: "label", text: "Face movements", style: "margin-top:18px; font-weight:600" }));
    const buttons = C.BUTTON_GROUPS.flatMap(([, bs]) => bs);
    for (const [name, g] of Object.entries(faceDraft.gestures)) {
      const moveSel = el("select", { class: "select", onchange: (e) => { g.signal = e.target.value; changed(); } });
      const known = MOVES.some(([s]) => s === g.signal);
      for (const [s, l] of MOVES) moveSel.append(el("option", { value: s, text: l }));
      if (!known) moveSel.append(el("option", { value: g.signal, text: moveLabel(g.signal) }));
      moveSel.value = g.signal;
      const btnSel = el("select", { class: "select", onchange: (e) => { g.button = e.target.value; changed(); } });
      for (const b of buttons) btnSel.append(el("option", { value: b, text: btnName(b) }));
      btnSel.value = g.button;
      const modeSel = el("select", { class: "select", onchange: (e) => { g.mode = e.target.value; changed(); } },
        el("option", { value: "tap", text: "Press once" }), el("option", { value: "hold", text: "Hold while the face holds it" }));
      modeSel.value = g.mode || "tap";
      const ms = el("span", { text: `${g.min_ms ?? 80} ms` });
      box.append(el("div", { class: "card face-gesture" },
        el("div", { class: "row", style: "justify-content:space-between" }, el("b", { text: name.replace(/_/g, " ") }),
          el("button", { class: "ghost-btn small danger", text: "Remove", onclick: () => { delete faceDraft.gestures[name]; changed(); } })),
        el("div", { class: "face-gesture-grid" }, el("label", { text: "Movement" }), moveSel, el("label", { text: "Presses" }), btnSel, el("label", { text: "How" }), modeSel),
        el("div", { class: "slider-row" }, el("div", { class: "top" }, el("b", { text: "Must last at least" }), ms),
          el("input", { type: "range", min: "0", max: "600", step: "10", value: String(g.min_ms ?? 80), oninput: (e) => { g.min_ms = +e.target.value; ms.textContent = `${g.min_ms} ms`; changed(false); } }),
          el("small", { text: "Raise it if blinks or twitches press it by accident." }))));
    }
    const newName = el("input", { class: "input", placeholder: "name, e.g. pucker" });
    box.append(el("div", { class: "row", style: "gap:8px; margin-top:10px" }, newName,
      el("button", { class: "ghost-btn small", text: "Add a movement", onclick: () => {
        const n = (newName.value.trim() || `move_${Object.keys(faceDraft.gestures).length + 1}`).toLowerCase().replace(/[^a-z0-9_]+/g, "_");
        const used = new Set(Object.values(faceDraft.gestures).map((g) => g.button));
        faceDraft.gestures[n] = { signal: "jawOpen", button: buttons.find((b) => !used.has(b)) || "X", mode: "tap", min_ms: 120, prompt: "Open your mouth" };
        changed();
      } })));
    box.append(el("p", { class: "hint", text: "After changing movements, calibrate again on the Calibrate page. Trained movements (from Record & train) appear in the list once added by name: learned:<name>." }));
    const learned = el("input", { class: "input", placeholder: "trained movement name, e.g. cheek_twitch" });
    box.append(el("div", { class: "row", style: "gap:8px" }, learned, el("button", { class: "ghost-btn small", text: "Add trained movement", onclick: () => {
      const n = learned.value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_"); if (!n) return;
      faceDraft.gestures[n] = { signal: `learned:${n}`, button: "X", mode: "tap", min_ms: 120, prompt: n.replace(/_/g, " ") }; changed();
    } })));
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
    if (repaint) { const b = $("tab-face"); if (b) b.dataset.key = ""; paintTab(); }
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

  function paintAll() { paintCard(); paintTab(); paintPlay(); }

  // ------------------------------------------------------------------ events
  const es = new EventSource(`/api/events?token=${encodeURIComponent(TOKEN)}`);
  es.addEventListener("state", (e) => {
    const s = JSON.parse(e.data);
    consoleId = s.profile?.config?.output?.console || "xbox";
    if (s.face) { F = s.face; paintAll(); }
  });
  es.addEventListener("face", (e) => {
    const d = JSON.parse(e.data);
    if (d.partial) { if (F) { Object.assign(F, d); paintMeters($("faceMeters")); paintPlay(); } }
    else { F = d; paintAll(); }
  });
  es.addEventListener("face_cue", (e) => { const d = JSON.parse(e.data); const c = $("faceCue"); if (c) c.textContent = d.text; });
})();
