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
const emptyCombo = (group = "") => ({ word: "", steps: [], at: -1, pick: [], wait: false, stepMs: 120, group, does: "", naming: false, groupNew: null, groups: [] });
let newCombo = emptyCombo();
let mics = null;
let everyOpen = false;   // Controls: the settings for every button show instead of the overview
window.selectedButton = () => (picked ? selected : null);
// Face moves are set on each button now, and the head on the d-pad and sticks (the Face tab is gone, Daniel, 30 Dec).
window.openFaceTab = () => { show("controls"); switchTab("button"); pickButton(C.buttonsFor(cons()).includes("LSTICK_UP") ? "LSTICK_UP" : "DPAD_UP"); setTimeout(() => $("#headSlot")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60); };
let picked = false;     // Controls: a button is chosen, so its settings show instead of the overview
let ctab = "button";     // Controls: the tab that is open (button, combos, face)
let sayGroup = null;     // the one word group shown on Play
let picker = null;       // game -> platform -> controller dialog
let role = { admin: false, has_pin: false };
let insights = { id: null, running: false, result: null };
let learn = { phase: "idle", reading: null, ctx: null, windows: null, key: null, library: null, error: "", choose: false, keyFor: null };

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
function toast(msg, bad = false, action = null) {
  const t = $("#toast");
  t.textContent = msg;
  if (action) {   // e.g. ["Undo", fn]: a button in the toast, kept up a little longer
    const btn = document.createElement("button");
    btn.className = "toast-act"; btn.textContent = action[0];
    btn.addEventListener("click", () => { t.classList.add("hidden"); action[1](); });
    t.append(btn);
  }
  t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), action ? 6000 : 2600);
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
  es.addEventListener("assist", (e) => { if (S) { S.assist = JSON.parse(e.data); onAssist(S.assist); } });
  es.addEventListener("nav", (e) => { const d = JSON.parse(e.data); onNav(d.cmd, d.shape); });
  es.addEventListener("games", (e) => { if (S) { S.games = JSON.parse(e.data); if (picker) paintPickerFoot(); } });
  es.addEventListener("update", (e) => { if (S) { S.update = JSON.parse(e.data); paintUpdate(); paintBanners(); } });
  es.addEventListener("role", (e) => { role = JSON.parse(e.data); paintRole(); });
  es.addEventListener("cloud", (e) => { cloud = { ...cloud, ...JSON.parse(e.data) }; paintCloud(); });
  es.addEventListener("unlocked", (e) => {     // the game's screen said something was found
    const say = JSON.parse(e.data).combos.filter((c) => c.word).map((c) => `“${c.word}”`);
    const words = [...new Set(say)];
    if (words.length) toast(`New in your combos: ${words.slice(0, 4).join(", ")}${words.length > 4 ? ` and ${words.length - 4} more` : ""}`);
  });
  es.addEventListener("insights", (e) => {
    const d = JSON.parse(e.data);
    if (!S || d.id !== S.profile.id) return;
    insights = { ...insights, id: d.id, running: d.running, result: d.result !== undefined ? d.result : insights.result };
    paintCombos(); recsDone();
  });
  es.addEventListener("dictation", (e) => onDictation(JSON.parse(e.data)));
  es.onerror = () => {
    $("#listenSub").textContent = "Reconnecting…";
    if (es.readyState === EventSource.CLOSED) reloadWhenBack();   // refused: the app restarted since this page loaded
  };
}
// Each run of the app has its own token, so a page from an earlier run has to load again to work.
async function reloadWhenBack() {
  const up = await fetch("/api/ping").then((r) => r.ok).catch(() => false);
  // At most one reload every 15 seconds, so a page the app keeps refusing can't reload in a loop.
  const last = +sessionStorage.getItem("reloadedAt") || 0;
  if (up && Date.now() - last > 15000) { sessionStorage.setItem("reloadedAt", Date.now()); location.reload(); }
  else setTimeout(reloadWhenBack, up ? 15000 : 1000);
}

function onState(state) {
  S = state;
  lastPad = { down: S.down, held: S.held, repeating: S.repeating };
  if (insights.id !== S.profile.id) loadInsights(S.profile.id);
  if (draftFor !== S.profile.id || !dirty) {
    draft = clone(S.profile.config);
    draftFor = S.profile.id;
  }
  document.body.classList.toggle("big", !!S.app.big_text);
  renderAll();
  paintSteering();
}

// ---------------------------------------------------------------- helpers on the config
const cons = () => (draft?.output?.console) || "xbox";
const wordsFor = (b) => Object.entries(draft.buttons || {}).filter(([, v]) => v === b).map(([w]) => w);
const isDir = (b) => /^(DPAD|LSTICK|RSTICK)_/.test(b);
function modeFor(b) {
  const m = (draft.modes || {})[b];
  if (m) return m === "toggle" ? "hold" : m;      // Toggle was removed: older profiles hold instead
  const walk = (draft.movement || {}).directions_walk ?? true;
  return walk && isDir(b) ? "hold" : "tap";
}
// AI Assist looks at the game's picture, and so far knows these three.
const assistSmall = () => /minishcap/.test(String(draft?.game?.name || "").toLowerCase().replace(/[^a-z]/g, ""));
const assistKnows = () => /firered|leafgreen|minishcap/.test(String(draft?.game?.name || "").toLowerCase().replace(/[^a-z]/g, ""));
function specials() {
  const h = draft.hold || {}, m = draft.movement || {}, r = draft.repeat || {}, l = draft.listening || {}, x = draft.special || {};
  // A word for every button left at its default steps aside when an older profile already uses that word.
  const own = new Set([...Object.keys(draft.buttons || {}), ...Object.keys(draft.combos || {})]);
  const sw = (k, d) => { const w = k in x ? x[k] : d; return w && !(own.has(w) && !(k in x)) ? w : ""; };
  return {
    hold: sw("hold", "hold"), repeatP: sw("repeat", "repeat"), release: sw("release", "release"),
    count: x.count || "off",
    go: h.word ?? "go", stop: h.stop_words ?? ["stop"], step: m.step_word ?? "step",
    skip: r.word ?? "skip", skipButton: (r.button ?? "A").toUpperCase(), every: r.every_ms ?? 300,
    sleep: l.sleep_word ?? "sleep", wake: l.wake_word ?? "wake",
    assist: assistKnows() ? l.assist_word ?? "assist" : "",
  };
}
function allWords() {
  const sp = specials();
  return new Set([
    ...Object.keys(draft.buttons || {}), ...Object.keys(draft.combos || {}),
    ...[sp.go, sp.step, sp.skip, sp.sleep, sp.wake, sp.hold, sp.repeatP, sp.release, sp.assist].filter(Boolean), ...sp.stop,
    ...Object.keys(draft.end_words || {}), ...Object.keys(draft.phrases || {}), ...ownPhraseWords().map((p) => p.w),
  ]);
}
// The player's combos plus the game's own ones that are unlocked: every combo word that works now.
function liveCombos() {
  const own = draft.combos || {};
  return [...Object.entries(own), ...(S?.progress?.combos || []).filter((c) => c.on && !own[c.word])
    .map((c) => [c.word, { ...c.combo, group: c.group, does: c.name }])];
}
// Phone keyboards write a curly apostrophe, and a dot after two spaces.
function cleanWord(w) { return String(w || "").replace(/’/g, "'").replace(/^[\s.,!?]+|[\s.,!?]+$/g, "").toLowerCase(); }
// Where a word is already used, so a clash says what to change.
function wordOwner(w) {
  const sp = specials();
  if ((draft.buttons || {})[w]) return `by ${C.buttonName(cons(), draft.buttons[w])}`;
  if ((draft.combos || {})[w]) return "by a combo";
  const ew = (draft.end_words || {})[w];
  if (ew) return `as an end word for ${C.buttonName(cons(), typeof ew === "string" ? ew : ew.button)}`;
  const ph = (draft.phrases || {})[w];
  if (ph?.button) return `for ${C.buttonName(cons(), ph.button)}`;
  const own = ownPhraseWords().find((p) => p.w === w);
  if (own && !ph) return `for ${C.buttonName(cons(), own.b)}`;
  return [sp.sleep, sp.wake, sp.assist].includes(w) ? "in Settings, under Hands-free" : "for every button";
}
function checkNewWord(w) {
  if (!w) return "Type a word first.";
  if (!/^[a-z']+$/.test(w)) return "Use one word, letters only.";
  if (allWords().has(w)) return `“${w}” is already used ${wordOwner(w)}.`;
  return null;
}

function scheduleSave() {
  if (window.TOUR_ACTIVE) { dirty = true; return; }   // a demo never saves
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 450);
}
async function saveNow() {
  if (window.TOUR_ACTIVE) return;
  clearTimeout(saveTimer);
  const err = $("#controlsError");
  try {
    // The face moves are edited beside the words now: the profile always saves the newest of them, never an older copy.
    const fd = window.FaceUI?.draft?.(); if (fd && draft.face) draft.face = clone(fd);
    await api("profile/save", { id: draftFor, name: S.profile.name, config: draft });
    if (draftFor === S.profile.id) window.Phone?.saved?.(S.profile, draft);      // the phone's own games play with it
    dirty = false;
    err.classList.add("hidden");
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove("hidden");
    if (!$("#view-controls").classList.contains("active")) toast(e.message, true);      // e.g. a word changed in Settings
  }
}

// ---------------------------------------------------------------- render
function drawPadInto(box) {
  box.innerHTML = C.renderController(cons());
  const tight = { playstation: "100 34 800 636", xbox: "100 48 800 580" }[cons()];      // these two drawings leave the most empty room round the controller
  if (tight) $("svg", box).setAttribute("viewBox", tight);
}
function renderAll() {
  if (renderedConsole !== cons()) {
    renderedConsole = cons();
    drawPadInto($("#editPad"));
    $("#comboPad").innerHTML = C.renderController(cons());
    bindEditPad();
  }
  paintTopbar();
  paintBanners();
  paintPad();
  paintModes();
  paintCheatSheet();
  if (!$("#view-controls").contains(document.activeElement) || document.activeElement === document.body) paintControls();
  paintProfiles();
  paintCombos();
  paintCalibrate();
  paintSettings();
  window.Skins?.sync();
}

// The top bar says where you are: the profile being edited, else the console you are in (its turning shape), else the app's name.
// Its Back button goes one step back, up to the home screen.
const PAGE_NAMES = { play: "the library", profiles: "the profiles", controls: "Controls", calibrate: "Voice", settings: "Settings", admin: "Admin" };
function whichProfile() {
  const p = S.profiles.find((x) => x.id === S.profile.id), label = p ? profileLabel(p) : S.profile.name;
  return p?.game && /^Profile \d+$/.test(label) ? gameTitle(p.game) : label;      // the game says more than "Profile 1"
}
function paintWhere() {
  const view = $(".view.active")?.id.replace("view-", "") || "play", c = window.Skins?.choice;
  const at = view === "controls" && S ? whichProfile() : "";
  $("#where").classList.toggle("long", at.length > 20);
  if (at) {
    const g = gameGroups().find((x) => x.key === playingKey()), art = g?.cover ? `<span class="where-art" aria-hidden="true">${tilePic(g)}</span>` : "";
    const html = `${art}<span class="turn-name">${esc(at)}</span>`;
    if (paintWhere.was !== html || !$("#where .turn-name") || $("#where .turn-icon")) $("#where").innerHTML = paintWhere.was = html;
  }
  else if (c) { if ($("#where .turn-icon")?.dataset.of !== c) $("#where").innerHTML = window.Skins.icon(c, consoleName(c)); }
  else if (!$("#where .ever-logo")) $("#where").innerHTML = `${$(".brand .logo").innerHTML}<span>${esc($("#everBrand").textContent)}</span>`;
  const back = $("#backBtn");
  back.hidden = view === "play" && !c;
  back.setAttribute("aria-label", `Back to ${view === "play" || (!c && !viewHistory.length) ? "the home screen" : PAGE_NAMES[viewHistory.at(-1) || "play"]}`);
}
function paintTopbar() {
  paintWhere();
  const out = draft.output?.controller || "virtual_xbox";
  const outName = { virtual_xbox: "Virtual Xbox controller", virtual_playstation: "Virtual PlayStation controller", keyboard: "Keyboard keys", print: "Presses shown only" }[out];
  const chip = $("#outputChip");
  chip.className = "chip" + (S.pad_error ? " bad" : " hidden");   // only shown when the game can't see the controller
  chip.innerHTML = `<span class="dot"></span>${esc(outName)}${S.pad_error ? " · not connected" : ""}`;

  const btn = $("#listenBtn");
  btn.classList.toggle("on", S.listening && !S.asleep);
  btn.classList.toggle("asleep", S.listening && S.asleep);
  btn.setAttribute("aria-pressed", String(S.listening));
  const sp = draft ? specials() : {};
  $("#listenTitle").textContent = S.training ? "Training…" : S.listening ? (S.asleep ? "Paused" : "Listening") : "Start listening";
  $("#listenSub").textContent = S.training ? "Microphone in use" : S.listening
    ? (S.asleep ? `Say “${sp.wake}” to carry on` : "")
    : "Microphone is off";
  $("#railVersion").textContent = window.APP_VERSION;
  $("#appVersion").textContent = `Everplay ${window.APP_VERSION}`;

  paintMyGames();
  // Which games can be chosen changes with the games folder: redraw Find a game's marks then (only then,
  // so the voice highlight isn't knocked off a result on every update).
  const ready = Object.keys(S.library?.games || {}).sort().join("|");
  if (ready !== paintFind.ready) { paintFind.ready = ready; paintFind(); }
  paintRomAdmin();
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
  for (const root of [$("#editPad")]) {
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
    if (isDir(b)) chips.push(`<span class="mode-chip">Walking ${bicon(b)} ${arrows[b.split("_").pop()]}</span>`);
    else chips.push(`<span class="mode-chip">Holding ${bshort(b)}</span>`);
  }
  if (lastPad.repeating) chips.push(`<span class="mode-chip">Repeating ${bshort(lastPad.repeating)} · say “${esc(specials().stop[0] || "stop")}”</span>`);
  const ai = S?.assist;
  if (ai?.state === "listening") chips.push(`<span class="mode-chip">AI Assist · say what to do</span>`);
  if (ai?.state === "working") chips.push(`<span class="mode-chip">AI Assist · ${esc(ai.text)} · any word takes over</span>`);
  if (ai?.news) chips.push(`<span class="mode-chip">${esc(ai.news)}</span>`);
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
  if (h.kind === "partial") return;   // the Activity list shows what was heard
  if (h.text) window.Skins?.skip(true);   // any word ends the introduction
  if (h.text) addFeed(`<b>“${esc(h.text)}”</b>${h.typed ? " typed" : ""}`, "");
}
function onAssist(a) {
  paintModes();
  if (a.state !== "idle") addFeed(`<b>AI Assist</b> ${esc(a.text)}`, "act");
  if (a.state === "failed") toast(`AI Assist: ${a.text}`, true);
}
function onAction(a) {
  const html = esc(a.text).replace(/\b[A-Z][A-Z_]+\b/g, (b) => C.ALL_BUTTONS.includes(b) ? bfull(b) : b);
  addFeed(`<b>${html}</b>`, "act");
}
function addFeed(html, cls) {
  const li = document.createElement("li");
  li.className = cls;
  li.innerHTML = `<time>${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time><span>${html}</span>`;
  const feed = $("#feed");
  if (!feed) return;
  feed.prepend(li);
  while (feed.children.length > 60) feed.lastChild.remove();
}

const GROUP_SUGGESTIONS = ["Movement", "Combat", "Items", "Camera", "Menus", "Talking"];
// Combo groups in a game's own words, until research has named its own for it. The first match counts.
const GAME_GROUPS = [
  [/elden ring/i, ["Attacks", "Dodging", "Spells", "Ashes of War", "Torrent", "Items"]],
  [/tears of the kingdom|breath of the wild/i, ["Sword fights", "Bow", "Shield", "Powers", "Gliding", "Riding"]],
  [/ocarina of time|harkinian/i, ["Sword", "Shield", "Targeting", "Songs", "Epona", "Items"]],
  [/minish cap/i, ["Sword", "Shield", "Rolling", "Kinstones", "Shrinking", "Items"]],
  [/link to the past/i, ["Sword", "Dashing", "Magic", "Items"]],
  [/oracle of seasons/i, ["Sword", "Seasons", "Jumping", "Items"]],
  [/oracle of ages/i, ["Sword", "Time travel", "Jumping", "Items"]],
  [/link.?s awakening/i, ["Sword", "Shield", "Jumping", "Songs", "Items"]],
  [/mario odyssey/i, ["Jumps", "Cappy", "Captures", "Running", "Camera"]],
  [/yoshi.?s island/i, ["Jumps", "Flutter", "Eggs", "Ground pound"]],
  [/super mario/i, ["Jumps", "Running", "Yoshi", "Power-ups"]],
  [/mario (&|and) luigi/i, ["Battles", "Bros. Attacks", "Jumps", "Hammers"]],
  [/pok[eé]mon|fire ?red|leaf ?green/i, ["Battles", "Walking", "Bag", "Talking", "Saving"]],
  [/kirby/i, ["Copy abilities", "Inhaling", "Flying", "Sliding"]],
  [/fire emblem/i, ["Battles", "Moving units", "Trading", "Menus"]],
  [/god of war/i, ["Axe", "Blades", "Shield", "Dodging", "Atreus", "Runic attacks"]],
  [/hades/i, ["Attacks", "Dashing", "Casts", "Specials"]],
  [/horizon/i, ["Bow", "Spear", "Traps", "Stealth", "Riding", "Healing"]],
  [/red dead/i, ["Shooting", "Cover", "Dead Eye", "Horse", "Hunting"]],
  [/witcher/i, ["Sword fights", "Signs", "Dodging", "Potions", "Roach"]],
  [/stardew/i, ["Farming", "Fishing", "Mining", "Fighting", "Menus"]],
  [/astro/i, ["Jumps", "Punches", "Hovering", "Power-ups"]],
];
const WORD_SUGGESTIONS = ["jump", "run", "dash", "attack", "sword", "shield", "block", "talk", "use", "item", "map",
  "pause", "look", "camera", "aim", "fire", "throw", "grab", "crouch", "roll", "climb", "target", "bag", "confirm", "cancel", "open", "next", "press"];

// Suggested voice triggers for one button, from what it does in the game (its in-game action),
// at most 6. Words for the action come first, then the action's own words, then a few for the
// kind of button (directions for the D-pad and sticks).
const ACTION_WORDS = [
  [/jump|hop|leap/, ["jump", "hop", "leap", "spring"]],
  [/float|fly|glide|hover/, ["float", "fly", "glide"]],
  [/attack|sword|slash|swing|hit|strike|fight|punch|kick/, ["attack", "swing", "hit", "slash", "strike"]],
  [/shield|block|guard|defend|parry/, ["shield", "block", "guard", "defend"]],
  [/run|dash|sprint|speed|hurry/, ["run", "dash", "sprint", "fast"]],
  [/talk|interact|read|check|action|confirm|select|ok/, ["talk", "use", "okay", "yes", "check"]],
  [/cancel|back|close|exit/, ["back", "cancel", "no", "close"]],
  [/menu|pause|start|options/, ["menu", "pause", "start"]],
  [/map/, ["map", "where"]],
  [/item|inventory|bag|use/, ["item", "bag", "use"]],
  [/camera|look|view/, ["look", "camera", "view"]],
  [/aim|target|lock|focus|z-target/, ["target", "lock", "aim", "focus"]],
  [/roll|dodge|evade/, ["roll", "dodge"]],
  [/throw|toss/, ["throw", "toss"]],
  [/grab|pick|lift|carry/, ["grab", "lift", "carry"]],
  [/inhale|suck|swallow/, ["inhale", "suck", "swallow"]],
  [/crouch|duck|sneak/, ["crouch", "duck", "sneak"]],
  [/shoot|fire|bow|arrow|cast|magic/, ["fire", "shoot", "cast"]],
  [/switch|swap|cycle|next/, ["switch", "swap", "next"]],
];
function suggestedWords(b) {
  const action = (labelOf(b) || "").toLowerCase();
  const out = [];
  for (const [re, ws] of ACTION_WORDS) if (re.test(action)) out.push(...ws);
  out.push(...(action.match(/[a-z]{3,}/g) || []).filter((w) => !["the", "and", "again", "with", "for", "button"].includes(w)));
  if (/LSTICK|RSTICK|DPAD/.test(b)) {
    const d = (b.match(/UP|DOWN|LEFT|RIGHT/) || [""])[0].toLowerCase();
    if (d) out.push(d, ...{ up: ["north", "above", "higher"], down: ["south", "below", "lower"], left: ["west", "leftward"], right: ["east", "rightward"] }[d]);
  }
  if (!action) {   // no in-game action yet: words that fit the kind of button
    if (/START/.test(b)) out.push("menu", "pause", "start", "options");
    else if (/BACK/.test(b)) out.push("map", "select", "back");
    else if (/GUIDE/.test(b)) out.push("home");
  }
  if (!out.length) out.push(...WORD_SUGGESTIONS);
  const used = allWords();
  return [...new Set(out)].filter((w) => !used.has(w)).slice(0, 6);
}

// Button groups for the console being edited: older pads (N64, GameCube, Game Boy) have fewer buttons.
const padGroups = () => C.buttonGroups(cons());

function groupOptions(selectedValue) {
  return padGroups().map(([g, bs]) => `<optgroup label="${esc(g)}">${bs.map((b) =>
    `<option value="${b}" ${b === selectedValue ? "selected" : ""}>${esc(C.buttonName(cons(), b))}</option>`).join("")}</optgroup>`).join("");
}
function groupedPicker(attr, isOn, extraClass = "") {
  return `<div class="grouped ${extraClass}">${padGroups().map(([g, bs]) => `<div class="pick-group"><span class="eyebrow">${esc(g)}</span><div class="pick-row">${
    bs.map((b) => `<button ${attr}="${b}" class="${isOn(b)}">${bfull(b)}</button>`).join("")}</div></div>`).join("")}</div>`;
}
const labelOf = (b) => (draft.labels || {})[b] || "";
const userGroups = () => [...new Set([
  ...Object.values(draft.groups || {}), ...Object.values(draft.combos || {}).map((c) => c.group || ""),
].filter(Boolean))];
// The groups to choose from: the player's own, then the game's.
function groupChoices(nc) {
  const name = draft.game?.name || S.profile.name || "", r = insights.result;
  const found = r && !r.error && (!r.game || r.game === draft.game?.name) ? r.groups || [] : [];
  const game = found.length ? found : [...new Set((S.progress?.combos || []).map((c) => c.group).filter(Boolean))];
  const all = [...userGroups(), ...(game.length ? game : GAME_GROUPS.find(([g]) => g.test(name))?.[1] || GROUP_SUGGESTIONS), ...nc.groups, nc.group].filter(Boolean);
  const seen = new Set();
  return all.filter((g) => !seen.has(g.toLowerCase()) && seen.add(g.toLowerCase()));
}

function paintCheatSheet() {
  if (!$("#cheatSheet")) return;
  const groups = new Map();
  const add = (g, html) => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(html); };
  const userG = draft.groups || {};
  // Player's own groups first, in the order they were made; then the standard ones.
  for (const g of userGroups()) groups.set(g, []);
  for (const def of ["Move", "Buttons", "Custom", "Commands"]) if (!groups.has(def)) groups.set(def, []);
  for (const [w, b] of Object.entries(draft.buttons || {})) {
    const what = labelOf(b) || C.shortLabel(cons(), b);
    add(userG[b] || (isDir(b) ? "Move" : "Buttons"), `<span class="word">“${esc(w)}”<small>${bicon(b)}${esc(what)}</small></span>`);
  }
  for (const [w, c] of liveCombos()) {
    const what = c.mode === "sequence" ? `${(c.buttons || []).map(bicon).join("")}${(c.steps || []).length} steps` : (c.buttons || []).map(bicon).join("<i>+</i>");
    add(c.group || "Custom", `<span class="word special">${esc(w)}<small>${what}</small></span>`);
  }
  const sp = specials();
  if (sp.go) add("Commands", `<span class="word special">${esc(sp.go)} …<small>hold</small></span>`);
  if (sp.step) add("Commands", `<span class="word special">${esc(sp.step)} …<small>one press</small></span>`);
  if (sp.skip) add("Commands", `<span class="word special">${esc(sp.skip)}<small>repeat ${bicon(sp.skipButton)}${esc(C.shortLabel(cons(), sp.skipButton))}</small></span>`);
  for (const s of sp.stop) add("Commands", `<span class="word special">${esc(s)}<small>let go</small></span>`);
  if (sp.sleep) add("Commands", `<span class="word special">${esc(sp.sleep)} / ${esc(sp.wake)}<small>pause</small></span>`);
  if ((draft.listening || {}).app_word ?? "controller") add("Commands", `<span class="word special">${esc((draft.listening || {}).app_word ?? "controller")}<small>steer this app</small></span>`);
  const shown = [...groups].filter(([, items]) => items.length);
  if (!shown.some(([t]) => t === sayGroup)) sayGroup = shown[0]?.[0] || null;
  const items = shown.find(([t]) => t === sayGroup)?.[1] || [];
  $("#cheatSheet").innerHTML = `<div class="group-tabs" role="tablist" aria-label="Word groups">${shown.map(([t, its]) =>
    `<button role="tab" data-saygroup="${esc(t)}" class="${t === sayGroup ? "on" : ""}" aria-selected="${t === sayGroup}">${esc(t)}<small>${its.length}</small></button>`).join("")}</div>
    <div class="say-group"><div class="words">${items.join("")}</div></div>`;
}

// ---------------------------------------------------------------- controls
function bindEditPad() {
  $$("#editPad .btn").forEach((g) => {
    g.setAttribute("tabindex", "0");
    g.setAttribute("role", "button");
    g.setAttribute("aria-label", C.buttonName(cons(), g.dataset.btn));
    g.addEventListener("click", () => pickButton(g.dataset.btn));
    g.addEventListener("mouseenter", () => highlight(g.dataset.btn, true));
    g.addEventListener("mouseleave", () => highlight(g.dataset.btn, false));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); g.dispatchEvent(new Event("click")); } });
  });
}
// Controls works like the combo builder: choose a button on the picture or in the groups under it, and its settings
// take the groups' place. Done, or the same button on the picture again, goes back.
let overviewAt = 0;
function pickButton(b) {
  if (picked && selected === b) { closeButton(); return "off"; }
  if (!picked && !everyOpen) overviewAt = scrollY;
  picked = true; everyOpen = moreOpen = false; groupNew = null;
  selected = b; wayAt = modeFor(b);
  if (ctab !== "face") switchTab("button");
  paintControls();
  if (ctab === "button") { scrollTo({ top: 0, behavior: clipsQuiet() ? "auto" : "smooth" }); if (S?.app_mode && !window.TOUR_ACTIVE) setVF($("#tab-button [data-waytab].on")); }
  return "on";
}
function openEvery(way) {
  overviewAt = scrollY; everyOpen = true; picked = moreOpen = false; wayAt = way;
  paintControls();
  scrollTo({ top: 0, behavior: clipsQuiet() ? "auto" : "smooth" });
  if (S?.app_mode && !window.TOUR_ACTIVE) setVF($("#tab-button [data-waytab].on"));
}
function closeButton() {
  const was = everyOpen ? `[data-everyway="${wayAt}"]` : `[data-pick="${selected}"]`;
  picked = everyOpen = false;
  paintControls();
  scrollTo(0, overviewAt);
  const el = $(`#tab-button ${was}`);
  if (S?.app_mode && !window.TOUR_ACTIVE) setVF(el); else el?.focus({ preventScroll: true });
}
function switchTab(name) {
  if (ctab === "combos" && name !== "combos") stopPreview();
  if (name === "general") setTimeout(paintGeneral, 0);
  ctab = $("#view-controls").dataset.tab = name;
  $$(".tab").forEach((t) => { t.classList.toggle("active", t.dataset.tab === name); t.setAttribute("aria-selected", String(t.dataset.tab === name)); });
  $$(".tab-body").forEach((t) => t.classList.toggle("active", t.id === `tab-${name}`));
  fitClips();
}

const bicon = (b) => C.buttonIcon(cons(), b);
// Short form: the icon alone when it already shows the name (A, ZL, +), icon + arrow for directions.
const bshort = (b) => /_(UP|DOWN|LEFT|RIGHT)$/.test(b) && !/SHOULDER|TRIGGER|THUMB/.test(b)
  ? `<span class="bn" title="${esc(C.buttonName(cons(), b))}">${bicon(b)}${esc(C.shortLabel(cons(), b))}</span>`
  : `<span class="bn" title="${esc(C.buttonName(cons(), b))}" aria-label="${esc(C.buttonName(cons(), b))}">${bicon(b)}</span>`;
const bfull = (b) => `<span class="bn">${bicon(b)}${esc(C.buttonName(cons(), b))}</span>`;
const gicon = (b) => (b === "UNKNOWN" || !C.ALL_BUTTONS.includes(b) ? "?" : bicon(b));
function glyph(b) {
  return cons() === "playstation" && ({ A: "✕", B: "○", X: "□", Y: "△" })[b] || C.shortLabel(cons(), b);
}
function highlight(b, on) {
  $$(`#editPad .btn[data-btn="${b}"]`).forEach((g) => g.classList.toggle("hl", on));
  $$(`#tab-button [data-pick="${b}"]`).forEach((r) => r.classList.toggle("hl", on));
}
// The controls a game can't be played without (Daniel, 30 Dec): moving, the two main buttons and Start.
// A direction counts on the d-pad or the left stick, and a face move, the head or a combo counts as well as a word.
const MUST = [["Up", ["DPAD_UP", "LSTICK_UP"]], ["Down", ["DPAD_DOWN", "LSTICK_DOWN"]], ["Left", ["DPAD_LEFT", "LSTICK_LEFT"]], ["Right", ["DPAD_RIGHT", "LSTICK_RIGHT"]], ["A", ["A"]], ["B", ["B"]], ["Start", ["START"]]];
function mappedButtons(cfg = draft) {
  const mapped = new Set(Object.values(cfg?.buttons || {}));
  for (const g of Object.values((cfg?.face || {}).gestures || {})) if (g?.button) mapped.add(g.button);
  for (const c of Object.values(cfg?.combos || {})) for (const x of [...(c.buttons || []), ...(c.steps || []).flatMap((st) => st.buttons || [])]) mapped.add(x);
  const head = cfg?.face?.head;
  if (head?.mode === "stick" && cfg?.face?.enabled !== false) ["LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT"].forEach((b) => mapped.add(b));
  return mapped;
}
// The must-have controls that are missing, by the console's own names.
function missingControls(cfg = draft) {
  const con = cfg?.output?.console || cons(), has = C.buttonsFor(con), mapped = mappedButtons(cfg);
  return MUST.filter(([, any]) => any.some((b) => has.includes(b)) && !any.some((b) => mapped.has(b)))
    .map(([name, any]) => ({ name: ["A", "B", "Start"].includes(name) ? C.shortLabel(con, any[0]) : name, button: any.find((b) => has.includes(b)) }));
}
// Leaving Controls with a must-have control missing asks first: map it, or keep the profile as it is.
function leaveIncomplete(next) {
  const miss = missingControls();
  if (!miss.length || window.TOUR_ACTIVE || leaveIncomplete.ok === draftFor) return false;
  const names = miss.map((m) => m.name), list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  $("#dialogBody").innerHTML = `<h2>This profile isn't ready to play</h2>
    <p class="muted">${esc(list)} ${names.length > 1 ? "have" : "has"} no word, face move or combo yet. A game needs ${names.length > 1 ? "them" : "it"} to be played.</p>
    <ul class="must-list">${MUST.filter(([, any]) => any.some((b) => C.buttonsFor(cons()).includes(b))).map(([n, any]) => { const m = miss.find((x) => any.includes(x.button)); return `<li class="${m ? "no" : "ok"}"><i>${m ? "!" : "✓"}</i>${esc(m ? m.name : ["A", "B", "Start"].includes(n) ? C.shortLabel(cons(), any[0]) : n)}</li>`; }).join("")}</ul>
    <div class="row gap"><button class="ghost-btn" id="mustSave">Save incomplete profile</button><button class="primary-btn" id="mustMap">Map ${esc(miss[0].name)}</button></div>`;
  $("#dialog").classList.remove("hidden");
  $("#mustMap").onclick = () => { closeDialog(); pickButton(miss[0].button); };
  $("#mustSave").onclick = async () => { closeDialog(); leaveIncomplete.ok = draftFor; if (dirty) await saveNow(); toast("Profile saved. It's marked as incomplete."); next(); };
  if (S?.app_mode) setVF($("#mustMap"));
  return true;
}
function paintControls() {
  $("#view-controls").classList.toggle("no-voice", draft.general?.voice === false);
  $("#view-controls").classList.toggle("no-face", draft.general?.face === false);
  if (ctab === "general") paintGeneral();
  const mapped = new Set(Object.values(draft.buttons || {}));
  for (const g of Object.values((draft.face || {}).gestures || (window.FaceMoves && window.FaceMoves.gestures()) || {})) mapped.add(g.button);
  for (const c of Object.values(draft.combos || {})) for (const x of [...(c.buttons || []), ...(c.steps || []).flatMap((st) => st.buttons || [])]) mapped.add(x);
  if (!C.buttonsFor(cons()).includes(selected) && !isStick(selected)) { selected = padGroups()[0][1][0]; picked = false; }
  $("#view-controls").classList.toggle("nothing-picked", !picked && !everyOpen);
  $$("#editPad .btn").forEach((g) => {
    const b = g.dataset.btn;
    g.classList.toggle("mapped", mapped.has(b));
    g.classList.toggle("selected", picked && b === selected);
    // What the settings are about glows slowly up and down; the others stay as they are.
    g.classList.toggle("glow", picked ? b === selected : everyOpen && (wayAt !== "walk" || isDir(b)));
  });
  paintButtonTab();
  window.FaceUI?.paint();
  paintAppWords();
  paintLearnTab();
}

const WAYS = [["tap", "Press"], ["hold", "Hold"], ["repeat", "Repeat"]];

// Repeat: how fast, and how many presses (0 = until "stop"), for this one button.
function repeatOpts(b) {
  const o = (draft.repeat_buttons || {})[b] || {};
  return { every: o.every_ms ?? (draft.repeat || {}).every_ms ?? 300, times: o.times ?? 0 };
}
// Press and Hold: how long, per button. A press can also be several presses with a gap between.
function timingOf(b) {
  const t = (draft.timing || {})[b] || {};
  return { press_ms: t.press_ms || 0, times: t.times || 1, gap_ms: t.gap_ms || 200, hold_ms: t.hold_ms || 0 };
}
const usualPress = () => (draft.settings || {}).tap_ms ?? 120;
const secs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s` : `${ms} ms`);
function setTiming(k, v) {
  const t = { ...timingOf(selected), [k]: v };
  draft.timing = { ...(draft.timing || {}) };
  if (t.press_ms || t.times !== 1 || t.hold_ms || t.gap_ms !== 200) draft.timing[selected] = t; else delete draft.timing[selected];
}
function setRepeat(k, v) {
  const o = repeatOpts(selected);
  draft.repeat_buttons = { ...(draft.repeat_buttons || {}), [selected]: { every_ms: o.every, times: o.times, [k]: v } };
}
const speeds = (quick, normal, slow) => [["Quick", quick], ["Normal", normal], ["Slow", slow]].filter(([l, v], i, all) => l === "Normal" || v !== all[1][1]);
const untilStop = () => `Until “${esc(specials().stop[0])}”`;
const within = (lo, hi, v) => Math.min(hi, Math.max(lo, v));
// Each one: its name, the value now, how it reads, the ready-made choices, one step up or down, and how it's kept.
const TUNES = {
  press: { name: "Speed", get: () => timingOf(selected).press_ms || usualPress(), show: secs, ready: () => speeds(80, usualPress(), 300),
    step: (v, d) => within(40, 3000, stepMsNudge(v, d)), set: (v) => setTiming("press_ms", v === usualPress() ? 0 : v) },
  times: { name: "How many presses", get: () => timingOf(selected).times, show: String, ready: () => [], step: (v, d) => within(1, 10, v + d), set: (v) => setTiming("times", v) },
  gap: { name: "Time between presses", get: () => timingOf(selected).gap_ms, show: secs, ready: () => speeds(100, 200, 500), step: (v, d) => within(40, 3000, stepMsNudge(v, d)), set: (v) => setTiming("gap_ms", v) },
  hold: { name: "How long", get: () => timingOf(selected).hold_ms, show: (v) => (v ? secs(v) : "∞"), ready: () => [[untilStop(), 0], ["1 s", 1000], ["3 s", 3000]],
    step: (v, d) => within(0, 10000, v + d * (v < 2000 || (v === 2000 && d < 0) ? 250 : 500)), set: (v) => setTiming("hold_ms", v) },
  every: { name: "Speed", get: () => repeatOpts(selected).every, show: secs, ready: () => speeds(150, (draft.repeat || {}).every_ms ?? 300, 600), step: (v, d) => within(100, 2000, v + d * 50), set: (v) => setRepeat("every_ms", v) },
  rtimes: { name: "How many presses", get: () => repeatOpts(selected).times, show: (v) => v || "∞", ready: () => [[untilStop(), 0]], step: (v, d) => within(0, 20, v + d), set: (v) => setRepeat("times", v) },
  allpress: { name: "Speed", get: usualPress, show: secs, ready: () => speeds(80, 120, 300), step: (v, d) => within(40, 500, v + d * 10), set: (v) => { draft.settings = { ...(draft.settings || {}), tap_ms: v }; } },
  allevery: { name: "Speed", get: () => specials().every, show: secs, ready: () => speeds(150, 300, 600), step: (v, d) => within(100, 2000, v + d * 50), set: (v) => { draft.repeat = { ...(draft.repeat || {}), every_ms: v }; } },
};
function tuneHtml(k) {
  const t = TUNES[k], v = t.get(), ready = t.ready();
  return `<div class="sq-opt" role="group" aria-label="${t.name}"><span class="sub">${t.name}</span><div class="sq-speed">${ready.length ? `<div class="suggest">${ready.map(([l, x]) =>
    `<button class="sugg ${x === v ? "on" : ""}" data-tune="${k}" data-to="${x}" aria-pressed="${x === v}">${l}</button>`).join("")}</div>` : ""}
    <span class="ms-edit"><button data-tune="${k}" data-by="-1" aria-label="${t.name}: less">−</button><b>${t.show(v)}</b><button data-tune="${k}" data-by="1" aria-label="${t.name}: more">＋</button></span></div></div>`;
}
function tune(k, d) {
  const t = TUNES[k];
  t.set(d.to !== undefined ? Number(d.to) : t.step(t.get(), Number(d.by)));
  scheduleSave(); repaintButton(`[data-tune="${k}"]${d.to !== undefined ? `[data-to="${d.to}"]` : `[data-by="${d.by}"]`}`);
}
// Redraws the settings and keeps the place: focus, or voice steering, stays on the same control.
function repaintButton(sel) {
  paintButtonTab();
  const el = $(`#tab-button ${sel}`);
  if (S?.app_mode && !window.TOUR_ACTIVE) setVF(el || $("#tab-button [data-waytab].on")); else el?.focus({ preventScroll: true });
}

// The Buttons tab. Nothing chosen: every button of the controller, in its groups, with its word. A button chosen: what
// its words do (Press, Hold, Repeat), how fast, and the words. "Every button" is the same page for the words that work
// with any button; a button follows those for whatever it doesn't set itself.
let wayAt = "tap", moreOpen = false, groupNew = null;
const EVERY_WAYS = [...WAYS, ["count", "Number"], ["walk", "Directions"], ["release", "Let go"], ["stop", "Stop"]];
const quoted = (ws) => ws.map((w) => `“${esc(w)}”`).join(", ").replace(/, (?=[^,]*$)/, " or ");
const plainName = (b) => C.buttonName(cons(), b).replace(/ button$/, "");
const firstWord = (b) => wordsFor(b)[0] || C.shortLabel(cons(), b).toLowerCase();
const wordField = (id, label, value) => `<label class="wr-field">${label}<input class="text-input" id="${id}" value="${esc(value || "")}" placeholder="off"></label>`;
const anyButton = () => { const bs = C.buttonsFor(cons()); return bs.includes("A") ? "A" : bs[0]; };

// Words said with a button's word: "hold a", "a hold", or either way round. Any number of them, for every button
// or for one. The four words a profile starts with live in their own places; [phrases] says where each one goes.
const STARTERS = { hold: [["special", "hold"], ["hold", "word"]], repeat: [["special", "repeat"]], release: [["special", "release"]] };
function phrasesFor(way, b = null) {
  const sp = specials(), all = draft.phrases || {}, first = b ? [] : { hold: [sp.hold, sp.go], repeat: [sp.repeatP], release: [sp.release] }[way].filter(Boolean);
  const more = Object.keys(all).filter((w) => all[w].way === way && (all[w].button || null) === b && !first.includes(w));
  return [...first, ...more].map((w) => ({ w, order: all[w]?.order || "both" }));
}
const said = (p, w) => ({ before: [`${p.w} ${w}`], after: [`${w} ${p.w}`], both: [`${p.w} ${w}`, `${w} ${p.w}`] })[p.order];
const saidAll = (ps, w) => [...ps.map((p) => said(p, w)[0]), ...ps.slice(0, 1).flatMap((p) => said(p, w).slice(1))];
const orderChips = (attr, now, before, after, off = "") => `<div class="suggest order">${[...(off ? [["off", off]] : []), ["before", `“${esc(before)}”`], ["after", `“${esc(after)}”`], ["both", "Either way"]].map(([v, l]) =>
  `<button class="sugg ${now === v ? "on" : ""}" aria-pressed="${now === v}" ${attr}="${v}">${l}</button>`).join("")}</div>`;
// A button follows the words for every button until one is changed there; then it has its own list ([button_words]).
const ownPhraseWords = () => Object.entries(draft.button_words || {}).flatMap(([b, own]) => Object.entries(own).flatMap(([way, ws]) => Object.keys(ws).map((w) => ({ b, way, w }))));
function phrasesWith(way, b) {
  const own = draft.button_words?.[b]?.[way];
  return own ? Object.entries(own).map(([w, order]) => ({ w, order })) : [...phrasesFor(way, b), ...phrasesFor(way)];
}
function setOwnPhrases(way, b, list) {
  draft.button_words = { ...(draft.button_words || {}), [b]: { ...(draft.button_words?.[b] || {}), [way]: Object.fromEntries(list.map((p) => [p.w, p.order])) } };
  draft.phrases = Object.fromEntries(Object.entries(draft.phrases || {}).filter(([, p]) => !(p.button === b && p.way === way)));
}
function dropOwnPhrases(way, b) {
  if (!draft.button_words?.[b]?.[way]) return;
  const { [way]: _, ...rest } = draft.button_words[b], { [b]: __, ...others } = draft.button_words;
  draft.button_words = Object.keys(rest).length ? { ...others, [b]: rest } : others;
}
// Buttons can share a word, as long as it does the same everywhere.
function checkPhrase(way, w, b) {
  if ((b ? phrasesWith(way, b) : phrasesFor(way)).some((p) => p.w === w)) return `“${w}” is already in this list.`;
  const as = ["hold", "repeat", "release"].find((x) => phrasesFor(x).some((p) => p.w === w)) || (draft.phrases || {})[w]?.way || ownPhraseWords().find((p) => p.w === w)?.way;
  if (as && as !== way) return `“${w}” already ${{ hold: "holds", repeat: "repeats", release: "lets go of" }[as]} a button.`;
  if (as === way && (b || !(draft.phrases || {})[w])) return null;
  return checkNewWord(w);
}
function phrasesHtml(way, b = null) {
  const w = firstWord(b || anyButton());
  return `<div class="phrases"><span class="label small">${b ? `Words to say with “${esc(w)}”` : "Words to say with a button"}</span>
    ${(b ? phrasesWith(way, b) : phrasesFor(way)).map((p) => `<div class="phrase"><input class="text-input way-word" value="${esc(p.w)}" data-renphrase="${esc(p.w)}" data-phway="${way}" ${WORD_KEYS} aria-label="Change the word ${esc(p.w)}">${orderChips(`data-phword="${esc(p.w)}" data-phway="${way}" data-order`, p.order, `${p.w} ${w}`, `${w} ${p.w}`)}
      <button class="x" data-delphrase="${esc(p.w)}" data-phway="${way}" aria-label="Remove ${esc(p.w)}">×</button></div>`).join("")}
    <div class="chips-input">${wordBox(`data-addphrase="${way}"`, "Add another word…", `Add a word to say with ${b ? esc(w) : "a button"}`)}</div></div>`;
}
function addPhrase(way, raw, b) {
  const w = cleanWord(raw), err = checkPhrase(way, w, b);
  if (err) return toast(err, true);
  if (b) setOwnPhrases(way, b, [...phrasesWith(way, b), { w, order: "both" }]);
  else draft.phrases = { ...(draft.phrases || {}), [w]: { way, order: "both" } };
  wordAdded(`[data-addphrase="${way}"]`);
}
// Another word in the same place, going where the old one went.
function renamePhrase(way, old, raw, b) {
  const w = cleanWord(raw);
  if (w === old) return;
  const err = w ? checkPhrase(way, w, b) : "Type a word, or use × to remove it.";
  if (err) { toast(err, true); return paintButtonTab(); }
  if (b) setOwnPhrases(way, b, phrasesWith(way, b).map((p) => (p.w === old ? { ...p, w } : p)));
  else {
    for (const [sec, key] of STARTERS[way]) if (((draft[sec] || {})[key] ?? (sec === "hold" ? "go" : way)) === old) draft[sec] = { ...(draft[sec] || {}), [key]: w };
    draft.phrases = Object.fromEntries(Object.entries({ [old]: { way, order: "both" }, ...(draft.phrases || {}) }).map(([k, p]) => [k === old ? w : k, p]));
  }
  wordAdded();
}
function setPhrase(way, w, order) {
  if (picked) {
    const list = phrasesWith(way, selected);
    setOwnPhrases(way, selected, order ? list.map((p) => (p.w === w ? { w, order } : p)) : list.filter((p) => p.w !== w));
  } else setSharedPhrase(way, w, order);
  scheduleSave(); paintButtonTab(); paintCheatSheet();
  const next = order ? $(`#tab-button [data-phword="${CSS.escape(w)}"][data-order="${order}"]`) : $(`#tab-button [data-addphrase="${way}"]`);
  if (S?.app_mode) setVF(next); else if (order) next?.focus({ preventScroll: true });
}
function setSharedPhrase(way, w, order) {
  const at = Object.keys(draft.phrases || {}).includes(w) ? draft.phrases[w] : { way };
  if (order) draft.phrases = { ...(draft.phrases || {}), [w]: { ...at, way, order } };
  else {
    draft.phrases = { ...(draft.phrases || {}) }; delete draft.phrases[w];
    for (const [sec, key] of STARTERS[way]) if (((draft[sec] || {})[key] ?? (sec === "hold" ? "go" : way)) === w) draft[sec] = { ...(draft[sec] || {}), [key]: "" };
  }
}
// A box to add a word. Phone keyboards don't say which key was pressed, and may show "Next" instead of Enter, so a word
// counts after a space or comma, with Enter, with the button beside it, and also when you simply go on to something else.
const WORD_KEYS = `autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="done"`;
const wordBox = (attr, placeholder, label) => `<span class="word-box"><input class="way-word" ${attr} placeholder="${placeholder}" aria-label="${label}" ${WORD_KEYS}><button class="word-add" data-wordadd aria-label="Add this word">Add</button></span>`;
let stayInBox = true;
// What the speech engine knows about a word: whether it can hear it at all, and whether people say it all the time.
const wordFacts = new Map();
async function checkWord(w) {
  if (!wordFacts.has(w)) { const r = await api("words/check", { word: w }).catch(() => null); if (!r) return {}; wordFacts.set(w, r); }
  return wordFacts.get(w);
}
// Goes on with a word that works. One the app can't hear is refused; an everyday one ("the") is only used if the player insists.
function withWord(w, go) {
  if (!/^[a-z']+$/.test(w) || allWords().has(w)) return go();      // checkNewWord says what is wrong
  const judge = (r) => {
    if (r.heard === false) return toast(`The app doesn’t know the word “${w}”, so it would never hear it. Try another.`, true);
    if (r.everyday) return toast(`“${w}” comes up in ordinary talk, so it would go off by mistake.`, true, ["Use it anyway", go]);
    go();
  };
  if (wordFacts.has(w)) return judge(wordFacts.get(w));      // at once: the cursor stays in the box
  checkWord(w).then(judge);
}
// Several words typed: a command is one word, so the player picks it.
async function pickOne(input, words, use) {
  const all = input.closest(".chips-input"), key = words.join(" ");
  if (all.parentNode.querySelector(".word-pick")?.dataset.of === key) return;
  const facts = await Promise.all(words.map(checkWord));
  if (!input.isConnected) return;
  all.parentNode.querySelector(".word-pick")?.remove();
  const good = words.filter((w, i) => facts[i].heard !== false && !facts[i].everyday);
  const box = document.createElement("div");
  box.className = "word-pick"; box.dataset.of = key; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Pick one word");
  box.innerHTML = `<span class="label small">${good.length ? "One word is enough. Which one?" : "None of these would work well. Try one clear word."}</span><div class="suggest">${good.map((w) => `<button class="sugg" data-pickword="${esc(w)}">${esc(w)}</button>`).join("")}</div>`;
  all.after(box);
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-pickword]"); if (b) { e.stopPropagation(); use(b.dataset.pickword); } });
  if (S?.app_mode && good.length) setVF($("[data-pickword]", box));
}
function bindWordBox(input, add) {
  if (!input) return;
  let left = 0, ask = 0, done = false;
  const use = (w, stay) => withWord(w, () => {
    stayInBox = stay; add(w); stayInBox = true;
    done = !input.isConnected;      // taken: the page shows a new, empty box
  });
  const take = (stay) => {
    clearTimeout(left);
    if (done || !input.isConnected) return;
    const words = [...new Set(input.value.split(/[\s,]+/).map(cleanWord).filter(Boolean))];
    if (!words.length) { input.value = ""; return; }
    if (words.length === 1) return use(words[0], stay);
    pickOne(input, words, (w) => use(w, true));
  };
  input.addEventListener("input", () => {
    input.closest(".chips-input").parentNode.querySelector(".word-pick")?.remove();
    clearTimeout(ask); const w = cleanWord(input.value); if (w && !/\s/.test(w)) ask = setTimeout(() => checkWord(w), 180);      // looked up while typing, so Enter answers at once
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); take(true); } });
  input.addEventListener("change", () => { clearTimeout(left); left = setTimeout(() => take(false), 250); });      // after the tap that left the box
  input.nextElementSibling.addEventListener("click", (e) => { e.stopPropagation(); if (input.value.trim()) take(true); else if (S?.app_mode) startDictation(input); else input.focus({ preventScroll: true }); });
}
// A word went in: saved, shown, and ready for the next one unless the player already went on.
function wordAdded(sel = "") {
  if ($("#toast").classList.contains("bad")) $("#toast").classList.add("hidden");      // what was wrong with the last one
  scheduleSave(); paintControls(); paintCheatSheet();
  if (sel && stayInBox && !S?.app_mode) $(`#tab-button ${sel}`)?.focus({ preventScroll: true });
}
function bindPhrases() {
  const b = picked ? selected : null;
  $$("#tab-button [data-addphrase]").forEach((el) => bindWordBox(el, (w) => addPhrase(el.dataset.addphrase, w, b)));
  $$("#tab-button [data-renphrase]").forEach((el) => {
    const { renphrase, phway } = el.dataset;
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); el.blur(); } });
    el.addEventListener("change", () => setTimeout(() => { const w = cleanWord(el.value); if (w && w !== renphrase) withWord(w, () => renamePhrase(phway, renphrase, w, b)); else renamePhrase(phway, renphrase, el.value, b); }, 250));
  });
}
// "How to use it": what to say, what happens, how to end it, with this profile's own words.
const howHtml = (steps) => `<b>How to use it</b><ol>${steps.filter(Boolean).map((s) => `<li>${s}</li>`).join("")}</ol>`;
const afterNote = (ps, n, then) => ps.some((p) => p.order !== "before") ? `If ${n}'s word comes first, ${n} is pressed once right away, ${then}.` : "";
const breath = "Say both words in one go, without a pause.";
const countSaid = (v, w) => ({ off: "", after: `“${esc(w)} four”`, before: `“four ${esc(w)}”`, both: `“four ${esc(w)}” or “${esc(w)} four”` })[v];
function everyRows() {
  const sp = specials(), walk = (draft.movement || {}).directions_walk ?? true;
  const b = anyButton(), n = esc(plainName(b)), w = firstWord(b), ps = Object.fromEntries(["hold", "repeat", "release"].map((x) => [x, phrasesFor(x)]));
  const say = (x) => quoted(saidAll(ps[x], w)), stop = `“${esc(sp.stop[0])}”`, ends = [ps.release[0] && `“${esc(said(ps.release[0], w)[0])}”`, stop].filter(Boolean).join(" or ");
  const none = ["Add a word below first."];
  return [
    { key: "tap", head: `“${esc(w)}”`, text: `Presses ${n} once, for ${usualPress()} ms.`,
      how: [`Say “${esc(w)}”.`, `${n} is pressed once and let go by itself.`],
      body: () => tuneHtml("allpress") },
    { key: "hold", head: say("hold") || "Hold", text: ps.hold.length ? `Holds ${n} until ${ends}.` : "Off: no word yet.",
      how: ps.hold.length ? [`Say ${say("hold")}. ${breath}`, `${n} stays down, and you can say other buttons meanwhile. ${afterNote(ps.hold, n, "then stays down")}`, `Say ${ends} to let go.`] : none,
      body: () => phrasesHtml("hold") },
    { key: "repeat", head: say("repeat") || "Repeat", text: ps.repeat.length ? `Presses ${n} every ${sp.every} ms until ${ends}.` : "Off: no word yet.",
      how: ps.repeat.length ? [`Say ${say("repeat")}. ${breath}`, `${n} is pressed again and again, every ${sp.every} ms.`, `Say ${ends} to end it.`] : none,
      body: () => tuneHtml("allevery") + phrasesHtml("repeat") },
    { key: "count", head: countSaid(sp.count, w) || "A number of presses", text: sp.count === "off" ? "Off. Turn it on to say a number with a button's word." : `Presses ${n} four times. Works from two to twenty.`,
      how: sp.count === "off" ? ["Choose where you want to say the number."] : [`Say ${countSaid(sp.count, w)}. ${breath}`, `${n} is pressed four times, then it ends by itself. Any number from two to twenty works.`, `Say ${stop} to end it early.`],
      body: () => `<div><span class="label small">Where the number goes</span>${orderChips("data-scount", sp.count, `four ${w}`, `${w} four`, "Off")}</div>` },
    { key: "walk", head: "Directions", text: (walk ? `“up” keeps going until ${stop}.` : "“up” is one press.") + (walk && sp.step ? ` “${esc(sp.step)} up” is one press.` : ""),
      how: walk ? ["Say “up”. It keeps going.", "Say another direction to turn.", `Say ${stop} to stand still.`, sp.step && `Say “${esc(sp.step)} up” to go one step only.`] : ["Say “up” for one press.", ps.hold[0] && `Say “${esc(said(ps.hold[0], "up")[0])}” to keep going.`],
      body: () => `<label class="toggle-row"><span><b>Keep going</b><small>Off: each direction is one press.</small></span><input type="checkbox" id="cWalk" ${walk ? "checked" : ""}><i class="switch"></i></label>` + wordField("cStep", "Word for one press", sp.step) },
    { key: "release", head: say("release") || "Let go of one button", text: ps.release.length ? `Lets go of ${n} only.` : "Off: no word yet.",
      how: ps.release.length ? [`While ${n} is held or repeating, say ${say("release")}.`, `Only ${n} ends. Everything else you hold stays down.${ps.release.some((p) => p.order !== "before") ? ` If ${n}'s word comes first, ${n} is pressed once more.` : ""}`] : none,
      body: () => phrasesHtml("release") },
    { key: "stop", head: quoted(sp.stop), text: "Lets go of everything.",
      how: [`Say ${quoted(sp.stop)} at any time.`, "Every button is let go, and repeats and combos end."],
      body: () => `<div class="chips-input">${sp.stop.map((x) => `<span class="wchip">“${esc(x)}”<button data-delstop="${esc(x)}" aria-label="Remove ${esc(x)}">×</button></span>`).join("")}${wordBox(`id="addStop"`, "Add a word…", "Add a stop word")}</div>` },
  ];
}
function buttonRows(b) {
  const sp = specials(), n = esc(plainName(b)), w = firstWord(b), main = modeFor(b), t = timingOf(b), r = repeatOpts(b);
  const skipHere = sp.skip && sp.skipButton === b, own = draft.button_words?.[b] || {}, rel = phrasesFor("release")[0];
  const until = (m) => quoted([...endWordsFor(b, m), rel && said(rel, w)[0], sp.stop[0]].filter(Boolean));
  const rep = (draft.repeat_buttons || {})[b], cnt = countSaid((draft.counts || {})[b] || sp.count, w);
  const text = {
    tap: `Presses ${n} ${t.times > 1 ? `${t.times} times, ${secs(t.press_ms || usualPress())} each` : `once, for ${secs(t.press_ms || usualPress())}`}.`,
    hold: t.hold_ms ? `Holds ${n} for ${secs(t.hold_ms)}.` : `Holds ${n} until ${until("hold")}.`,
    repeat: `Presses ${n} ${r.times ? `${r.times === 1 ? "once" : `${r.times} times`}, every ${r.every} ms` : `every ${r.every} ms until ${until("repeat")}`}.`,
  };
  const set = { tap: t.press_ms || t.times > 1, hold: t.hold_ms || endWordsFor(b, "hold").length, repeat: rep || (draft.counts || {})[b] || endWordsFor(b, "repeat").length || skipHere };
  return WAYS.map(([m, title]) => {
    const words = wordsFor(b).filter((x) => wordMode(x, b) === m), extra = m === "repeat" && skipHere ? [sp.skip] : [];
    const mine = m === "tap" ? [] : phrasesFor(m, b), withIt = m === "tap" ? [] : phrasesWith(m, b);
    const step = m === "tap" && isDir(b) && main !== "tap" && sp.step ? [`${sp.step} ${w}`] : [];
    const says = [...words, ...extra, ...step, ...saidAll(withIt, w)];
    const chips = [...words.map((x) => `<span class="wchip">“${esc(x)}”<button data-delword="${esc(x)}" aria-label="Remove ${esc(x)}">×</button></span>`),
      ...extra.map((x) => `<span class="wchip">“${esc(x)}”<button data-delskip aria-label="Stop “${esc(x)}” repeating this button">×</button></span>`)];
    const pair = withIt.length ? ` ${breath}` : "";
    const how = !says.length ? ["Add a word below first."] : m === "tap" ? [`Say ${quoted(says)}.`, `${text.tap} It lets go by itself.`]
      : m === "hold" ? [`Say ${quoted(says)}.${pair}`, `${t.hold_ms ? text.hold : `${n} stays down, and you can say other buttons meanwhile.`} ${main === "hold" ? "" : afterNote(withIt, n, "then stays down")}`, `Say ${until("hold")} to let go${t.hold_ms ? " sooner" : ""}.`]
      : [`Say ${quoted(says)}.${pair}`, r.times ? text.repeat : `${n} is pressed again and again, every ${r.every} ms.`, `Say ${until("repeat")} to end it${r.times ? " sooner" : ""}.`, cnt && `For an exact number of presses, say ${cnt}.`];
    return { key: m, head: says.length ? quoted(says) : title, text: says.length ? text[m] : "No word for this yet.", own: !!((m !== main && words.length) || set[m] || mine.length || own[m]), how, withIt,
      tunes: m === "tap" ? ["press", "times", ...(t.times > 1 ? ["gap"] : [])] : m === "hold" ? ["hold"] : ["every", "rtimes"], chips,
      more: () => `${m === "tap" ? "" : endWordsHtml(b, m, w)}${m === "repeat" ? countHtml(b, w) : ""}` };
  });
}
const wayRow = () => { const rows = picked ? buttonRows(selected) : everyRows(); return rows.find((r) => r.key === wayAt) || rows[0]; };
const waysHtml = (ways) => `<div class="ways" role="group" aria-label="What it does">${ways.map(([k, l]) => `<button class="sugg ${k === wayAt ? "on" : ""}" data-waytab="${k}" aria-pressed="${k === wayAt}">${l}</button>`).join("")}</div>`;
const sayHtml = (r) => `<div class="way-say"><b>${r.head}</b><span>${r.text}</span></div>`;
const moreHtml = (label, inner, first = "") => `<div class="way-more"><div class="row gap">${first}<button class="ghost-btn" id="wayMore" aria-expanded="${moreOpen}">${moreOpen ? "Close" : label}</button></div>${moreOpen ? `<div class="more-body">${inner()}</div>` : ""}</div>`;
function openWay(m) { wayAt = m; moreOpen = false; paintControls(); repaintButton(`[data-waytab="${m}"]`); }
// A button's own settings for one way go, so it follows every button again (Undo puts them back).
function resetWay(b, m) {
  const keys = ["buttons", "word_modes", "timing", "repeat_buttons", "repeat", "counts", "end_words", "phrases", "button_words"], before = JSON.stringify(Object.fromEntries(keys.map((k) => [k, draft[k] ?? null])));
  const drop = (k, x) => { if (draft[k]?.[x] !== undefined) { draft[k] = { ...draft[k] }; delete draft[k][x]; } }, sp = specials();
  if (m !== modeFor(b)) for (const w of wordsFor(b).filter((x) => wordMode(x, b) === m)) { drop("buttons", w); drop("word_modes", w); }
  for (const w of endWordsFor(b, m)) drop("end_words", w);
  if (m !== "tap") { for (const p of phrasesFor(m, b)) drop("phrases", p.w); dropOwnPhrases(m, b); }
  if (m === "repeat") { drop("repeat_buttons", b); drop("counts", b); if (sp.skip && sp.skipButton === b) draft.repeat = { ...(draft.repeat || {}), word: "" }; }
  if ((m === "tap" || m === "hold") && draft.timing?.[b]) {
    const t = { ...timingOf(b), ...(m === "tap" ? { press_ms: 0, times: 1, gap_ms: 200 } : { hold_ms: 0 }) };
    if (t.press_ms || t.times > 1 || t.hold_ms) draft.timing = { ...draft.timing, [b]: t }; else drop("timing", b);
  }
  const paint = () => { scheduleSave(); paintControls(); paintCheatSheet(); };
  paint();
  if (S?.app_mode) setVF($(`#tab-button [data-waytab="${m}"]`));
  toast(`${plainName(b)} follows every button again`, false, ["Undo", () => { for (const [k, v] of Object.entries(JSON.parse(before))) if (v === null) delete draft[k]; else draft[k] = v; paint(); }]);
}
// A text box that holds one word of the profile, e.g. the "hold" in "hold a".
function bindWord(id, section, key) {
  $(id)?.addEventListener("change", (e) => {
    const w = cleanWord(e.target.value), cur = (draft[section] || {})[key];
    const err = w && w !== cur && w !== e.target.defaultValue ? checkNewWord(w) : null;
    if (err) { e.target.value = e.target.defaultValue; return toast(err, true); }
    const keep = () => {
      draft[section] = { ...(draft[section] || {}), [key]: w }; e.target.defaultValue = w; e.target.value = w;
      scheduleSave(); paintCheatSheet(); if ($("#tab-button").contains(e.target)) paintButtonTab();
    };
    if (!w || w === cur || w === e.target.defaultValue) return keep();
    withWord(w, keep);
  });
}
// Every button of this controller, by group, each with the word that presses it.
let allButtons = false;
function paintOverview() {
  // Only the buttons that have a word; one button shows the rest (Daniel: not "every single action possible just off the bat").
  const some = padGroups().map(([g, bs]) => [g, bs.filter((b) => wordsFor(b).length || window.FaceUI?.ready?.() && (window.FaceUI.movesFor(b).length || window.FaceUI.headOn?.(b.startsWith("DPAD") ? "DPAD" : b.slice(0, 6))))]).filter(([, bs]) => bs.length), all = padGroups();
  const rest = all.flatMap(([, bs]) => bs).length - some.flatMap(([, bs]) => bs).length, groups = allButtons || !some.length ? all : some;
  const key = (b) => {
    const ws = wordsFor(b);
    const fm = window.FaceUI?.ready?.() ? window.FaceUI.movesFor(b) : [];
    return `<button data-pick="${b}" aria-label="${esc(plainName(b))}: ${ws.length ? ws.map((w) => `“${esc(w)}”`).join(", ") : "no word yet"}${fm.length ? `, face: ${esc(fm.map((m) => m.label).join(", "))}` : ""}">${bshort(b)}${ws.length ? `<small>🎤 ${esc(ws[0])}</small>` : ""}${fm.length ? `<small class="by-face-mark">🙂 face</small>` : ""}</button>`;
  };
  const stickKey = (s) => { const dirs = STICKS[s], n = dirs.filter((b) => wordsFor(b).length).length, head = window.FaceUI?.ready?.() && window.FaceUI.headOn?.(s);
    return `<button data-pick="${s}" class="stick-tile" aria-label="${esc(stickName(s))}">${bshort(dirs[0])}${n ? `<small>🎤 ${n} of 4</small>` : ""}${head ? `<small class="by-face-mark">🙂 head</small>` : ""}</button>`; };
  const tiles = (bs) => { const out = [], done = new Set(); for (const b of bs) { const s = Object.keys(STICKS).find((k) => isStick(k) && STICKS[k].includes(b)); if (s) { if (!done.has(s)) { done.add(s); out.push(stickKey(s)); } } else out.push(key(b)); } return out; };
  $("#tab-button").innerHTML = `<div class="sq-groups">${groups.map(([g, bs]) => `<div class="sq-group" style="--n:${tiles(bs).length}" role="group" aria-label="${esc(g)}"><span class="sub">${esc(g)}</span><div class="sq-pick">${tiles(bs).join("")}</div></div>`).join("")}
    ${rest && some.length ? `<div class="sq-group every"><button class="ghost-btn" id="allButtons" aria-expanded="${allButtons}">${allButtons ? "Show fewer" : "＋ Add a button"}</button></div>` : ""}
    <div class="sq-group every"><button class="ghost-btn small" data-gotab="general">Hold, repeat, stop and more are in General</button></div></div>`;
  $$("#tab-button [data-pick]").forEach((r) => {
    for (const [ev, on] of [["mouseenter", true], ["mouseleave", false], ["focus", true], ["blur", false]]) r.addEventListener(ev, () => highlight(r.dataset.pick, on));
  });
}
function paintEveryButton() {
  const r = wayRow();
  $("#tab-button").innerHTML = `<div class="insp-title"><div class="grow"><h2>Every button</h2></div><button class="primary-btn small" id="btnDone">Done</button></div>
    ${waysHtml(EVERY_WAYS)}${sayHtml(r)}<div class="way-body">${r.body()}</div>
    ${moreHtml("How to use it", () => `<div class="how">${howHtml(r.how)}</div>${r.key === "stop" ? `<button class="ghost-btn small ways-more" data-goto="settings">Words for pausing and steering the app</button>` : ""}`)}`;
  bindPhrases(); bindWord("#cStep", "movement", "step_word");
  $("#cWalk")?.addEventListener("change", (e) => { draft.movement = { ...(draft.movement || {}), directions_walk: e.target.checked }; scheduleSave(); repaintButton("#cWalk"); });
  bindWordBox($("#addStop"), (raw) => {
    const w = cleanWord(raw), err = checkNewWord(w);
    if (err) return toast(err, true);
    draft.hold = { ...(draft.hold || {}), stop_words: [...specials().stop, w] };
    wordAdded("#addStop");
  });
}
// A button's face moves, under its words and edited the same way: chips, and one list to add from (Daniel, 30 Dec).
function faceMovesHtml(b) {
  const F = window.FaceUI;
  if (!F?.ready?.()) return "";
  const mine = F.movesFor(b), free = F.unused();
  return `<div class="field by-face"><span class="label"><span class="by-tag face">🙂 Face</span> Moves to make</span>
    <div class="chips-input face-chips">${mine.map((m) => `<span class="chip face"><button class="face-hold ${m.hold ? "on" : ""}" data-facehold="${esc(m.name)}" aria-pressed="${m.hold}" title="Tap or hold">${m.hold ? "Hold" : "Tap"}</button>${esc(m.label)}<button class="x" data-faceoff="${esc(m.name)}" aria-label="Take off ${esc(m.label)}">×</button></span>`).join("")}
      <select class="select face-add" id="faceAdd" aria-label="Add a face move"><option value="">${mine.length ? "Add another face move…" : "Add a face move…"}</option>${free.map(([sg, l]) => `<option value="${esc(sg)}">${esc(l)}</option>`).join("")}</select></div></div>`;
}
document.addEventListener("click", (e) => {
  const off = e.target.closest("[data-faceoff]"), hold = e.target.closest("[data-facehold]");
  if (off) { window.FaceUI.remove(off.dataset.faceoff); setTimeout(paintButtonTab, 30); }
  if (hold) { window.FaceUI.setHold(hold.dataset.facehold, hold.getAttribute("aria-pressed") !== "true"); setTimeout(paintButtonTab, 30); }
});
document.addEventListener("change", (e) => { if (e.target.id === "faceAdd" && e.target.value) { const had = usesFace(); window.FaceUI.add(e.target.value, selected); setTimeout(paintButtonTab, 30); if (!had) offerLips(); } });
// A stick is one control, chosen as a whole (Daniel, 30 Dec): its four directions and, for the stick the head
// steers, live head tracking. LSTICK and RSTICK stand for the whole stick.
// On a controller with no stick (Game Boy), the d-pad is chosen the same way and the head walks it (Daniel, 30 Dec).
const DPAD = ["DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"];
const noStick = () => !C.buttonsFor(cons()).some((b) => b.startsWith("LSTICK_") || b.startsWith("RSTICK_"));
const STICKS = { LSTICK: ["LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT"], RSTICK: ["RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT"], DPAD };
const isStick = (b) => b in STICKS && (b !== "DPAD" || noStick());
const stickName = (s) => s === "DPAD" ? "D-pad" : (C.CONSOLES[cons()]?.sticks || {})[s] || (s === "LSTICK" ? "Left stick" : "Right stick");
function paintStick(s) {
  const dirs = STICKS[s].filter((b) => C.buttonsFor(cons()).includes(b));
  $("#tab-button").innerHTML = `
    <div class="insp-title"><div class="insp-glyph">${bicon(dirs[0])}</div><div class="grow"><h2>${esc(stickName(s))}</h2></div><button class="primary-btn small" id="btnDone">Done</button></div>
    <div class="field head-slot" id="headSlot" data-stick="${s}"></div>
    <div class="field"><span class="label"><span class="by-tag voice">🎤 Voice</span> and <span class="by-tag face">🙂 Face</span> for each direction</span>
      <div class="face-rows">${dirs.map((b) => { const ws = wordsFor(b), fm = window.FaceUI?.ready?.() ? window.FaceUI.movesFor(b) : [];
        return `<button class="face-row ${ws.length || fm.length ? "on" : ""}" data-pick="${b}"><span class="bn">${bicon(b)} ${esc(C.buttonName(cons(), b).replace(stickName(s) + " ", ""))}</span><span class="face-row-moves">${ws.slice(0, 2).map((w) => `<i class="v">🎤 ${esc(w)}</i>`).join("")}${fm.map((m) => `<i>${esc(m.label)}</i>`).join("")}</span></button>`; }).join("")}</div></div>`;
  const slot = $("#headSlot"), ft = $("#faceTab");
  if (slot && ft) { slot.append(ft); ft.dataset.stick = s; ft.dataset.key = ""; window.FaceUI?.paint(); }
}
// ---------------------------------------------------------------- General: settings for every button at once (Daniel, 30 Dec)
const genOf = () => (draft.general ||= {});
// Voice only / Face only: the other kind is taken off every button and kept aside, so ticking it again brings it back.
function setKinds(voice, face) {
  const g = genOf(), voiceOnly = g.voice !== false && g.face === false;
  if (!voice && Object.keys(draft.buttons || {}).length) { g.kept_voice = { buttons: draft.buttons }; draft.buttons = {}; }
  if (voice && g.kept_voice) { draft.buttons = { ...g.kept_voice.buttons, ...(draft.buttons || {}) }; delete g.kept_voice; }
  const F = window.FaceUI;
  if (F?.ready?.()) {
    if (!face) { const all = F.all().filter((m) => !String(m.button).startsWith("COMBO:")); if (all.length) { g.kept_face = all.map((m) => ({ signal: m.signal, button: m.button })); all.forEach((m) => F.remove(m.name)); } }
    if (face && g.kept_face) { g.kept_face.forEach((m) => F.add(m.signal, m.button)); delete g.kept_face; }
  }
  const head = window.FaceUI?.draft?.()?.head;
  if (head && !face && head.mode !== "off") { g.kept_head = head.mode; head.mode = "off"; }
  if (head && face && g.kept_head) { head.mode = g.kept_head; delete g.kept_head; }
  g.voice = voice; g.face = face;
  scheduleSave(); paintControls(); paintGeneral();
  if (voiceOnly && voice && face) offerLips();
}
// How words are taken in (Daniel, 1 Jan: "Give all 3 options"). "Voice and lips" is the lip-movement check; a profile
// that had it ticked before keeps it. Soundless needs words read from the lips, which the phone can't do yet.
const HEAR = [["voice", "🎤", "Voice", "Say your words. Only the microphone listens."],
  ["lips", "🎤👄", "Voice + lips", "Say your words while the camera checks that your lips move. Other people talking presses nothing. If your face is out of view, voice works as usual."],
  ["soundless", "👄", "Soundless", "Mouth your words without a sound. The camera reads your lips and the microphone stays off."]];
const hearOf = () => { const g = genOf(); return g.hear || (g.soundless ? "lips" : "voice"); };
const canReadLips = () => !window.Native || !!window.Native.readLips;
function setHear(k) { const g = genOf(); g.hear = k; g.soundless = k === "lips"; scheduleSave(); paintGeneral(); }
// Does this profile use the face for anything?
const usesFace = () => { const F = window.FaceUI; return genOf().face !== false && !!F?.ready?.() && (F.all().length > 0 || (F.draft()?.head?.mode || "off") !== "off"); };
// A voice-only profile that gains face controls is offered Voice + lips, once (Daniel, 1 Jan).
function offerLips() {
  const g = genOf();
  if (g.voice === false || g.face === false || hearOf() !== "voice" || g.lips_offered || window.TOUR_ACTIVE) return;
  g.lips_offered = true; scheduleSave();
  $("#dialogBody").innerHTML = `<h2>Use your lips with your voice?</h2><p class="muted">You now play with your face too, so the camera can also check that your lips move with each word. Other people talking then presses nothing. You can change this in General.</p><div class="row gap"><button class="ghost-btn" data-close>Not now</button><button class="primary-btn" id="dlgOk">Use Voice + lips</button></div>`;
  $("#dialog").classList.remove("hidden");
  $("#dlgOk").addEventListener("click", () => { closeDialog(); setHear("lips"); toast("Voice + lips is on"); });
}
const genWord = (k, d) => { const w = genOf().swap?.[k]; return w === undefined ? d : w; };
function paintGeneral() {
  const box = $("#tab-general"); if (!box) return;
  const g = genOf(), voice = g.voice !== false, face = g.face !== false, sp = specials(), F = window.FaceUI, moves = F?.moves?.() || [];
  const faceFor = (k) => g.face_ways?.[k] || "";
  const moveSel = (k) => `<select class="select" data-gface="${k}" aria-label="Face move for ${k}"><option value="">No face move</option>${moves.map(([sg, l]) => `<option value="${esc(sg)}" ${sg === faceFor(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const way = (k, label, words, help) => `<div class="gen-way"><div class="gen-way-top"><b>${label}</b><small>${help}</small></div>
      <div class="gen-way-row">${voice ? `<button class="ghost-btn small" data-everyway="${k}"><span class="by-tag voice">🎤</span> ${words.length ? words.map((w) => `“${esc(w)}”`).join(", ") : "Add a word"}</button>` : ""}${face ? moveSel(k) : ""}</div></div>`;
  box.innerHTML = `
    <div class="gen-part"><h3>What this profile uses</h3>
      <div class="seg three gen-kinds" role="group" aria-label="What this profile uses">
        <button class="${voice && face ? "on" : ""}" data-gkinds="both"><b>Voice and face</b></button>
        <button class="${voice && !face ? "on" : ""}" data-gkinds="voice"><b>🎤 Voice only</b></button>
        <button class="${face && !voice ? "on" : ""}" data-gkinds="face"><b>🙂 Face only</b></button></div>
      <small class="muted">Choosing one takes the other off every button. Choosing Voice and face again brings back what was there.</small></div>
    ${voice ? `<div class="gen-part"><h3 id="hearHead">Voice input</h3>
      <div class="gen-hear" role="radiogroup" aria-labelledby="hearHead">${HEAR.map(([k, icon, name, help]) => { const off = k === "soundless" && !canReadLips();
        return `<button role="radio" aria-checked="${hearOf() === k}" class="${hearOf() === k ? "on" : ""}" data-ghear="${k}" ${off ? "disabled" : ""}><i aria-hidden="true">${icon}</i><span><b>${name}</b><small>${off ? "Not ready yet. " : ""}${help}</small></span></button>`; }).join("")}</div></div>` : ""}
    <div class="gen-part"><h3>For every button</h3>
      ${way("hold", "Hold", sp.hold ? [sp.hold] : [], "Keeps a button down")}
      ${way("repeat", "Repeat", sp.repeatP ? [sp.repeatP] : [], "Presses a button again and again")}
      ${way("stop", "Stop", sp.stop || [], "Lets go of everything")}</div>
    ${voice ? `<div class="gen-part"><h3>Swap two buttons in the game</h3>
      <label class="gen-toggle"><input type="checkbox" id="gSwap" ${g.swap?.on ? "checked" : ""}><span><b>Allow swapping while playing</b><small>Say the swap word: the game pauses and a controller shows. Say two buttons, check the new pairing, then say the confirm word to keep it or the cancel word to go back.</small></span></label>
      ${g.swap?.on ? `<div class="gen-words">${[["word", "Swap word", "swap"], ["confirm", "Confirm word", "confirm"], ["cancel", "Cancel word", "cancel"]].map(([k, l, d]) => `<label><span>${l}</span><input class="text-input" data-gswap="${k}" value="${esc(genWord(k, d))}" maxlength="20" autocomplete="off"></label>`).join("")}</div>` : ""}</div>` : ""}`;
}
document.addEventListener("click", (e) => {
  const tab = e.target.closest("[data-gotab]")?.dataset.gotab;
  if (tab) return switchTab(tab);
  const k = e.target.closest("[data-gkinds]")?.dataset.gkinds;
  if (k) setKinds(k !== "face", k !== "voice");
  const h = e.target.closest("[data-ghear]")?.dataset.ghear;
  if (h && h !== hearOf()) { setHear(h); $(`[data-ghear="${h}"]`)?.focus({ preventScroll: true }); }
});
document.addEventListener("change", (e) => {
  const t = e.target, g = draft && genOf();
  if (!g) return;
  if (t.dataset.gface) { (g.face_ways ||= {})[t.dataset.gface] = t.value; if (!t.value) delete g.face_ways[t.dataset.gface]; scheduleSave(); }
  if (t.id === "gSwap") { g.swap = { word: "swap", confirm: "confirm", cancel: "cancel", ...(g.swap || {}), on: t.checked }; scheduleSave(); paintGeneral(); }
  if (t.dataset.gswap) {
    const k = t.dataset.gswap, w = cleanWord(t.value), others = ["word", "confirm", "cancel"].filter((x) => x !== k).map((x) => genWord(x, ""));
    const err = !w ? "Type a word first." : others.includes(w) ? `“${w}” is already a swap word.` : w !== genWord(k, "") ? checkNewWord(w) : null;
    if (err) { toast(err, true); t.value = genWord(k, ""); return; }
    g.swap[k] = w; scheduleSave();
  }
});
function paintButtonTab() {
  // The head settings' box may sit inside the old editor: take it out before the editor is drawn again.
  const ft = $("#faceTab"), home = $("#tab-face");
  if (ft && home && !home.contains(ft)) { delete ft.dataset.stick; home.append(ft); }
  if (everyOpen) return paintEveryButton();
  if (!picked) return paintOverview();
  if (isStick(selected)) return paintStick(selected);
  const b = selected, r = wayRow(), key = (draft.keyboard || {})[b] || "", myGroup = (draft.groups || {})[b] || "";
  const suggestions = suggestedWords(b), learned = learnedFor(b);
  $("#tab-button").innerHTML = `
    ${/^(LSTICK|RSTICK)_/.test(b) || (/^DPAD_/.test(b) && noStick()) ? `<button class="ghost-btn small back-stick" data-pick="${b.startsWith("DPAD") ? "DPAD" : b.slice(0, 6)}">← ${esc(stickName(b.startsWith("DPAD") ? "DPAD" : b.slice(0, 6)))}</button>` : ""}
    <div class="insp-title"><div class="insp-glyph">${bicon(b)}</div><div class="grow"><h2>${esc(C.buttonName(cons(), b))}</h2></div><button class="primary-btn small" id="btnDone">Done</button></div>
    ${waysHtml(WAYS)}
    ${r.key === "tap" ? "" : phrasesHtml(r.key, b)}
    <div class="field by-voice"><label for="addWord">${r.key === "tap" ? `<span class="by-tag voice">🎤 Voice</span> Words to say` : `Or one word that ${r.key === "hold" ? "holds" : "repeats"} it by itself`}</label>
      <div class="chips-input">${r.chips.join("")}${wordBox(`id="addWord" data-wayword="${r.key}"`, "Add a word…", "Add a word")}</div>
      ${suggestions.length ? `<div class="suggest">${suggestions.map((w) => `<button class="sugg" data-addword="${esc(w)}">${esc(w)}</button>`).join("")}</div>` : ""}</div>
    ${(r.key === "tap" || /^(DPAD|LSTICK|RSTICK)_/.test(b)) && draft.general?.face !== false ? faceMovesHtml(b) : ""}

    ${r.key === "tap" && r.chips.length ? `<div class="way-say"><span>${r.text}</span></div>` : sayHtml(r)}
    <div class="way-body">${r.tunes.map(tuneHtml).join("")}</div>
    <div class="field"><label for="labelInput">Description (optional)</label><input id="labelInput" class="text-input" value="${esc(labelOf(b))}" maxlength="30" autocomplete="off"></div>
    <div class="field"><span class="label" id="btnGroupLabel">Group (optional)</span><div class="suggest" role="group" aria-labelledby="btnGroupLabel">${groupChoices({ groups: [], group: myGroup }).map((g) => `<button class="sugg ${g === myGroup ? "on" : ""}" data-setgroup="${esc(g)}" aria-pressed="${g === myGroup}">${esc(g)}</button>`).join("")}
      ${groupNew == null ? `<button class="sugg" id="btnGroupPlus" aria-label="New group">＋</button>` : ""}</div>
      ${groupNew == null ? "" : `<div class="group-new"><input class="text-input" id="newGroup" maxlength="24" value="${esc(groupNew)}" aria-label="Name of the new group" placeholder="New group" autocomplete="off"><button class="ghost-btn" id="btnGroupAdd">Add</button></div>`}</div>
    ${draft.output?.controller === "keyboard" ? `<div class="field"><label for="keyInput">Keyboard key</label><input id="keyInput" class="text-input" value="${esc(key)}" placeholder="e.g. x, enter, up"><small>One character, or: up down left right enter backspace space tab esc shift.</small></div>` : ""}
    ${moreHtml("More", () => `<div class="how">${howHtml(r.how)}</div>${r.more()}${learned.length ? `<div><span class="label small">Learned from the game's controls screen</span><div class="learned-list">${learned.map((x) =>
      `<span class="lchip"><b>${esc(x.action)}</b><small>${esc(x.context)}${x.how && x.how !== "press" ? ` · ${esc(x.how)}` : ""}</small></span>`).join("")}</div></div>` : ""}${r.own ? `<button class="ghost-btn small wr-reset" data-resetway="${r.key}">Same as every button</button>` : ""}`,
    `<button class="ghost-btn" id="tryBtn">Preview</button>`)}`;
  bindPhrases();
  $$("#tab-button [data-endword]").forEach((input) => bindWordBox(input, (raw) => {
    const w = cleanWord(raw), err = checkNewWord(w);
    if (err) return toast(err, true);
    draft.end_words = { ...(draft.end_words || {}), [w]: { button: b, way: input.dataset.endword } };
    wordAdded(`[data-endword="${input.dataset.endword}"]`);
  }));
  bindWordBox($("#addWord"), (w) => addWordTo(b, w, r.key));
  $("#labelInput").addEventListener("change", (e) => {
    draft.labels = { ...(draft.labels || {}) };
    if (e.target.value.trim()) draft.labels[b] = e.target.value.trim(); else delete draft.labels[b];
    scheduleSave(); paintCheatSheet();
  });
  $("#newGroup")?.addEventListener("input", (e) => { groupNew = e.target.value; });
  $("#newGroup")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addButtonGroup(); } });
  $("#keyInput")?.addEventListener("change", (e) => {
    draft.keyboard = { ...(draft.keyboard || {}), [b]: e.target.value.trim().toLowerCase() };
    scheduleSave();
  });
}
function addButtonGroup() {
  const typed = (groupNew || "").trim().replace(/\s+/g, " ").slice(0, 24);
  groupNew = null;
  if (!typed) return repaintButton("#btnGroupPlus");
  const known = groupChoices({ groups: [], group: "" }).find((g) => g.toLowerCase() === typed.toLowerCase());
  setGroup(selected, known || typed[0].toUpperCase() + typed.slice(1));
}
// Hold and Repeat: words that end it, for this button only. "stop" still lets go of everything.
function endWordsFor(b, way) {
  return Object.entries(draft.end_words || {}).filter(([, v]) => (typeof v === "string" ? v : v.button) === b && (typeof v === "string" ? "hold" : v.way || "hold") === way).map(([w]) => w);
}
function endWordsHtml(b, way, name1) {
  const sp = specials();
  const mine = endWordsFor(b, way);
  const chips = [
    ...mine.map((w) => `<span class="wchip">“${esc(w)}”<button data-delend="${esc(w)}" aria-label="Remove end word ${esc(w)}">×</button></span>`),
    ...phrasesFor("release").slice(0, 1).map((p) => `<span class="wchip builtin">“${esc(said(p, name1)[0])}”<small>every button</small></span>`),
    `<span class="wchip builtin">“${esc(sp.stop[0])}”<small>everything</small></span>`,
  ];
  return `<div class="end-words"><span class="label small">Words that end it</span>
    <div class="chips-input">${chips.join("")}${wordBox(`data-endword="${way}"`, "Add an end word…", `Add a word that ends ${way === "hold" ? "holding" : "repeating"} ${esc(C.buttonName(cons(), b))}`)}</div>
    <small class="muted">An end word lets go of this button only. “${esc(sp.stop[0])}” still lets go of everything.</small></div>`;
}
// Repeat: say how many presses live, "a four" or "four a". This button's choice wins over the one for every button.
function countHtml(b, name1) {
  const sp = specials();
  const own = (draft.counts || {})[b];
  return `<div class="count-row"><span class="label small">Say how many presses</span>
    ${orderChips("data-count", own || "", `four ${name1}`, `${name1} four`, "Off").replace('<div class="suggest order">', `$&<button class="sugg ${own ? "" : "on"}" data-count="">Same as every button (${countSaid(sp.count, name1) || "off"})</button>`)}</div>`;
}
function addWordTo(b, raw, way) {
  const w = cleanWord(raw);
  const sp = specials();
  // The repeat word typed under Repeat moves it to this button.
  if (way === "repeat" && w && w === sp.skip) {
    draft.repeat = { ...(draft.repeat || {}), button: b };
    scheduleSave(); paintControls(); paintCheatSheet(); return;
  }
  // A word this button already has, typed under another way: it moves there.
  if (way && w && (draft.buttons || {})[w] === b) {
    setWordMode(w, b, way);
    toast(`“${w}” now ${({ tap: "presses", hold: "holds", repeat: "repeats" })[way]} it`);
    scheduleSave(); paintControls(); paintCheatSheet(); return;
  }
  const err = checkNewWord(w);
  if (err) { toast(err, true); return; }
  draft.buttons[w] = b;
  setWordMode(w, b, way || modeFor(b));
  wordAdded("#addWord");
}
// A word presses its button the button's own way unless it says otherwise ([word_modes]).
function wordMode(w, b) { const m = (draft.word_modes || {})[w]; return m === "toggle" ? "hold" : m || modeFor(b); }
function setWordMode(w, b, way) {
  draft.word_modes = { ...(draft.word_modes || {}) };
  if (way === modeFor(b)) delete draft.word_modes[w]; else draft.word_modes[w] = way;
}
function setGroup(b, g) {
  draft.groups = { ...(draft.groups || {}) };
  if (g && draft.groups[b] !== g) draft.groups[b] = g; else delete draft.groups[b];      // the chosen one again: no group
  scheduleSave(); repaintButton(g ? `[data-setgroup="${CSS.escape(g)}"]` : "#btnGroupPlus"); paintCheatSheet();
}

// The words that pause the app, steer it, or call AI Assist: in Settings, saved with the profile in use.
function paintAppWords() {
  const box = $("#appWords"), sp = specials(); if (!box || box.contains(document.activeElement)) return;
  box.innerHTML = `${wordField("cApp", "Word to steer this app by voice", (draft.listening || {}).app_word ?? "controller")}
    <div class="inline">${wordField("cSleep", "Pause word", sp.sleep)}${wordField("cWake", "Carry-on word", sp.wake)}</div>
    ${assistKnows() ? `${wordField("cAssist", "AI Assist word", sp.assist)}<small class="muted">Say “${esc(sp.assist || "assist")}, go talk to that person”, “…defeat the enemy using combo 1 and 2”${assistSmall() ? ", “…bomb that wall on the right”, “…open the chest above me”, “…put the bow on A”, “…cut the grass, then get the rupee”" : ", “…go into the Pokémon Center”, “…use a potion on my second Pokémon”, “…throw a great ball”"}, or use your own words. Any button word or “${esc(sp.stop[0] || "stop")}” takes over at once.</small>` : ""}
    <small class="muted">These words are saved with the profile in use.</small>`;
  for (const [id, key] of [["#cApp", "app_word"], ["#cSleep", "sleep_word"], ["#cWake", "wake_word"], ["#cAssist", "assist_word"]]) bindWord(id, "listening", key);
}

// True when every button in a combo exists on this profile's controller.
function comboFits(c) {
  const has = new Set(C.buttonsFor(cons()));
  return [...(c.buttons || []), ...(c.steps || []).flatMap((st) => st.buttons || [])].every((b) => has.has(b));
}
// The buttons of a combo as symbols alone; buttons in one box are pressed together.
const comboSymbols = (c) => (c.mode === "sequence" ? c.steps || [] : [c]).map((st) => `<span>${st.buttons?.length ? st.buttons.map(bshort).join("+") : PAUSE}</span>`).join("");
// A saved combo, opened in the builder. Combos made before every combo was a list of steps show as one step;
// saved with that step unchanged, they stay exactly as they were (some hold their buttons until "stop").
function comboDraft(word, c, more = {}) {
  const steps = c.mode === "sequence" ? c.steps.map((st) => ({ buttons: st.buttons.slice(), ms: st.ms })) : [{ buttons: (c.buttons || []).slice(), ms: 120 }];
  const face = (window.FaceUI?.all?.() || []).find((m) => m.button === `COMBO:${word}`)?.signal || "";
  return { ...emptyCombo(c.group || ""), does: c.does || "", ...more, word, editing: word, steps, held: c.mode === "hold", face,
    was: c.mode === "sequence" ? null : { steps: JSON.stringify(steps), buttons: steps[0].buttons, mode: c.mode || "tap" } };
}
// Building a combo: choose the button, or several to press together, then Add step. The steps stand in the row at the
// top; tap one to change it: its buttons are the ones lit below.
const MAX_STEPS = 30, SPEEDS = [["Quick", 80], ["Normal", 120], ["Slow", 300]];      // the same as a button's own speed
const fmtMs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s` : `${ms} ms`);
const pressedSteps = (nc) => nc.steps.filter((st) => st.buttons.length);
function paintCustomTab() {
  const nc = newCombo, box = $("#comboBuilder");
  if (!box) return;
  box.dataset.console = cons();
  const pad = $("#seqPad", box);
  box.innerHTML = `
    <div class="combo builder">
      <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px"><div class="eyebrow">${nc.editing ? `Edit “${esc(nc.editing)}”` : "New combo"}</div><span class="row gap"><button class="ghost-btn small" id="cancelCombo">Cancel</button>${nc.naming || !nc.steps.length ? "" : `<button class="primary-btn small" id="comboNext">Next</button>`}</span></div>
      ${nc.naming ? nameHtml(nc) : stepsHtml(nc) + (nc.held ? `<p class="hint">Now it keeps these buttons down until “stop”. If you change the steps, it plays them once instead.</p>` : "")}
    </div>`;
  if (!nc.naming) return paintSeqPad(pad);
  $("#comboWord").addEventListener("input", (e) => { nc.word = e.target.value; });
  $("#comboFace")?.addEventListener("change", (e) => { nc.face = e.target.value; });
  $$("[data-combotrig]", box).forEach((x) => x.addEventListener("click", () => { nc.face = x.dataset.combotrig === "face" ? (nc.face || window.FaceUI?.unused?.()[0]?.[0] || "mouthSmileLeft") : ""; repaintBuilder(`[data-combotrig="${x.dataset.combotrig}"]`); }));
  $("#comboDoes").addEventListener("input", (e) => { nc.does = e.target.value; });
  $("#groupNew")?.addEventListener("input", (e) => { nc.groupNew = e.target.value; });
  $("#groupNew")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addGroup(); } });
}
// After the steps: the word, and if wanted a description and a group.
function nameHtml(nc) {
  return `<div class="sq-row" id="sqRow" aria-label="Steps">${nc.steps.map((st, i) => stepChip(st, i, -1)).join("")}</div>
      <div class="field"><span class="label" id="trigLabel">2. What plays it</span>
        <div class="seg two combo-trig" role="group" aria-labelledby="trigLabel"><button class="${nc.face ? "" : "on"}" data-combotrig="voice" aria-pressed="${!nc.face}"><b>🎤 Voice</b><span>Say its word</span></button><button class="${nc.face ? "on" : ""}" data-combotrig="face" aria-pressed="${!!nc.face}"><b>🙂 Face</b><span>Make a face move</span></button></div></div>
      ${nc.face ? `<div class="field"><label for="comboFace">The face move</label><select class="select" id="comboFace">${(window.FaceUI?.moves?.() || []).map(([sg, l]) => `<option value="${esc(sg)}" ${sg === nc.face ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>` : ""}
      <div class="field"><label for="comboWord">${nc.face ? "Its name" : "The word that plays it"}</label><input class="text-input" id="comboWord" value="${esc(nc.word)}" placeholder="e.g. dash" autocomplete="off">
        <div class="suggest">${WORD_SUGGESTIONS.filter((w) => !allWords().has(w)).slice(0, 6).map((w) => `<button class="sugg" data-comboword="${esc(w)}">${esc(w)}</button>`).join("")}</div></div>
      <div class="field"><label for="comboDoes">Description (optional)</label><input class="text-input" id="comboDoes" maxlength="80" value="${esc(nc.does || "")}" autocomplete="off"></div>
      <div class="field"><span class="label" id="groupLabel">Group (optional)</span><div class="suggest" role="group" aria-labelledby="groupLabel">${groupChoices(nc).map((g) => `<button class="sugg ${g === nc.group ? "on" : ""}" data-combogroup="${esc(g)}" aria-pressed="${g === nc.group}">${esc(g)}</button>`).join("")}
        ${nc.groupNew == null ? `<button class="sugg" id="groupPlus" aria-label="New group">＋</button>` : ""}</div>
        ${nc.groupNew == null ? "" : `<div class="group-new"><input class="text-input" id="groupNew" maxlength="24" value="${esc(nc.groupNew)}" aria-label="Name of the new group" placeholder="New group" autocomplete="off"><button class="ghost-btn" id="groupAdd">Add</button></div>`}</div>
      <div class="sq-add"><button class="primary-btn" id="addCombo">Save combo</button><button class="ghost-btn" id="comboBack">Back</button></div>`;
}
function addGroup(paint = true) {
  const nc = newCombo, typed = (nc.groupNew || "").trim().replace(/\s+/g, " ").slice(0, 24);
  if (typed) {
    nc.group = groupChoices(nc).find((g) => g.toLowerCase() === typed.toLowerCase()) || typed[0].toUpperCase() + typed.slice(1);
    nc.groups.push(nc.group);
  }
  nc.groupNew = null;
  if (paint) repaintBuilder(typed ? `[data-combogroup="${CSS.escape(nc.group)}"]` : "#groupPlus");
}
const PAUSE = `<span class="pz" aria-hidden="true"></span>`;
const stepChip = (st, i, at) => `<button class="sq ${i === at ? "on" : ""} ${st.buttons.length ? "" : "wait"}" data-step="${i}" aria-pressed="${i === at}" aria-label="Step ${i + 1}: ${st.buttons.length ? st.buttons.map((b) => esc(plainName(b))).join(" and ") : "pause"}, ${fmtMs(st.ms)}">
    <small>${i + 1}</small><span>${st.buttons.length ? st.buttons.map(bshort).join("<i>+</i>") : PAUSE}</span><small>${fmtMs(st.ms)}</small></button>`;
function stepsHtml(nc) {
  const at = nc.steps[nc.at] ? nc.at : -1, cur = nc.steps[at], full = nc.steps.length >= MAX_STEPS;
  const lit = cur ? cur.buttons : nc.pick, wait = cur ? !cur.buttons.length : nc.wait, ms = cur ? cur.ms : nc.stepMs;
  const say = !cur && !nc.steps.length && !nc.pick.length && !wait ? "Choose one button, or several to press together." : "";
  const key = (b) => `<button data-combobtn="${b}" aria-label="${esc(plainName(b))}" aria-pressed="${lit.includes(b)}" class="${lit.includes(b) ? "on" : ""}">${bshort(b)}</button>`;
  return `<div class="field seq-builder">
      <span class="label">1. Build the steps</span>
      <div class="sq-row" id="sqRow">${nc.steps.map((st, i) => stepChip(st, i, at)).join("")}${cur ? "" : `<span class="sq empty ${nc.pick.length || wait ? "next" : ""}"><small>${nc.steps.length + 1}</small><span>${wait ? PAUSE : nc.pick.map(bshort).join("<i>+</i>")}</span></span>`}</div>
      ${cur ? `<div class="sq-tools" role="group" aria-label="Step ${at + 1}">
        <button class="sugg" id="stepDup" ${full ? "disabled" : ""}>Duplicate</button>
        <button class="sugg" data-stepmove="-1" ${at ? "" : "disabled"}>← Earlier</button><button class="sugg" data-stepmove="1" ${at < nc.steps.length - 1 ? "" : "disabled"}>Later →</button>
        <button class="sugg" id="stepDel">Remove</button></div>` : ""}
      ${say ? `<p class="hint">${say}</p>` : ""}
      <div class="sq-choose">
        <div class="sq-pad editable" id="seqPad" aria-hidden="true"></div>
        <div class="sq-groups">${padGroups().map(([g, bs]) => `<div class="sq-group" style="--n:${bs.length}" role="group" aria-label="${esc(g)}"><span class="sub">${esc(g)}</span><div class="sq-pick">${bs.map(key).join("")}</div></div>`).join("")}
          <div class="sq-group" role="group" aria-label="No button"><span class="sub">No button</span><div class="sq-pick"><button id="pickWait" class="wide ${wait ? "on" : ""}" aria-pressed="${!!wait}">${PAUSE} Pause</button></div></div></div>
      </div>
      <div class="sq-opt" role="group" aria-label="${wait ? "Length" : "Speed"}"><span class="sub">${wait ? "Length" : "Speed"}</span><div class="sq-speed"><div class="suggest">${SPEEDS.map(([l, v]) => `<button class="sugg ${v === ms ? "on" : ""}" data-combospeed="${v}" aria-pressed="${v === ms}">${wait ? { Quick: "Short", Slow: "Long" }[l] || l : l}</button>`).join("")}</div>
        <span class="ms-edit"><button data-stepms="-1" aria-label="Shorter">−</button><b>${fmtMs(ms)}</b><button data-stepms="1" aria-label="Longer">＋</button></span></div></div>
      <div class="sq-add">${cur ? `<button class="primary-btn" id="stepDone">Save step</button>` : `<button class="primary-btn" id="addStep" ${(nc.pick.length || wait) && !full ? "" : "disabled"}>Add step</button>${nc.steps.length ? `<button class="ghost-btn" id="tryDraft">Preview</button>` : ""}`}</div>
    </div>`;
}
// The controller picture over the groups: the chosen buttons glow on it, and touching one chooses it. Voice and screen readers use the groups.
function paintSeqPad(old) {
  const box = $("#seqPad"), nc = newCombo, lit = (nc.steps[nc.at] || { buttons: nc.pick }).buttons;
  if (old?.dataset.console === cons()) box.replaceWith(old);      // the same drawing stays, so the glow doesn't restart
  else {
    box.dataset.console = cons(); drawPadInto(box);
    const has = new Set(C.buttonsFor(cons()));
    $$(".btn", box).forEach((g) => { if (has.has(g.dataset.btn)) g.addEventListener("click", () => chooseStepButton(g.dataset.btn)); });
  }
  $$("#seqPad .btn").forEach((g) => { for (const c of ["glow", "down"]) g.classList.toggle(c, lit.includes(g.dataset.btn)); });
}
function chooseStepButton(b) {
  const nc = newCombo, cur = nc.steps[nc.at], was = cur ? cur.buttons : nc.pick;
  const now = was.includes(b) ? was.filter((x) => x !== b) : [...was, b];
  if (!cur) { nc.pick = now; nc.wait = false; } else if (now.length) cur.buttons = now; else toast("A step needs at least one button. Use Remove to take it out.", true);
  repaintBuilder(`[data-combobtn="${b}"]`);
}
function addPickedStep() {
  const nc = newCombo;
  addComboStep({ buttons: nc.pick, ms: nc.stepMs });
  nc.pick = []; nc.wait = false;
}
// Redraws the builder and keeps the place: the newest step in view, and voice steering on the same control.
function repaintBuilder(sel) {
  paintCustomTab();
  const row = $("#sqRow"), on = $(".sq.on", row) || row?.lastElementChild;
  if (on) row.scrollLeft = on.offsetLeft - row.clientWidth / 2;
  const el = sel && $(`#comboBuilder ${sel}`);
  if (S?.app_mode && !window.TOUR_ACTIVE) setVF(el || $("#comboBuilder [data-combobtn]")); else el?.focus({ preventScroll: true });
}
const builderTop = () => $("#comboBuilder").scrollIntoView({ block: "start", behavior: clipsQuiet() ? "auto" : "smooth" });
// The combo in the builder goes into the profile, under its word.
function saveCombo() {
  const w = cleanWord(newCombo.word), ed = newCombo.editing;
  const own = ed && w === ed && !(newCombo.from && allWords().has(w));    // unchanged, and not taken by another command
  const err = own ? (w ? null : "Type a word first.") : checkNewWord(w);
  if (err) return toast(err, true);
  if (newCombo.groupNew) addGroup(false);      // typed but not added yet
  const steps = newCombo.steps;
  if (!pressedSteps(newCombo).length) return toast("Choose at least one button first.", true);
  const was = newCombo.was?.steps === JSON.stringify(steps) ? newCombo.was : null;
  draft.combos = draft.combos || {};
  const src = ed ? draft.combos[ed]?.source : "";   // an edited game official combo stays official
  const from = newCombo.from || (ed && draft.combos[ed]?.from);   // the player's version of one of the game's combos
  if (ed && ed !== w) delete draft.combos[ed];   // renamed
  draft.combos[w] = was ? { buttons: was.buttons, mode: was.mode } : { mode: "sequence", steps: steps.map((st) => ({ buttons: st.buttons.slice(), ms: st.ms })) };
  draft.combos[w].group = newCombo.group || "";
  if ((newCombo.does || "").trim()) draft.combos[w].does = newCombo.does.trim().slice(0, 80);
  if (src || from) draft.combos[w].source = src || "official";
  if (from) draft.combos[w].from = from;
  // Played by a face move instead of its word: the move "presses" the combo (Daniel, 30 Dec: a voice OR a face trigger).
  for (const m of window.FaceUI?.all?.() || []) if (m.button === `COMBO:${ed || w}` || m.button === `COMBO:${w}`) window.FaceUI.remove(m.name);
  if (newCombo.face) { const had = usesFace(); draft.combos[w].trigger = "face"; window.FaceUI?.add(newCombo.face, `COMBO:${w}`); if (!had) offerLips(); } else delete draft.combos[w].trigger;
  newCombo = emptyCombo();
  toast(ed ? `Saved “${w}”` : `Added “${w}”`);
  scheduleSave(); builderOpen = false; paintCombos(); paintCheatSheet();
  clipStopped = false;
  if (!goClip(w)) { comboCat = ""; paintCombos(); goClip(w); }      // hidden by the category chosen above it
}
function addComboStep(st) {
  const nc = newCombo;
  if (nc.steps.length >= MAX_STEPS) return toast(`A combo has ${MAX_STEPS} steps at most.`, true);
  nc.steps.push(st);
}
function stepMsNudge(ms, dir) {
  const step = ms < 200 || (ms === 200 && dir < 0) ? 10 : ms < 1000 || (ms === 1000 && dir < 0) ? 50 : 250;
  return Math.min(5000, Math.max(20, ms + dir * step));
}

// ---------------------------------------------------------------- combo library
function comboTimeline(c) {
  // [buttons, ms, label] frames, slowed down a little so each step is easy to see.
  const slow = (ms) => Math.max(220, ms * 1.6);
  if (c.mode === "sequence") return (c.steps || []).map((st) => [st.buttons || [], slow(st.ms),
    st.buttons?.length ? st.buttons.map((b) => C.shortLabel(cons(), b)).join(" + ") : "pause"]);
  return [[c.buttons || [], c.mode === "hold" ? 1400 : 500, (c.buttons || []).map((b) => C.shortLabel(cons(), b)).join(" + ") + (c.mode === "hold" ? " (held)" : "")]];
}
// A button as it is set now, played on the picture like a combo. Nothing is sent to the game.
function previewButton() {
  const b = selected, t = timingOf(b), r = repeatOpts(b), press = { buttons: [b], ms: t.press_ms || usualPress() }, many = (n, gap) => Array.from({ length: n }, (_, i) => (i ? [{ buttons: [], ms: gap }, press] : [press])).flat();
  previewCombo(wayRow().chips.length ? firstWord(b) : plainName(b), wayAt === "hold" ? { buttons: [b], mode: "hold" } : { mode: "sequence", steps: wayAt === "repeat" ? many(r.times || 4, r.every) : many(t.times, t.gap_ms) });
}
let previewToken = 0;
async function previewCombo(word, given, say = word) {
  const c = given || (draft.combos || {})[word];
  if (!c) return;
  const token = ++previewToken;
  const root = $("#comboPad");
  // The controller only appears while a combo plays: it floats over the page, with a close button.
  $("#comboStage").classList.add("floating");
  const frames = comboTimeline(c);
  $("#comboNowTitle").textContent = `“${say}”`;
  const track = $("#comboSteps");
  track.innerHTML = frames.map((f, i) => `<span data-i="${i}" class="${f[0].length ? "" : "pause"}">${f[0].map(bicon).join("")}${esc(f[2])}</span>`).join("<em>→</em>");
  // Twice slowly to practise along, then twice at the real speed.
  const runs = [[2.5, "Practice, slow · 1 of 2"], [2.5, "Practice, slow · 2 of 2"], [1, "Full speed · 1 of 2"], [1, "Full speed · 2 of 2"]];
  for (const [slow, label] of runs) {
    if (token !== previewToken) return;
    $("#comboNowTitle").textContent = `“${say}”`;
    $("#comboRun").textContent = label;
    for (let i = 0; i < frames.length; i++) {
      if (token !== previewToken) return;
      const [buttons, ms] = frames[i];
      $$("span", track).forEach((el) => el.classList.toggle("on", Number(el.dataset.i) === i));
      $$(".btn", root).forEach((g) => g.classList.toggle("down", buttons.includes(g.dataset.btn)));
      const down = new Set(buttons);
      for (const [prefix, thumb] of [["LSTICK", "LEFT_THUMB"], ["RSTICK", "RIGHT_THUMB"]]) {
        const cap = $(`.stick-cap[data-btn="${thumb}"]`, root);
        if (cap) { const [dx, dy] = stickOffset(prefix, down); cap.setAttribute("transform", `translate(${dx} ${dy})`); }
      }
      await new Promise((r) => setTimeout(r, ms * slow));
      $$(".btn", root).forEach((g) => g.classList.remove("down"));
      $$(".stick-cap", root).forEach((cap) => cap.setAttribute("transform", ""));
      await new Promise((r) => setTimeout(r, 90 * slow));
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  if (token === previewToken) stopPreview();
}
function stopPreview() {
  previewToken++;
  if ($("#comboRun")) $("#comboRun").textContent = "";
  $$("#comboNowTitle .preview-run").forEach((el) => el.remove());
  $$("#comboSteps span").forEach((el) => el.classList.remove("on"));
  $$("#comboPad .btn").forEach((g) => g.classList.remove("down"));
  $$("#comboPad .stick-cap").forEach((cap) => cap.setAttribute("transform", ""));
  $("#comboStage").classList.remove("floating");
}
let builderOpen = false;
let comboCat = "";   // the group shown ("" = all)
function paintCombos() {
  const old = builderOpen ? $("#comboBuilder") : null;
  const keep = old && old.dataset.console === cons() ? old : null;   // keep the half-typed combo as it is
  paintCombosInner();
  if (keep && $("#comboBuilder")) $("#comboBuilder").replaceWith(keep); else paintCustomTab();
}
// The Combos page is one list: the player's own combos first, then the ones from the game (found by research, read from
// the game's controls screen, or known to the app). Research and what it recommends come after it.
// Combos added from research before this split carry no mark: a word the research suggested counts too.
const isOfficial = (c, w) => c.source === "official" || (!c.source && w != null && (insights.result?.recommendations || []).some((x) => x.word === w));
function myClip(w, c) {
  const rec = (insights.result?.recommendations || []).find((x) => x.word === w);      // added from there: the same video
  return { ...c, id: w, word: w, name: w, does: c.does || "", from: isOfficial(c, w) ? "game" : "you", clip: rec?.clip, video: rec?.video,
    note: comboFits(c) ? "" : `Uses a button the ${C.CONSOLES[cons()]?.name || ""} controller doesn't have, so it won't work here. Remove it or make a new one.`,
    acts: [[`data-editcombo="${esc(w)}"`, "✎", "Edit"], [`data-delcombo="${esc(w)}"`, "✕", "Remove"]] };
}
// ---- combos by game progress (voice_helper/progress): the app knows every combo of the game
let showLocked = false;     // "Show all"
let progressOpen = false;   // "What I have"
function knownClip(c) {
  return { ...c.combo, from: "game", id: c.id, word: c.word, name: c.name, does: c.name, video: c.name, search: true,
    note: !c.unlocked ? `🔒 Needs ${c.missing.join(", ")}` : c.clash ? `You already use “${c.word}” for something else. Give this combo another word to use it.` : "",
    acts: !c.unlocked ? [[`data-unlock="${esc(c.id)}"`, "✓", "I have it"]] : c.own_word ? [[`data-changeknown="${esc(c.id)}"`, "✎", "Edit"]] : [] };
}
function progressHtml() {
  const p = S.progress;
  if (!p) return "";
  const changed = Object.values(draft.combos || {}).filter((c) => c.from).length;    // listed with the player's own word
  const open = p.combos.filter((c) => c.unlocked).length + changed, all = p.combos.length + changed;
  const kinds = [...new Set(p.items.map((i) => i.kind))].filter((k) => k !== "Story");
  return `<div class="card progress-card">
    <div class="row gap">
      <button class="ghost-btn small" id="showLocked" aria-pressed="${showLocked}">${showLocked ? `Show only my ${open}` : `Show all ${all}`}</button>
      <button class="ghost-btn small" id="progressOpen" aria-expanded="${progressOpen}">${progressOpen ? "Close" : "What I have"}</button></div>
    ${progressOpen ? `<div class="have-list">${kinds.map((k) => `<div class="eyebrow">${esc(k)}</div><div class="row gap">${p.items.filter((i) => i.kind === k).map((i) =>
      `<button class="chip-btn ${i.have ? "on" : ""}" data-have="${esc(i.id)}" aria-pressed="${i.have}">${i.have ? "✓ " : ""}${esc(i.name)}</button>`).join("")}</div>`).join("")}
      <p class="muted tiny" style="margin:6px 0 0">Choosing something also adds what the story gives you before it. <button class="link-btn" id="progressReset">Start over for a new game</button></p></div>` : ""}
  </div>`;
}
const setHave = (unlock, on) => act("progress/set", { id: S.profile.id, unlock, on });
function comboGroups(list) {
  const byGroup = new Map();
  for (const [w, c] of list) { const g = c.group || "Other"; if (!byGroup.has(g)) byGroup.set(g, []); byGroup.get(g).push([w, c]); }
  return byGroup;
}
function paintCombosInner() {
  const combos = Object.entries(draft.combos || {});
  const builder = builderOpen ? `<div class="card" id="comboBuilder"></div>` : "";
  const recs = recsHtml();
  const official = ([w, c]) => isOfficial(c, w);
  // For a game whose combos the app knows, only the ones the player has unlocked, unless they ask for all of them.
  const known = (S.progress?.combos || []).filter((c) => c.unlocked || showLocked);
  const groups = comboGroups([...combos.filter((x) => !official(x)), ...combos.filter(official), ...known.map((c) => [c.word, { group: c.group, known: c }])]);
  if (comboCat && !groups.has(comboCat)) comboCat = "";
  const list = [...groups].filter(([g]) => !comboCat || g === comboCat).flatMap(([, l]) => l.map(([w, c]) => (c.known ? knownClip(c.known) : myClip(w, c))));
  const lib = $("#comboLib"), part = `<div class="lib-part"></div>`, feed = (id, name) => `<div class="clips hidden" id="${id}" role="feed" aria-label="${name}"></div>`;
  if (!$("#comboFeed")) lib.innerHTML = part + feed("myFeed", "Combos") + part + feed("comboFeed", "Recommended combos");
  const [top, find] = $$(".lib-part", lib), put = (el, html) => { if (el.painted !== html) { el.painted = html; el.innerHTML = html; } };
  put($("#comboFilter"), groups.size > 1 ? ["", ...groups.keys()].map((g) => `<button class="chip-btn ${g === comboCat ? "on" : ""}" data-combocat="${esc(g)}" aria-pressed="${g === comboCat}">${g ? esc(g) : "All"}</button>`).join("") : "");
  $("#tab-combos").classList.toggle("building", builderOpen);
  requestAnimationFrame(fitClips);
  top.innerHTML = builder; put(find, progressHtml() + recs);
  paintFeed($("#myFeed"), list);
  const recd = feedItems().map((x) => ({ ...x, from: "game", id: x.word, name: x.word, search: true, add: true }));
  // A game with no combos at all starts with three simple ones, before the search box.
  // They stay to choose from until the game has a combo that isn't one of them.
  const first = known.length || recd.length || insights.running ? [] : starterCombos(), start = !combos.length && first.length > 0;
  lib.classList.toggle("starting", start && !builderOpen);
  paintFeed($("#comboFeed"), combos.every(([w]) => first.some((x) => x.word === w)) ? first.filter((x) => !added(x.word)) : recd);
}
function openBuilder(open = true) {
  builderOpen = open; newCombo.naming = false;
  show("combos");
  paintCombos();
  paintCustomTab();      // an open builder keeps its contents above; here it starts on its steps
  if (open) { const b = $("#comboBuilder"); b?.scrollIntoView({ block: "start", behavior: "smooth" }); const first = $("[data-combobtn]", b); if (!S.app_mode) first?.focus({ preventScroll: true }); else if (first) setVF(first); }
}

function controllerTile(c, on) {
  const pic = c.outputs?.[0] === "keyboard" ? `<div class="kbd-pic" aria-hidden="true">${"<i></i>".repeat(12)}</div>` : C.renderController(c.console);
  return `<button class="console-tile ${on ? "on" : ""}" data-controller="${esc(c.id)}">${pic}<b>${esc(c.name)}</b></button>`;
}

// ---------------------------------------------------------------- learn from the game's controls screen
// A picture of the game's own controls page -> Claude reads it -> the player picks what to keep.
const learnedFor = (b) => ((draft.learned || {}).controls || []).filter((x) => x.button === b && !(x.with_buttons || []).length);
function allLabels() {
  const out = {};
  for (const b of C.ALL_BUTTONS) out[b] = C.buttonName(cons(), b);
  return out;
}
async function loadLearnBasics() {
  learn.key = await get("vision/status").catch(() => null);
  learn.library = await get("controls/library").catch(() => null);
  learn.windows = (await get("controls/windows").catch(() => ({ windows: [] }))).windows || [];
  paintLearnTab();
}
// The picture section at the bottom of Controls can be closed; it remembers that.
window.setLearnOpen = setLearnOpen;
function setLearnOpen(open) {
  $("#view-controls")?.classList.toggle("learn-revealed", open);
  $("#learnCard")?.classList.toggle("hidden", !open);
  $("#learnOpen")?.classList.toggle("hidden", open);
}
function paintLearnTab() {
  const el = $("#tab-learn");
  if (!el || !draft) return;
  const lib = learn.library || { controls: [] };
  const mine = (draft.learned || {}).controls || [];
  const known = [...mine, ...lib.controls.filter((x) => !mine.some((m) => m.button === x.button && m.context === x.context && m.action === x.action))];
  if (learn.key === null) { el.innerHTML = `<p class="muted">Loading…</p>`; loadLearnBasics(); return; }
  if (learn.key.ready && learn.pending && learn.phase !== "reading") { const data = learn.pending; learn.pending = null; readControls({ source: "photo", data }); return; }
  if (!learn.key.ready) {
    el.innerHTML = `<div class="field">
      <p class="hint" style="margin-top:0">Take a picture of the game's controls screen. The app uses it as context for words and combos.</p>
      <div class="row gap"><label class="primary-btn"><input type="file" id="lphoto" accept="image/*" hidden> Upload a picture</label></div>
      ${learn.pending ? `<div class="learn-pending"><img src="${learn.pending}" alt="Picture waiting to be read"><small>Picture kept. It's read as soon as picture reading is set up.</small></div>` : ""}
      <p class="hint"><b>Picture reading isn't set up yet.</b> ${role.admin ? `Add a key on the <button class="link-btn" data-goto="admin">Admin page</button>.` : "The picture is kept and read once it's set up."}
        Meanwhile, choose a button above and type what it does under “Description”.</p></div>`;
    return;
  }
  if (learn.phase === "reading") {
    el.innerHTML = `<div class="learn-wait"><span class="spinner"></span><div><b>Reading the controls…</b><small class="muted">Usually 10 to 40 seconds.</small></div></div>`;
    return;
  }
  if (learn.phase === "review" && learn.reading) return paintLearnReview(el);
  const ctxs = [...new Set(known.map((x) => x.context))];
  if (!ctxs.includes(learn.ctx)) learn.ctx = ctxs[0] || null;
  el.innerHTML = `
    <div class="field"><p class="hint" style="margin-top:0">Take a picture of the game's controls screen (usually in the pause menu). The app uses it as context for words and combos.</p>
      ${learn.windows.length ? `<select class="select" id="lwin">${learn.windows.map((w) => `<option value="${w.id}">${esc(w.title)}</option>`).join("")}</select>
        <div class="row gap" style="margin-top:8px"><button class="primary-btn" id="lgrab">Grab this window</button><button class="link-btn" id="lrefresh">Refresh list</button></div>` : `<p class="muted tiny">No game windows found. Open the game, then <button class="link-btn" id="lrefresh">refresh</button>.</p>`}
      <div class="row gap" style="margin-top:8px"><label class="${learn.windows.length ? "ghost-btn" : "primary-btn"}"><input type="file" id="lphoto" accept="image/*" hidden> Upload a picture</label><span class="muted tiny">A photo of the screen or a screenshot</span></div>
      ${learn.error ? `<p class="form-error">${esc(learn.error)}</p>` : ""}</div>
    <div class="field"><span class="label">What the app knows about ${esc(draft.game?.name || S.profile.name)}</span>
      ${known.length ? `<div class="group-tabs">${ctxs.map((c) => `<button data-lctx="${esc(c)}" class="${c === learn.ctx ? "on" : ""}">${esc(c)}<small>${known.filter((x) => x.context === c).length}</small></button>`).join("")}</div>
        <div class="learned-rows">${known.filter((x) => x.context === learn.ctx).map((x) => `<div class="lrow"><span class="act-glyph">${gicon(x.button)}${(x.with_buttons || []).map(gicon).join("")}</span><b>${esc(x.action)}</b><small class="muted">${esc(x.shown_as || "")}${x.how && x.how !== "press" ? ` · ${esc(x.how)}` : ""}</small></div>`).join("")}</div>`
        : `<p class="muted tiny">Nothing yet. After the first picture, each button shows what it does, and combos say what they do.</p>`}
      ${lib.controls.length > mine.length ? `<div class="row gap" style="margin-top:8px"><button class="ghost-btn small" id="luselib">Use what's known for this game (${lib.controls.length})</button></div>` : ""}
      <p class="muted tiny">${(lib.references || []).length} picture(s) in this game's controls library. ${role.admin ? `Read by ${esc(learn.key.providers.find((x) => x.id === learn.key.provider)?.name || "")}. <button class="link-btn" data-goto="admin">Change</button>` : ""}</p></div>`;
}
function paintLearnReview(el) {
  const r = learn.reading;
  const ctxs = [...new Set(r.controls.map((x) => x.context))];
  if (!ctxs.includes(learn.ctx)) learn.ctx = ctxs[0] || null;
  const rows = r.controls.map((x, i) => [x, i]).filter(([x]) => x.context === learn.ctx);
  const kept = r.controls.filter((x) => x.keep).length + r.combos.filter((x) => x.keep).length;
  el.innerHTML = `
    ${r.thumb ? `<img class="learn-thumb" src="${r.thumb}" alt="The controls screen that was read">` : ""}
    ${!r.readable ? `<p class="form-error">${esc(r.summary || "This doesn't look like a controls screen.")}</p>` : r.summary ? `<p class="hint">${esc(r.summary)}</p>` : ""}
    ${r.controls.length ? `<div class="field"><span class="label">Controls found (${r.controls.length})</span>
      <div class="group-tabs">${ctxs.map((c) => `<button data-lctx="${esc(c)}" class="${c === learn.ctx ? "on" : ""}">${esc(c)}<small>${r.controls.filter((x) => x.context === c).length}</small></button>`).join("")}</div>
      <div class="review-rows">${rows.map(([x, i]) => `<div class="rrow ${x.keep ? "" : "off"}">
        <input type="checkbox" data-lkeep="${i}" ${x.keep ? "checked" : ""} aria-label="Keep ${esc(x.action)}">
        <span class="act-glyph" title="${esc(x.shown_as)}">${gicon(x.button)}${x.with_buttons.map(gicon).join("")}</span>
        <input class="mini-input" data-laction="${i}" value="${esc(x.action)}" aria-label="Action">
        ${x.with_buttons.length || x.button === "UNKNOWN" ? `<small class="muted">kept as knowledge</small>` : `<input class="mini-input word" data-lword="${i}" value="${esc(x.word)}" placeholder="word" aria-label="Spoken word">`}
      </div>`).join("")}</div></div>` : ""}
    ${r.combos.length ? `<div class="field"><span class="label">Suggested combos</span><div class="review-rows">${r.combos.map((c, i) => `<div class="rrow ${c.keep ? "" : "off"}">
        <input type="checkbox" data-lckeep="${i}" ${c.keep ? "checked" : ""} aria-label="Keep combo ${esc(c.word)}">
        <span class="act-glyph wide">${c.buttons.map(gicon).join("")}</span>
        <span class="grow"><b>“${esc(c.word)}”</b> <small class="muted">${esc(c.does)}${c.mode === "hold" ? " · held" : ""}</small></span></div>`).join("")}</div></div>` : ""}
    <div class="row gap"><button class="primary-btn" id="lsave" ${kept ? "" : "disabled"}>Save ${kept} to this game</button><button class="ghost-btn" id="lcancel">Discard</button></div>`;
}
async function readControls(body) {
  learn = { ...learn, phase: "reading", error: "" };
  paintLearnTab();
  try {
    const r = await api("controls/read", { ...body, labels: allLabels() });
    r.controls.forEach((x) => { x.keep = x.button !== "UNKNOWN" || x.with_buttons.length > 0; });
    r.combos.forEach((x) => { x.keep = true; });
    learn = { ...learn, phase: "review", reading: r, ctx: null };
  } catch (e) {
    learn = { ...learn, phase: "idle", error: e.message };
  }
  paintLearnTab();
}
async function saveLearned() {
  const r = learn.reading;
  if (dirty) await saveNow();
  const picks = { controls: r.controls.filter((x) => x.keep), combos: r.combos.filter((x) => x.keep) };
  const res = await act("controls/apply", { id: S.profile.id, picks, reference: r.reference });
  learn = { ...learn, phase: "idle", reading: null, ctx: null };
  learn.library = await get("controls/library").catch(() => learn.library);
  toast(`Saved. ${res.words.length} new word${res.words.length === 1 ? "" : "s"}, ${res.combos.length} combo${res.combos.length === 1 ? "" : "s"}.`);
  dirty = false;
}
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (!learn.reading && t.id !== "lphoto") return;
  if (t.dataset.lkeep !== undefined) { learn.reading.controls[+t.dataset.lkeep].keep = t.checked; return paintLearnTab(); }
  if (t.dataset.lckeep !== undefined) { learn.reading.combos[+t.dataset.lckeep].keep = t.checked; return paintLearnTab(); }
  if (t.dataset.laction !== undefined) learn.reading.controls[+t.dataset.laction].action = t.value.trim();
  if (t.dataset.lword !== undefined) learn.reading.controls[+t.dataset.lword].word = cleanWord(t.value);
  if (t.id === "lphoto" && t.files[0]) {
    const f = t.files[0];
    if (f.size > 25e6) return toast("That picture is too big (25 MB at most).", true);
    const data = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(f); });
    if (!learn.key?.ready) { learn.pending = data; return paintLearnTab(); }
    readControls({ source: "photo", data });
  }
});



// ---------------------------------------------------------------- filling text boxes by voice
// Select a text box while steering: the app listens for free speech and types it in.
// "delete" removes the last word, "clear" empties it, "done" confirms (like Enter), "cancel" undoes.
let dict = null;
const NUMBER_WORDS = { zero: "0", oh: "0", one: "1", two: "2", to: "2", too: "2", three: "3", four: "4", for: "4", five: "5",
  six: "6", seven: "7", eight: "8", ate: "8", nine: "9" };
function dictKind(el) {
  if (el.inputMode === "numeric" || el.type === "number") return "digits";
  if (el.matches("[data-lword], .word, .way-word, #addWord, #addStop, #comboWord, #cStep, #cSleep, #cWake, #cApp, #keyInput")) return "word";
  return "text";
}
function startDictation(el) {
  el.focus({ preventScroll: true });
  dict = { el, before: el.value, kind: dictKind(el) };
  api("dictate", { on: true }).catch(() => {});
  toast(dict.kind === "digits" ? "Say the numbers, then “done”." : "Say the text, then “done”.");
}
function onDictation(d) {
  if (!dict || !dict.el.isConnected) return;
  const el = dict.el;
  if (d.cmd === "cancel") { el.value = dict.before; }
  else if (d.cmd === "clear") { el.value = ""; }
  else if (d.cmd === "delete") { el.value = dict.kind === "digits" ? el.value.slice(0, -1) : el.value.replace(/\s*\S+\s*$/, ""); }
  else if (d.text) {
    let t = d.text.trim();
    if (el.dataset.fresh !== undefined) { el.value = ""; delete el.dataset.fresh; }      // a suggested name: speaking replaces it
    if (dict.kind === "digits") t = t.split(/\s+/).map((w) => NUMBER_WORDS[w] ?? (/^\d+$/.test(w) ? w : "")).join("");
    if (dict.kind === "word") t = t.replace(/[^a-z' ]/g, "").trim();
    el.value = dict.kind !== "digits" && el.value ? `${el.value} ${t}` : el.value + t;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  $("#srLive").textContent = el.value || "empty";
  if (d.cmd === "done") {
    const target = el;
    dict = null;
    target.dispatchEvent(new Event("change", { bubbles: true }));
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    setTimeout(() => ensureVF(), 80);
  } else if (d.cmd === "cancel") {
    dict = null;
  }
}

// ---------------------------------------------------------------- recommended combos
// When a game is picked the app researches it in the background and suggests combos that fit
// this player's setup (voice only or face, words in use, combos already made).
async function loadInsights(id) {
  insights = { id, running: false, result: null, focus: insights?.id === id ? insights.focus : "" };
  const r = await get(`insights?id=${encodeURIComponent(id)}`).catch(() => null);
  if (!r || !S || S.profile.id !== id) return;
  insights = { ...insights, id, running: r.running, result: r.result };
  paintCombos();
}
// Only the button and the text box (Daniel, 28 Dec 2026). Found combos appear under them with an Add button; everything else is a toast.
function openRecs() {
  // Only ideas this controller can actually do, and only for the game this profile is set to.
  const r = insights.result, g = draft.game;
  if (!r || r.error || (r.game && g?.name && r.game !== g.name)) return [];
  return (r.recommendations || []).filter((x) => !(draft.combos || {})[x.word] && comboFits(x));
}
function recsHtml() {
  return `<section class="card recs" aria-label="Find new combos">
    <input class="text-input recs-focus" id="recsFocus" type="text" maxlength="200" autocomplete="off" value="${esc(insights.focus || "")}"
      placeholder="Optional, e.g. fighting, climbing" aria-label="What kind of combos to look for (optional)">
    <button class="ghost-btn" id="recsRefresh" ${insights.running ? "disabled" : ""}>${insights.running ? `<span class="spinner"></span> Finding…` : "Find combos"}</button>
  </section>`;
}
// A TikTok search for a move of the game: where there is no picked video, and for the game's own combos.
function videoSearch(move) {
  const game = draft.game?.name || "";
  return move && game ? `${game} ${move}`.replace(/[:“”"]/g, "").slice(0, 160) : "";
}

// ---- the feeds (my combos, recommended, from the game): one combo per screen, swiped like TikTok, the one in view playing by itself.
// The video plays in TikTok's own player (their documented iframe), silent: the app is listening for words. Under it,
// and wherever there is no video or no internet, the controller plays the combo.
const CLIP = /^@([\w.-]{1,40})\/(\d{15,22})$/;
// Picked by hand and watched in TikTok's player (28 Dec 2026), for moves research often recommends. Research finds the others.
const PICKED_CLIPS = [
  [/tears of the kingdom/i, [[/\bfus(e|ing)\b/i, "@videogamer/7232298201900944667"], [/parry|bash|shield|guard/i, "@gthedino/7278702903982951685"],
    [/flurry/i, "@samsaklele/7502447213688196360"], [/paraglid|glide/i, "@apdrop/7237491539084201259"]]],
];
function clipFor(x) {
  const m = CLIP.exec(x.clip || "") || CLIP.exec((PICKED_CLIPS.find(([g]) => g.test(draft.game?.name || ""))?.[1] || []).find(([w]) => w.test(`${x.word} ${x.video || ""} ${x.does}`))?.[1] || "");
  return m ? { by: m[1], id: m[2], url: `https://www.tiktok.com/@${m[1]}/video/${m[2]}` } : null;
}
let clipNow = null, clipRun = 0, clipStopped = false;
// Three simple combos that every controller can do, for a game that has none yet: something to watch, add and change.
function starterCombos() {
  const bs = C.buttonsFor(cons()), go = ["LSTICK", "DPAD"].find((x) => bs.includes(`${x}_RIGHT`)), a = bs.includes("A") ? "A" : bs[0], b = bs.includes("B") ? "B" : a, press = (...buttons) => ({ buttons, ms: 120 }), gap = { buttons: [], ms: 120 };
  const list = [["double", `Press ${plainName(a)} twice, quickly`, [press(a), gap, press(a)]], ["leap", `Go right and press ${plainName(a)}`, [{ buttons: [`${go}_RIGHT`], ms: 300 }, press(`${go}_RIGHT`, a)]],
    ["spin", `Circle round, then press ${plainName(b)}`, [...["LEFT", "DOWN", "RIGHT", "UP"].map((d) => press(`${go}_${d}`)), press(b)]]];
  return list.filter(([w]) => added(w) || !allWords().has(w)).map(([word, does, steps]) => ({ id: word, word, name: word, does, mode: "sequence", buttons: [], steps, from: "start", add: true })).filter((x) => go && comboFits(x));
}
function feedItems() {
  const r = insights.result, g = draft.game;
  if (insights.running || !r || r.error || (r.game && g?.name && r.game !== g.name)) return [];
  return (r.recommendations || []).filter(comboFits);
}
const added = (w) => !!(draft.combos || {})[w];
// The same button before and after, so the voice highlight stays on it.
function clipAdded(c) {
  const w = c.dataset.word, on = added(w), b = $(".clip-add", c);
  if (!b) return;
  b.classList.toggle("on", on); $("b", b).textContent = on ? "✓" : "＋"; $("span", b).textContent = on ? "Added" : "Add";
  b.toggleAttribute("data-addrec", !on); if (!on) b.dataset.addrec = w;
  b.setAttribute("aria-label", on ? `${w} is added` : `Add combo ${w}`);
}
// The one most in view plays, once the page has come to rest on it.
let clipWait = 0;
const clipSeen = new IntersectionObserver((es) => {
  for (const e of es) e.target.seen = e.intersectionRatio;
  clearTimeout(clipWait); clipWait = setTimeout(() => {
    let c = clipNow?.isConnected && clipNow.seen >= .6 ? clipNow : null;
    for (const x of $$("#comboLib .clip")) if (x.seen >= .6 && x.seen > (c?.seen || 0)) c = x;
    if (c !== clipNow) startClip(c);
  }, 140);
}, { threshold: [0, .3, .6, .8, 1] });
// Controllers are drawn before their card comes into view.
const clipNear = new IntersectionObserver((es) => { for (const e of es) { const pad = $(".clip-pad", e.target); if (e.isIntersecting && !pad.firstChild) drawPadInto(pad); } }, { rootMargin: "900px 0px" });
function startClip(c, asked) { stopClip(); clipNow = c; playClip(asked); }
// Redraws a feed only when its combos changed: a video that is moved or redrawn starts over.
function paintFeed(box, items) {
  const key = JSON.stringify([S.profile.id, cons(), items]);
  if (box.dataset.key === key) return $$(".clip", box).forEach(clipAdded);
  if (clipNow && box.contains(clipNow)) { stopClip(); clipNow = null; }
  for (const c of $$(".clip", box)) { clipSeen.unobserve(c); clipNear.unobserve(c); }
  box.dataset.key = key; box.classList.toggle("hidden", !items.length);
  const cover = gameGroups().find((g) => g.key === playingKey())?.cover;
  box.innerHTML = items.map((x) => {
    const v = clipFor(x), q = x.search ? videoSearch(x.video || x.does) : "";
    const open = v ? `href="${v.url}" data-clipopen="${v.id}" data-by="${esc(v.by)}"` : q ? `href="https://www.tiktok.com/search?q=${encodeURIComponent(q)}" data-video="${esc(q)}"` : "";
    return `<article class="clip" data-id="${esc(x.id)}" data-word="${esc(x.word || x.name)}" ${v ? `data-clip="${v.id}"` : ""} aria-label="${esc(x.word || x.name)}${x.does ? `: ${esc(x.does)}` : ""}">
      <canvas class="clip-back" width="48" height="64"></canvas><div class="clip-pad" data-console="${cons()}" aria-hidden="true"></div><div class="clip-video"></div>${x.from ? `<span class="clip-from">${{ you: "Yours", game: "From the game", start: "To start with" }[x.from]}</span>` : ""}
      <div class="clip-text"><div class="lib-word">${x.word ? `“${esc(x.word)}”` : esc(x.name)}</div>${x.does && x.does.toLowerCase() !== (x.word || x.name).toLowerCase() ? `<div>${esc(x.does)}</div>` : ""}<div class="btns seq">${comboSymbols(x)}</div>
        ${x.note ? `<p class="clip-note">${esc(x.note)}</p>` : ""}</div>
      <div class="clip-side">${x.add ? `<button class="clip-act clip-add"><b></b><span></span></button>` : ""}
        ${(x.acts || []).map(([attr, icon, say]) => `<button class="clip-act" ${attr} aria-label="${say === "I have it" ? `I have what ${esc(x.name)} needs` : `${say} ${esc(x.name)}`}"><b aria-hidden="true">${icon}</b><span>${say}</span></button>`).join("")}
        <button class="clip-act" data-clipstop><b></b><span></span></button>
        ${open ? `<a class="clip-act" ${open} target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(x.word || x.name)} on TikTok"><b>↗</b>TikTok</a>` : ""}</div>
    </article>`;
  }).join("");
  $$(".clip", box).forEach((c, i) => { c.combo = items[i]; clipAdded(c); clipButton(c, false); clipSeen.observe(c); clipNear.observe(c); });
  // Behind each card the game's cover, as a few soft dots of colour: a real blur would be worked out again while scrolling.
  if (cover && items.length) { const img = new Image(); img.onload = () => { for (const k of $$(".clip-back", box)) { const g = k.getContext("2d"); g.filter = "blur(4px)"; g.drawImage(img, -4, -4, k.width + 8, k.height + 8); } }; img.src = cover; }
}
// One whole combo is always in view: a card is as tall as the room under the tabs, above the bars at the bottom.
function fitClips() {
  const lib = $("#comboLib"), rail = $(".rail").getBoundingClientRect(), bar = $("#voiceBar").getBoundingClientRect();
  const wide = innerWidth > 760, page = wide ? $("main").getBoundingClientRect().bottom : rail.top;      // on a phone the pages lie over the bottom of the screen
  const end = Math.min(innerHeight, page, bar.height ? bar.top : innerHeight);
  document.documentElement.style.setProperty("--dock-h", `${Math.max(0, Math.round((wide ? Math.min(innerHeight, page) : innerHeight) - end))}px`);
  const first = lib.checkVisibility() && $(".clips:not(.hidden)", lib);
  if (first) lib.style.setProperty("--clip-h", `${Math.round(end - 12 - (first.getBoundingClientRect().top + scrollY + $("#view-controls").scrollTop))}px`);
}
addEventListener("resize", fitClips);
// Brings one of the player's combos into view; it plays by itself there.
function goClip(w) {
  const c = $$("#myFeed .clip").find((x) => x.dataset.id === w); if (!c) return null;
  c.scrollIntoView({ block: "start", behavior: clipsQuiet() ? "auto" : "smooth" });
  return c;
}
const clipsQuiet = () => document.hidden || document.documentElement.classList.contains("resting") || localStorage.getItem("skinMotion") === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
function clipButton(c, on) {
  const b = $("[data-clipstop]", c); if (!b) return;
  $("b", b).textContent = on ? "❚❚" : "▶"; $("span", b).textContent = on ? "Pause" : "Preview"; b.setAttribute("aria-label", `${on ? "Pause" : "Preview"} ${c.dataset.word}`);
}
function stopClip() {
  clipRun++;
  if (!clipNow) return;
  $(".clip-video", clipNow).replaceChildren(); clipNow.classList.remove("on");
  $$(".clip-pad .btn", clipNow).forEach((g) => g.classList.remove("down")); $$(".clip-pad .stick-cap", clipNow).forEach((g) => g.setAttribute("transform", ""));
  clipButton(clipNow, false);
}
function playClip(asked = false) {
  const c = clipNow; if (!c) return;
  if (clipStopped || (!asked && clipsQuiet())) return clipButton(c, false);
  clipButton(c, true);
  const run = ++clipRun;
  if (c.dataset.clip && !window.PREVIEW) {
    const f = document.createElement("iframe");
    f.src = `https://www.tiktok.com/player/v1/${c.dataset.clip}?autoplay=1&muted=1&loop=1&controls=0&play_button=0&rel=0&description=0&music_info=0`;
    f.allow = "autoplay; encrypted-media"; f.tabIndex = -1; f.title = `Video of ${c.dataset.word}`;
    $(".clip-video", c).replaceChildren(f);
    setTimeout(() => { if (run === clipRun && !c.classList.contains("on")) f.remove(); }, 12000);      // no internet, or TikTok says no: the controller goes on
  }
  demoClip(c, c.combo, run);
}
async function demoClip(c, x, run) {
  if (!x) return;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), live = () => run === clipRun && c.isConnected && !c.classList.contains("on");
  while (live()) {
    for (const [buttons, ms] of comboTimeline(x)) {
      $$(".clip-pad .btn", c).forEach((g) => g.classList.toggle("down", buttons.includes(g.dataset.btn)));
      const down = new Set(buttons);
      for (const [prefix, thumb] of [["LSTICK", "LEFT_THUMB"], ["RSTICK", "RIGHT_THUMB"]]) { const [dx, dy] = stickOffset(prefix, down); $(`.clip-pad .stick-cap[data-btn="${thumb}"]`, c)?.setAttribute("transform", `translate(${dx} ${dy})`); }
      await wait(ms * 1.6); if (!live()) return;
      $$(".clip-pad .btn", c).forEach((g) => g.classList.remove("down"));
      await wait(160); if (!live()) return;
    }
    await wait(900);
  }
}
addEventListener("message", (e) => {
  const f = clipNow && $("iframe", clipNow), d = e.data;
  if (!f || e.origin !== "https://www.tiktok.com" || e.source !== f.contentWindow || !d?.["x-tiktok-player"]) return;
  const say = (type) => f.contentWindow.postMessage({ type, "x-tiktok-player": true }, "https://www.tiktok.com");
  if (d.type === "onPlayerReady") { say("mute"); say("play"); }
  else if (d.type === "onStateChange" && d.value === 1) { say("mute"); clipNow.classList.add("on"); }
  else if (d.type === "onPlayerError" || d.type === "onError") { const c = clipNow; f.remove(); if (c.classList.contains("on")) { c.classList.remove("on"); demoClip(c, c.combo, ++clipRun); } }
});
// Behind a game, or in another window, nothing plays.
for (const w of ["blur", "focus"]) addEventListener(w, () => { if (!window.PREVIEW && clipNow) setTimeout(() => { stopClip(); if (w === "focus") playClip(); }, 0); });
document.addEventListener("visibilitychange", () => { if (clipNow) { stopClip(); playClip(); } });
// The answer to a press on Research, said once.
function recsDone() {
  if (!insights.asked || insights.running) return;
  insights.asked = false;
  if (insights.result?.error) return toast("That didn't finish. Try again.", true);
  const n = openRecs().length;
  toast(n ? `${n} combo${n === 1 ? "" : "s"} to add` : "No new combos found");
}
function addRecommendation(word, sure = false) {
  const start = starterCombos().find((r) => r.word === word), x = (insights.result?.recommendations || []).find((r) => r.word === word) || start;
  if (!x) return;
  if (!sure && !allWords().has(word)) return withWord(word, () => addRecommendation(word, true));
  if (allWords().has(word)) return toast(`“${word}” is already used by another command.`, true);
  const entry = { buttons: x.buttons, mode: x.mode, group: x.context && x.context !== "General" ? x.context : "", does: x.does, ...(x === start ? {} : { source: "official" }) };
  if (x.mode === "sequence") entry.steps = x.steps;
  draft.combos = draft.combos || {};
  draft.combos[word] = entry;
  toast(`Added “${word}”`);
  scheduleSave(); paintCombos(); paintCheatSheet();
}

// ---------------------------------------------------------------- admin and player
// The app opens for the player. The admin (who sets it up) unlocks the set-up parts.
async function loadRole() {
  role = await get("admin/status").catch(() => role);
  paintRole();
}
function paintRole() {
  document.body.classList.toggle("admin", !!role.admin);
  const box = $("#adminBox");
  if (box) {
    box.innerHTML = role.admin
      ? `<p class="hint" style="margin-top:0">Admin is unlocked. Set-up pages are showing.</p><div class="row gap"><button class="ghost-btn" data-goto="admin">Open Admin</button><button class="ghost-btn" id="adminLock">Lock admin</button></div>`
      : "";
  }
  $("#adminCard").hidden = !role.admin;
  if (!role.admin && $("#view-admin")?.classList.contains("active")) show("play");
  if (role.admin) { paintAdmin(); loadCloud(); if (learn.key && !learn.key.providers?.[0]?.get_key) { learn.key = null; } }
  else if (learn.key?.providers?.[0]?.get_key) learn.key = null;
  if (draft) { paintLearnTab(); paintMyGames(); }
}
async function unlockAdmin(pin) {
  if (pin === undefined && role.has_pin) {
    $("#dialog").classList.remove("hidden");
    $("#dialogBody").innerHTML = `<h2>Admin PIN</h2><div class="field"><input class="text-input" id="adminPin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN"></div>
      <div class="row gap"><button class="primary-btn" id="adminUnlockGo">Unlock</button><button class="ghost-btn" data-close>Cancel</button></div>`;
    $("#adminPin").focus();
    $("#adminPin").addEventListener("keydown", (e) => { if (e.key === "Enter") unlockAdmin(e.target.value); });
    return;
  }
  try { role = await act("admin/unlock", { pin: pin || "" }); } catch { return; }
  closeDialog();
  paintRole();
  show("admin");
}
function paintKeys() { paintLearnTab(); paintAdminKeys(); }
async function paintAdmin() {
  if (!role.admin) return;
  if (!learn.key?.providers?.[0]?.get_key) learn.key = await get("vision/status").catch(() => learn.key);
  paintAdminKeys();
  paintMgba();
  $("#pinState").textContent = role.has_pin ? "A PIN is set. Leave the box empty and save to remove it." : "No PIN yet: anyone can open Admin from Settings.";
}
function paintAdminKeys() {
  const el = $("#adminKeys");
  if (!el || !learn.key?.providers) return;
  const prov = learn.keyFor || learn.key.provider;
  const info = learn.key.providers.find((x) => x.id === prov);
  if (!info) return;
  el.innerHTML = `<p class="hint" style="margin-top:0">Reads pictures of a game's controls screen (bottom of Controls) and researches each game for recommended combos. Groq is free and doesn't train on what is sent. Claude is paid, most accurate, and searches the web when researching.</p>
    <div class="seg">${learn.key.providers.map((x) => `<button data-lprov="${x.id}" class="${x.id === prov ? "on" : ""}"><b>${esc(x.name)}</b><span>${x.id === learn.key.provider ? "In use · " : ""}${x.saved ? `Key saved ${esc(x.hint || "")}` : "No key yet"}</span></button>`).join("")}</div>
    ${info.saved ? `<div class="row gap" style="margin-top:10px">${prov !== learn.key.provider ? `<button class="primary-btn" data-luse="${prov}">Use ${esc(info.name.split(" (")[0])}</button>` : ""}<button class="link-btn" id="lforget">Remove this key</button></div>` : `
    <div class="field" style="margin-top:10px"><label for="akey">${esc(info.name.split(" (")[0])} key</label>
      <input class="text-input" id="akey" type="password" placeholder="${prov === "groq" ? "gsk_…" : "sk-ant-…"}" autocomplete="off">
      <small>Get one at <a href="${esc(info.get_key)}" target="_blank" rel="noopener">${esc(info.get_key.replace("https://", ""))}</a>. It stays on this computer, in the settings folder.</small></div>
    <div class="row gap"><button class="primary-btn" id="akeySave">Save key</button></div>`}`;
}

// ---------------------------------------------------------------- Google sign-in
// Each person signs in with their Gmail once; profiles and their own preferences are saved in
// the household's Google Cloud project and follow them to any computer. The first person to sign
// in is the admin; the admin invites the player by Gmail address.
let cloud = { configured: false, signed_in: false };
let cloudMembers = [];
function ago(t) {
  if (!t) return "not yet";
  const s = Math.max(0, Date.now() / 1000 - t);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t * 1000).toLocaleDateString();
}
async function loadCloud() {
  cloud = await get("cloud/status").catch(() => cloud);
  if (role.admin && cloud.signed_in) cloudMembers = (await get("cloud/members").catch(() => ({}))).members || [];
  paintCloud();
}
function paintCloud() {
  const box = $("#accountBox");
  const badge = $("#accountRole");
  if (box) {
    const err = cloud.error ? `<p class="form-error">${esc(cloud.error)}</p>` : "";
    if (!cloud.configured) {
      box.innerHTML = `<p class="hint" style="margin-top:0">Sign-in with Google isn't switched on yet. The admin turns it on once, then everyone's settings follow them to any computer.</p>`;
    } else if (cloud.signed_in) {
      box.innerHTML = `<p style="margin:0 0 4px"><b>${esc(cloud.name || cloud.email)}</b></p>
        <p class="muted tiny" style="margin:0 0 10px">${esc(cloud.email || "")} · ${cloud.syncing ? "Saving…" : `Saved to the cloud ${esc(ago(cloud.synced))}`}</p>
        <p class="hint">Profiles and your own settings are saved to your Google account and come back on any computer you sign in on.</p>${err}
        <div class="row gap"><button class="ghost-btn" id="cloudSync">Save now</button><button class="link-btn" id="cloudOut">Sign out</button></div>`;
    } else if (cloud.pending) {
      box.innerHTML = `<p class="hint" style="margin-top:0"><b>Finish signing in in the browser window that just opened.</b> This page updates by itself when you're done.</p>${err}
        <div class="row gap"><button class="ghost-btn" id="cloudIn">Open the sign-in page again</button></div>`;
    } else {
      box.innerHTML = `<p class="hint" style="margin-top:0">Sign in with your Gmail to keep your profiles and settings on every computer.</p>${err}
        <button class="primary-btn" id="cloudIn">Sign in with Google</button>`;
    }
  }
  if (badge) {
    badge.classList.toggle("hidden", !cloud.signed_in);
    badge.textContent = cloud.role === "admin" ? "Admin" : "Player";
  }
  paintCloudAdmin();
}
function paintCloudAdmin() {
  const el = $("#cloudAdmin");
  if (!el || !role.admin) return;
  const c = cloud.config || {};
  const fields = [["project_id", "Google Cloud project ID", "my-project-123"], ["api_key", "Firebase Web API key", "AIza…"],
    ["client_id", "OAuth client ID (Desktop app)", "…apps.googleusercontent.com"], ["client_secret", "OAuth client secret", "GOCSPX-…"]];
  const setUp = cloud.configured
    ? `<p class="hint" style="margin-top:0"><b>Sign-in is switched on</b>${cloud.project_id ? ` (project ${esc(cloud.project_id)})` : ""}. To change a value, type it below; empty boxes keep what is saved.</p>`
    : `<p class="hint" style="margin-top:0">Uses one Google Cloud project with Firebase sign-in and a Firestore database. The four values come from that project (see docs/CLOUD_SETUP.md). They stay on this computer, in the settings folder.</p>`;
  const people = !cloud.signed_in ? `<p class="muted tiny">Sign in on the Settings page with your own Gmail first: the first person to sign in becomes the admin.</p>`
    : cloud.role !== "admin" ? `<p class="muted tiny">You are signed in as a player, so you can't invite people.</p>`
    : `<div class="field" style="margin-top:14px"><label for="inviteEmail">Invite the player (their Gmail address)</label>
        <input class="text-input" id="inviteEmail" type="email" autocomplete="off" placeholder="name@gmail.com"></div>
      <div class="row gap"><button class="primary-btn" id="cloudInvite">Invite</button></div>
      <ul class="member-list">${cloudMembers.map((m) => `<li><b>${esc(m.name || m.email)}</b>${m.name ? `<span class="muted tiny">${esc(m.email || "")}</span>` : ""}<span class="badge soft">${m.role === "admin" ? "Admin" : "Player"}</span></li>`).join("")}</ul>`;
  el.innerHTML = `${setUp}
    <details ${cloud.configured ? "" : "open"}><summary>Project values</summary>
      ${fields.map(([k, label, ph]) => `<div class="field"><label for="cc_${k}">${esc(label)} ${c[k] ? "· saved" : ""}</label>
        <input class="text-input" id="cc_${k}" type="${k === "project_id" ? "text" : "password"}" autocomplete="off" placeholder="${esc(ph)}"></div>`).join("")}
      <div class="row gap"><button class="ghost-btn" id="cloudSave">Save values</button></div>
    </details>${people}`;
}

// ---------------------------------------------------------------- emulator set-up
// The app writes mGBA's button mapping for the virtual controller, so nothing is mapped twice.
async function paintMgba(result) {
  const box = $("#mgbaBox");
  if (!box) return;
  const out = draft.output?.controller;
  if (out === "keyboard") {
    box.innerHTML = `<p class="hint" style="margin:0">Keyboard keys use mGBA's own default keys, so there is nothing to map.</p>`;
    return;
  }
  const st = result || await get("emulator/mgba").catch(() => null);
  if (!st || !$("#mgbaBox")) return;
  const btn = `<button class="${st.done ? "ghost-btn small" : "primary-btn"}" data-action="mgba">${st.done ? "Set up again" : "Set up mGBA for me"}</button>`;
  $("#mgbaBox").innerHTML = st.done
    ? `<p class="hint" style="margin:0 0 8px"><b>mGBA is set up.</b> No button mapping needed inside mGBA. ${esc(st.mapping)}.</p>${btn}`
    : `<p class="hint" style="margin:0 0 8px">One click maps the virtual controller in mGBA (${esc(st.mapping)}), so you don't map anything inside mGBA.
        ${st.running ? "<b>Close mGBA first:</b> it saves its own settings when it closes." : st.found ? "" : "mGBA's settings weren't found yet; this creates them for its next start."}</p>${btn}`;
}

// ---------------------------------------------------------------- Play: choose a console
// The hexagon on the home page (skins.js) picks the console: Find a game and My Games both follow it.
// Only the chosen console's own games: the server says which consoles each profile's game belongs to.
// The game as that console has it (its profiles for it only), or null if it has none there.
function forShelf(g) {
  const c = myFilter.console;
  if (!c) return g;
  const own = g.profiles.filter((p) => p.consoles.includes(c));
  return own.length ? { ...g, profiles: own, console: own[0].console, playing: own.some((p) => p.id === S.profile.id) } : null;
}
const consoleName = (c) => C.CONSOLES[c].name.replace(" / PC", "");   // on Play a console is only itself
function openMoreGames(open) {
  $(".find-card").classList.toggle("open", open); $("#moreGames").setAttribute("aria-expanded", String(open));
  if (!open && findQ) { findQ = $("#findGame").value = ""; findGames(""); }
  if (open) $(".find-card").scrollIntoView({ block: "nearest", behavior: "smooth" });
}
window.openMoreGames = openMoreGames;
window.useProfile = (id) => (S?.profile?.id === id ? null : act("profile/use", { id }));
function pickConsole(c) {
  if (c !== myFilter.console) { openKey = null; openMoreGames(false); }
  myFilter.console = findCons = c;
  $("#findGame").placeholder = c ? `Search ${consoleName(c)} games` : "Search every game by name";
  paintMyGames(); findGames(findQ);
}

// ---------------------------------------------------------------- Play: find a game, My Games
// Search every game (IGDB list, or the built-in one until it is published). Picking a game asks
// only for its own platforms, then the real controller for that platform, and adds it to My Games.
let findQ = "", findHits = [], findTimer = null, findCons = null, findAll = false;
function cover(g) {
  const art = !g.cover && window.Skins?.madeArt(g.name);   // looks with big pictures draw one when there is no box art
  if (art) return `<span class="made" data-name="${esc(g.name)}" style="background-image:url(${art})"></span>`;
  return g.cover ? `<img src="${esc(g.cover)}" alt="" loading="lazy">` : blankCover(g.name);
}
// The big tiles of a console look: the whole box, so the game's own logo always shows, on a soft copy of itself.
function tilePic(g) {
  if (!window.Skins?.skin) return cover(g);
  const k = boxOf(g), band = LOGOS.includes(k) ? `<img src="${window.PREVIEW ? "" : "/"}static/logos/${k}.svg" alt="">` : `<b>${esc(k)}</b>`, box = (inner) => `<span class="art box-${LOGOS.includes(k) ? k : "other"}">${inner}<span class="box-band">${band}</span></span>`;
  if (!g.cover) return box(window.Skins.madeArt(g.name) || !g.profiles ? cover(g) : `<span class="mg-pic" data-name="${esc(g.name)}">${C.renderController(g.console)}</span>`);
  const own = /\/covers\/(\w+)\.jpg$/.exec(g.cover)?.[1], better = !window.PREVIEW && SHARP[own];
  const src = esc(better ? `${IGDB_BIG}${better}.jpg` : g.cover.replace(/^.*\/t_cover_small\//, IGDB_BIG)), was = better ? ` data-was="${esc(g.cover)}"` : "";
  return box(`<img class="art-back" src="${src}"${was} alt="" loading="lazy"><img class="art-front" src="${src}"${was} alt="" loading="lazy">`);
}
// Every game's box carries its console's logo, where the real boxes have it (Daniel, 28 Dec).
const LOGOS = ["gba", "gbc", "gb", "n64", "gamecube", "switch", "switch2", "ps5", "ps4", "xbox", "3ds", "ds"];
const BOXES = { "switch 2": "switch2", xone: "xbox", "xbox one": "xbox", "series x|s": "xbox", gbasp: "gba", playstation: "ps5" };
function boxOf(g) {
  const all = (g.platforms || []).filter((p) => p.supported), p = all.find((x) => findCons && x.shelf?.includes(findCons)) || all.find((x) => x.shelf?.length) || all.find((x) => x.short === "PC") || all[0];
  const name = g.profiles ? g.profiles[0].platform || g.console : p?.short || p?.name || "", k = name.toLowerCase();
  return BOXES[k] || (LOGOS.includes(k) ? k : g.profiles && k === "xbox" ? "xbox" : name);
}
// The pictures shipped with the app are small, so a game's logo looks soft on a big tile: the same game's box art
// at full size comes from IGDB, and the shipped one stays for when there is no internet.
const IGDB_BIG = "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/";
const SHARP = {"firered": "co1ziq", "kirby_am": "co1w9u", "kirby_nidl": "co1wcd", "mlss": "coba9f", "barbie": "co6t4s", "ladx": "co4o47", "ages": "co2tw1", "seasons": "co2tw0", "minish": "co3nsk", "totk": "co5vmg", "oot": "co3nnx", "soh": "co3nnx", "yoshi": "co779t", "shrek2": "co6h0j", "fe7": "cobbmr"};
document.addEventListener("error", (e) => { const was = e.target.dataset?.was; if (was) { delete e.target.dataset.was; e.target.src = was; } }, true);
// No box art yet: the first letter, plus the name and a colour of its own for looks with big tiles.
function blankCover(name) {
  const h = [...(name || "?")].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7);
  return `<span class="cover-blank" style="--h:${h}" data-name="${esc(name || "?")}">${esc((name || "?")[0])}</span>`;
}
// Only Game Boy games open so far: the app starts them in mGBA (roms.py). Said plainly, with who can do something about it.
const OPENS = ["gba", "gbasp", "gbc"];
const canOpen = (c) => !c || OPENS.includes(c);
const addFile = () => document.body.classList.contains("admin") ? "Put the game file in the games folder." : "Ask the admin to put the game file in the games folder.";
const noGames = (c) => canOpen(c) ? `No ${c ? `${consoleName(c)} ` : ""}games here yet. ${addFile()}` : `${consoleName(c)} games can’t be played here yet.`;
const myFilter = { console: "", q: "" };
function paintMyGames() {
  const box = $("#myGames");
  if (!box || !S) return;
  // Only real games: starter profiles with no game picked stay on the Profiles page.
  // One entry per game. A game can have several profiles (one per player or set-up).
  // Daniel: only games whose ROM file is on this computer. The rest keep their profiles (Profiles page).
  const lib = S.library || { games: {}, unmatched: [] };
  const games = gameGroups().filter((g) => lib.games[g.name]);
  const toSetUp = lib.unmatched || [];
  const q = myFilter.q.toLowerCase();
  const shown = games.map(forShelf).filter((g) => g && (!q || g.name.toLowerCase().includes(q)));
  $("#myGamesSearch").hidden = !shown.length && !q;      // nothing to search in
  // The game being played first.
  const all = [...shown].sort((a, b) => b.playing - a.playing);
  // Every game that is here, no "Show more": only games with their game file are listed, so few.
  const max = 200, list = all.slice(0, max);
  box.innerHTML = list.map((g) => {
    return `<div class="my-game ${g.playing ? "sel" : ""}" data-mgid="${esc(g.key)}" role="option" aria-selected="${g.playing}">
      <button class="gp-item mg-main" data-mygame="${esc(g.key)}" aria-label="${esc(g.name)}: choose a profile">
        ${tilePic(g)}
        <span class="grow"><b>${esc(gameTitle(g.name))}</b>${tileNote([twinConsole(g, all), g.profiles.length > 1 && `${g.profiles.length} profiles`])}</span>
        ${g.playing ? `<span class="tag">Last used</span>` : ""}</button>
    </div>`;
  }).join("") + (all.length > max ? `<button class="ghost-btn small find-more" data-mgmore>Show ${all.length - max} more</button>` : "")
    + (myFilter.console ? "" : toSetUp.filter((r) => !q || r.name.toLowerCase().includes(q)).map((r) => `<div class="my-game">
      <button class="gp-item mg-main blocked" disabled aria-disabled="true" aria-label="${esc(r.name)}: ${NEEDS_ADDING}">
        ${blankCover(r.name)}
        <span class="grow"><b>${esc(r.name)}</b><small class="muted">Game file found · no profile yet</small></span>
        <span class="tag soft">${NEEDS_ADDING}</span></button></div>`).join(""))
    || `<p class="muted">${!lib.folder_ok ? "No games folder yet. The admin picks it on the Admin page, under Games on this computer."
      : myFilter.q && games.length ? "No games match."
      : window.Skins?.picks() ? "" : esc(noGames(myFilter.console))}</p>`;      // there the big title says it
  window.Skins?.feature();
}
// Two games with the same name ("Ocarina of Time" on Nintendo 64 and GameCube) say which console each one is for.
const twinConsole = (g, list) => (list.some((x) => x !== g && gameTitle(x.name) === gameTitle(g.name)) ? consoleName(g.console) : "");
// Profiles grouped by game. A profile with no game (a starter set-up) is its own entry only
// while it is the one in use.
// The small line under a game: only what isn't clear already.
const tileNote = (parts) => { const t = parts.filter(Boolean).join(" · "); return t ? `<small class="muted">${esc(t)}</small>` : ""; };
function gameKey(p) { return p.game ? `g:${p.game}` : `p:${p.id}`; }
// The game being played: S.profile carries its game inside config, the profile list has it on top.
function playingKey() { return gameKey(S.profiles.find((p) => p.id === S.profile.id) || S.profile); }
function gameGroups() {
  const map = new Map();
  for (const p of S.profiles) {
    if (!p.game && p.id !== S.profile.id) continue;
    const k = gameKey(p);
    if (!map.has(k)) map.set(k, { key: k, name: p.game || p.name, console: p.console, cover: p.cover, profiles: [], playing: false });
    const g = map.get(k);
    g.profiles.push(p);
    if (!g.cover && p.cover) g.cover = p.cover;
    if (p.id === S.profile.id) g.playing = true;
  }
  return [...map.values()];
}
async function findGames(q) {
  if (!S) return setTimeout(() => findGames(q), 300);
  try {
    const c = findCons || "";   // "" = all consoles
    findGames.cons = c;
    const r = await get(`games/search?q=${encodeURIComponent(q)}${c ? `&console=${encodeURIComponent(c)}` : ""}`);
    if (q !== findQ || c !== (findCons || "")) return;
    findHits = r.results || [];
    S.games = { ...(S.games || {}), ...r };
    paintFind();
    window.Skins?.feature();
  } catch (e) { toast(e.message, true); }
}
// Daniel: only games that are really here can be chosen. A game is here when its game file is in the
// games folder and it has a profile (My Games). Any other game says "Needs to be added" and can't be
// chosen or added, by click or by voice (the voice highlight skips it: disabled buttons aren't stops).
// On the phone (phone/phone.js) only games that play inside the app, or on a console linked by the dongle, can start.
function launchButton(p, g, ready) {
  const usual = ready ? `<button class="primary-btn" data-launch="${esc(p.id)}" data-ofgame="${esc(g.key)}">▶ Launch game</button>` : `<button class="primary-btn" disabled>${canOpen(p.consoles[0] || p.console) ? NEEDS_ADDING : "Can’t play yet"}</button>`;
  return window.Phone ? window.Phone.launchButton(p, g, ready, usual) : usual;
}
function gameReady(name) { return !!(S?.library?.games || {})[name]; }
const NEEDS_ADDING = "Needs to be added";
function paintFind() {
  const box = $("#findResults");
  if (!box) return;
  // "In My Games" only when it really is there (its game file is on this computer), like My Games.
  const mine = new Set(Object.keys(S.library?.games || {}));
  const max = paintFind.more ? 40 : findCons ? 12 : 6;
  // With nothing typed, these are other games: the ones already here are in My Games.
  const hits = !findQ ? findHits.filter((x) => !mine.has(x.name) && ![...mine].some((n) => gameTitle(n) === x.name && gameGroups().some((g) => g.name === n && forShelf(g)))) : findHits;
  const anyBlocked = hits.slice(0, max).some((x) => !mine.has(x.name));
  // Said once, not under every game.
  const note = $("#findNote"), some = hits.slice(0, max).some((x) => mine.has(x.name));
  const own = $$("#myGames [data-mygame]").length;
  note.hidden = !anyBlocked || (!own && !!findCons);      // an empty console has already said it above
  note.textContent = !canOpen(findCons) || !findCons ? `${some ? "Games without a ✓" : "These games"} can’t be played here yet.` : some ? `Games without a ✓ need their game file. ${addFile()}` : `To play one of these: ${addFile()[0].toLowerCase()}${addFile().slice(1)}`;
  box.innerHTML = hits.length ? hits.slice(0, max).map((x) => {
    const ok = mine.has(x.name);
    return `<button class="gp-item game ${ok ? "" : "blocked"}" ${ok ? `data-findgame="${esc(x.id)}"` : `disabled aria-disabled="true" aria-label="${esc(x.name)}: ${NEEDS_ADDING}"`}>${tilePic(x)}
      <span class="grow"><b>${esc(x.name)}</b>${tileNote([x.year])}</span>
      ${ok ? `<span class="muted tiny">✓ In My Games</span>` : ""}</button>`;
  }).join("") + (hits.length > max ? `<button class="ghost-btn small find-more" data-findmore>Show ${hits.length - max} more</button>` : "")
    : `<p class="muted">${findQ ? "No games found. Try fewer words." : ""}</p>`;
}
function findGame(id) {
  const g = findHits.find((x) => String(x.id) === String(id));
  if (!g) return;
  const plats = (g.platforms || []).filter((p) => p.supported);
  if (!gameReady(g.name)) return toast(`${g.name}: ${NEEDS_ADDING.toLowerCase()} before it can be played.`, true);
  if (!plats.length) return toast(`${g.name} has no platform the app can play yet.`, true);
  // Already set up: play it (or open its profiles) instead of making a second copy beside it.
  // "＋ Add profile" on its Profiles page still makes another one on purpose.
  // Finding it only points at it in My Games: Play is what starts a game.
  if (S.profiles.some((p) => p.game === g.name)) return pointAtGame(g.name);
  picker = { mode: "add", step: 2, q: "", results: [g], game: g, platform: null, controller: null, name: g.name, platforms: plats };
  $("#dialog").classList.remove("hidden");
  $("#dialogBody").classList.add("wide");
  if (plats.length === 1) { picker.platform = plats[0]; return pickerGo(3); }
  drawPicker();
  if (S.app_mode) setVF($("#dialogBody [data-pplat]"));
}

// ---------------------------------------------------------------- game picker
// One question at a time: platform first (its games grouped under it), then the game, then only
// the controllers that really exist for that platform. Nothing can be mismatched.
let platformCache = null;
async function gamePicker(mode) {
  picker = { mode, step: 1, q: "", results: [], game: null, platform: null, controller: null, name: "", platforms: platformCache || [] };
  $("#dialog").classList.remove("hidden");
  $("#dialogBody").classList.add("wide");
  drawPicker();
  if (!platformCache) {
    try { platformCache = (await get("games/platforms")).platforms || []; } catch (e) { toast(e.message, true); platformCache = []; }
    if (picker && picker.step === 1) { picker.platforms = platformCache; drawPicker(); }
  }
}
let searchTimer = null;
async function searchGames(q) {
  if (!picker?.platform) return;
  try {
    const r = await get(`games/search?q=${encodeURIComponent(q)}&platform=${encodeURIComponent(picker.platform.id)}`);
    if (!picker || picker.q !== q) return;
    picker.results = r.results || [];
    S.games = { ...(S.games || {}), ...r };
    paintPickerResults();
    paintPickerFoot();
  } catch (e) { toast(e.message, true); }
}
function crumb(n, label, value) {
  const st = picker.step === n ? "now" : picker.step > n ? "done" : "";
  return `<button class="crumb ${st}" ${picker.step > n ? `data-pstep="${n}"` : "disabled"}><b>${esc(label)}</b>${value ? `<small>${esc(value)}</small>` : ""}</button>`;
}
const PLATFORM_GROUPS = [
  ["emulator", "Plays in an emulator on this computer", "Works now, e.g. mGBA for Game Boy Advance and Game Boy Color."],
  ["pc", "Plays on a computer", "Works now."],
  ["console", "Plays on the console itself", "Needs the Pico dongle (a later stage). You can set it up and test it here now."],
];
function drawPicker() {
  const p = picker;
  const body = $("#dialogBody");
  let main = "";
  if (p.step === 1) {
    const groups = PLATFORM_GROUPS.map(([r, t, d]) => [t, d, p.platforms.filter((x) => x.reach === r)]).filter(([, , xs]) => xs.length);
    main = `<div class="field"><span class="label">Which platform does the game play on?</span>
      ${groups.map(([t, d, xs]) => `<div class="gp-group"><span class="eyebrow">${esc(t)}</span>
        <div class="gp-tiles plat-tiles">${xs.map((x) => `<button class="gp-item plat" data-pplat="${x.id}">
          <span class="plat-pic">${C.renderController(x.controllers[0]?.console || "xbox")}</span><b>${esc(x.name)}</b></button>`).join("")}</div></div>`).join("")
        || `<p class="muted">Loading platforms…</p>`}</div>`;
  } else if (p.step === 2 && p.mode === "add") {
    const groups = PLATFORM_GROUPS.map(([r, t, d]) => [t, d, p.platforms.filter((x) => (x.reach || "console") === r)]).filter(([, , xs]) => xs.length);
    main = `<div class="field"><span class="label">${esc(p.game.name)} came out on these. Which one will you play it on?</span>
      ${groups.map(([t, d, xs]) => `<div class="gp-group"><span class="eyebrow">${esc(t)}</span>
        <div class="gp-tiles plat-tiles">${xs.map((x) => `<button class="gp-item plat" data-pplat="${x.id}">
          <span class="plat-pic">${C.renderController(x.controllers?.[0]?.console || "xbox")}</span><b>${esc(x.short || x.name)}</b></button>`).join("")}</div></div>`).join("")}</div>`;
  } else if (p.step === 2) {
    const pn = p.platform.short || p.platform.name;
    main = `<div class="field"><label for="gpSearch">Which ${esc(pn)} game?</label>
      <input class="text-input" id="gpSearch" placeholder="Search ${esc(pn)} games, or pick one below" value="${esc(p.q)}" autocomplete="off"></div>
      <div class="gp-results" id="gpResults"><p class="muted">Loading ${esc(pn)} games…</p></div>`;
  } else {
    const ctrls = p.platform.controllers;
    main = `<div class="field"><span class="label">Controller for ${esc(p.platform.short || p.platform.name)}</span>
      <div class="console-tiles">${ctrls.map((c) => controllerTile(c, c.id === p.controller)).join("")}</div>
      <small>${ctrls.length === 1 ? `The only controller made for ${esc(p.platform.short || p.platform.name)}, so it's picked for you.` : "The real one is picked for you. Pick another if you like."}</small></div>
      ${p.mode !== "edit" ? `<div class="field"><label for="gpName">${p.stay ? "Profile name" : "Name in My Games"}</label><input class="text-input" id="gpName" maxlength="60" data-fresh value="${esc(p.name || p.game.name)}"></div>` : ""}
      <div class="row gap"><button class="primary-btn" id="gpDone" ${p.controller ? "" : "disabled"}>${p.stay ? "Add profile" : "Add to My Games"}</button></div>`;
  }
  const add = p.mode === "add";
  body.innerHTML = `<h2>${p.stay ? `Add a profile for ${esc(p.game.name)}` : add ? `Add ${esc(p.game.name)}` : "Add a game"}</h2>
    <div class="crumbs">${add ? `${crumb(1, "Game", p.game.name)}${crumb(2, "Platform", p.platform?.short || p.platform?.name)}`
      : `${crumb(1, "Platform", p.platform?.short || p.platform?.name)}${crumb(2, "Game", p.game?.name)}`}${crumb(3, "Controller", p.platform?.controllers.find((c) => c.id === p.controller)?.name)}</div>
    ${main}
    <div class="gp-foot"><span class="muted tiny" id="gpSource"></span><button class="ghost-btn" data-close>Cancel</button></div>`;
  if (p.step === 2 && p.mode !== "add") {
    const inp = $("#gpSearch");
    inp.addEventListener("input", () => {
      p.q = inp.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => searchGames(p.q), 220);
    });
    if (!S.app_mode) inp.focus();
    if (p.results.length) paintPickerResults();
  }
  $("#gpName")?.addEventListener("input", (e) => { p.name = e.target.value; });
  $("#gpName")?.addEventListener("keydown", (e) => { if (e.key === "Enter" && p.stay && !$("#gpDone").disabled) { e.preventDefault(); pickerDone(); } });      // the name is the last thing asked
  paintPickerFoot();
}
function paintPickerResults() {
  const box = $("#gpResults");
  if (!box || !picker) return;
  const rs = picker.results;
  box.innerHTML = rs.length ? rs.slice(0, picker.q ? 12 : 30).map((g) => `<button class="gp-item game ${gameReady(g.name) ? "" : "blocked"}" ${gameReady(g.name) ? `data-pgame="${esc(g.id)}"` : `disabled aria-disabled="true" aria-label="${esc(g.name)}: ${NEEDS_ADDING}"`}>
      ${g.cover ? `<img src="${esc(g.cover)}" alt="" loading="lazy">` : `<span class="cover-blank">${esc(g.name[0] || "?")}</span>`}
      <span class="grow"><b>${esc(g.name)}</b>${g.year ? ` <span class="muted">${g.year}</span>` : ""}</span>${gameReady(g.name) ? "" : `<span class="muted tiny">${NEEDS_ADDING}</span>`}</button>`).join("")
    : `<p class="muted">${picker.q ? `No ${esc(picker.platform.short || picker.platform.name)} games found. Try fewer words.` : "Type the game's name to search."}</p>`;
}
function paintPickerFoot() {
  const el = $("#gpSource");
  if (!el) return;
  const g = S.games || {};
  el.textContent = g.ready ? `${(g.games || 0).toLocaleString()} games from IGDB.com · updated ${String(g.updated || "").slice(0, 10)}`
    : "Showing the built-in list. The full IGDB game list downloads once it's published.";
}
function pickerGo(step) {
  const p = picker;
  if (p.mode === "add") {
    if (step <= 1) return closeDialog();
    if (step === 2 && p.platforms.length === 1) return closeDialog();
    p.step = step;
    if (step === 2) { p.platform = null; p.controller = null; }
    if (step === 3 && !p.controller && p.platform.controllers.length) p.controller = p.platform.controllers[0].id;
    drawPicker();
    if (step === 3 && S.app_mode && $("#gpDone")) setVF($(p.stay ? "#gpName" : "#gpDone"));
    return;
  }
  p.step = step;
  if (step <= 1) { p.platform = null; p.game = null; p.controller = null; p.q = ""; p.results = []; }
  if (step <= 2) { p.game = null; p.controller = null; }
  // Pre-pick the platform's real controller (listed first) so "Create profile" is one step away; any tile changes it.
  if (p.step === 3 && !p.controller && p.platform.controllers.length) p.controller = p.platform.controllers[0].id;
  drawPicker();
  if (p.step === 2 && !p.results.length) searchGames(p.q);
  if (p.step === 3 && S.app_mode && $("#gpDone")) setVF($("#gpDone"));
}
function pickPlatform(id) {
  if (picker.mode === "add") { picker.platform = picker.platforms.find((x) => String(x.id) === String(id)); return pickerGo(3); }
  picker.platform = picker.platforms.find((x) => String(x.id) === String(id));
  picker.results = []; picker.q = "";
  pickerGo(2);
}
function pickGame(id) {
  const g = picker.results.find((x) => String(x.id) === String(id));
  if (!g) return;
  if (!gameReady(g.name)) return toast(`${g.name}: ${NEEDS_ADDING.toLowerCase()} before it can be chosen.`, true);
  // Use the game's own entry for this platform, so the check on save matches exactly.
  const own = g.platforms.find((x) => String(x.id) === String(picker.platform.id) && x.supported);
  if (!own) return toast(`${g.name} isn't on ${picker.platform.name}.`, true);
  picker.game = g; picker.platform = own; picker.controller = null;
  pickerGo(3);
}
async function pickerDone() {
  const p = picker;
  const body = { game_id: p.game.id, platform_id: p.platform.id, controller: p.controller };
  if (p.mode === "add") {
    const name = ($("#gpName")?.value || "").trim() || p.game.name;
    const stay = p.stay;
    const before = new Set(S.profiles.map((x) => x.id));
    const r = await act("profile/create_for_game", { ...body, name }, stay ? `Added profile “${name}”` : "");
    closeDialog();
    if (stay) { paintProfiles(); show(stay); return scrollToNewProfile(before); }
    findQ = ""; findHits = []; if ($("#findGame")) $("#findGame").value = "";
    paintFind();
    for (let i = 0; i < 20 && r?.id && !S.profiles.some((x) => x.id === r.id); i++) await sleep(100);   // the new state
    return openAddedGame(p.game.name, before);
  } else if (p.mode === "new") {
    const name = ($("#gpName")?.value || "").trim() || p.game.name;
    const before = new Set(S.profiles.map((x) => x.id));
    await act("profile/create_for_game", { ...body, name }, `Added “${name}” to My Games`);
    closeDialog();
    profGame = openKey = `g:${p.game.name}`;
    paintProfiles(); show("profiles");
    scrollToNewProfile(before);
  }
}

// "Add to My Games and play": play it when its game file is on this computer. Otherwise say plainly
// what is missing, and show its profiles.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function pointAtGame(name) {
  const g = gameGroups().find((x) => x.name === name);
  if (!g || !S.library?.games?.[name]) return openAddedGame(name);
  if (!forShelf(g)) window.Skins.choose(g.profiles[0].consoles[0] || "");
  if (myFilter.q) { myFilter.q = ""; $("#myGamesSearch").value = ""; paintMyGames(); }
  if (window.Skins.select(g.key)) return;
  const tile = $$("#myGames [data-mygame]").find((el) => el.dataset.mygame === g.key);
  if (tile) { tile.scrollIntoView({ block: "center", behavior: "smooth" }); setVF(tile); }
}
async function openAddedGame(name, before) {
  const key = gameGroups().find((g) => g.name === name)?.key || `g:${name}`;
  if (gameReady(name)) return openGame(key);
  toast(S.library?.folder_ok
    ? `${name} is set up. To play it, put its game file in the games folder; then it shows in My Games.`
    : `${name} is set up, but no games folder is chosen yet. The admin picks it on the Admin page, under Games on this computer; then ${name} shows in My Games.`, true);
  profGame = key;
  paintProfiles(); show("profiles");
  if (before) scrollToNewProfile(before);
}

// ---------------------------------------------------------------- profiles
let profGame = null;   // the game whose profiles the Profiles page shows
// The game's name stands once on a page: without the console it is for (its box shows that), and a profile that is
// only called after its game is just "Profile 1", "Profile 2".
const gameTitle = (name) => String(name || "").replace(/ \((N64|GameCube|Switch|Switch 2|PS4|PS5|Xbox One|GBA|GBC)\)$/, "");
function profileLabel(p) {
  if (!p.game) return p.name;
  const rest = p.name.startsWith(p.game) ? p.name.slice(p.game.length).trim() : "";
  if (/^\d+$/.test(rest)) return `Profile ${rest}`;
  if (!onlyGame(p)) return rest || p.name;
  // The first number no other profile of this game has.
  const own = S.profiles.filter((x) => x.game === p.game && x.platform === p.platform), plain = own.filter(onlyGame), taken = own.filter((x) => !onlyGame(x)).map(profileLabel);
  return freeLabel(taken, Math.max(0, plain.findIndex((x) => x.id === p.id)));
}
// "The Minish Cap" or "FireRed (mGBA)": nothing in it but the game's own name. One word alone may be a name the player chose.
function onlyGame(p) {
  if (p.name === p.game) return true;
  const words = (t) => t.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^\p{L}\p{N}']+/u).filter(Boolean), mine = words(p.name), game = words(p.game);
  return (mine.length > 1 || /\(/.test(p.name)) && mine.every((w) => game.includes(w));
}
function freeLabel(taken, skip = 0) { for (let n = 1; ; n++) if (!taken.includes(`Profile ${n}`) && !skip--) return `Profile ${n}`; }
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function paintProfiles() {
  const grid = $("#profileGrid");
  if (!grid || !S) return;
  let groups = gameGroups();
  const c = window.Skins?.choice;
  if (c) { const own = groups.map(forShelf).filter(Boolean); if (own.length) groups = own; }      // inside a console: its games only
  if (!groups.find((g) => g.key === profGame)) profGame = playingKey();
  const g = groups.find((x) => x.key === profGame) || groups[0];
  if (!g) { grid.innerHTML = ""; return; }
  profGame = g.key;
  const ready = gameReady(g.name);
  $("#profGameTitle").textContent = gameTitle(g.name);
  const art = g.cover ? tilePic(g) : "";
  if (paintProfiles.art !== art) $("#profGameArt").innerHTML = paintProfiles.art = art;
  grid.innerHTML = g.profiles.map((p) => {
    const on = p.id === S.profile.id;
    return `<div class="card pcard ${on ? "active" : ""}" data-pcard="${esc(p.id)}">
      <div class="info">
        <div class="pc-head"><span class="pc-pad" aria-hidden="true">${C.renderController(p.console)}</span>
          <div class="grow"><span class="name">${esc(profileLabel(p))}</span>${on ? `<span class="in-use">In use</span>` : ""}${on && missingControls(draft).length ? `<span class="pc-incomplete">Incomplete</span>` : ""}<small class="muted">${plural(p.words - (p.combos || 0), "word")} · ${p.combos ? plural(p.combos, "combo") : "no combos"}</small></div></div>
        <div class="pc-go">${launchButton(p, g, ready)}
          <button class="ghost-btn" data-editprof="${esc(p.id)}">Edit profile</button></div>
        <div class="actions">
          <button class="ghost-btn small" data-rename="${esc(p.id)}">Rename</button>
          <button class="ghost-btn small" data-dup="${esc(p.id)}">Duplicate</button>
          <button class="ghost-btn small danger" data-del="${esc(p.id)}">Delete</button>
        </div>
      </div>
    </div>`;
  }).join("");
}
// Choosing a game opens its Profiles page. By voice, the highlight waits on Launch game of the profile used last.
function openGame(key) {
  profGame = openKey = key;
  paintProfiles(); show("profiles");
  window.Skins.after(() => {      // after the click, which would move the focus back to what was pressed
    if (!$("#view-profiles").classList.contains("active")) return;
    const go = $("#profileGrid .active [data-launch]") || $("#profileGrid [data-launch]") || $("#profileGrid [data-editprof]");
    if (S.app_mode) setVF(go); else $("#profGameTitle").focus({ preventScroll: true });
  });
}
// The bar's Profiles and Controls (and those words) are about the game on screen: the one opened last in this console, or
// the big one on the PlayStation and Xbox pages. Without one they ask which game, the one played last first.
let openKey = null, askFor = "profiles";
const gamesHere = () => gameGroups().map(forShelf).filter(Boolean).sort((a, b) => b.playing - a.playing);
function gameOnScreen() {
  const list = gamesHere(), key = window.Skins?.featured() || openKey;
  return list.find((g) => g.key === key) || (list.length === 1 ? list[0] : null);
}
function openPage(page) {
  const g = gameOnScreen();
  if (g) return enterWith(g, page);
  askFor = page; askQ = $("#askSearch").value = ""; paintAsk(); show("ask"); scrollTo(0, 0);
  if (S.app_mode) { setVF($("#askGames button")); ensureVF(); }
}
let askQ = "";
function paintAsk() {
  const all = gamesHere(), here = all.filter((g) => gameReady(g.name));
  // Only games that can be played, like My Games. None yet: the ones with a profile, so their words can still be set.
  const games = here.length ? here : all, list = games.filter((g) => gameTitle(g.name).toLowerCase().includes(askQ.toLowerCase()));
  $("#view-ask h1").textContent = games.length ? "Which game?" : { controls: "Controls", combos: "Combos" }[askFor] || "Profiles";
  $("#askSearch").hidden = games.length < 2;
  $("#askGames").innerHTML = list.map((g) => `<div class="my-game" role="option"><button class="gp-item mg-main" data-askgame="${esc(g.key)}" aria-label="${esc(g.name)}">${tilePic(g)}
      <span class="grow"><b>${esc(gameTitle(g.name))}</b>${tileNote([twinConsole(g, games)])}</span>${g.playing ? `<span class="tag">Last used</span>` : ""}</button></div>`).join("")
    || `<p class="muted">${games.length ? "No games match." : esc(noGames(myFilter.console))}</p>`;
}
// A game chosen from the home screen goes into its console first, the same way as through the hexagon.
function enterWith(all, page) {
  if (!all) return;
  const g = forShelf(all) || all, last = lastProfile(g), into = !window.Skins?.choice && all.profiles[0].game && last.consoles[0];
  return into ? window.Skins.enter(into, () => openGamePage(g, page)) : openGamePage(g, page);
}
const lastProfile = (g) => g.profiles.find((p) => p.id === S.profile.id) || g.profiles.find((p) => p.id === S.app?.last_profiles?.[g.name]) || g.profiles[0];
async function openGamePage(g, page) {
  if (page === "profiles") return openGame(g.key);
  profGame = openKey = g.key;
  const p = lastProfile(g);
  if (p.id !== S.profile.id) await act("profile/use", { id: p.id });
  show(page);
  if (S.app_mode) window.Skins.after(() => { setVF(null); vfRect = null; ensureVF(); if (page === "combos") setVF($("#comboLib .clip-act") || $("#newComboBtn")); });
}
// Asks for a profile's name: for a new one, or to change it. "select" on the box, the name, then "done" saves it by voice.
function nameDialog({ title, text, value, ok, save }) {
  $("#dialogBody").innerHTML = `<h2>${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ""}
    <div class="field"><label for="nameBox">Profile name</label><input class="text-input" id="nameBox" maxlength="60" autocomplete="off" data-fresh value="${esc(value)}"></div>
    <div class="row gap"><button class="ghost-btn" data-close>Cancel</button><button class="primary-btn" id="nameOk">${esc(ok)}</button></div>`;
  $("#dialog").classList.remove("hidden");
  const box = $("#nameBox"), go = $("#nameOk");
  const done = async () => {
    const name = box.value.trim();
    if (!name || go.disabled) return;
    go.disabled = true;
    try { await save(name); closeDialog(); } catch { go.disabled = false; }      // what went wrong is already on screen
  };
  box.addEventListener("input", () => { go.disabled = !box.value.trim(); });
  box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); done(); } });
  go.addEventListener("click", done);
  if (S.app_mode) setVF(box); else { box.focus({ preventScroll: true }); box.select(); }
}
function nameNewProfile(base, title) {
  const own = gameGroups().find((g) => g.profiles.some((p) => p.id === base.id))?.profiles || [base];
  const before = new Set(S.profiles.map((p) => p.id));
  nameDialog({ title, text: `It starts as a copy of “${profileLabel(base)}”.`, value: freeLabel(own.map(profileLabel)), ok: "Add profile",
    save: async (name) => { await act("profile/duplicate", { id: base.id, name }, `Added “${name}”`); closeDialog(); scrollToNewProfile(before); } });
}
function renameProfile(p) {
  nameDialog({ title: "Rename this profile", value: profileLabel(p), ok: "Save name", save: (name) => name === p.name || name === profileLabel(p) ? null : act("profile/rename", { id: p.id, name }, "Renamed") });
}
// Add a profile for the game on screen. If the game plays on more than one platform (consoles or
// emulators), the platform must be picked first; otherwise it copies the profile in use.
async function addProfile() {
  const g = gameGroups().find((x) => x.key === profGame);
  if (!g) return;
  const base = g.profiles.find((p) => p.id === S.profile.id) || g.profiles[0];
  let game = null;
  if (base.game) {
    const r = await get(`games/search?q=${encodeURIComponent(base.game)}`).catch(() => null);
    const hits = r?.results || [];
    game = hits.find((x) => x.name.toLowerCase() === base.game.toLowerCase()) || null;
  }
  const plats = (game?.platforms || []).filter((p) => p.supported);
  // Ask for the platform when there is more than one, or for the controller when the one
  // platform has a choice of controllers. Otherwise just copy the profile in use.
  const one = plats.length === 1 ? plats[0] : null;
  if (plats.length > 1 || (one && (one.controllers || []).length > 1)) {
    picker = { mode: "add", stay: "profiles", step: one ? 3 : 2, q: "", results: [game], game, platform: one, controller: null,
      name: `${game.name} ${g.profiles.length + 1}`, platforms: plats };
    if (one) picker.controller = (one.controllers.find((c) => c.console === base.console) || one.controllers[0]).id;
    $("#dialog").classList.remove("hidden");
    $("#dialogBody").classList.add("wide");
    drawPicker();
    if (S.app_mode) setVF($(one ? "#gpName" : "#dialogBody [data-pplat]"));
    return;
  }
  nameNewProfile(base, "Name the new profile");
}
// After adding a profile, scroll down to its card and flash it.
async function scrollToNewProfile(before) {
  await sleep(60);      // the dialog closing puts the voice highlight back first
  for (let i = 0; i < 20; i++) {
    const p = S.profiles.find((x) => !before.has(x.id));
    const card = p && $(`#profileGrid [data-pcard="${CSS.escape(p.id)}"]`);
    if (card) {
      card.scrollIntoView({ block: "center", behavior: "smooth" });
      card.classList.add("just-added");
      if (S.app_mode) setVF($("[data-launch]", card) || $("[data-editprof]", card));
      setTimeout(() => card.classList.remove("just-added"), 2200);
      return;
    }
    if (p) paintProfiles();
    await new Promise((r) => setTimeout(r, 100));
  }
}

function newProfileDialog() { gamePicker("new"); }
function confirmDialog(title, text, okText, onOk, danger = false) {
  $("#dialogBody").innerHTML = `<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="row gap"><button class="ghost-btn" data-close>Cancel</button><button class="primary-btn ${danger ? "danger" : ""}" id="dlgOk">${esc(okText)}</button></div>`;
  $("#dialog").classList.remove("hidden");
  $("#dlgOk").addEventListener("click", async () => { closeDialog(); await onOk(); });
}
// Edit profile: it becomes the one in use, and its controls open.
async function editProfile(id) {
  openKey = profGame;
  if (id !== S.profile.id) await act("profile/use", { id });
  show("controls");
}
// Launching a game: its profile is used and its game file opens in mGBA.
// With save states, the player chooses (by voice too) between the in-game save and the newest state.
async function playMyGame(key, chosen) {
  const all = gameGroups().find((x) => x.key === key), g = all && (forShelf(all) || all);
  if (!g) return;
  const rom = (S.library?.games || {})[g.name];
  if (chosen) g.chosen = g.profiles.find((p) => p.id === chosen);
  const prof = chosen || g.profiles.find((p) => p.id === S.profile.id)?.id   // else the app reopens the one last used
    || (g.profiles.length < all.profiles.length ? g.profiles[0].id : undefined);   // unless that could be another console's
  const go = async (start, sw = false) => {
    try {
      // Ask first what will happen (nothing changes yet), so the cartridge only goes in when a game really opens.
      const c = sw ? { ok: true } : await api("game/launch", { game: g.name, profile: prof, start, check: true });
      if (c.state === "other_game_open" && c.can_switch) return askSwitch(c.open_game, start);
      if (!c.ok) return toast(c.message, true);
      const launch = () => api("game/launch", { game: g.name, profile: prof, start, switch: sw });
      const r = c.state === "already_open" ? await launch() : await window.Skins.insert(g, launch);
      toast(r.message, !r.ok);
      if (r.ok) { openKey = key; show("play"); }
    } catch (e) { toast(e.message, true); }
  };
  // Another game is open: offer to save it (in a save-state slot the player doesn't use) and switch.
  // Works by voice like any other button; if anything fails, the open game is left as it was.
  const askSwitch = (open, start) => {
    $("#dialogBody").innerHTML = `<h2>Switch to ${esc(g.name)}?</h2>
      <p class="muted">mGBA has ${esc(open || "another game")} open. The app saves it first and checks the save worked, then closes it and opens ${esc(g.name)}. Nothing is closed if saving fails.</p>
      <div class="row gap choice-btns"><button class="primary-btn" id="dlgSwitch">Save and switch</button><button class="ghost-btn" data-close>Keep playing ${esc(open || "that game")}</button></div>`;
    $("#dialog").classList.remove("hidden");
    $("#dlgSwitch").addEventListener("click", async () => {
      $("#dlgSwitch").disabled = true; $("#dlgSwitch").textContent = "Saving…";
      closeDialog(); await go(start, true);
    });
    $("#dlgSwitch").focus();
  };
  if (!rom || !rom.states.length) return go("new");
  // Each choice shows when it was saved; the newer one comes first and is chosen by default.
  const when = (t) => t ? new Date(t * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
  const stateT = rom.states[0].time, saveT = rom.save_time || 0;
  const normal = `<button class="${saveT >= stateT ? "primary-btn" : "ghost-btn"}" id="dlgNew">Start normally<small>${saveT ? `game save, ${esc(when(saveT))}` : "from the start or the game's save"}</small></button>`;
  const saved = `<button class="${saveT >= stateT ? "ghost-btn" : "primary-btn"}" id="dlgSaved">Continue from save state<small>${esc(when(stateT))}</small></button>`;
  $("#dialogBody").innerHTML = `<h2>Launch ${esc(g.name)}</h2>
    <p class="muted">The newer one is first, so the game carries on where it was left.</p>
    <div class="row gap choice-btns">${saveT >= stateT ? normal + saved : saved + normal}<button class="ghost-btn" data-close>Cancel</button></div>`;
  $("#dialog").classList.remove("hidden");
  $("#dlgNew").addEventListener("click", () => { closeDialog(); go("new"); });
  $("#dlgSaved").addEventListener("click", () => { closeDialog(); go("saved"); });
  (saveT >= stateT ? $("#dlgNew") : $("#dlgSaved")).focus();
}
// A game file with no profile yet: look the game up, so adding it works like any other game.
function setUpRom(name) {
  return toast(`${name}: ${NEEDS_ADDING.toLowerCase()} before it can be played.`, true);
}
function paintRomAdmin() {
  const box = $("#romBox");
  if (!box || !S) return;
  const lib = S.library || { games: {}, unmatched: [] };
  if (document.activeElement !== $("#romFolder")) $("#romFolder").value = S.app.rom_folder || "";
  if (document.activeElement !== $("#mgbaPath")) $("#mgbaPath").value = S.app.mgba_path || "";
  $("#saveScreens").checked = !!S.app.save_screens;
  const pics = S.screens || { count: 0, mb: 0 };
  $("#screensState").textContent = pics.count ? `${pics.count} pictures saved, ${pics.mb} MB${pics.full ? ". The folder is full, so no more are saved" : ""}. Folder: ${pics.folder}` : "No pictures yet.";
  $("#mgbaFound").textContent = lib.mgba ? `mGBA: ${lib.mgba}` : "mGBA not found: type where mGBA.exe is.";
  const names = [...new Set(S.profiles.map((p) => p.game).filter(Boolean))].sort();
  const links = S.app.rom_links || {};
  const rows = Object.entries(lib.games).map(([name, r]) => `<li><b>${esc(name)}</b><small class="muted">${esc(r.file)}${r.states.length ? ` · ${r.states.length} save state${r.states.length === 1 ? "" : "s"}` : ""}${links[r.file] ? " · linked by hand" : ""}</small></li>`)
    .concat((lib.unmatched || []).map((r) => `<li><b>${esc(r.file)}</b><small class="muted">No game yet. Set it up from My Games, or link it:
      <select class="text-input small" data-romlink="${esc(r.file)}"><option value="">Choose a game…</option>${names.map((n) => `<option>${esc(n)}</option>`).join("")}</select></small></li>`));
  box.innerHTML = !lib.folder_ok ? `<p class="muted">${S.app.rom_folder ? "That folder can't be found." : "Pick the folder with your game files."}</p>`
    : rows.length ? `<ul class="rom-list">${rows.join("")}</ul>` : `<p class="muted">No game files (.gba, .gbc, .gb, .zip) in that folder.</p>`;
}
document.addEventListener("change", (e) => {
  const f = e.target.dataset?.romlink;
  if (f !== undefined && e.target.value) act("roms/settings", { link: { file: f, game: e.target.value } }, `Linked to ${e.target.value}`);
});
// The Profiles button on a game in My Games opens the Profiles page with every profile for that game.
// If the game has just one profile, it also becomes the one in use.
async function openMyGame(key) {
  const g = gameGroups().find((x) => x.key === key);
  if (!g) return;
  profGame = key;
  if (!window.EVERPLAY_PHONE && g.profiles.length === 1 && g.profiles[0].id !== S.profile.id) await act("profile/use", { id: g.profiles[0].id }, "Switched game");      // the phone: only Launch picks a profile
  paintProfiles();
  show("profiles");
}
function closeDialog() { $("#dialog").classList.add("hidden"); $("#dialogBody").classList.remove("wide"); picker = null; }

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
      slider("tConfirm", "Wait before acting", st.confirm_ms ?? 200, 0, 800, 50, "ms", "Longer waits out early wrong guesses (e.g. “a” heard for “up”). Voice training sets this for you.");
    const bind = (id, apply) => {
      $(id).addEventListener("input", (e) => { $(`${id}V`).textContent = `${e.target.value} ms`; });
      $(id).addEventListener("change", (e) => { apply(Number(e.target.value)); scheduleSave(); });
    };
    bind("#tConfirm", (v) => { draft.settings = { ...(draft.settings || {}), confirm_ms: v }; });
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
  // After the app reopens, show the last results (kept on disk) instead of an empty start screen.
  if (!train.loaded && S?.last_training && train.phase === "idle" && !S.training) { train.loaded = true; train.phase = "done"; train.summary = S.last_training; }
  train.loaded = true;
  const all = trainingWords();
  if (!train.words) train.words = all.slice();
  train.words = train.words.filter((w) => all.includes(w));
  if (train.phase === "idle") {
    box.innerHTML = `<p class="hint" style="margin-top:0">The player says each word a few times, so the app learns this voice. Recordings stay on this computer.</p>
      <div class="word-picks">${all.map((w) => `<button data-tword="${esc(w)}" class="${train.words.includes(w) ? "on" : ""}">${esc(w)}</button>`).join("")}</div>
      <div class="row gap"><select class="select" id="tRounds" style="width:auto">${[3, 5, 8].map((n) => `<option value="${n}" ${n === train.rounds ? "selected" : ""}>${n} times each</option>`).join("")}</select>
      <button class="primary-btn" id="tStart" ${train.words.length ? "" : "disabled"}>Start training</button><span class="muted tiny">${train.words.length} words · about ${Math.ceil(train.words.length * train.rounds * 2.5 / 60)} min</span></div>`;
    return trainFocus("#tStart");
  }
  if (train.phase === "running") {
    const p = train.prompt || { word: "…", n: 0, rounds: train.rounds, index: 0, count: train.words.length };
    const done = (p.index * p.rounds + Math.max(0, p.n - 1)) / (p.count * p.rounds);
    const last = train.results[train.results.length - 1];
    const cls = last && last.word === p.word && last.n === p.n ? (last.correct ? "ok" : "miss") : "";
    box.innerHTML = `<div class="train-stage">
      ${p.preview ? `<div class="train-word preview"><small>Get ready, next word</small>${esc(p.word)}<small>Say it ${p.rounds} times when asked</small></div>`
        : `<div class="train-word ${cls}">${esc(p.word)}<small>Say it now · ${p.n} of ${p.rounds}</small></div>`}
      <div><div class="eyebrow">Word ${p.index + 1} of ${p.count}</div><div class="progress"><i style="width:${Math.round(done * 100)}%"></i></div>
        <div class="words" style="margin:12px 0 16px">${train.results.slice(-12).map((r) => `<span class="word" style="border-color:${r.correct ? "rgba(90,212,138,.4)" : "rgba(241,122,116,.4)"}">${esc(r.word)}<small>${r.correct ? "✓" : esc(r.heard || "—")}</small></span>`).join("")}</div>
        <button class="ghost-btn" id="tStop">Stop and keep results</button>
        <p class="muted tiny">Say “${esc(appWord())}” to stop and steer the app by voice.</p></div></div>`;
    return trainFocus("#tStop");
  }
  const s = train.summary || {};
  if (s.error && !s.samples) {
    box.innerHTML = `<p class="hint" style="margin-top:0;color:var(--bad)">${esc(s.error)}</p><button class="ghost-btn" id="tAgain">Back</button>`;
    return trainFocus("#tAgain");
  }
  const rows = Object.entries(s.words || {}).map(([w, r]) => {
    const pct = r.right / r.total;
    return `<tr><td><b>${esc(w)}</b></td><td class="score ${pct >= 0.8 ? "good" : pct >= 0.5 ? "mid" : "bad"}">${r.right}/${r.total}</td><td class="muted">${esc([...new Set(r.instead)].join(", ") || "—")}</td>
      <td>${pct < 0.8 ? `<button class="link-btn" data-retryword="${esc(w)}">Try again</button> <button class="link-btn" data-fixword="${esc(w)}">Add another word</button>` : ""}</td></tr>`;
  }).join("");
  box.innerHTML = `<div class="train-stage" style="align-items:start">
    <div><table class="results"><tr><th>Word</th><th>Heard right</th><th>Heard instead</th><th></th></tr>${rows}</table></div>
    <div>${s.left?.length ? `<p class="hint" style="margin-top:0">Stopped early: ${s.left.length} word${s.left.length === 1 ? "" : "s"} still to do.</p>
        <button class="primary-btn" id="tResume">Carry on: ${s.left.length === 1 ? "1 word" : `${s.left.length} words`} left</button>` : ""}
      ${s.confirm_ms ? `<div class="eyebrow">Recommended</div><h2 style="margin:6px 0 4px">Wait ${s.confirm_ms} ms before acting</h2>
      <p class="hint">Long enough to outlast this voice's early wrong guesses, short enough to feel instant.</p>
      <div class="row gap" style="margin-top:14px"><button class="${s.left?.length ? "ghost-btn" : "primary-btn"}" id="tApply">Use ${s.confirm_ms} ms</button><button class="ghost-btn" id="tAgain">Train again</button></div>`
      : `${s.samples ? `<h2 style="margin:6px 0 4px">No word was heard right</h2>
      <p class="hint">So no setting is recommended. Check the microphone above (its level moves when someone speaks), then train again.</p>` : ""}
      <div class="row gap" style="margin-top:14px"><button class="ghost-btn" id="tAgain">Train again</button></div>`}
      ${s.weak?.length ? `<p class="hint">Often misheard: <b>${esc(s.weak.join(", "))}</b>. Try them again, or give each an easier extra word.</p>
        <button class="ghost-btn" id="tRetry">Try again: just ${s.weak.length === 1 ? "this word" : `these ${s.weak.length} words`}</button>` : s.samples && !s.left?.length ? `<p class="hint">Every word was recognised well.</p>` : ""}
      ${s.folder ? `<p class="muted tiny">Recordings: ${esc(s.folder)}</p>` : ""}</div></div>`;
  trainFocus(s.left?.length ? "#tResume" : s.confirm_ms ? "#tApply" : "#tAgain");
}
// Steering by voice: after the training box redraws, the highlight sits on its main button, never on
// a slider above it where "left" or "right" would change a setting by accident.
function trainFocus(sel) {
  if (!S?.app_mode || $(".view.active")?.id !== "view-calibrate" || dialogOpen() || (vf && vf.isConnected)) return;
  const word = vf?.dataset?.tword;   // ticking words on and off keeps the highlight on that word
  setVF((word && $$("#trainBody [data-tword]").find((x) => x.dataset.tword === word)) || $(sel));
}
function appWord() { return (draft?.listening || {}).app_word ?? "controller"; }
function onTrain(t) {
  if (t.step === "preview") { train.phase = "running"; train.prompt = { ...t, n: 0, preview: true }; }
  else if (t.step === "prompt") { train.phase = "running"; train.prompt = t; }
  else if (t.step === "result") train.results.push(t);
  else if (t.step === "done") {
    train.phase = "done";
    // A "Try again" run only covers the iffy words: fold its results into the earlier ones.
    const prev = train.retryOf;
    if (prev && !t.words) t = prev;   // stopped before any result: keep what we had
    else if (prev?.words && t.words) {
      const words = { ...prev.words, ...t.words };
      t = { ...prev, ...t, words, left: t.left, confirm_ms: Math.max(prev.confirm_ms || 0, t.confirm_ms || 0) || null,
        weak: Object.entries(words).filter(([, r]) => r.right / r.total < 0.8).map(([w]) => w) };
    }
    train.retryOf = null;
    train.summary = t;
  }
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
function show(view, fromBack = false) {
  if (view === "combos") { view = "controls"; switchTab("combos"); }      // Combos is a tab of Controls
  const cur = $(".view.active")?.id?.replace("view-", "");
  if (cur === "controls" && view !== "controls" && view !== "ask" && leaveIncomplete(() => show(view, fromBack))) return;
  // The steps back: a page is only in them once, and the games of the console are always the first.
  if (cur === "controls" && view !== cur) stopPreview();
  if (!fromBack && cur && cur !== view && cur !== "ask") viewHistory.push(cur);
  if (view === "play" || viewHistory[0] === "play") viewHistory.splice(0, view === "play" ? 99 : 1);
  if (viewHistory.includes(view)) viewHistory.length = viewHistory.indexOf(view);
  if (cur && cur !== view) scrolls[cur] = [$(`#view-${cur}`).scrollTop, scrollY];
  $$(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === (view !== "ask" ? view : askFor === "profiles" ? askFor : "controls")));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
  if (view === "calibrate") loadMics();
  else if (S?.training && cur === "calibrate") act("train/stop");   // training never runs on unseen
  window.Skins?.sync();
  if (view === "play") window.Phone?.home();
  window.Phone?.view?.(view);
  paintWhere();
  fitClips();
  if (cur !== view) { const [inner, page] = (fromBack && scrolls[view]) || [0, 0]; $(`#view-${view}`).scrollTop = inner; scrollTo(0, page); }      // back: where you were; else from the top
}

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button, a, [data-goto]");
  if (!t) return;
  const d = t.dataset;
  if (t.classList.contains("nav-item")) return ["profiles", "controls"].includes(d.view) ? openPage(d.view) : show(d.view);
  if (d.askgame) return enterWith(gameGroups().find((g) => g.key === d.askgame), askFor);
  if (d.goto) return show(d.goto);
  if (t.id === "backBtn") return goBack();
  if (t.id === "listenBtn") return act("listen", { on: !S.listening });
  if (d.shelf !== undefined) return window.Skins.choose(d.shelf);
  if (d.close !== undefined) return closeDialog();
  if (d.action) {
    const map = {
      listen: () => act("listen", { on: true }),
      driver: () => act("driver/install", {}, "Driver installer opened: follow its steps, then press Try again."),
      "retry-pad": () => act("pad/retry"),
      mgba: async () => { const r = await act("emulator/mgba/setup", {}, "mGBA is set up for the virtual controller"); paintMgba(r); },
      restart: () => act("update/restart"),
      install: () => act("install", {}, "Installing…"),
      appmode: () => act("appmode", { on: true }),
      game: () => act("appmode", { on: false }),
      "update-check": () => act("update/check"),
      "update-install": () => act("update/install"),
    };
    return map[d.action]?.();
  }
  // controls
  if (d.pick) return pickButton(d.pick);
  if (d.everyway) return openEvery(d.everyway);
  if (t.id === "btnDone") return closeButton();
  if (t.id === "wayMore") { moreOpen = !moreOpen; return repaintButton("#wayMore"); }
  if (d.tune) return tune(d.tune, d);
  if (t.id === "btnGroupPlus") { groupNew = ""; return repaintButton("#newGroup"); }
  if (t.id === "btnGroupAdd") return addButtonGroup();
  if (t.id === "learnClose") return setLearnOpen(false);
  if (t.id === "learnOpen") { setLearnOpen(true); return $("#learnCard").scrollIntoView({ block: "start", behavior: "smooth" }); }
  if (t.id === "moreGames") return openMoreGames(!$(".find-card").classList.contains("open"));
  if (d.findmore !== undefined) { paintFind.more = true; return paintFind(); }
  if (d.mgmore !== undefined) { paintMyGames.more = true; return paintMyGames(); }
  if (t.classList.contains("tab")) { switchTab(d.tab); return scrollTo(0, 0); }
  if (d.delword) { delete draft.buttons[d.delword]; if (draft.word_modes) delete draft.word_modes[d.delword]; scheduleSave(); paintControls(); return paintCheatSheet(); }
  if (d.delend) { draft.end_words = { ...(draft.end_words || {}) }; delete draft.end_words[d.delend]; scheduleSave(); paintButtonTab(); return paintCheatSheet(); }
  if (d.count !== undefined && $("#tab-button").contains(t)) { draft.counts = { ...(draft.counts || {}) }; if (d.count) draft.counts[selected] = d.count; else delete draft.counts[selected]; scheduleSave(); return paintButtonTab(); }
  if (d.scount !== undefined) { draft.special = { ...(draft.special || {}), count: d.scount }; scheduleSave(); return paintButtonTab(); }
  if (d.order) return setPhrase(d.phway, d.phword, d.order);
  if (d.delphrase) return setPhrase(d.phway, d.delphrase, null);
  if (d.waytab) return openWay(d.waytab);
  if (d.resetway) return resetWay(selected, d.resetway);
  if (d.delskip !== undefined) { draft.repeat = { ...(draft.repeat || {}), word: "" }; scheduleSave(); paintControls(); return paintCheatSheet(); }
  if (t.id === "allButtons") { allButtons = !allButtons; paintOverview(); const el = $("#allButtons"); return S.app_mode ? setVF(el) : el?.focus({ preventScroll: true }); }
  if (t.id === "tryBtn") return previewButton();
  if (d.delstop) {
    const sp = specials();
    if (sp.stop.length <= 1) return toast("Keep at least one stop word.", true);
    draft.hold = draft.hold || {}; draft.hold.stop_words = sp.stop.filter((w) => w !== d.delstop);
    scheduleSave(); paintButtonTab(); return paintCheatSheet();
  }
  if (d.delcombo) {
    const w = d.delcombo;
    return confirmDialog(`Remove “${w}”?`, "The word will stop doing anything in this profile.", "Remove", () => {
      delete draft.combos[w]; scheduleSave(); paintCustomTab(); paintCombos(); paintCheatSheet();
    }, true);
  }
  if (d.combobtn) return chooseStepButton(d.combobtn);
  if (t.id === "showLocked") { showLocked = !showLocked; return paintCombos(); }
  if (t.id === "progressOpen") { progressOpen = !progressOpen; return paintCombos(); }
  if (t.id === "progressReset") {
    return confirmDialog("Start over?", "Hides every combo that needs something from the game, until you find it again. Your own combos stay.", "Start over",
      () => act("progress/reset", { id: S.profile.id }));
  }
  if (d.have) return setHave(d.have, t.getAttribute("aria-pressed") !== "true");
  if (d.unlock) {
    const names = S.progress.combos.find((c) => c.id === d.unlock)?.missing || [];
    return (async () => { for (const i of S.progress.items.filter((x) => names.includes(x.name))) await setHave(i.id, true); })();
  }
  if (d.changeknown) {
    const c = S.progress.combos.find((x) => x.id === d.changeknown);
    newCombo = comboDraft(c.word, c.combo, { from: c.id, group: c.group, does: c.name });
    return openBuilder();
  }
  if (t.id === "comboStop") return stopPreview();
  if (t.id === "newComboBtn" || d.newcombo !== undefined) { if (newCombo.editing) newCombo = emptyCombo(); return openBuilder(true); }
  if (d.editcombo) {
    // Edit a saved combo in the same builder: everything can be changed, the word too.
    const w = d.editcombo, c = draft.combos[w];
    if (!c) return;
    newCombo = comboDraft(w, c);
    return openBuilder(true);
  }
  if (t.id === "cancelCombo") { if (newCombo.editing) newCombo = emptyCombo(); return openBuilder(false); }
  if (d.addword) return addWordTo(selected, d.addword, wayAt);
  if (d.setgroup !== undefined) return setGroup(selected, d.setgroup);
  if (d.comboword) { newCombo.word = d.comboword; return repaintBuilder(`[data-comboword="${d.comboword}"]`); }
  if (d.combogroup !== undefined) { newCombo.group = newCombo.group === d.combogroup ? "" : d.combogroup; return repaintBuilder(`[data-combogroup="${CSS.escape(d.combogroup)}"]`); }
  if (t.id === "groupPlus") { newCombo.groupNew = ""; return repaintBuilder("#groupNew"); }
  if (t.id === "groupAdd") return addGroup();
  if (t.id === "comboNext") {
    if (newCombo.pick.length || newCombo.wait) addPickedStep();      // chosen but not added yet: the last step
    if (!pressedSteps(newCombo).length) return toast("Choose at least one button first.", true);
    newCombo.naming = true; newCombo.at = -1; repaintBuilder("#comboWord");
    return builderTop();
  }
  if (t.id === "comboBack") { newCombo.naming = false; repaintBuilder("#comboNext"); return builderTop(); }
  if (d.step !== undefined) { const i = +d.step; newCombo.at = newCombo.at === i ? -1 : i; newCombo.naming = false; return repaintBuilder(`[data-step="${i}"]`); }
  if (t.id === "addStep") { addPickedStep(); repaintBuilder("[data-combobtn]"); return builderTop(); }
  if (t.id === "stepDone") { newCombo.at = -1; repaintBuilder("[data-combobtn]"); return builderTop(); }
  if (t.id === "stepDel") { newCombo.steps.splice(newCombo.at, 1); newCombo.at = -1; return repaintBuilder("[data-combobtn]"); }
  if (t.id === "stepDup") {      // the copy comes right after its step and is the chosen one, so Duplicate again adds another
    const nc = newCombo, st = nc.steps[nc.at];
    nc.steps.splice(++nc.at, 0, { buttons: st.buttons.slice(), ms: st.ms });
    return repaintBuilder("#stepDup");
  }
  if (t.id === "pickWait") {      // a pause is a step without buttons
    const nc = newCombo, cur = nc.steps[nc.at];
    if (cur) cur.buttons = []; else { nc.wait = !nc.wait; nc.pick = []; }
    return repaintBuilder("#pickWait");
  }
  // The speed belongs to the step being made or changed; the next new step starts with the last one used.
  if (d.combospeed) { const st = newCombo.steps[newCombo.at], v = Number(d.combospeed); if (st) st.ms = v; else newCombo.stepMs = v; return repaintBuilder(`[data-combospeed="${d.combospeed}"]`); }
  if (d.stepms) { const st = newCombo.steps[newCombo.at], n = Number(d.stepms); if (st) st.ms = stepMsNudge(st.ms, n); else newCombo.stepMs = stepMsNudge(newCombo.stepMs, n); return repaintBuilder(`[data-stepms="${d.stepms}"]`); }
  if (d.stepmove) {
    const a = newCombo.steps, i = newCombo.at, j = i + Number(d.stepmove);
    if (a[i] && a[j]) { [a[i], a[j]] = [a[j], a[i]]; newCombo.at = j; }
    return repaintBuilder(`[data-stepmove="${d.stepmove}"]`);
  }
  if (t.id === "tryDraft") return previewCombo(cleanWord(newCombo.word) || "new combo", { mode: "sequence", steps: newCombo.steps });
  if (t.id === "addCombo") {
    const w = cleanWord(newCombo.word);
    return w && w !== newCombo.editing ? withWord(w, saveCombo) : saveCombo();
  }
  if (t.id === "akeySave") {
    try { learn.key = await act("vision/key", { key: $("#akey").value, provider: learn.keyFor || learn.key.provider }, "Key saved"); } catch { return; }
    learn.keyFor = null;
    return paintKeys();
  }
  if (d.lprov) { learn.keyFor = d.lprov; return paintAdminKeys(); }
  if (d.luse) { learn.key = await act("vision/use", { provider: d.luse }, "Saved"); learn.keyFor = null; return paintKeys(); }
  if (t.id === "lforget") { learn.key = await act("vision/forget", { provider: learn.keyFor || learn.key.provider }, "Key removed"); return paintKeys(); }
  if (t.id === "cloudIn") {
    try { await act("cloud/signin", {}); } catch { return; }
    cloud.pending = true; return paintCloud();
  }
  if (t.id === "cloudOut") { cloud = await act("cloud/signout", {}, "Signed out"); return paintCloud(); }
  if (t.id === "cloudSync") { cloud.syncing = true; paintCloud(); return act("cloud/sync", {}).catch(() => {}); }
  if (t.id === "cloudSave") {
    const vals = {};
    for (const k of ["project_id", "api_key", "client_id", "client_secret"]) vals[k] = $(`#cc_${k}`)?.value || "";
    try { cloud = { ...cloud, ...await act("cloud/config", vals, "Saved") }; } catch { return; }
    return paintCloud();
  }
  if (t.id === "cloudInvite") {
    let r; try { r = await act("cloud/invite", { email: $("#inviteEmail").value }); } catch { return; }
    toast(`Invited ${r.invited}. They sign in on Settings with that Gmail.`);
    cloudMembers = r.members || cloudMembers; return paintCloudAdmin();
  }
  if (t.id === "appVersion") return unlockAdmin();
  if (t.id === "adminUnlockGo") return unlockAdmin($("#adminPin")?.value || "");
  if (t.id === "adminLock") { role = await act("admin/lock", {}, "Admin locked"); show("play"); return paintRole(); }
  if (t.id === "adminPinSave") {
    try { role = await act("admin/pin", { pin: $("#newPin").value }, $("#newPin").value ? "PIN saved" : "PIN removed"); } catch { return; }
    return paintRole();
  }
  if (d.video && !window.PREVIEW) { e.preventDefault(); return act("video/open", { q: d.video }); }      // said by voice, a page may not open windows itself; the app can
  if (d.clipopen && !window.PREVIEW) { e.preventDefault(); return act("video/open", { id: d.clipopen, by: d.by }); }
  if (d.clipstop !== undefined) { const c = t.closest(".clip"); if (c !== clipNow) { clipStopped = false; return startClip(c, true); } const on = $("span", t).textContent === "Pause"; clipStopped = on; stopClip(); if (!on) playClip(true); return; }
  if (d.addrec) return addRecommendation(d.addrec);
  if (t.id === "recsRefresh") {
    insights.focus = ($("#recsFocus")?.value || "").trim();
    insights.running = insights.asked = true; paintCombos();
    return act("insights/refresh", { id: S.profile.id, labels: allLabels(), focus: insights.focus }).catch(() => { insights.running = insights.asked = false; paintCombos(); });
  }
  if (d.combocat !== undefined) {
    comboCat = d.combocat; paintCombos();
    const b = $(`[data-combocat="${CSS.escape(comboCat)}"]`); b?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (S.app_mode && b) setVF(b);
    return;
  }
  if (t.id === "luselib") {
    const lib = learn.library;
    const res = await act("controls/apply", { id: S.profile.id, share: false, picks: { controls: lib.controls, combos: [] }, reference: null });
    learn.library = await get("controls/library").catch(() => lib);
    toast(`Added what's known: ${res.words.length} new word${res.words.length === 1 ? "" : "s"}.`);
    return;
  }
  if (t.id === "lrefresh") { learn.windows = null; return loadLearnBasics(); }
  if (t.id === "lgrab") return readControls({ source: "window", window_id: Number($("#lwin").value) });
  if (t.id === "lsave") return saveLearned();
  if (t.id === "lcancel") { learn = { ...learn, phase: "idle", reading: null }; return paintLearnTab(); }
  if (d.lctx) { learn.ctx = d.lctx; return paintLearnTab(); }
  if (d.saygroup) { sayGroup = d.saygroup; return paintCheatSheet(); }
  if (d.findgame) return findGame(d.findgame);
  if (picker && t.closest("#dialog")) {
    if (d.pplat) return pickPlatform(d.pplat);
    if (d.pgame) return pickGame(d.pgame);
    if (d.controller) { picker.controller = d.controller; drawPicker(); if (S.app_mode && $("#gpDone")) setVF($("#gpDone")); return; }   // next voice "select" creates it
    if (d.pstep) return pickerGo(Number(d.pstep));
    if (t.id === "gpDone") return pickerDone();
  }
  // profiles
  if (t.id === "newProfileBtn") return newProfileDialog();
  if (t.id === "profAddBtn") return addProfile();
  if (d.mygame) { window.Skins.select(d.mygame); return enterWith(gameGroups().find((g) => g.key === d.mygame), "profiles"); }
  if (d.hex) return window.Skins.hex(d.hex);
  if (d.launch) return playMyGame(d.ofgame, d.launch);
  if (d.rename) return renameProfile(S.profiles.find((p) => p.id === d.rename));
  if (d.editprof) return editProfile(d.editprof);
  if (d.romsetup !== undefined) return setUpRom(d.romsetup);
  if (t.id === "romSave") return act("roms/settings", { rom_folder: $("#romFolder").value, mgba_path: $("#mgbaPath").value }, "Saved");
  if (d.dup) return nameNewProfile(S.profiles.find((p) => p.id === d.dup), "Name the copy");
  if (d.del) {
    const p = S.profiles.find((x) => x.id === d.del);
    return confirmDialog(`Delete ${profileLabel(p)}?`, `Its words and settings for ${p.game ? gameTitle(p.game) : "this profile"} will be gone. The game stays.`, "Delete", () => act("profile/delete", { id: d.del }, "Deleted"), true);
  }
  // training
  if (d.tword) { train.words = train.words.includes(d.tword) ? train.words.filter((w) => w !== d.tword) : [...train.words, d.tword]; return paintTraining(); }
  if (t.id === "tStart") {
    train = { ...train, phase: "running", results: [], prompt: null, summary: null, rounds: Number($("#tRounds").value) };
    paintTraining();
    return act("train/start", { words: train.words, rounds: train.rounds }).catch(() => { train.phase = "idle"; paintTraining(); });
  }
  if (t.id === "tRetry" || d.retryword) {
    // Recalibrate just the words that were misheard, keeping the results of the rest.
    const words = d.retryword ? [d.retryword] : [...(train.summary?.weak || [])];
    train = { ...train, phase: "running", results: [], prompt: null, retryOf: train.summary, summary: null };
    paintTraining();
    return act("train/start", { words, rounds: train.rounds }).catch(() => { train.phase = "done"; train.summary = train.retryOf; paintTraining(); });
  }
  if (t.id === "tStop") return act("train/stop");
  if (t.id === "tResume") {   // carry on with the words not done yet, keeping the results so far
    const words = [...(train.summary?.left || [])];
    train = { ...train, phase: "running", results: [], prompt: null, retryOf: train.summary, summary: null };
    paintTraining();
    return act("train/start", { words, rounds: train.rounds }).catch(() => { train.phase = "done"; train.summary = train.retryOf; paintTraining(); });
  }
  if (t.id === "tAgain") { train.phase = "idle"; return paintTraining(); }
  if (t.id === "tApply") {
    draft.settings = { ...(draft.settings || {}), confirm_ms: train.summary.confirm_ms };
    await saveNow();
    toast(`Wait set to ${train.summary.confirm_ms} ms`);
    return paintCalibrate();
  }
  if (d.fixword) {
    selected = draft.buttons[d.fixword] || selected; picked = true; everyOpen = false; wayAt = wordMode(d.fixword, selected);
    show("controls"); switchTab("button"); paintControls();
    return $("#addWord")?.focus();
  }
  if (t.id === "openFolderBtn") return act("open/folder");
  if (t.id === "collectLogsBtn") return act("logs/collect");
});

$("#micSelect").addEventListener("change", (e) => act("app/set", { mic: e.target.value === "" ? null : Number(e.target.value) }, "Microphone changed"));
for (const [id, key] of [["#setAutoListen", "auto_listen"], ["#setLogin", "open_at_login"], ["#setBig", "big_text"], ["#setAutoUpdate", "auto_update"], ["#saveScreens", "save_screens"]]) {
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
  if (e.key === "Escape" && dialogOpen()) return closeDialog();
  if (e.target.matches("input, select, textarea")) return;
  if (e.key === "Escape") { closeDialog(); window.Skins?.closeHex(); act("release"); }
});
$("#railUpdate").addEventListener("click", () => (S?.update?.state === "ready" ? act("update/restart") : role.admin ? show("admin") : null));

// ---------------------------------------------------------------- hands-free steering
// The same moves work from the voice ("up", "select"...) and from the keyboard while steering.
let vf = null;          // element with the voice highlight
let vfRect = null;
// Behind another window (a game) the chosen button stops moving; the preview has no game.
if (!window.PREVIEW) for (const w of ["blur", "focus"]) addEventListener(w, () => document.documentElement.classList.toggle("resting", w === "blur"));
const viewHistory = [], scrolls = {};
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([type=file]):not([type=checkbox]):not([type=hidden]), input[type=checkbox]:not(.toggle-row input), select, summary, label.toggle-row, .controller .btn[tabindex="0"]';

function visible(el) {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  return !el.closest(".hidden, [inert]") && getComputedStyle(el).visibility !== "hidden";
}
// What sits on top and takes the voice: a running demo (only its Stop), the walkthrough menu, a dialog.
function overlayEl() {
  if (window.Guide?.active() && $("#tourBubble")) return $("#tourBubble");
  return $("#walkMenu") || (dialogOpen() ? $("#dialog") : null);
}
function scopes() {
  const o = overlayEl();
  if (o) return [o];
  return [$(".rail"), $(".topbar"), $("#banners"), $(".view.active"), $("#voiceBar")];
}
function candidates() {
  return scopes().flatMap((sc) => $$(FOCUSABLE, sc)).filter(visible).filter((el) => !el.closest(".menu.hidden"))
    .filter((el) => !document.documentElement.classList.contains("hex-open") || !el.matches(".hex-spot:not(.shut)"));      // choosing a console in the hexagon: the other shapes wait
}
let vfBeforeBar = null;
function setVF(el) {
  if (vf) vf.classList.remove("voice-focus");
  if (el && el.closest("#voiceBar") && vf && vf.closest(".view")) vfBeforeBar = vf;
  // One highlight at a time: a text box keeps its focus ring after the highlight moves on, so let go of it.
  // Only when the highlight moves on: without voice steering a text box keeps its cursor (this runs at every save).
  if (el && document.activeElement && document.activeElement !== el && document.activeElement.matches("input, select, textarea")) document.activeElement.blur();
  vf = el;
  if (!el) return;
  el.classList.add("voice-focus");
  window.Skins?.look(el);
  vfRect = el.getBoundingClientRect();
  const inClip = el.closest(".clip");
  if (inClip) inClip.scrollIntoView({ block: "start" });      // the whole combo in view, above the voice bar
  else el.scrollIntoView({ block: "nearest", inline: "nearest" });
  const name = el.getAttribute("aria-label") || el.innerText?.trim().split("\n")[0] || el.value || "";
  $("#srLive").textContent = name;
  // The browser's own focus ring follows the highlight, so there is only ever one choice that looks picked.
  if (el.matches("input, select") || dialogOpen()) el.focus({ preventScroll: true });
}
// A dialog opening (or its content changing) moves the highlight into it; closing it brings the
// highlight back to where it was, e.g. the game that opened it.
let dlgWasOpen = false, vfBeforeDialog = null;
function onDialogChange() {
  const open = dialogOpen();
  if (open && !dlgWasOpen) vfBeforeDialog = vf;
  if (open && S?.app_mode && (!vf || !$("#dialog").contains(vf) || !vf.isConnected)) { setVF(null); ensureVF(); }
  if (!open && dlgWasOpen && S?.app_mode) {
    const back = vfBeforeDialog;
    if (back && back.isConnected && visible(back)) setVF(back); else { setVF(null); ensureVF(); }
  }
  dlgWasOpen = open;
}
new MutationObserver(onDialogChange).observe($("#dialog"), { attributes: true, attributeFilter: ["class"] });
new MutationObserver(onDialogChange).observe($("#dialogBody"), { childList: true });
function center(r) { return [r.left + r.width / 2, r.top + r.height / 2]; }
function dialogOpen() { return !$("#dialog").classList.contains("hidden"); }
// While a dialog is open the highlight lives inside it: on the button the dialog chose (its focus),
// else on its Cancel / close button, so "select" never does something unseen behind it.
function inScope(el) { const o = overlayEl(); return !o || o.contains(el); }
// Where the highlight may land by itself (steering starts, the page redraws): never on something that
// deletes. The player can still move to it and choose it, which asks first.
function risky(el) { return el.matches(".danger, [data-del], [data-delcombo], [data-delend], [data-delstop], [data-delword], [data-delphrase]"); }
function ensureVF() {
  if (vf && vf.isConnected && visible(vf) && inScope(vf)) return vf;
  const all = candidates();
  const list = all.filter((el) => !risky(el)).concat(all.filter(risky));
  if (!list.length) return null;
  if (overlayEl()) {
    const f = document.activeElement;
    setVF(list.includes(f) ? f : list.find((el) => el.matches("[data-close]")) || list[0]);
  } else if (vfRect) {   // the page redrew: pick whatever is now closest to where the highlight was
    const [x, y] = center(vfRect);
    list.sort((a, b) => { const [ax, ay] = center(a.getBoundingClientRect()), [bx, by] = center(b.getBoundingClientRect());
      return Math.hypot(ax - x, ay - y) - Math.hypot(bx - x, by - y); });
    setVF(list.find((el) => !risky(el)) || list[0]);
  } else {
    setVF(list.find((el) => el.closest(".view.active")) || list[0]);
  }
  return vf;
}
function moveDir(dir) {
  const cur = ensureVF();
  if (!cur) return;
  // Up from the voice bar goes back to where the highlight was on the page (the last game), not to
  // whatever happens to sit straightest above the bar.
  if (dir === "up" && cur.closest("#voiceBar") && vfBeforeBar?.isConnected && visible(vfBeforeBar) && inScope(vfBeforeBar)) return setVF(vfBeforeBar);
  // Down from a page's header (its button, top right) goes to the first thing on the
  // page, not to whatever is straightest below that corner.
  const head = cur.closest(".page-head, .stage-head");
  if (dir === "down" && head && !overlayEl()) {
    const list = candidates(), i = list.indexOf(cur);
    const first = list.slice(i + 1).find((el) => !head.contains(el) && el.closest(".view.active"));
    if (first) return setVF(first);
  }
  // In the feed: up and down go from combo to combo, left and right through the choices on one.
  const clip = cur.closest(".clip");
  if (clip) {
    const side = $$(".clip-act", clip), i = side.indexOf(cur);
    const next = dir === "down" ? clip.nextElementSibling : clip.previousElementSibling;
    const to = dir === "left" || dir === "right" ? side[i + (dir === "right" ? 1 : -1)] : next && $(".clip-act", next);
    if (to) return setVF(to);
    if (dir === "left" || dir === "right") return;
  }
  if (cur.matches('input[type="range"], input[type="number"], select') && (dir === "left" || dir === "right")) return adjust(cur, dir === "right" ? 1 : -1);
  // Along the menu, one word is one page, whichever side of the window this look puts the menu on.
  const nav = $$(".nav-item").filter((el) => visible(el) && inScope(el));
  const flat = nav.length > 1 && Math.abs(nav[0].getBoundingClientRect().top - nav[1].getBoundingClientRect().top) < 4;
  if (nav.includes(cur) && flat === (dir === "left" || dir === "right")) {
    const next = nav[nav.indexOf(cur) + (dir === "right" || dir === "down" ? 1 : -1)];
    if (next) return setVF(next);
  }
  const inView = cur.closest(".view");
  const cr = cur.getBoundingClientRect();
  const [cx, cy] = center(cr);
  let best = null, bestScore = Infinity;
  for (const el of candidates()) {
    if (el === cur || cur.contains(el) || el.contains(cur)) continue;
    const r = el.getBoundingClientRect();
    const [x, y] = center(r);
    const dx = x - cx, dy = y - cy;
    const main = { left: -dx, right: dx, up: -dy, down: dy }[dir];
    // Sideways distance counts from edge to edge, so a wide box straight below is "down".
    const side = dir === "left" || dir === "right" ? Math.max(0, r.top - cr.bottom, cr.top - r.bottom) : Math.max(0, r.left - cr.right, cr.left - r.right);
    if (main <= 4) continue;
    // Inside a page, the page comes first: the bars over it (nav, voice bar) are for when nothing is left that way.
    // Sideways along a bar stays on the bars the same way.
    const bar = inView ? (el.closest(".rail, #voiceBar") ? 2000 : 0) : (flat && (dir === "left" || dir === "right") && el.closest(".view") ? 2000 : 0);
    // And inside a card, the card comes first: "down" from a word goes to Start training below it,
    // not to the next card because that one happens to sit straighter below.
    const card = cur.closest(".card"), leave = card && !card.contains(el) ? 1500 : 0;
    const score = main + side * 2.2 + bar + leave;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  // Leaving the page towards a menu that runs along the top or bottom lands on the page you are on.
  if (best && inView && flat && !best.closest(".view") && (dir === "up" || dir === "down")) {
    const on = nav.find((el) => el.classList.contains("active"));
    const y = on && center(on.getBoundingClientRect())[1];
    if (on && (dir === "up" ? y < cy : y > cy)) best = on;
  }
  if (best) setVF(best);
}
function moveOrder(step) {
  const list = candidates();
  const cur = ensureVF();
  const i = Math.max(0, list.indexOf(cur));
  setVF(list[(i + step + list.length) % list.length]);
}
function adjust(el, step) {
  if (el.tagName === "SELECT") {
    el.selectedIndex = Math.min(el.options.length - 1, Math.max(0, el.selectedIndex + step));
  } else {
    const v = Number(el.value) + step * Number(el.step || 1) * (el.type === "range" && Number(el.step || 1) < 20 ? 5 : 1);
    el.value = String(Math.min(el.max === "" ? Infinity : Number(el.max), Math.max(el.min === "" ? -Infinity : Number(el.min), v)));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  el.dispatchEvent(new Event("change", { bubbles: true }));
  $("#srLive").textContent = el.tagName === "SELECT" ? el.options[el.selectedIndex].text : el.value;
}
function activate() {
  const el = ensureVF();
  if (!el) return;
  vfRect = el.getBoundingClientRect();
  if (el.matches('input[type="number"]')) return toast("Say left or right to change it.");
  if (el.matches("input:not([type=range]):not([type=checkbox])")) return startDictation(el);
  if (el.matches('input[type="range"], select')) return toast("Say left or right to change it.");
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  setTimeout(() => ensureVF(), 60);
}
function goBack() {
  if (window.Guide?.active()) return window.Guide.stop();
  if ($("#walkMenu")) return window.Guide.closeMenu();
  if (!$("#dialog").classList.contains("hidden")) return closeDialog();
  if (window.Skins?.closeHex(true)) return;      // the consoles in the middle of the hexagon go back into their shape
  if ($("#view-play").classList.contains("active")) return window.Skins?.choice ? window.Skins.choose("") : undefined;      // out of the console, to the home page
  show(viewHistory.pop() || "play", true);
  if (!S.app_mode) return;
  setVF(null); vfRect = null;
  if ($("#view-play").classList.contains("active")) window.Skins?.settle();
  else setVF($("#view-profiles.active .active [data-launch], #view-profiles.active [data-launch]") || ensureVF());
}
function onNav(cmd, shape) {
  if (cmd === "library") cmd = "play";
  if (cmd === "voice") cmd = "calibrate";
  window.Skins?.skip();   // a word always goes ahead: it never waits for a start-up scene
  $("#vbLast").textContent = shape || cmd;
  // A page name always gets you out, of a demo and the walkthrough menu too.
  if (!["up", "down", "left", "right", "next", "previous", "select", "back"].includes(cmd)) {
    if (window.Guide?.active()) window.Guide.stop();
    if ($("#walkMenu")) window.Guide.closeMenu();
  }
  if (["up", "down", "left", "right"].includes(cmd)) return moveDir(cmd);
  if (cmd === "next") return moveOrder(1);
  if (cmd === "previous") return moveOrder(-1);
  if (cmd === "select") return activate();
  if (cmd === "console") {      // a console's name: its shape opens, at home only
    if (dialogOpen()) return;
    if (window.Skins?.choice) return toast("Say “home” first: consoles are chosen there.");
    if (!$("#view-play").classList.contains("active")) show("play");
    return window.Skins?.say(shape);
  }
  if (cmd === "back") return goBack();
  if (cmd === "learn") { if (!$("#dialog").classList.contains("hidden")) closeDialog(); show("controls"); setLearnOpen(true); setVF($("#learnCard button, #learnCard label")); return $("#learnCard").scrollIntoView({ block: "start" }); }
  if (cmd === "home") { if (dialogOpen()) closeDialog(); if (window.Skins?.choice) window.Skins.choose(""); else { show("play"); window.Skins?.settle(); } setVF(null); vfRect = null; return; }
  if (cmd === "help") {   // walk through the page you are on
    const cur = $(".view.active")?.id?.replace("view-", "");
    return window.Guide?.has(cur) ? window.Guide.demo(cur) : show("settings");
  }
  if (cmd === "admin") { if (!$("#dialog").classList.contains("hidden")) closeDialog(); if (!role.admin) return unlockAdmin(); show("admin"); setVF(null); vfRect = null; return ensureVF(); }
  if (["play", "controls", "combos", "profiles", "calibrate", "settings"].includes(cmd)) {
    if (!$("#dialog").classList.contains("hidden")) closeDialog();   // a page name always gets you out
    if (["controls", "combos", "profiles"].includes(cmd)) return openPage(cmd);
    show(cmd); setVF(null); vfRect = null; ensureVF();
    // Calibrate's main job is voice training: start on its button (Start, Stop, Carry on, Use).
    if (cmd === "calibrate") { const t = $("#tResume, #tStart, #tStop, #tApply, #tAgain"); if (t) setVF(t); }
  }
}
function paintSteering() {
  const on = !!S.app_mode;
  document.body.classList.toggle("steering", on);
  $("#voiceBar").classList.toggle("hidden", !on);
  $("#vbWords").textContent = S.dictating
    ? "Say the text for the highlighted box · “delete” removes the last word · “clear” · “done” when finished · “cancel”"
    : "up · down · left · right · select · back · next · home · page names · “game” to play";
  $("#vbShort").textContent = S.dictating ? "Say the text, then “done”" : "up · down · left · right · select · back · home · game";
  document.body.classList.toggle("dictating", !!S.dictating);
  if (!S.dictating && dict) dict = null;
  $("#hfWord").textContent = `“${(draft?.listening || {}).app_word ?? "controller"}”`;
  // Steering starts afresh on the page in view: at its first safe control, not near where an earlier
  // highlight happened to be (on Profiles that was "Delete").
  if (on && !paintSteering.was) { setVF(null); vfRect = null; }
  paintSteering.was = on;
  if (on) ensureVF(); else setVF(null);
  fitClips();
}
document.addEventListener("keydown", (e) => {
  if (!S?.app_mode || e.target.matches("input:not([type=range]), textarea")) return;
  const map = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "select", Escape: "back", Tab: e.shiftKey ? "previous" : "next" };
  if (map[e.key]) { e.preventDefault(); e.stopPropagation(); onNav(map[e.key]); }
}, true);

setLearnOpen(false);
connect();
loadRole();
loadCloud();
$("#askSearch").addEventListener("input", (e) => { askQ = e.target.value.trim(); paintAsk(); });
$("#myGamesSearch").addEventListener("input", (e) => { myFilter.q = e.target.value.trim(); paintMyGames(); });
$("#findGame").addEventListener("input", (e) => {
  findQ = e.target.value.trim();
  clearTimeout(findTimer);
  paintFind.more = false;
  findTimer = setTimeout(() => findGames(findQ), 220);
});
findGames("");
