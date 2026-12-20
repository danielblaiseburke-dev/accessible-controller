// Accessible Controller: the app window. Talks to the local engine over /api and live events.
"use strict";

const C = window.Controllers;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));

let S = null;            // latest state from the engine
let draft = null;        // the active profile's config being edited
let draftFor = null;     // profile id the draft belongs to
let dirty = false;
let saveTimer = null;
let selected = "A";
let renderedConsole = null;
let lastPad = { down: [], held: [], repeating: null };
let train = { phase: "idle", words: null, rounds: 3, results: [], prompt: null, summary: null };
let newCombo = { word: "", buttons: [], mode: "tap" };
let mics = null;

// ---------------------------------------------------------------- api
async function api(path, body = {}) {
  const r = await fetch(`/api/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Token": window.APP_TOKEN }, body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}
async function get(path) {
  const r = await fetch(`/api/${path}`, { headers: { "X-Token": window.APP_TOKEN } });
  return r.json();
}
function toast(msg, bad = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 2600);
}
async function act(path, body, okMsg) {
  try {
    const r = await api(path, body);
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast(e.message, true);
    throw e;
  }
}

// ---------------------------------------------------------------- live events
function connect() {
  const es = new EventSource(`/api/events?token=${encodeURIComponent(window.APP_TOKEN)}`);
  es.addEventListener("state", (e) => onState(JSON.parse(e.data)));
  es.addEventListener("pad", (e) => { lastPad = JSON.parse(e.data); paintPad(); paintModes(); });
  es.addEventListener("heard", (e) => onHeard(JSON.parse(e.data)));
  es.addEventListener("action", (e) => onAction(JSON.parse(e.data)));
  es.addEventListener("level", (e) => paintMeters(JSON.parse(e.data)));
  es.addEventListener("train", (e) => onTrain(JSON.parse(e.data)));
  es.addEventListener("update", (e) => { if (S) { S.update = JSON.parse(e.data); paintUpdate(); paintBanners(); } });
  es.onerror = () => { $("#listenSub").textContent = "Reconnecting…"; };
}

function onState(state) {
  S = state;
  lastPad = { down: S.down, held: S.held, repeating: S.repeating };
  if (draftFor !== S.profile.id || !dirty) {
    draft = clone(S.profile.config);
    draftFor = S.profile.id;
  }
  document.body.classList.toggle("big", !!S.app.big_text);
  renderAll();
}

// ---------------------------------------------------------------- helpers on the config
const cons = () => (draft?.output?.console) || "xbox";
const wordsFor = (b) => Object.entries(draft.buttons || {}).filter(([, v]) => v === b).map(([w]) => w);
const isDir = (b) => /^(DPAD|LSTICK|RSTICK)_/.test(b);
function modeFor(b) {
  const m = (draft.modes || {})[b];
  if (m) return m;
  const walk = (draft.movement || {}).directions_walk ?? true;
  return walk && isDir(b) ? "hold" : "tap";
}
function specials() {
  const h = draft.hold || {}, m = draft.movement || {}, r = draft.repeat || {}, l = draft.listening || {};
  return {
    go: h.word ?? "go", stop: h.stop_words ?? ["stop"], step: m.step_word ?? "step",
    skip: r.word ?? "skip", skipButton: (r.button ?? "A").toUpperCase(), every: r.every_ms ?? 300,
    sleep: l.sleep_word ?? "sleep", wake: l.wake_word ?? "wake",
  };
}
function allWords() {
  const sp = specials();
  return new Set([
    ...Object.keys(draft.buttons || {}), ...Object.keys(draft.combos || {}),
    ...[sp.go, sp.step, sp.skip, sp.sleep, sp.wake].filter(Boolean), ...sp.stop,
  ]);
}
function cleanWord(w) { return String(w || "").trim().toLowerCase(); }
function checkNewWord(w) {
  if (!w) return "Type a word first.";
  if (!/^[a-z']+$/.test(w)) return "Use one word, letters only.";
  if (allWords().has(w)) return `"${w}" is already used.`;
  return null;
}

function scheduleSave() {
  dirty = true;
  $("#saveState").textContent = "Saving…";
  $("#saveState").className = "save-state";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 450);
}
async function saveNow() {
  clearTimeout(saveTimer);
  const err = $("#controlsError");
  try {
    await api("profile/save", { id: draftFor, name: S.profile.name, config: draft });
    dirty = false;
    err.classList.add("hidden");
    $("#saveState").textContent = "Saved";
    $("#saveState").className = "save-state ok";
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove("hidden");
    $("#saveState").textContent = "Not saved";
    $("#saveState").className = "save-state";
  }
}

// ---------------------------------------------------------------- render
function renderAll() {
  if (renderedConsole !== cons()) {
    renderedConsole = cons();
    $("#playPad").innerHTML = C.renderController(cons());
    $("#editPad").innerHTML = C.renderController(cons());
    bindEditPad();
  }
  paintTopbar();
  paintBanners();
  paintPad();
  paintModes();
  paintCheatSheet();
  if (!$("#view-controls").contains(document.activeElement) || document.activeElement === document.body) paintControls();
  paintProfiles();
  paintCalibrate();
  paintSettings();
}

function paintTopbar() {
  const c = C.CONSOLES[cons()];
  $("#profileName").textContent = S.profile.name;
  $("#profileConsoleIcon").textContent = { xbox: "XB", playstation: "PS", switch: "NS" }[cons()];
  $("#stageConsole").textContent = c.name;
  const out = draft.output?.controller || "virtual_xbox";
  const outName = { virtual_xbox: "Virtual Xbox controller", virtual_playstation: "Virtual PlayStation controller", keyboard: "Keyboard keys", print: "Presses shown only" }[out];
  const chip = $("#outputChip");
  chip.className = "chip" + (S.pad_error ? " bad" : "");
  chip.innerHTML = `<span class="dot"></span>${esc(outName)}${S.pad_error ? " · not connected" : ""}`;

  const btn = $("#listenBtn");
  btn.classList.toggle("on", S.listening && !S.asleep);
  btn.classList.toggle("asleep", S.listening && S.asleep);
  btn.setAttribute("aria-pressed", String(S.listening));
  const sp = draft ? specials() : {};
  $("#listenTitle").textContent = S.training ? "Training…" : S.listening ? (S.asleep ? "Paused" : "Listening") : "Start listening";
  $("#listenSub").textContent = S.training ? "Microphone in use" : S.listening
    ? (S.asleep ? `Say “${sp.wake}” to carry on` : "Click to stop")
    : "Microphone is off";
  $("#stageTitle").textContent = S.listening ? (S.asleep ? "Paused" : "Listening for commands") : "Ready to play";
  $("#railVersion").textContent = window.APP_VERSION;

  const menu = $("#profileMenu");
  menu.innerHTML = S.profiles.map((p) =>
    `<button data-id="${esc(p.id)}" class="${p.id === S.profile.id ? "sel" : ""}"><span class="console-dot">${{ xbox: "XB", playstation: "PS", switch: "NS" }[p.console] || "XB"}</span>${esc(p.name)}</button>`
  ).join("") + `<hr><button data-goto="profiles">Manage profiles…</button>`;
}

function paintBanners() {
  const out = [];
  if (S.listen_error) out.push(`<div class="banner bad"><div class="grow"><b>Listening stopped</b><small>${esc(S.listen_error)}</small></div><button class="ghost-btn small" data-goto="calibrate">Microphone settings</button><button class="ghost-btn small" data-action="listen">Try again</button></div>`);
  if (S.pad_error) out.push(`<div class="banner warn"><div class="grow"><b>The game can't see the virtual controller yet</b><small>${esc(S.pad_error)}</small></div><button class="ghost-btn small" data-action="driver">Install driver</button><button class="ghost-btn small" data-action="retry-pad">Try again</button></div>`);
  const u = S.update || {};
  if (u.state === "ready") out.push(`<div class="banner info"><div class="grow"><b>Update ${esc(u.latest)} is installed</b><small>Restart to start using it. Your profiles and settings stay as they are.</small></div><button class="primary-btn" data-action="restart">Restart now</button></div>`);
  if (u.state === "not_installed") out.push(`<div class="banner info"><div class="grow"><b>Install the app so it keeps itself up to date</b><small>Adds Desktop and Start menu shortcuts. No more downloading and unzipping.</small></div><button class="primary-btn" data-action="install">Install</button></div>`);
  $("#banners").innerHTML = out.join("");
  const rail = $("#railUpdate");
  if (u.state === "available" || u.state === "ready" || u.state === "downloading") {
    rail.classList.remove("hidden");
    rail.textContent = u.state === "ready" ? "Update ready · restart" : u.state === "downloading" ? `Downloading update ${Math.round((u.progress || 0) * 100)}%` : "Update available";
  } else rail.classList.add("hidden");
}

function stickOffset(prefix, down) {
  const x = (down.has(`${prefix}_RIGHT`) ? 1 : 0) - (down.has(`${prefix}_LEFT`) ? 1 : 0);
  const y = (down.has(`${prefix}_DOWN`) ? 1 : 0) - (down.has(`${prefix}_UP`) ? 1 : 0);
  return [x * 16, y * 16];
}
function paintPad() {
  const down = new Set(lastPad.down), held = new Set(lastPad.held);
  for (const root of [$("#playPad"), $("#editPad")]) {
    $$(".btn", root).forEach((g) => {
      const b = g.dataset.btn;
      g.classList.toggle("down", down.has(b));
      g.classList.toggle("held", held.has(b));
      g.classList.toggle("repeating", lastPad.repeating === b && down.has(b));
    });
    for (const [prefix, thumb] of [["LSTICK", "LEFT_THUMB"], ["RSTICK", "RIGHT_THUMB"]]) {
      const cap = $(`.stick-cap[data-btn="${thumb}"]`, root);
      if (cap) { const [dx, dy] = stickOffset(prefix, down); cap.setAttribute("transform", `translate(${dx} ${dy})`); }
    }
  }
}

function paintModes() {
  const chips = [];
  const held = lastPad.held || [];
  const arrows = { UP: "↑", DOWN: "↓", LEFT: "←", RIGHT: "→" };
  for (const b of held) {
    if (isDir(b)) chips.push(`<span class="mode-chip">Walking ${arrows[b.split("_").pop()]}</span>`);
    else chips.push(`<span class="mode-chip">Holding ${esc(C.shortLabel(cons(), b))}</span>`);
  }
  if (lastPad.repeating) chips.push(`<span class="mode-chip">Repeating ${esc(C.shortLabel(cons(), lastPad.repeating))} · say “${esc(specials().stop[0] || "stop")}”</span>`);
  if (S?.asleep) chips.push(`<span class="mode-chip warn">Paused · say “${esc(specials().wake)}”</span>`);
  $("#modeChips").innerHTML = chips.join("");
}

function paintMeters(level) {
  for (const id of ["#meter", "#meter2"]) {
    const bars = $$(`${id} i`);
    const n = Math.round(Math.min(1, level * 1.6) * bars.length);
    bars.forEach((b, i) => {
      b.classList.toggle("on", i < n);
      b.style.height = `${30 + (i < n ? 70 * ((i + 1) / bars.length) : 0)}%`;
    });
  }
}

function onHeard(h) {
  if (h.kind === "partial") {
    $("#heardPartial").textContent = h.text || "\u00a0";
    return;
  }
  const big = $("#heardBig");
  big.textContent = h.text || "—";
  big.classList.remove("flash"); void big.offsetWidth; big.classList.add("flash");
  $("#heardPartial").textContent = h.typed ? "typed" : "\u00a0";
  if (h.text) addFeed(`<b>“${esc(h.text)}”</b>${h.typed ? " typed" : ""}`, "");
}
function onAction(a) {
  const text = a.text.replace(/\b[A-Z][A-Z_]+\b/g, (b) => C.ALL_BUTTONS.includes(b) ? C.buttonName(cons(), b) : b);
  addFeed(`<b>${esc(text)}</b>`, "act");
}
function addFeed(html, cls) {
  const li = document.createElement("li");
  li.className = cls;
  li.innerHTML = `<time>${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time><span>${html}</span>`;
  const feed = $("#feed");
  feed.prepend(li);
  while (feed.children.length > 60) feed.lastChild.remove();
}

function paintCheatSheet() {
  const move = [], buttons = [], cmds = [];
  for (const [w, b] of Object.entries(draft.buttons || {})) {
    const label = C.shortLabel(cons(), b);
    (isDir(b) ? move : buttons).push(`<span class="word">${esc(w)}<small>${esc(label)}</small></span>`);
  }
  const sp = specials();
  if (sp.go) cmds.push(`<span class="word special">${esc(sp.go)} …<small>hold</small></span>`);
  if (sp.step) cmds.push(`<span class="word special">${esc(sp.step)} …<small>one press</small></span>`);
  if (sp.skip) cmds.push(`<span class="word special">${esc(sp.skip)}<small>repeat ${esc(C.shortLabel(cons(), sp.skipButton))}</small></span>`);
  for (const s of sp.stop) cmds.push(`<span class="word special">${esc(s)}<small>let go</small></span>`);
  if (sp.sleep) cmds.push(`<span class="word special">${esc(sp.sleep)} / ${esc(sp.wake)}<small>pause</small></span>`);
  for (const [w, c] of Object.entries(draft.combos || {})) cmds.push(`<span class="word special">${esc(w)}<small>${esc(c.buttons.map((b) => C.shortLabel(cons(), b)).join("+"))}</small></span>`);
  const group = (t, items) => items.length ? `<div class="say-group"><span class="eyebrow">${t}</span><div class="words">${items.join("")}</div></div>` : "";
  $("#cheatSheet").innerHTML = group("Move", move) + group("Buttons", buttons) + group("Commands", cmds);
}

// ---------------------------------------------------------------- controls
function bindEditPad() {
  $$("#editPad .btn").forEach((g) => g.addEventListener("click", () => { selected = g.dataset.btn; switchTab("button"); paintControls(); }));
}
function switchTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".tab-body").forEach((t) => t.classList.toggle("active", t.id === `tab-${name}`));
}

function paintControls() {
  const mapped = new Set(Object.values(draft.buttons || {}));
  $$("#editPad .btn").forEach((g) => {
    g.classList.toggle("mapped", mapped.has(g.dataset.btn));
    g.classList.toggle("selected", g.dataset.btn === selected);
  });
  $("#buttonStrip").innerHTML = C.ALL_BUTTONS.map((b) =>
    `<button data-pick="${b}" class="${mapped.has(b) ? "mapped" : ""} ${b === selected ? "selected" : ""}">${esc(C.buttonName(cons(), b))}</button>`).join("");
  paintButtonTab();
  paintCommandsTab();
  paintCustomTab();
  paintSetupTab();
}

const MODES = [
  ["tap", "Press", "A quick press each time"],
  ["hold", "Hold until stop", "Stays down until “stop”"],
  ["toggle", "Toggle", "Say it again to let go"],
  ["repeat", "Repeat until stop", "Keeps pressing, e.g. through text"],
];

function paintButtonTab() {
  const b = selected;
  const words = wordsFor(b);
  const mode = modeFor(b);
  const sp = specials();
  const out = draft.output?.controller;
  const key = (draft.keyboard || {})[b] || "";
  const notes = [];
  if (sp.skipButton === b && sp.skip) notes.push(`“${esc(sp.skip)}” also repeats this button until “${esc(sp.stop[0])}”.`);
  if (isDir(b) && mode === "hold") notes.push(`Saying another direction switches straight away. “${esc(sp.step)} ${esc(words[0] || "…")}” gives one press.`);
  $("#tab-button").innerHTML = `
    <div class="insp-title"><div class="insp-glyph">${esc(C.shortLabel(cons(), b))}</div><div><div class="eyebrow">Selected</div><h2>${esc(C.buttonName(cons(), b))}</h2></div></div>
    <div class="field"><label>Spoken words</label>
      <div class="chips-input" id="wordChips">
        ${words.map((w) => `<span class="wchip">${esc(w)}<button data-delword="${esc(w)}" title="Remove">×</button></span>`).join("")}
        <input id="addWord" placeholder="${words.length ? "Add another word…" : "Add a word, e.g. jump"}" aria-label="Add a spoken word">
      </div>
      <small>Short, distinct words work best. Add a second word if one is often misheard.</small>
    </div>
    <div class="field"><span class="label">When the word is said</span>
      <div class="seg">${MODES.map(([m, t, d]) => `<button data-mode="${m}" class="${m === mode ? "on" : ""}"><b>${t}</b><span>${d}</span></button>`).join("")}</div>
      ${notes.length ? `<small>${notes.join(" ")}</small>` : ""}
    </div>
    ${out === "keyboard" ? `<div class="field"><label for="keyInput">Keyboard key</label><input id="keyInput" class="text-input" value="${esc(key)}" placeholder="e.g. x, enter, up"><small>One character, or: up down left right enter backspace space tab esc shift.</small></div>` : ""}
    <div class="row gap"><button class="ghost-btn" id="tryBtn">Press it now</button><span class="muted tiny">Sends one press to the game.</span></div>`;
  const input = $("#addWord");
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "," || e.key === " ") {
      e.preventDefault();
      const w = cleanWord(input.value);
      const err = checkNewWord(w);
      if (err) { toast(err, true); return; }
      draft.buttons[w] = b;
      scheduleSave();
      paintControls();
      paintCheatSheet();
      $("#addWord").focus();
    }
  });
}

function paintCommandsTab() {
  const sp = specials();
  const walk = (draft.movement || {}).directions_walk ?? true;
  const btnOptions = C.ALL_BUTTONS.map((b) => `<option value="${b}" ${b === sp.skipButton ? "selected" : ""}>${esc(C.buttonName(cons(), b))}</option>`).join("");
  $("#tab-commands").innerHTML = `
    <div class="field"><label>Stop words</label>
      <div class="chips-input">${sp.stop.map((w) => `<span class="wchip">${esc(w)}<button data-delstop="${esc(w)}">×</button></span>`).join("")}<input id="addStop" placeholder="Add…"></div>
      <small>Lets go of everything: walking, held buttons, repeats.</small></div>
    <label class="toggle-row"><span><b>Directions keep walking</b><small>“up” walks until “stop”. Off: each direction is one press.</small></span><input type="checkbox" id="cWalk" ${walk ? "checked" : ""}><i class="switch"></i></label>
    <div class="inline field" style="margin-top:12px">
      <div><label for="cGo">Hold word</label><input class="text-input" id="cGo" value="${esc(sp.go || "")}" placeholder="off"><small>“${esc(sp.go || "go")} a” holds A.</small></div>
      <div><label for="cStep">One-press word</label><input class="text-input" id="cStep" value="${esc(sp.step || "")}" placeholder="off"><small>“${esc(sp.step || "step")} up” = one press.</small></div>
    </div>
    <div class="inline field">
      <div><label for="cSkip">Repeat word</label><input class="text-input" id="cSkip" value="${esc(sp.skip || "")}" placeholder="off"></div>
      <div><label for="cSkipBtn">Repeats</label><select class="select" id="cSkipBtn">${btnOptions}</select></div>
    </div>
    <div class="inline field">
      <div><label for="cSleep">Pause word</label><input class="text-input" id="cSleep" value="${esc(sp.sleep || "")}" placeholder="off"></div>
      <div><label for="cWake">Carry-on word</label><input class="text-input" id="cWake" value="${esc(sp.wake || "")}" placeholder="off"></div>
    </div>
    <small class="muted tiny">While paused, every word but the carry-on word is ignored, so the player can chat freely.</small>`;
  const setText = (id, section, key) => $(id).addEventListener("change", (e) => {
    draft[section] = draft[section] || {};
    draft[section][key] = cleanWord(e.target.value);
    scheduleSave(); paintCheatSheet();
  });
  setText("#cGo", "hold", "word"); setText("#cStep", "movement", "step_word"); setText("#cSkip", "repeat", "word");
  setText("#cSleep", "listening", "sleep_word"); setText("#cWake", "listening", "wake_word");
  $("#cSkipBtn").addEventListener("change", (e) => { draft.repeat = draft.repeat || {}; draft.repeat.button = e.target.value; scheduleSave(); paintCheatSheet(); });
  $("#cWalk").addEventListener("change", (e) => { draft.movement = draft.movement || {}; draft.movement.directions_walk = e.target.checked; scheduleSave(); paintButtonTab(); });
  $("#addStop").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const w = cleanWord(e.target.value), err = checkNewWord(w);
    if (err) return toast(err, true);
    draft.hold = draft.hold || {}; draft.hold.stop_words = [...sp.stop, w];
    scheduleSave(); paintCommandsTab(); paintCheatSheet();
  });
}

function paintCustomTab() {
  const combos = Object.entries(draft.combos || {});
  $("#tab-custom").innerHTML = `
    <p class="hint" style="margin:0 0 14px">Make one word press several buttons at once, e.g. “dash” = hold B while walking, or “shield” = ZL + R.</p>
    ${combos.map(([w, c]) => `<div class="combo"><div class="combo-head"><b>“${esc(w)}”</b><button class="ghost-btn small danger" data-delcombo="${esc(w)}">Remove</button></div>
      <div class="btns">${c.buttons.map((b) => `<span>${esc(C.buttonName(cons(), b))}</span>`).join("")}<span class="muted">${c.mode === "hold" ? "hold until stop" : "press"}</span></div></div>`).join("") || `<p class="muted">No custom commands yet.</p>`}
    <div class="combo" style="margin-top:16px">
      <div class="field"><label for="comboWord">New command word</label><input class="text-input" id="comboWord" value="${esc(newCombo.word)}" placeholder="e.g. dash"></div>
      <div class="field"><span class="label">Buttons</span><div class="pick-grid">${C.ALL_BUTTONS.map((b) => `<button data-combobtn="${b}" class="${newCombo.buttons.includes(b) ? "on" : ""}">${esc(C.buttonName(cons(), b))}</button>`).join("")}</div></div>
      <div class="field"><div class="seg"><button data-combomode="tap" class="${newCombo.mode === "tap" ? "on" : ""}"><b>Press</b><span>Quick press together</span></button><button data-combomode="hold" class="${newCombo.mode === "hold" ? "on" : ""}"><b>Hold until stop</b><span>Stay down together</span></button></div></div>
      <button class="primary-btn" id="addCombo">Add command</button>
    </div>`;
  $("#comboWord").addEventListener("input", (e) => { newCombo.word = e.target.value; });
}

function consoleTile(id, on) {
  return `<button class="console-tile ${on ? "on" : ""}" data-console="${id}">${C.renderController(id)}<b>${C.CONSOLES[id].name}</b></button>`;
}
function paintSetupTab() {
  const out = draft.output?.controller || "virtual_xbox";
  const outs = [
    ["virtual_xbox", "Virtual Xbox controller", "Works with most PC games and emulators"],
    ["virtual_playstation", "Virtual PlayStation controller", "For games that want a DualShock"],
    ["keyboard", "Keyboard keys", "For emulators set up with keys (mGBA)"],
    ["print", "Show presses only", "Nothing is sent to the game: for testing"],
  ];
  $("#tab-setup").innerHTML = `
    <div class="field"><label for="pName">Profile name</label><input class="text-input" id="pName" value="${esc(S.profile.name)}"></div>
    <div class="field"><span class="label">Controller picture and button names</span><div class="console-tiles">${["xbox", "playstation", "switch"].map((id) => consoleTile(id, id === cons())).join("")}</div>
      ${cons() === "switch" ? `<small>On this PC the Switch layout drives the virtual Xbox controller. Playing on a real Switch uses the Pico dongle, which arrives with the phone app.</small>` : ""}</div>
    <div class="field"><span class="label">What the game sees</span><div class="seg">${outs.map(([v, t, d]) => `<button data-output="${v}" class="${v === out ? "on" : ""}"><b>${t}</b><span>${d}</span></button>`).join("")}</div></div>`;
  $("#pName").addEventListener("change", (e) => act("profile/rename", { id: S.profile.id, name: e.target.value }, "Renamed"));
}

// ---------------------------------------------------------------- profiles
function paintProfiles() {
  $("#profileGrid").innerHTML = S.profiles.map((p) => `
    <div class="card pcard ${p.id === S.profile.id ? "active" : ""}">
      <div class="thumb">${C.renderController(p.console)}</div>
      <div class="info">
        <div><span class="name">${esc(p.name)}</span>${p.id === S.profile.id ? `<span class="tag">In use</span>` : ""}</div>
        <div class="meta">${esc(C.CONSOLES[p.console]?.name || p.console)} · ${p.words} words</div>
        <div class="actions">
          ${p.id === S.profile.id ? `<button class="ghost-btn small" data-goto="controls">Edit</button>` : `<button class="primary-btn" style="padding:6px 14px" data-use="${esc(p.id)}">Use</button>`}
          <button class="ghost-btn small" data-dup="${esc(p.id)}">Duplicate</button>
          <a class="ghost-btn small" href="/api/profile/export?id=${encodeURIComponent(p.id)}&token=${encodeURIComponent(window.APP_TOKEN)}" download>Export</a>
          <button class="ghost-btn small danger" data-del="${esc(p.id)}">Delete</button>
        </div>
      </div>
    </div>`).join("");
}

function newProfileDialog() {
  let chosen = cons();
  const body = $("#dialogBody");
  const draw = () => {
    body.innerHTML = `<h2>New profile</h2>
      <div class="field"><label for="npName">Name</label><input class="text-input" id="npName" placeholder="e.g. Zelda: Ocarina of Time" value="${esc($("#npName")?.value || "")}"></div>
      <div class="field"><span class="label">Controller</span><div class="console-tiles">${["xbox", "playstation", "switch"].map((id) => consoleTile(id, id === chosen)).join("")}</div>
      <small>Starts with sensible words for that controller. You can change everything afterwards.</small></div>
      <div class="row gap"><button class="ghost-btn" data-close>Cancel</button><button class="primary-btn" id="npCreate">Create</button></div>`;
    $$(".console-tile", body).forEach((t) => t.addEventListener("click", () => { chosen = t.dataset.console; draw(); }));
    $("#npCreate").addEventListener("click", async () => {
      const name = $("#npName").value.trim() || `${C.CONSOLES[chosen].short} profile`;
      await act("profile/create", { name, console: chosen }, `Created “${name}”`);
      closeDialog();
      show("controls");
    });
    $("#npName").focus();
  };
  $("#dialog").classList.remove("hidden");
  draw();
}
function confirmDialog(title, text, okText, onOk) {
  $("#dialogBody").innerHTML = `<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="row gap"><button class="ghost-btn" data-close>Cancel</button><button class="primary-btn" id="dlgOk">${esc(okText)}</button></div>`;
  $("#dialog").classList.remove("hidden");
  $("#dlgOk").addEventListener("click", async () => { closeDialog(); await onOk(); });
}
function closeDialog() { $("#dialog").classList.add("hidden"); }

// ---------------------------------------------------------------- calibrate
async function loadMics() {
  const r = await get("mics");
  mics = r.mics || [];
  paintMics();
}
function paintMics() {
  if (!mics) return;
  const cur = S.app.mic;
  $("#micSelect").innerHTML = `<option value="">Windows default microphone</option>` +
    mics.map((m) => `<option value="${m.index}" ${String(m.index) === String(cur) ? "selected" : ""}>${esc(m.name)}${m.default ? " (default)" : ""}</option>`).join("");
  $("#micHint").textContent = S.listening ? "Speak at a normal volume: the bars should reach about the middle." : "Start listening to see the meter move.";
}

function slider(id, label, value, min, max, step, unit, help) {
  return `<div class="slider-row"><div class="top"><b>${label}</b><span id="${id}V">${value} ${unit}</span></div>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><small>${help}</small></div>`;
}
function paintCalibrate() {
  const st = draft.settings || {};
  const timing = $("#timing");
  if (!timing.contains(document.activeElement)) {
    timing.innerHTML =
      slider("tConfirm", "Wait before acting", st.confirm_ms ?? 200, 0, 800, 50, "ms", "Longer waits out early wrong guesses (e.g. “a” heard for “up”). Voice training sets this for you.") +
      slider("tTap", "Press length", st.tap_ms ?? 120, 40, 500, 10, "ms", "How long a single press holds the button down.") +
      slider("tEvery", "Repeat speed", (draft.repeat || {}).every_ms ?? 300, 150, 1500, 50, "ms", "Time between presses for repeat commands like “skip”.");
    const bind = (id, apply) => {
      $(id).addEventListener("input", (e) => { $(`${id}V`).textContent = `${e.target.value} ms`; });
      $(id).addEventListener("change", (e) => { apply(Number(e.target.value)); scheduleSave(); });
    };
    bind("#tConfirm", (v) => { draft.settings = { ...(draft.settings || {}), confirm_ms: v }; });
    bind("#tTap", (v) => { draft.settings = { ...(draft.settings || {}), tap_ms: v }; });
    bind("#tEvery", (v) => { draft.repeat = { ...(draft.repeat || {}), every_ms: v }; });
  }
  paintMics();
  paintTraining();
}

function trainingWords() {
  const seen = new Set(), out = [];
  for (const [w, b] of Object.entries(draft.buttons || {})) if (!seen.has(b)) { seen.add(b); out.push(w); }
  const sp = specials();
  return [...out, ...[sp.go, sp.step, sp.skip].filter(Boolean), sp.stop[0]].filter(Boolean);
}
function paintTraining() {
  const box = $("#trainBody");
  const all = trainingWords();
  if (!train.words) train.words = all.slice();
  train.words = train.words.filter((w) => all.includes(w));
  if (train.phase === "idle") {
    box.innerHTML = `<p class="hint" style="margin-top:0">The player says each word a few times. The app learns how this voice is heard, sets the wait time to match, and points out words that need an easier alternative. Recordings stay on this computer.</p>
      <div class="word-picks">${all.map((w) => `<button data-tword="${esc(w)}" class="${train.words.includes(w) ? "on" : ""}">${esc(w)}</button>`).join("")}</div>
      <div class="row gap"><select class="select" id="tRounds" style="width:auto">${[3, 5, 8].map((n) => `<option value="${n}" ${n === train.rounds ? "selected" : ""}>${n} times each</option>`).join("")}</select>
      <button class="primary-btn" id="tStart" ${train.words.length ? "" : "disabled"}>Start training</button><span class="muted tiny">${train.words.length} words · about ${Math.ceil(train.words.length * train.rounds * 2.5 / 60)} min</span></div>`;
    return;
  }
  if (train.phase === "running") {
    const p = train.prompt || { word: "…", n: 0, rounds: train.rounds, index: 0, count: train.words.length };
    const done = (p.index * p.rounds + p.n - 1) / (p.count * p.rounds);
    const last = train.results[train.results.length - 1];
    const cls = last && last.word === p.word && last.n === p.n ? (last.correct ? "ok" : "miss") : "";
    box.innerHTML = `<div class="train-stage">
      <div class="train-word ${cls}">${esc(p.word)}<small>Say it now · ${p.n} of ${p.rounds}</small></div>
      <div><div class="eyebrow">Word ${p.index + 1} of ${p.count}</div><div class="progress"><i style="width:${Math.round(done * 100)}%"></i></div>
        <div class="words" style="margin:12px 0 16px">${train.results.slice(-12).map((r) => `<span class="word" style="border-color:${r.correct ? "rgba(90,212,138,.4)" : "rgba(241,122,116,.4)"}">${esc(r.word)}<small>${r.correct ? "✓" : esc(r.heard || "—")}</small></span>`).join("")}</div>
        <button class="ghost-btn" id="tStop">Stop and keep results</button></div></div>`;
    return;
  }
  const s = train.summary || {};
  if (s.error && !s.samples) {
    box.innerHTML = `<p class="hint" style="margin-top:0;color:var(--bad)">${esc(s.error)}</p><button class="ghost-btn" id="tAgain">Back</button>`;
    return;
  }
  const rows = Object.entries(s.words || {}).map(([w, r]) => {
    const pct = r.right / r.total;
    return `<tr><td><b>${esc(w)}</b></td><td class="score ${pct >= 0.8 ? "good" : pct >= 0.5 ? "mid" : "bad"}">${r.right}/${r.total}</td><td class="muted">${esc([...new Set(r.instead)].join(", ") || "—")}</td>
      <td>${pct < 0.8 ? `<button class="link-btn" data-fixword="${esc(w)}">Add another word</button>` : ""}</td></tr>`;
  }).join("");
  box.innerHTML = `<div class="train-stage" style="align-items:start">
    <div><table class="results"><tr><th>Word</th><th>Heard right</th><th>Heard instead</th><th></th></tr>${rows}</table></div>
    <div><div class="eyebrow">Recommended</div><h2 style="margin:6px 0 4px">Wait ${s.confirm_ms} ms before acting</h2>
      <p class="hint">Long enough to outlast this voice's early wrong guesses, short enough to feel instant.</p>
      <div class="row gap" style="margin-top:14px"><button class="primary-btn" id="tApply">Use ${s.confirm_ms} ms</button><button class="ghost-btn" id="tAgain">Train again</button></div>
      ${s.weak?.length ? `<p class="hint">Often misheard: <b>${esc(s.weak.join(", "))}</b>. Give each an easier extra word.</p>` : `<p class="hint">Every word was recognised well.</p>`}
      <p class="muted tiny">Recordings: ${esc(s.folder || "")}</p></div></div>`;
}
function onTrain(t) {
  if (t.step === "prompt") { train.phase = "running"; train.prompt = t; }
  else if (t.step === "result") train.results.push(t);
  else if (t.step === "done") { train.phase = "done"; train.summary = t; }
  paintTraining();
}

// ---------------------------------------------------------------- settings
async function paintSettings() {
  $("#setAutoListen").checked = !!S.app.auto_listen;
  $("#setLogin").checked = !!S.app.open_at_login;
  $("#setBig").checked = !!S.app.big_text;
  $("#setAutoUpdate").checked = !!S.app.auto_update;
  $("#driverBox").innerHTML = S.pad_error
    ? `<p style="color:var(--warn);margin:0 0 10px">Not connected: ${esc(S.pad_error)}</p><div class="row gap"><button class="primary-btn" data-action="driver">Install driver</button><button class="ghost-btn" data-action="retry-pad">Try again</button></div>`
    : `<p style="color:var(--ok);margin:0">✓ Working: games can see the controller.</p>`;
  paintUpdate();
  if (!paintSettings.about) {
    paintSettings.about = await get("about");
    paintUpdate();
  }
  const a = paintSettings.about;
  $("#aboutText").textContent = `Version ${a.version} · data in ${a.data_folder}`;
}
function paintUpdate() {
  const u = S.update || {};
  const a = paintSettings.about || {};
  const map = {
    idle: "Checks for updates each time the app opens.",
    checking: "Checking for updates…",
    current: "✓ You have the latest version.",
    available: `Version ${u.latest} is available.`,
    downloading: `Downloading ${u.latest}… ${Math.round((u.progress || 0) * 100)}%`,
    ready: `${u.latest} is installed. Restart to use it.`,
    error: u.message || "Couldn't check for updates.",
    source: "Running from source code: update with git.",
    not_installed: "This copy isn't installed yet, so it can't update itself.",
  };
  const btns = [];
  if (u.state === "available") btns.push(`<button class="primary-btn" data-action="update-install">Download and install</button>`);
  if (u.state === "ready") btns.push(`<button class="primary-btn" data-action="restart">Restart now</button>`);
  if (u.state === "not_installed") btns.push(`<button class="primary-btn" data-action="install">Install this copy</button>`);
  if (!["checking", "downloading"].includes(u.state)) btns.push(`<button class="ghost-btn" data-action="update-check">Check now</button>`);
  $("#updateBox").innerHTML = `<p style="margin:0 0 6px"><b>${esc(a.version || window.APP_VERSION)}</b></p><p class="hint" style="margin:0 0 12px">${esc(map[u.state] || "")}</p><div class="row gap">${btns.join("")}</div>`;
}

// ---------------------------------------------------------------- navigation & events
function show(view) {
  $$(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
  if (view === "calibrate") loadMics();
  $("#profileMenu").classList.add("hidden");
}

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button, a, [data-goto]");
  if (!t) {
    if (!e.target.closest(".profile-switch")) $("#profileMenu").classList.add("hidden");
    return;
  }
  const d = t.dataset;
  if (t.classList.contains("nav-item")) return show(d.view);
  if (d.goto) return show(d.goto);
  if (t.id === "profileBtn") return $("#profileMenu").classList.toggle("hidden");
  if (d.id && t.closest("#profileMenu")) { $("#profileMenu").classList.add("hidden"); return act("profile/use", { id: d.id }); }
  if (t.id === "listenBtn") return act("listen", { on: !S.listening });
  if (t.id === "releaseBtn") return act("release");
  if (d.close !== undefined) return closeDialog();
  if (d.action) {
    const map = {
      listen: () => act("listen", { on: true }),
      driver: () => act("driver/install", {}, "Driver installer opened: follow its steps, then press Try again."),
      "retry-pad": () => act("pad/retry"),
      restart: () => act("update/restart"),
      install: () => act("install", {}, "Installing…"),
      "update-check": () => act("update/check"),
      "update-install": () => act("update/install"),
    };
    return map[d.action]?.();
  }
  // controls
  if (d.pick) { selected = d.pick; switchTab("button"); return paintControls(); }
  if (t.classList.contains("tab")) return switchTab(d.tab);
  if (d.delword) { delete draft.buttons[d.delword]; scheduleSave(); paintControls(); return paintCheatSheet(); }
  if (d.mode) {
    draft.modes = draft.modes || {};
    const def = ((draft.movement || {}).directions_walk ?? true) && isDir(selected) ? "hold" : "tap";
    if (d.mode === def) delete draft.modes[selected]; else draft.modes[selected] = d.mode;
    scheduleSave(); return paintButtonTab();
  }
  if (t.id === "tryBtn") return act("try", { button: selected });
  if (d.delstop) {
    const sp = specials();
    if (sp.stop.length <= 1) return toast("Keep at least one stop word.", true);
    draft.hold = draft.hold || {}; draft.hold.stop_words = sp.stop.filter((w) => w !== d.delstop);
    scheduleSave(); paintCommandsTab(); return paintCheatSheet();
  }
  if (d.delcombo) { delete draft.combos[d.delcombo]; scheduleSave(); paintCustomTab(); return paintCheatSheet(); }
  if (d.combobtn) {
    const b = d.combobtn;
    newCombo.buttons = newCombo.buttons.includes(b) ? newCombo.buttons.filter((x) => x !== b) : [...newCombo.buttons, b];
    return paintCustomTab();
  }
  if (d.combomode) { newCombo.mode = d.combomode; return paintCustomTab(); }
  if (t.id === "addCombo") {
    const w = cleanWord(newCombo.word), err = checkNewWord(w);
    if (err) return toast(err, true);
    if (!newCombo.buttons.length) return toast("Pick at least one button.", true);
    draft.combos = draft.combos || {};
    draft.combos[w] = { buttons: newCombo.buttons, mode: newCombo.mode };
    newCombo = { word: "", buttons: [], mode: "tap" };
    scheduleSave(); paintCustomTab(); return paintCheatSheet();
  }
  if (d.console && t.closest("#tab-setup")) {
    draft.output = { ...(draft.output || {}), console: d.console };
    if (d.console === "playstation" && draft.output.controller === "virtual_xbox") draft.output.controller = "virtual_playstation";
    if (d.console !== "playstation" && draft.output.controller === "virtual_playstation") draft.output.controller = "virtual_xbox";
    await saveNow();
    return;
  }
  if (d.output) { draft.output = { ...(draft.output || {}), controller: d.output }; await saveNow(); return; }
  // profiles
  if (t.id === "newProfileBtn") return newProfileDialog();
  if (d.use) return act("profile/use", { id: d.use }, "Profile switched");
  if (d.dup) return act("profile/duplicate", { id: d.dup }, "Duplicated");
  if (d.del) {
    const p = S.profiles.find((x) => x.id === d.del);
    return confirmDialog(`Delete “${p?.name}”?`, "Its words and settings will be gone. Export it first if you might want it back.", "Delete", () => act("profile/delete", { id: d.del }, "Deleted"));
  }
  // training
  if (d.tword) { train.words = train.words.includes(d.tword) ? train.words.filter((w) => w !== d.tword) : [...train.words, d.tword]; return paintTraining(); }
  if (t.id === "tStart") {
    train = { ...train, phase: "running", results: [], prompt: null, summary: null, rounds: Number($("#tRounds").value) };
    paintTraining();
    return act("train/start", { words: train.words, rounds: train.rounds }).catch(() => { train.phase = "idle"; paintTraining(); });
  }
  if (t.id === "tStop") return act("train/stop");
  if (t.id === "tAgain") { train.phase = "idle"; return paintTraining(); }
  if (t.id === "tApply") {
    draft.settings = { ...(draft.settings || {}), confirm_ms: train.summary.confirm_ms };
    await saveNow();
    toast(`Wait set to ${train.summary.confirm_ms} ms`);
    return paintCalibrate();
  }
  if (d.fixword) {
    selected = draft.buttons[d.fixword] || selected;
    show("controls"); switchTab("button"); paintControls();
    return $("#addWord")?.focus();
  }
  if (t.id === "openFolderBtn") return act("open/folder");
});

$("#typeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#typeInput").value.trim();
  if (!v) return;
  act("type", { text: v });
  $("#typeInput").value = "";
});
$("#micSelect").addEventListener("change", (e) => act("app/set", { mic: e.target.value === "" ? null : Number(e.target.value) }, "Microphone changed"));
for (const [id, key] of [["#setAutoListen", "auto_listen"], ["#setLogin", "open_at_login"], ["#setBig", "big_text"], ["#setAutoUpdate", "auto_update"]]) {
  $(id).addEventListener("change", (e) => act("app/set", { [key]: e.target.checked }));
}
$("#importFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  await act("profile/import", { text: await f.text() }, `Imported ${f.name}`);
  e.target.value = "";
});
$("#dialog").addEventListener("click", (e) => { if (e.target.id === "dialog") closeDialog(); });
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, select, textarea")) return;
  if (e.key === "Escape") { closeDialog(); act("release"); }
});
$("#railUpdate").addEventListener("click", () => show("settings"));

connect();
