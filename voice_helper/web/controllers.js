// Controller pictures for each console, drawn as SVG.
// Buttons are named by position, Xbox style (A = bottom face button), whatever the console;
// each console only changes the picture and the names shown.
//
// The pictures are original drawings that follow each real controller's shape, colours and
// button layout so players recognise them. They carry no logos, wordmarks or copied artwork.

const CONSOLES = {
  xbox: {
    name: "Xbox One / PC",
    short: "Xbox",
    labels: {
      A: "A", B: "B", X: "X", Y: "Y", START: "Menu", BACK: "View", GUIDE: "Guide",
      LEFT_SHOULDER: "LB", RIGHT_SHOULDER: "RB", LEFT_TRIGGER: "LT", RIGHT_TRIGGER: "RT",
      LEFT_THUMB: "LS", RIGHT_THUMB: "RS",
    },
    faceColors: { A: "#6fd264", B: "#f2564f", X: "#4aa3ff", Y: "#f7cf3f" },
  },
  playstation: {
    name: "PlayStation 5",
    short: "PS5",
    labels: {
      A: "Cross", B: "Circle", X: "Square", Y: "Triangle", START: "Options", BACK: "Create", GUIDE: "PS",
      LEFT_SHOULDER: "L1", RIGHT_SHOULDER: "R1", LEFT_TRIGGER: "L2", RIGHT_TRIGGER: "R2",
      LEFT_THUMB: "L3", RIGHT_THUMB: "R3",
    },
    faceColors: { A: "#c9ced8", B: "#c9ced8", X: "#c9ced8", Y: "#c9ced8" },
  },
  switch: {
    name: "Nintendo Switch",
    short: "Switch",
    labels: {
      // By position: the bottom button is B on a Nintendo controller, the right one is A.
      A: "B", B: "A", X: "Y", Y: "X", START: "+", BACK: "−", GUIDE: "Home",
      LEFT_SHOULDER: "L", RIGHT_SHOULDER: "R", LEFT_TRIGGER: "ZL", RIGHT_TRIGGER: "ZR",
      LEFT_THUMB: "LS", RIGHT_THUMB: "RS",
    },
    faceColors: { A: "#eceef2", B: "#eceef2", X: "#eceef2", Y: "#eceef2" },
  },
  gbc: {
    name: "Game Boy Color",
    short: "GBC",
    labels: { A: "A", B: "B", START: "Start", BACK: "Select" },
    faceColors: { A: "#eceef2", B: "#eceef2" },
    buttons: ["A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "START", "BACK"],
  },
  switch2: {
    name: "Nintendo Switch 2",
    short: "Switch 2",
    labels: {
      A: "B", B: "A", X: "Y", Y: "X", START: "+", BACK: "−", GUIDE: "Home",
      LEFT_SHOULDER: "L", RIGHT_SHOULDER: "R", LEFT_TRIGGER: "ZL", RIGHT_TRIGGER: "ZR",
      LEFT_THUMB: "LS", RIGHT_THUMB: "RS",
    },
    faceColors: { A: "#eceef2", B: "#eceef2", X: "#eceef2", Y: "#eceef2" },
  },
  gamecube: {
    name: "Nintendo GameCube",
    short: "GameCube",
    // As Dolphin maps a virtual Xbox pad: same-named face buttons, Z on RB, L and R on the triggers.
    labels: {
      A: "A", B: "B", X: "X", Y: "Y", START: "Start/Pause",
      RIGHT_SHOULDER: "Z", LEFT_TRIGGER: "L", RIGHT_TRIGGER: "R",
    },
    kinds: { RIGHT_SHOULDER: "button" },
    sticks: { LSTICK: "Control stick", RSTICK: "C-stick" },
    buttons: ["A", "B", "X", "Y", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
      "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
      "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER", "START"],
    faceColors: { A: "#22c2a8", B: "#e2283c", X: "#e1e3e9", Y: "#e1e3e9" },
  },
  n64: {
    name: "Nintendo 64",
    short: "N64",
    // As N64 emulators map a virtual Xbox pad: A on A, B on X, Z on LT, L and R on the bumpers,
    // and the four C buttons on the right stick.
    labels: {
      A: "A", X: "B", START: "Start", LEFT_TRIGGER: "Z", LEFT_SHOULDER: "L", RIGHT_SHOULDER: "R",
    },
    kinds: { LEFT_SHOULDER: "button", RIGHT_SHOULDER: "button" },
    sticks: { LSTICK: "Control stick", RSTICK: "C buttons" },
    cButtons: true,
    buttons: ["A", "X", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
      "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
      "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "START"],
    faceColors: { A: "#2150c4", X: "#1f9c52" },
  },
  gba: {
    name: "Game Boy Advance",
    short: "GBA",
    // As mGBA is set up by the app: Xbox A is GBA A, B is B, LB and RB are L and R, View is Select.
    labels: { A: "A", B: "B", START: "Start", BACK: "Select", LEFT_SHOULDER: "L", RIGHT_SHOULDER: "R" },
    kinds: { LEFT_SHOULDER: "button", RIGHT_SHOULDER: "button" },
    buttons: ["A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER", "START", "BACK"],
    faceColors: { A: "#d3d4da", B: "#d3d4da" },
  },
  gbasp: {
    name: "Game Boy Advance SP",
    short: "GBA SP",
    labels: { A: "A", B: "B", START: "Start", BACK: "Select", LEFT_SHOULDER: "L", RIGHT_SHOULDER: "R" },
    kinds: { LEFT_SHOULDER: "button", RIGHT_SHOULDER: "button" },
    buttons: ["A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER", "START", "BACK"],
    faceColors: { A: "#5a5c63", B: "#5a5c63" },
  },
};

// Two-letter badge shown next to profile names, and the order consoles are offered in.
const BADGES = { xbox: "XB", playstation: "PS", switch: "NS", switch2: "S2", gba: "GBA", gbc: "GBC", gbasp: "SP", gamecube: "GC", n64: "64" };
const CONSOLE_ORDER = ["playstation", "xbox", "switch", "switch2", "gamecube", "n64", "gba", "gbasp", "gbc"];

const DIR_NAMES = { UP: "up", DOWN: "down", LEFT: "left", RIGHT: "right" };

function buttonName(consoleId, b) {
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  if (b.startsWith("DPAD_")) return `D-pad ${DIR_NAMES[b.slice(5)]}`;
  if (c.cButtons && b.startsWith("RSTICK_")) return `C ${DIR_NAMES[b.slice(7)]} button`;
  const sticks = c.sticks || {};
  if (b.startsWith("LSTICK_")) return `${sticks.LSTICK || "Left stick"} ${DIR_NAMES[b.slice(7)]}`;
  if (b.startsWith("RSTICK_")) return `${sticks.RSTICK || "Right stick"} ${DIR_NAMES[b.slice(7)]}`;
  const label = c.labels[b] || b;
  const kind = (c.kinds || {})[b] || {
    LEFT_SHOULDER: "bumper", RIGHT_SHOULDER: "bumper", LEFT_TRIGGER: "trigger", RIGHT_TRIGGER: "trigger",
    LEFT_THUMB: "stick press", RIGHT_THUMB: "stick press", START: "button", BACK: "button", GUIDE: "button",
  }[b];
  if (kind && (consoleId === "gba" || consoleId === "gbasp" || consoleId === "gbc")) return `${label} ${b.endsWith("SHOULDER") ? "shoulder button" : "button"}`;
  if (kind) return `${label} ${kind}`;
  return `${label} button`;
}

function shortLabel(consoleId, b) {
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  if (b.includes("_UP")) return "↑";
  if (b.includes("_DOWN")) return "↓";
  if (b.includes("_LEFT") && !b.includes("SHOULDER") && !b.includes("TRIGGER") && !b.includes("THUMB")) return "←";
  if (b.includes("_RIGHT") && !b.includes("SHOULDER") && !b.includes("TRIGGER") && !b.includes("THUMB")) return "→";
  return c.labels[b] || b;
}

// ---- drawing helpers ---------------------------------------------------------------

const FONT = `font-family="Segoe UI Variable Display, Segoe UI, Inter, system-ui, sans-serif"`;

// Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour.
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  const ch = (v) => Math.round(v + (t - v) * p);
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

// Mirror an absolute path (M/L/C/Q/Z only, numbers in x y pairs) across the centre line x = 500.
function mirror(d) {
  return d.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g, (m, x, y) => `${+(1000 - +x).toFixed(2)} ${y}`);
}

// A left-right symmetric outline from its left half: start at the top centre (x = 500), go down
// the left side with cubic segments [c1, c2, end] and finish at the bottom centre.
function symPath(start, segs) {
  const m = ([x, y]) => [1000 - x, y];
  const p = (pt) => `${pt[0]} ${pt[1]}`;
  let d = `M${p(start)}`;
  for (const [c1, c2, e] of segs) d += ` C${p(c1)} ${p(c2)} ${p(e)}`;
  const ends = [start, ...segs.map((s) => s[2])];
  for (let i = segs.length - 1; i >= 0; i--) d += ` C${p(m(segs[i][1]))} ${p(m(segs[i][0]))} ${p(m(ends[i]))}`;
  return `${d} Z`;
}

// Gradients and filters for one picture. Ids are unique per picture so several can share a page.
class Defs {
  constructor(uid) { this.uid = uid; this.items = []; this.cache = new Map(); this.n = 0; }
  make(key, build) {
    if (!this.cache.has(key)) {
      const id = `${this.uid}g${++this.n}`;
      this.items.push(build(id));
      this.cache.set(key, id);
    }
    return `url(#${this.cache.get(key)})`;
  }
  // Domed plastic, lit from the top left.
  dome(base, light = 0.32, dark = -0.42) {
    return this.make(`dome${base}${light}${dark}`, (id) =>
      `<radialGradient id="${id}" cx="0.36" cy="0.3" r="0.78"><stop offset="0" stop-color="${shade(base, light)}"/><stop offset="0.55" stop-color="${base}"/><stop offset="1" stop-color="${shade(base, dark)}"/></radialGradient>`);
  }
  // Dished (concave) surface: dark at the top, lit at the bottom.
  dish(base) {
    return this.make(`dish${base}`, (id) =>
      `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(base, -0.45)}"/><stop offset="1" stop-color="${shade(base, 0.18)}"/></linearGradient>`);
  }
  // The hole in the shell around a button or stick.
  well(base) {
    return this.make(`well${base}`, (id) =>
      `<radialGradient id="${id}" cx="0.5" cy="0.42" r="0.6"><stop offset="0.6" stop-color="${shade(base, -0.75)}"/><stop offset="1" stop-color="${shade(base, -0.4)}"/></radialGradient>`);
  }
  // Top-to-bottom fill for a moulded part.
  body(top, bottom) {
    return this.make(`body${top}${bottom}`, (id) =>
      `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`);
  }
  raw(s) { this.items.push(s); }
  toString() { return `<defs>${this.items.join("")}</defs>`; }
}

// Shared filters and overlays, added to every picture.
function baseDefs(D) {
  const u = D.uid;
  D.raw(`<filter id="${u}drop" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#000" flood-opacity="0.55"/></filter>`);
  D.raw(`<filter id="${u}soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>`);
  D.raw(`<filter id="${u}ground" x="-30%" y="-100%" width="160%" height="300%"><feGaussianBlur stdDeviation="22"/></filter>`);
  D.raw(`<filter id="${u}glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4"/></filter>`);
  D.raw(`<radialGradient id="${u}sheen" cx="0.45" cy="0.05" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="0.6" stop-color="#fff" stop-opacity="0.03"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`);
  D.raw(`<linearGradient id="${u}rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.35" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></linearGradient>`);
  D.raw(`<radialGradient id="${u}spec" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`);
}

// A moulded shell: soft shadow, gradient body, a sheen from above and a lit rim.
function shell(D, d, top, bottom, extra = "") {
  const u = D.uid;
  return `<path class="body" d="${d}" fill="${D.body(top, bottom)}" filter="url(#${u}drop)" ${extra}/>
    <path class="body-sheen" d="${d}" fill="url(#${u}sheen)" pointer-events="none"/>
    <path class="body-rim" d="${d}" fill="none" stroke="url(#${u}rim)" stroke-width="2.2" pointer-events="none"/>`;
}

function ground(D, cx, cy, rx, ry) {
  return `<ellipse class="ground" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity="0.45" filter="url(#${D.uid}ground)" pointer-events="none"/>`;
}

// Small shine on a domed button.
function spec(D, x, y, r) {
  return `<ellipse class="spec" cx="${x - r * 0.28}" cy="${y - r * 0.38}" rx="${r * 0.5}" ry="${r * 0.3}" fill="url(#${D.uid}spec)" pointer-events="none"/>`;
}

function label(x, y, text, size, fill, extra = "", weight = 700) {
  return `<text class="lbl" x="${x}" y="${y}" ${FONT} font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="${fill}" pointer-events="none" ${extra}>${text}</text>`;
}

// A round button sitting in its hole. `inner` is drawn on top (letter, symbol or hit area).
function roundButton(D, b, x, y, r, color, inner = "", cls = "") {
  return `<g class="btn ${cls}" data-btn="${b}">
    <circle class="hole" cx="${x}" cy="${y}" r="${r + 3.5}" fill="${D.well(color)}"/>
    <circle cx="${x}" cy="${y + 2.5}" r="${r}" fill="#000" opacity="0.5" filter="url(#${D.uid}soft)"/>
    <circle class="shape" cx="${x}" cy="${y}" r="${r}" fill="${D.dome(color)}" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
    ${inner}${spec(D, x, y, r)}
  </g>`;
}

// One analog stick: arrows around it for the four stick directions, the hole, and the cap.
// o: { well, cap, color, shell, arrow, arrowGap, accent }
function stick(D, prefix, thumb, cx, cy, o) {
  const d = o.well + (o.arrowGap ?? 16);
  const arrows = [["UP", cx, cy - d, 0], ["DOWN", cx, cy + d, 180], ["LEFT", cx - d, cy, 270], ["RIGHT", cx + d, cy, 90]]
    .map(([dir, x, y, rot]) =>
      `<g class="btn dir" data-btn="${prefix}_${dir}" transform="translate(${x} ${y}) rotate(${rot})">
         <circle class="hit" r="18" fill="#000" fill-opacity="0"/>
         <path class="shape" d="M-7 4 L0 -4 L7 4" fill="none" stroke="${o.arrow}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
       </g>`).join("");
  const r = o.cap, w = o.well;
  return `<g class="stick" data-stick="${prefix}">
    ${arrows}
    <circle class="stick-well" cx="${cx}" cy="${cy}" r="${w}" fill="${D.well(o.shell)}"/>
    <circle cx="${cx}" cy="${cy}" r="${w - 1}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" stroke-dasharray="${(w * 1.6).toFixed(1)} ${(w * 4.7).toFixed(1)}" stroke-dashoffset="${(-w * 0.6).toFixed(1)}" pointer-events="none"/>
    ${o.accent ? `<circle cx="${cx}" cy="${cy}" r="${w - 4}" fill="none" stroke="${o.accent}" stroke-width="4" opacity="0.9" pointer-events="none"/>` : ""}
    <g class="btn stick-cap" data-btn="${thumb}">
      <circle cx="${cx}" cy="${cy + 5}" r="${r + 1}" fill="#000" opacity="0.55" filter="url(#${D.uid}soft)"/>
      <circle class="shape" cx="${cx}" cy="${cy}" r="${r}" fill="${D.dome(o.color, 0.22, -0.5)}" stroke="rgba(0,0,0,0.5)" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="${r - 3.5}" fill="none" stroke="rgba(0,0,0,0.38)" stroke-width="4.5" stroke-dasharray="1.6 2.6" pointer-events="none"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.66).toFixed(1)}" fill="${D.dish(o.color)}" stroke="rgba(255,255,255,0.10)" stroke-width="1" pointer-events="none"/>
      <ellipse cx="${cx - r * 0.3}" cy="${cy - r * 0.62}" rx="${r * 0.42}" ry="${r * 0.16}" fill="#fff" opacity="0.13" pointer-events="none"/>
    </g>
  </g>`;
}

// A trigger or bumper with its name moulded on it.
function shoulder(b, d, fill, edge, lx, ly, rot, text, ink, size = 15) {
  return `<g class="btn ${b.includes("TRIGGER") ? "trigger" : "bumper"}" data-btn="${b}">
      <path class="shape" d="${d}" fill="${fill}" stroke="${edge}" stroke-width="1.2"/>
      ${label(lx, ly, text, size, ink, `transform="rotate(${rot} ${lx} ${ly})"`)}</g>`;
}

// ---- Xbox One -------------------------------------------------------------------------
// Outline and layout traced from front photos of the original black controller.

const XBOX_BODY = symPath([500, 104], [
  [[420, 104], [340, 100], [306, 114]],
  [[270, 124], [240, 170], [220, 214]],
  [[200, 255], [176, 300], [158, 343]],
  [[138, 390], [122, 440], [120, 485]],
  [[118, 535], [136, 584], [174, 584]],
  [[198, 584], [210, 566], [216, 548]],
  [[228, 512], [246, 476], [270, 452]],
  [[290, 430], [306, 408], [328, 400]],
  [[380, 390], [450, 392], [500, 392]],
]);

// Bumpers and triggers sit behind the shell; from the front only their top edges show.
function xboxShoulders(D, lab) {
  const LT = "M206 214 C206 128 246 74 318 62 L368 58 Q386 58 386 76 L386 150 L222 236 Z";
  const LB = "M178 246 C190 158 236 108 306 90 L370 84 Q388 84 388 102 L388 140 L196 268 Z";
  const trig = D.body("#2c2e33", "#141518"), bump = D.body("#3a3d42", "#1d1f22");
  const e = "rgba(255,255,255,0.10)", ink = "#9aa0aa";
  return shoulder("LEFT_TRIGGER", LT, trig, e, 300, 84, -14, lab.LEFT_TRIGGER, ink) +
    shoulder("RIGHT_TRIGGER", mirror(LT), trig, e, 700, 84, 14, lab.RIGHT_TRIGGER, ink) +
    shoulder("LEFT_SHOULDER", LB, bump, e, 248, 120, -32, lab.LEFT_SHOULDER, ink, 13) +
    shoulder("RIGHT_SHOULDER", mirror(LB), bump, e, 752, 120, 32, lab.RIGHT_SHOULDER, ink, 13);
}

// A one-piece glossy cross that rocks, in a round dip in the shell.
function xboxDpad(D, cx, cy) {
  const w = 18, l = 50, r = 6;
  const fill = D.dome("#2a2c30", 0.35, -0.5);
  const rot = { UP: 0, RIGHT: 90, DOWN: 180, LEFT: 270 };
  const arm = (dir) => `<g class="btn" data-btn="DPAD_${dir}" transform="rotate(${rot[dir]} ${cx} ${cy})">
      <path class="shape" d="M${cx - w} ${cy - 4} L${cx - w} ${cy - l + r} Q${cx - w} ${cy - l} ${cx - w + r} ${cy - l} L${cx + w - r} ${cy - l} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r} L${cx + w} ${cy - 4} L${cx} ${cy + 4} Z" fill="${fill}" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
      <path d="M${cx - w + 4} ${cy - l + 6} L${cx + w - 4} ${cy - l + 6}" stroke="#fff" stroke-opacity="0.18" stroke-width="2" stroke-linecap="round" pointer-events="none"/>
      <path class="glyph-fill" d="M${cx - 5} ${cy - 30} L${cx} ${cy - 36} L${cx + 5} ${cy - 30} Z" fill="#7d838d"/>
    </g>`;
  const cross = `M${cx - w} ${cy - l} L${cx + w} ${cy - l} L${cx + w} ${cy - w} L${cx + l} ${cy - w} L${cx + l} ${cy + w} L${cx + w} ${cy + w} L${cx + w} ${cy + l} L${cx - w} ${cy + l} L${cx - w} ${cy + w} L${cx - l} ${cy + w} L${cx - l} ${cy - w} L${cx - w} ${cy - w} Z`;
  return `<g class="dpad">
    <circle cx="${cx}" cy="${cy}" r="60" fill="${D.dish("#24262a")}"/>
    <circle cx="${cx}" cy="${cy}" r="60" fill="none" stroke="rgba(0,0,0,0.5)" stroke-width="2"/>
    <path d="${cross}" transform="translate(0 4)" fill="#000" opacity="0.6" filter="url(#${D.uid}soft)"/>
    ${arm("UP")}${arm("RIGHT")}${arm("DOWN")}${arm("LEFT")}
    <path d="M${cx - 10} ${cy - 10} L${cx + 10} ${cy + 10} M${cx + 10} ${cy - 10} L${cx - 10} ${cy + 10}" stroke="#000" stroke-opacity="0.35" stroke-width="1.5" pointer-events="none"/>
  </g>`;
}

function drawXbox(D, c) {
  const lab = c.labels;
  const shellC = "#232529";
  // Glossy panel across the top, which holds the Xbox button.
  const panel = `<path d="M396 106 C430 100 570 100 604 106 L584 146 C566 168 434 168 416 146 Z" fill="${D.body("#2a2c31", "#0b0c0e")}" stroke="rgba(255,255,255,0.12)" stroke-width="1.2" pointer-events="none"/>
    <path d="M404 110 C440 105 560 105 596 110" stroke="#fff" stroke-opacity="0.25" stroke-width="2" fill="none" pointer-events="none"/>`;
  // Black face buttons with coloured letters under a clear cap.
  const face = [["Y", 683, 140], ["X", 636, 187], ["B", 730, 187], ["A", 683, 234]].map(([b, x, y]) =>
    roundButton(D, b, x, y, 22, "#111214", label(x, y + 8, lab[b], 22, c.faceColors[b]), "face-btn")).join("");
  const small = (b, x, y, glyph) => `<g class="btn small-btn" data-btn="${b}">
      <circle cx="${x}" cy="${y}" r="15" fill="${D.well(shellC)}"/>
      <circle class="shape" cx="${x}" cy="${y}" r="12" fill="${D.dome("#1a1b1e")}" stroke="rgba(255,255,255,0.12)"/>
      ${glyph}<circle class="hit" cx="${x}" cy="${y}" r="21" fill="#000" fill-opacity="0"/>
    </g>`;
  const view = small("BACK", 452, 186, `<rect class="glyph-line" x="446" y="181" width="8" height="6.5" rx="1.2" fill="none" stroke="#c7ccd4" stroke-width="1.5"/>
      <rect class="glyph-line" x="450" y="184.5" width="8" height="6.5" rx="1.2" fill="#1a1b1e" stroke="#c7ccd4" stroke-width="1.5"/>`);
  const menu = small("START", 548, 186, `<path class="glyph-line" d="M543 182 L553 182 M543 186 L553 186 M543 190 L553 190" stroke="#c7ccd4" stroke-width="1.6" stroke-linecap="round"/>`);
  // Xbox button: a round, chrome-edged button that lights up white (drawn without the logo).
  const guide = `<g class="btn guide-btn" data-btn="GUIDE">
      <circle cx="500" cy="128" r="21" fill="#060607"/>
      <circle class="shape" cx="500" cy="128" r="18" fill="${D.dome("#3b3e44", 0.45, -0.55)}" stroke="#c9ced6" stroke-opacity="0.55" stroke-width="1.5"/>
      <circle cx="500" cy="128" r="11" fill="#eef3fa" opacity="0.55" filter="url(#${D.uid}glow)" pointer-events="none"/>
      <circle class="guide-ring" cx="500" cy="128" r="10" fill="#f6f8fb" opacity="0.92" pointer-events="none"/>
      ${spec(D, 500, 128, 18)}
      <circle class="hit" cx="500" cy="128" r="24" fill="#000" fill-opacity="0"/>
    </g>`;
  const st = { well: 41, cap: 34, color: "#26282c", shell: shellC, arrow: "rgba(255,255,255,0.28)", arrowGap: 12 };
  return `${xboxShoulders(D, lab)}
    ${ground(D, 500, 590, 360, 30)}
    ${shell(D, XBOX_BODY, "#3a3c41", "#1e2024")}
    ${panel}
    ${stick(D, "LSTICK", "LEFT_THUMB", 321, 170, st)}
    ${stick(D, "RSTICK", "RIGHT_THUMB", 605, 262, st)}
    ${xboxDpad(D, 410, 290)}
    ${face}${view}${menu}${guide}`;
}

// ---- PlayStation 5 --------------------------------------------------------------------
// Outline and layout traced from the maker's front view of the white controller.

const PS_BODY = symPath([500, 92], [
  [[420, 92], [300, 92], [251, 96]],
  [[215, 100], [185, 140], [168, 185]],
  [[150, 240], [122, 340], [120, 420]],
  [[117, 500], [125, 560], [140, 592]],
  [[155, 615], [195, 620], [216, 612]],
  [[240, 602], [258, 548], [272, 510]],
  [[288, 470], [305, 425], [332, 414]],
  [[380, 404], [450, 408], [500, 408]],
]);
// The black middle: under the touchpad, between the white wings, and down the inside of each grip.
const PS_CORE = symPath([500, 226], [
  [[420, 226], [380, 226], [352, 228]],
  [[325, 245], [295, 285], [276, 325]],
  [[260, 355], [243, 390], [232, 420]],
  [[210, 490], [185, 580], [172, 640]],
  [[260, 660], [420, 660], [500, 660]],
]);

function psSymbol(b, x, y, color) {
  const s = 9.5;
  const st = `stroke="${color}" stroke-width="2.4" fill="none" pointer-events="none"`;
  if (b === "A") return `<path class="glyph" d="M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}" ${st} stroke-linecap="round"/>`;
  if (b === "B") return `<circle class="glyph" cx="${x}" cy="${y}" r="${s + 0.5}" ${st}/>`;
  if (b === "X") return `<rect class="glyph" x="${x - s + 1}" y="${y - s + 1}" width="${2 * s - 2}" height="${2 * s - 2}" rx="1" ${st}/>`;
  return `<path class="glyph" d="M${x} ${y - s - 1} L${x + s + 1.5} ${y + s - 2} L${x - s - 1.5} ${y + s - 2} Z" ${st} stroke-linejoin="round"/>`;
}

// L1/R1 and L2/R2 are black and sit behind the shell; their top edges show from the front.
function psShoulders(D, lab) {
  const L2 = "M186 150 C196 88 236 46 300 38 L338 36 Q356 36 356 54 L356 120 L200 176 Z";
  const L1 = "M160 190 C172 118 214 70 292 60 L340 58 Q358 58 358 76 L358 112 L178 210 Z";
  const trig = D.body("#2a2b30", "#121316"), bump = D.body("#33353a", "#18191c");
  const e = "rgba(255,255,255,0.10)", ink = "#a3a9b4";
  return shoulder("LEFT_TRIGGER", L2, trig, e, 290, 56, -10, lab.LEFT_TRIGGER, ink) +
    shoulder("RIGHT_TRIGGER", mirror(L2), trig, e, 710, 56, 10, lab.RIGHT_TRIGGER, ink) +
    shoulder("LEFT_SHOULDER", L1, bump, e, 226, 104, -36, lab.LEFT_SHOULDER, ink, 13) +
    shoulder("RIGHT_SHOULDER", mirror(L1), bump, e, 774, 104, 36, lab.RIGHT_SHOULDER, ink, 13);
}

// Clear plastic button with a thin grey symbol, as on the white controller.
function psFace(D, b, x, y, r, ink) {
  return `<g class="btn face-btn" data-btn="${b}">
    <circle class="hole" cx="${x}" cy="${y}" r="${r + 3}" fill="${D.body("#b9bdc5", "#eef0f3")}"/>
    <circle cx="${x}" cy="${y + 2}" r="${r}" fill="#000" opacity="0.18" filter="url(#${D.uid}soft)"/>
    <circle class="shape" cx="${x}" cy="${y}" r="${r}" fill="${D.dome("#eef0f3", 0.12, -0.12)}" stroke="#aeb3bc" stroke-width="1.4"/>
    ${psSymbol(b, x, y, ink)}${spec(D, x, y, r)}
  </g>`;
}

// Four separate arrow-shaped clear buttons, pointing inwards.
function psDpad(D, cx, cy) {
  const fill = D.dome("#eef0f3", 0.12, -0.14);
  const one = (dir, rot) => `<g class="btn" data-btn="DPAD_${dir}" transform="rotate(${rot} ${cx} ${cy})">
      <path d="M${cx - 21} ${cy - 58} L${cx + 21} ${cy - 58} L${cx + 21} ${cy - 25} L${cx} ${cy - 9} L${cx - 21} ${cy - 25} Z" transform="translate(0 2)" fill="#000" opacity="0.16" filter="url(#${D.uid}soft)"/>
      <path class="shape" d="M${cx - 21} ${cy - 52} Q${cx - 21} ${cy - 60} ${cx - 13} ${cy - 60} L${cx + 13} ${cy - 60} Q${cx + 21} ${cy - 60} ${cx + 21} ${cy - 52} L${cx + 21} ${cy - 26} L${cx} ${cy - 10} L${cx - 21} ${cy - 26} Z" fill="${fill}" stroke="#aeb3bc" stroke-width="1.3" stroke-linejoin="round"/>
      <path class="glyph-fill" d="M${cx - 5} ${cy - 36} L${cx} ${cy - 43} L${cx + 5} ${cy - 36} Z" fill="#8a909a"/>
    </g>`;
  return `<g class="dpad">${one("UP", 0)}${one("RIGHT", 90)}${one("DOWN", 180)}${one("LEFT", 270)}</g>`;
}

function drawPlayStation(D, c) {
  const lab = c.labels;
  const u = D.uid;
  D.raw(`<clipPath id="${u}psclip"><path d="${PS_BODY}"/></clipPath>`);
  const core = `<g clip-path="url(#${u}psclip)" pointer-events="none">
      <path d="${PS_CORE}" fill="${D.body("#1d1e23", "#0b0c0e")}"/>
      <path d="${PS_CORE}" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="1.5"/>
    </g>`;
  // Touchpad, with the blue light bars down both sides.
  const strip = (d) => `<path d="${d}" stroke="#3d6dff" stroke-width="6" stroke-linecap="round" filter="url(#${u}glow)" opacity="0.9" fill="none" pointer-events="none"/>
    <path d="${d}" stroke="#8fb0ff" stroke-width="2.4" stroke-linecap="round" fill="none" pointer-events="none"/>`;
  const pad = `<path d="M352 93 L648 93 C653 93 656 97 655 102 L646 208 C645 219 638 225 628 225 L372 225 C362 225 355 219 354 208 L345 102 C344 97 347 93 352 93 Z" fill="${D.body("#ffffff", "#e2e4e8")}" stroke="rgba(0,0,0,0.16)" stroke-width="1.3" pointer-events="none"/>
    <path d="M372 225 L628 225" stroke="#000" stroke-opacity="0.35" stroke-width="2" pointer-events="none"/>
    ${strip("M342 100 C346 140 349 180 354 214")}${strip("M658 100 C654 140 651 180 646 214")}`;
  // Speaker holes under the touchpad.
  let grille = "";
  for (let row = 0; row < 2; row++) {
    for (let i = -3; i <= 3; i++) grille += `<circle cx="${500 + i * 8 + row * 4 - (row ? 4 : 0)}" cy="${246 + row * 7}" r="1.8" fill="#000" pointer-events="none"/>`;
  }
  const ink = "#8a909a";
  const face = [["Y", 746, 145], ["X", 692, 200], ["B", 800, 200], ["A", 746, 255]].map(([b, x, y]) => psFace(D, b, x, y, 24, ink)).join("");
  // Create and Options: small upright pills at the top corners of the touchpad.
  const pill = (b, x, y, icon) => `<g class="btn small-btn" data-btn="${b}">
      <rect x="${x - 9}" y="${y - 17}" width="18" height="34" rx="9" fill="${D.body("#b9bdc5", "#eef0f3")}"/>
      <rect class="shape" x="${x - 7}" y="${y - 15}" width="14" height="30" rx="7" fill="${D.dome("#eef0f3", 0.12, -0.14)}" stroke="#aeb3bc" stroke-width="1.2"/>
      ${icon}<rect class="hit" x="${x - 18}" y="${y - 38}" width="36" height="58" fill="#000" fill-opacity="0"/>
    </g>`;
  const create = pill("BACK", 318, 130, `<path class="glyph-line" d="M318 98 L318 104 M311 101 L314 105 M325 101 L322 105" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>`);
  const options = pill("START", 682, 130, `<path class="glyph-line" d="M676 97 L688 97 M676 101 L688 101 M676 105 L688 105" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>`);
  // PS button, drawn as a plain glossy button without the logo.
  const guide = `<g class="btn guide-btn" data-btn="GUIDE">
      <ellipse cx="500" cy="300" rx="21" ry="16" fill="#050506"/>
      <ellipse class="shape" cx="500" cy="300" rx="18" ry="13" fill="${D.dome("#2a2b30", 0.4, -0.5)}" stroke="rgba(255,255,255,0.16)"/>
      ${spec(D, 500, 300, 14)}
      <circle class="hit" cx="500" cy="300" r="22" fill="#000" fill-opacity="0"/>
    </g>`;
  const mute = `<rect class="deco mute" x="482" y="337" width="36" height="10" rx="5" fill="#1a1b1f" stroke="#6b7079" stroke-width="1.2" pointer-events="none"/>`;
  const st = { well: 44, cap: 38, color: "#232428", shell: "#141518", arrow: "rgba(255,255,255,0.3)", arrowGap: 10 };
  return `<g transform="translate(0 14)">
    ${psShoulders(D, lab)}
    ${ground(D, 500, 615, 370, 30)}
    ${shell(D, PS_BODY, "#ffffff", "#d3d6dc", `stroke="rgba(0,0,0,0.14)" stroke-width="1.5"`)}
    ${core}
    ${pad}${grille}
    ${stick(D, "LSTICK", "LEFT_THUMB", 366, 300, st)}
    ${stick(D, "RSTICK", "RIGHT_THUMB", 634, 300, st)}
    ${psDpad(D, 256, 200)}
    ${face}${create}${options}${guide}${mute}
  </g>`;
}

// ---- Nintendo Switch and Switch 2: two side controllers on a grip ----------------------
// From the front the grip and both side controllers make one rounded rectangle; the
// grip's handles are behind it. Positions are fractions of a side controller's width (w)
// and height (h), measured from front photos.

const NINTENDO = {
  switch: {
    // Slim side controllers in neon blue and red on a dark grey grip.
    x0: 200, w: 189, y0: 110, h: 540, r: 120,
    left: "#0ab9e6", right: "#ff5048", grip: ["#36383d", "#1d1f22"], button: "#1b1c1f", cap: "#2a2b2f",
    stickY: [0.24, 0.55], stickCap: 0.25, faceY: 0.27, padY: 0.52, homeY: 0.74, capY: 0.72,
    btn: 0.112, off: 0.24, ring: null, cButton: false, rail: null, homeRing: true,
  },
  switch2: {
    // Second generation: larger, dark grey, coloured rings round the sticks, a C button.
    x0: 231, w: 162, y0: 110, h: 540, r: 84,
    left: "#2d2f33", right: "#2d2f33", grip: ["#2c2e32", "#17181b"], button: "#18191c", cap: "#232427",
    stickY: [0.25, 0.51], stickCap: 0.21, faceY: 0.26, padY: 0.51, homeY: 0.69, capY: 0.69,
    btn: 0.12, off: 0.25, ring: ["#4cc8f2", "#ff6a3c"], cButton: true, rail: ["#2fb6ff", "#ff4d43"], homeRing: false,
  },
};

// Left side controller: square inner edge, rounded outer corners.
function sidePath(N) {
  const x0 = N.x0, x1 = N.x0 + N.w, y0 = N.y0, y1 = N.y0 + N.h, r = N.r, k = r * 0.5523;
  return `M${x1} ${y0} L${x0 + r} ${y0} C${x0 + r - k} ${y0} ${x0} ${y0 + r - k} ${x0} ${y0 + r} L${x0} ${y1 - r} C${x0} ${y1 - r + k} ${x0 + r - k} ${y1} ${x0 + r} ${y1} L${x1} ${y1} Z`;
}

// L and ZL wrap round the top outer corner, behind the side controller.
function nintendoShoulders(D, N, lab) {
  const x0 = N.x0, x1 = N.x0 + N.w, y0 = N.y0, r = N.r;
  const cx = x0 + r, cy = y0 + r, k = 0.5523;
  const band = (ro, xr) => `M${cx - ro} ${cy + 10} C${cx - ro} ${cy - ro * k} ${cx - ro * k} ${cy - ro} ${cx} ${cy - ro} L${xr - 14} ${cy - ro} Q${xr} ${cy - ro} ${xr} ${cy - ro + 14} L${xr} ${cy} Z`;
  const ZL = band(r + 38, x1 - 14), L = band(r + 18, x1 - 4);
  const trig = D.body("#34363b", "#17181b"), bump = D.body("#45484e", "#24262a");
  const e = "rgba(255,255,255,0.10)", ink = "#c3c7cf";
  const a = (rad, deg) => [cx - rad * Math.cos(deg * Math.PI / 180), cy - rad * Math.sin(deg * Math.PI / 180)];
  const [zlx, zly] = a(r + 28, 62), [lx, ly] = a(r + 9, 50);
  return shoulder("LEFT_TRIGGER", ZL, trig, e, zlx, zly + 5, -28, lab.LEFT_TRIGGER, ink) +
    shoulder("RIGHT_TRIGGER", mirror(ZL), trig, e, 1000 - zlx, zly + 5, 28, lab.RIGHT_TRIGGER, ink) +
    shoulder("LEFT_SHOULDER", L, bump, e, lx, ly + 5, -40, lab.LEFT_SHOULDER, ink, 13) +
    shoulder("RIGHT_SHOULDER", mirror(L), bump, e, 1000 - lx, ly + 5, 40, lab.RIGHT_SHOULDER, ink, 13);
}

// Four small round direction buttons, each with a triangle.
function nintendoDpad(D, N, cx, cy) {
  const off = N.off * N.w, r = N.btn * N.w;
  const tri = (x, y, rot) => `<path class="glyph-fill" d="M-4.5 3.5 L0 -4 L4.5 3.5 Z" transform="translate(${x} ${y}) rotate(${rot})" fill="#b9bdc5"/>`;
  const one = (dir, x, y, rot) => roundButton(D, `DPAD_${dir}`, x, y, r, N.button,
    `<circle class="hit" cx="${x}" cy="${y}" r="${r + 6}" fill="#000" fill-opacity="0"/>${tri(x, y, rot)}`);
  return `<g class="dpad">${one("UP", cx, cy - off, 0)}${one("DOWN", cx, cy + off, 180)}${one("LEFT", cx - off, cy, 270)}${one("RIGHT", cx + off, cy, 90)}</g>`;
}

function drawNintendo(D, c, id) {
  const N = NINTENDO[id], lab = c.labels;
  const w = N.w, h = N.h, y0 = N.y0, y1 = y0 + h;
  const xi = N.x0 + w, xo = 1000 - xi; // inner edges of the left and right side controllers
  const lcx = N.x0 + w / 2, rcx = 1000 - lcx;
  const Y = (f) => y0 + h * f;
  const SL = sidePath(N), SR = mirror(SL);
  const side = (d, color) => shell(D, d, shade(color, 0.12), shade(color, -0.2), `stroke="rgba(0,0,0,0.4)" stroke-width="1.2"`);
  // The middle of the grip: same height as the side controllers, with player lights by each rail.
  const mid = `M${xi - 2} ${y0 + 1} L${xo + 2} ${y0 + 1} L${xo + 2} ${y1 - 1} L${xi - 2} ${y1 - 1} Z`;
  let leds = "";
  for (let i = 0; i < 4; i++) {
    const ly = Y(0.42) + i * 13;
    leds += `<rect x="${xi + 14}" y="${ly}" width="5" height="7" rx="1.5" fill="#0c0d0f" stroke="#55585e" stroke-width="0.8" pointer-events="none"/>
      <rect x="${xo - 19}" y="${ly}" width="5" height="7" rx="1.5" fill="#0c0d0f" stroke="#55585e" stroke-width="0.8" pointer-events="none"/>`;
  }
  const rails = `<path d="M${xi} ${y0 + 2} L${xi} ${y1 - 2} M${xo} ${y0 + 2} L${xo} ${y1 - 2}" stroke="#08090a" stroke-width="3" pointer-events="none"/>
    ${N.rail ? `<path d="M${xi - 3} ${y0 + 8} L${xi - 3} ${y1 - 8}" stroke="${N.rail[0]}" stroke-width="2.5" pointer-events="none"/>
    <path d="M${xo + 3} ${y0 + 8} L${xo + 3} ${y1 - 8}" stroke="${N.rail[1]}" stroke-width="2.5" pointer-events="none"/>` : ""}`;
  const off = N.off * w, br = N.btn * w;
  const faceY = Y(N.faceY);
  const face = [["Y", rcx, faceY - off], ["X", rcx - off, faceY], ["B", rcx + off, faceY], ["A", rcx, faceY + off]].map(([b, x, y]) =>
    roundButton(D, b, x, y, br, N.button, label(x, y + 6.5, lab[b], Math.round(br * 0.95), "#e6e8ec", "", 500), "face-btn")).join("");
  // Minus is a flat bar and plus a cross, moulded on the shell at the top inner corners.
  const g = "#16171a";
  const my = y0 + h * 0.085, mx = xi - w * 0.2, px = 1000 - mx;
  const minus = `<g class="btn small-btn" data-btn="BACK">
      <rect class="shape" x="${mx - 11}" y="${my - 3.5}" width="22" height="7" rx="2" fill="${g}" stroke="rgba(255,255,255,0.12)"/>
      <circle class="hit" cx="${mx}" cy="${my}" r="20" fill="#000" fill-opacity="0"/>
    </g>`;
  const plus = `<g class="btn small-btn" data-btn="START">
      <path class="shape" d="M${px - 3.5} ${my - 11} L${px + 3.5} ${my - 11} L${px + 3.5} ${my - 3.5} L${px + 11} ${my - 3.5} L${px + 11} ${my + 3.5} L${px + 3.5} ${my + 3.5} L${px + 3.5} ${my + 11} L${px - 3.5} ${my + 11} L${px - 3.5} ${my + 3.5} L${px - 11} ${my + 3.5} L${px - 11} ${my - 3.5} L${px - 3.5} ${my - 3.5} Z" fill="${g}" stroke="rgba(255,255,255,0.12)" stroke-linejoin="round"/>
      <circle class="hit" cx="${px}" cy="${my}" r="20" fill="#000" fill-opacity="0"/>
    </g>`;
  // Capture: a small square button with a round dimple (not one of the app's buttons).
  const capX = lcx + w * 0.17, capY = Y(N.capY), cs = w * 0.065;
  const capture = `<g class="deco capture" pointer-events="none">
      <rect x="${capX - cs - 3}" y="${capY - cs - 3}" width="${2 * cs + 6}" height="${2 * cs + 6}" rx="4" fill="${D.well(N.left)}"/>
      <rect x="${capX - cs}" y="${capY - cs}" width="${2 * cs}" height="${2 * cs}" rx="3" fill="${D.dome(N.button)}"/>
      <circle cx="${capX}" cy="${capY}" r="${cs * 0.55}" fill="none" stroke="#4a4d53" stroke-width="2"/>
    </g>`;
  const homeX = rcx - w * 0.2, homeY = Y(N.homeY), hr = w * 0.075;
  const home = `<g class="btn small-btn" data-btn="GUIDE">
      ${N.homeRing ? `<circle cx="${homeX}" cy="${homeY}" r="${hr + 6}" fill="none" stroke="#c9ccd3" stroke-width="2.2" opacity="0.75" pointer-events="none"/>` : ""}
      <circle cx="${homeX}" cy="${homeY}" r="${hr + 3}" fill="${D.well(N.right)}"/>
      <circle class="shape" cx="${homeX}" cy="${homeY}" r="${hr}" fill="${D.dome(N.button, 0.3, -0.5)}" stroke="rgba(255,255,255,0.14)"/>
      <path class="glyph-fill" d="M${homeX - 5} ${homeY + 4.5} L${homeX - 5} ${homeY - 0.5} L${homeX} ${homeY - 5.5} L${homeX + 5} ${homeY - 0.5} L${homeX + 5} ${homeY + 4.5} Z" fill="#d4d7dd"/>
      <circle class="hit" cx="${homeX}" cy="${homeY}" r="21" fill="#000" fill-opacity="0"/>
    </g>`;
  const cY = Y(0.79), cs2 = w * 0.06;
  const cBtn = N.cButton ? `<g class="deco cbtn" pointer-events="none">
      <rect x="${homeX - cs2 - 3}" y="${cY - cs2 - 3}" width="${2 * cs2 + 6}" height="${2 * cs2 + 6}" rx="4" fill="${D.well(N.right)}"/>
      <rect x="${homeX - cs2}" y="${cY - cs2}" width="${2 * cs2}" height="${2 * cs2}" rx="3" fill="${D.dome(N.button)}"/>
      ${label(homeX, cY + 4.5, "C", 12, "#c9ccd3", "", 500)}
    </g>` : "";
  const cap = N.stickCap * w;
  const st = (s) => ({ well: N.ring ? cap + 12 : cap + 4, cap, color: N.cap, shell: s === "L" ? N.left : N.right,
    arrow: N.ring ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.38)", arrowGap: 8, accent: N.ring ? N.ring[s === "L" ? 0 : 1] : null });
  return `${ground(D, 500, y1 + 10, 320, 30)}
    ${nintendoShoulders(D, N, lab)}
    ${shell(D, mid, N.grip[0], N.grip[1], `stroke="rgba(0,0,0,0.4)" stroke-width="1"`)}
    ${leds}
    ${side(SL, N.left)}${side(SR, N.right)}
    ${rails}
    ${stick(D, "LSTICK", "LEFT_THUMB", lcx, Y(N.stickY[0]), st("L"))}
    ${stick(D, "RSTICK", "RIGHT_THUMB", rcx, Y(N.stickY[1]), st("R"))}
    ${nintendoDpad(D, N, lcx, Y(N.padY))}
    ${face}${minus}${plus}${capture}${home}${cBtn}`;
}

// ---- Retro Nintendo pads: GameCube, N64, Game Boy Advance and Game Boy Advance SP -------
// Outlines traced from straight-on photos (the N64 and GameCube outlines are the photo's
// silhouette, made symmetric). Positions below are in the photo's pixels and are scaled
// into the picture by `at`. These pads have fewer buttons than an Xbox pad, so each draws
// only the buttons it really has (see `buttons` in CONSOLES).

const at = (s, ox, oy) => (x, y) => [+(x * s + ox).toFixed(1), +(y * s + oy).toFixed(1)];

// A one-piece cross d-pad whose four arms are separate buttons.
function crossDpad(D, cx, cy, l, w, color, ink, o = {}) {
  const fill = D.dome(color, 0.3, -0.35);
  const rot = { UP: 0, RIGHT: 90, DOWN: 180, LEFT: 270 };
  const r = o.round ?? 4;
  const arm = (dir) => `<g class="btn" data-btn="DPAD_${dir}" transform="rotate(${rot[dir]} ${cx} ${cy})">
      <path class="shape" d="M${cx - w} ${cy - w * 0.4} L${cx - w} ${cy - l + r} Q${cx - w} ${cy - l} ${cx - w + r} ${cy - l} L${cx + w - r} ${cy - l} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r} L${cx + w} ${cy - w * 0.4} L${cx} ${cy + w * 0.3} Z" fill="${fill}" stroke="${o.edge || "rgba(0,0,0,0.25)"}" stroke-width="1"/>
      ${ink ? `<path class="glyph-fill" d="M${cx - w * 0.3} ${cy - l * 0.56} L${cx} ${cy - l * 0.74} L${cx + w * 0.3} ${cy - l * 0.56} Z" fill="${ink}"/>` : ""}
      <rect class="hit" x="${cx - w - 4}" y="${cy - l - 4}" width="${2 * w + 8}" height="${l - w * 0.4 + 4}" fill="#000" fill-opacity="0"/>
    </g>`;
  const cross = `M${cx - w} ${cy - l} L${cx + w} ${cy - l} L${cx + w} ${cy - w} L${cx + l} ${cy - w} L${cx + l} ${cy + w} L${cx + w} ${cy + w} L${cx + w} ${cy + l} L${cx - w} ${cy + l} L${cx - w} ${cy + w} L${cx - l} ${cy + w} L${cx - l} ${cy - w} L${cx - w} ${cy - w} Z`;
  return `<g class="dpad">
    ${o.well ? `<path d="${cross}" fill="${o.well}" stroke="${o.well}" stroke-width="7" stroke-linejoin="round" pointer-events="none"/>` : ""}
    <path d="${cross}" transform="translate(0 3)" fill="#000" opacity="0.45" filter="url(#${D.uid}soft)" pointer-events="none"/>
    ${arm("UP")}${arm("RIGHT")}${arm("DOWN")}${arm("LEFT")}
    <circle cx="${cx}" cy="${cy}" r="${w * 0.32}" fill="#000" opacity="0.12" pointer-events="none"/>
  </g>`;
}

// A stick in a round or eight-sided gate. Without `press` the cap can't be clicked in
// (GameCube and N64 sticks don't click), but it still moves with the stick directions.
function gateStick(D, prefix, thumb, cx, cy, o) {
  const d = o.gate + (o.arrowGap ?? 12);
  const arrows = [["UP", cx, cy - d, 0], ["DOWN", cx, cy + d, 180], ["LEFT", cx - d, cy, 270], ["RIGHT", cx + d, cy, 90]]
    .map(([dir, x, y, rot]) =>
      `<g class="btn dir" data-btn="${prefix}_${dir}" transform="translate(${x} ${y}) rotate(${rot})">
         <circle class="hit" r="18" fill="#000" fill-opacity="0"/>
         <path class="shape" d="M-7 4 L0 -4 L7 4" fill="none" stroke="${o.arrow}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
       </g>`).join("");
  const g = o.gate;
  const gate = o.octagon
    ? `<path class="stick-well" d="${Array.from({ length: 8 }, (_, i) => { const a = (i * 45 + 22.5) * Math.PI / 180; return `${i ? "L" : "M"}${(cx + g * Math.cos(a)).toFixed(1)} ${(cy + g * Math.sin(a)).toFixed(1)}`; }).join(" ")} Z" fill="${D.well(o.shell)}" stroke="${o.gateEdge || "rgba(0,0,0,0.35)"}" stroke-width="2" stroke-linejoin="round"/>`
    : `<circle class="stick-well" cx="${cx}" cy="${cy}" r="${g}" fill="${o.gateFill || D.well(o.shell)}"/>`;
  const r = o.cap;
  let ridges = "";
  if (o.rings) for (let k = 1; k <= o.rings; k++) ridges += `<circle cx="${cx}" cy="${cy}" r="${(r * k / (o.rings + 1)).toFixed(1)}" fill="none" stroke="rgba(0,0,0,0.16)" stroke-width="1.6" pointer-events="none"/>`;
  return `<g class="stick" data-stick="${prefix}">
    ${arrows}
    ${o.dish ? `<circle cx="${cx}" cy="${cy}" r="${o.dish}" fill="${D.dish(o.shell)}" opacity="0.55" pointer-events="none"/>` : ""}
    ${gate}
    <g class="${o.press ? "btn " : ""}stick-cap" data-btn="${thumb}">
      ${o.stem ? `<circle cx="${cx}" cy="${cy}" r="${o.stem}" fill="${shade(o.color, -0.35)}" pointer-events="none"/>` : ""}
      <circle cx="${cx}" cy="${cy + 5}" r="${r + 1}" fill="#000" opacity="0.45" filter="url(#${D.uid}soft)"/>
      <circle class="shape" cx="${cx}" cy="${cy}" r="${r}" fill="${D.dome(o.color, 0.25, -0.3)}" stroke="rgba(0,0,0,0.3)" stroke-width="1"/>
      ${ridges}
      ${o.dot ? `<circle cx="${cx}" cy="${cy}" r="3" fill="#33343a" pointer-events="none"/>` : ""}
      ${spec(D, cx, cy, r)}
    </g>
  </g>`;
}

// A kidney-shaped button: a curved band around (cx, cy) from angle a0 to a1 (degrees).
function kidney(D, b, cx, cy, rad, thick, a0, a1, color, text, ink) {
  const P = (r, a) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)];
  const ro = rad + thick / 2, ri = rad - thick / 2, e = thick / 2;
  const [x1, y1] = P(ro, a0), [x2, y2] = P(ro, a1), [x3, y3] = P(ri, a1), [x4, y4] = P(ri, a0);
  const d = `M${x1.toFixed(1)} ${y1.toFixed(1)} A${ro} ${ro} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} A${e} ${e} 0 0 1 ${x3.toFixed(1)} ${y3.toFixed(1)} A${ri} ${ri} 0 0 0 ${x4.toFixed(1)} ${y4.toFixed(1)} A${e} ${e} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  const [lx, ly] = P(rad, (a0 + a1) / 2);
  return `<g class="btn face-btn" data-btn="${b}">
    <path d="${d}" fill="#000" opacity="0.4" transform="translate(0 3)" filter="url(#${D.uid}soft)"/>
    <path class="shape" d="${d}" fill="${D.dome(color, 0.3, -0.25)}" stroke="rgba(0,0,0,0.25)" stroke-width="1.2"/>
    ${label(lx.toFixed(1), (ly + 6).toFixed(1), text, 17, ink, "", 600)}
  </g>`;
}

// -- GameCube (indigo). Photo: straight-on indigo controller, axis x = 525.5.
const GC_BODY = "M166.3 188.5 C160.9 196.5 154.8 207.0 150.9 216.7 C147.1 226.4 144.5 237.0 143.2 246.6 C141.9 256.3 143.6 268.0 143.2 274.8 C142.8 281.7 142.2 274.1 140.7 287.7 C139.1 301.2 136.2 326.4 133.8 356.0 C131.4 385.7 127.4 437.6 126.1 465.4 C124.8 493.2 125.6 505.7 126.1 522.7 C126.7 539.6 128.3 555.6 129.5 567.1 C130.8 578.6 131.8 583.6 133.8 591.9 C135.8 600.1 139.1 610.4 141.5 616.7 C143.9 622.9 146.2 626.1 148.3 629.5 C150.5 632.9 151.6 634.5 154.3 637.2 C157.0 639.9 161.3 643.7 164.6 645.7 C167.9 647.7 170.0 648.4 174.0 649.1 C178.0 649.9 183.4 650.7 188.5 650.0 C193.6 649.3 199.8 647.9 204.7 644.9 C209.7 641.9 214.3 637.6 218.4 632.1 C222.5 626.5 226.5 618.5 229.5 611.5 C232.5 604.6 234.8 596.3 236.4 590.2 C237.9 584.1 237.5 579.5 238.9 574.8 C240.4 570.1 243.1 570.7 244.9 562.0 C246.8 553.3 248.9 529.8 250.0 522.7 C251.2 515.5 251.5 521.4 251.7 519.3 C252.0 517.1 250.9 517.1 251.7 509.9 C252.6 502.6 256.0 483.8 256.9 475.7 C257.7 467.5 256.3 465.0 256.9 461.1 C257.4 457.3 259.3 456.4 260.3 452.6 C261.3 448.7 261.9 441.3 262.9 438.1 C263.9 434.8 264.9 434.1 266.3 432.9 C267.7 431.8 269.4 430.9 271.4 431.2 C273.4 431.5 276.2 432.4 278.2 434.6 C280.2 436.9 281.7 440.2 283.4 444.9 C285.1 449.6 286.4 457.2 288.5 462.8 C290.6 468.5 291.9 472.5 296.2 479.1 C300.5 485.6 308.4 496.0 314.1 502.2 C319.8 508.3 322.5 511.6 330.4 515.8 C338.2 520.1 351.3 525.7 361.1 527.8 C371.0 529.9 382.8 528.8 389.3 528.7 C395.9 528.5 396.5 527.9 400.4 526.9 C404.4 525.9 407.7 525.1 413.3 522.7 C418.8 520.2 427.2 517.3 433.8 512.4 C440.3 507.6 447.3 500.4 452.6 493.6 C457.8 486.8 462.4 477.8 465.4 471.4 C468.4 465.0 469.2 464.1 470.5 455.2 C471.8 446.2 473.8 427.4 473.1 417.6 C472.4 407.7 469.7 404.3 466.2 396.2 C462.8 388.1 459.6 378.2 452.6 368.8 C445.6 359.4 429.6 345.6 424.4 339.8 C419.1 334.0 421.2 335.9 421.0 333.8 C420.7 331.7 421.2 328.7 422.7 327.0 C424.1 325.3 422.9 324.0 429.5 323.6 C436.0 323.1 450.7 323.6 462.0 324.4 C473.2 325.3 482.1 328.8 497.0 328.7 C512.0 328.5 539.5 324.4 551.7 323.6 C564.0 322.7 566.2 323.0 570.5 323.6 C574.8 324.1 575.9 325.8 577.3 327.0 C578.8 328.1 579.0 328.7 579.0 330.4 C579.0 332.1 582.6 330.8 577.3 337.2 C572.1 343.6 554.3 360.0 547.4 368.8 C540.6 377.7 539.6 382.9 536.3 390.2 C533.0 397.5 529.3 405.9 527.8 412.4 C526.2 419.0 526.8 423.1 526.9 429.5 C527.1 435.9 527.8 445.0 528.6 450.9 C529.5 456.7 529.6 458.4 532.0 464.6 C534.5 470.7 537.5 479.7 543.2 487.6 C548.9 495.6 559.0 506.6 566.2 512.4 C573.5 518.3 580.5 520.1 586.7 522.7 C593.0 525.2 596.7 526.8 603.8 527.8 C611.0 528.8 623.6 528.7 629.5 528.7 C635.3 528.7 632.2 529.9 638.9 527.8 C645.6 525.7 661.8 520.1 669.6 515.8 C677.5 511.6 680.2 508.3 685.9 502.2 C691.6 496.0 699.5 485.6 703.8 479.1 C708.1 472.5 709.4 468.5 711.5 462.8 C713.6 457.2 714.9 449.6 716.6 444.9 C718.3 440.2 719.8 436.9 721.8 434.6 C723.8 432.4 726.6 431.5 728.6 431.2 C730.6 430.9 732.3 431.8 733.7 432.9 C735.1 434.1 736.1 434.8 737.1 438.1 C738.1 441.3 738.7 448.7 739.7 452.6 C740.7 456.4 742.6 457.3 743.1 461.1 C743.7 465.0 742.6 470.0 743.1 475.7 C743.7 481.4 745.7 488.1 746.5 495.3 C747.4 502.6 747.7 514.7 748.3 519.3 C748.8 523.8 748.8 515.5 750.0 522.7 C751.1 529.8 753.2 553.3 755.1 562.0 C756.9 570.7 758.9 567.7 761.1 574.8 C763.2 581.9 764.8 595.6 767.9 604.7 C771.0 613.8 777.0 624.2 779.9 629.5 C782.7 634.8 782.4 633.8 785.0 636.3 C787.6 638.9 790.8 642.6 795.3 644.9 C799.7 647.2 806.4 649.3 811.5 650.0 C816.6 650.7 822.0 649.9 826.0 649.1 C830.0 648.4 833.0 646.9 835.4 645.7 C837.8 644.6 837.8 645.0 840.5 642.3 C843.3 639.6 848.7 633.8 851.7 629.5 C854.6 625.2 856.1 622.9 858.5 616.7 C860.9 610.4 864.2 600.1 866.2 591.9 C868.2 583.6 869.2 578.6 870.5 567.1 C871.7 555.6 873.3 539.6 873.9 522.7 C874.4 505.7 874.2 476.8 873.9 465.4 C873.6 454.0 872.7 463.8 872.2 454.3 C871.6 444.8 872.2 432.1 870.5 408.2 C868.7 384.2 864.2 333.0 861.9 310.7 C859.6 288.5 857.5 284.5 856.8 274.8 C856.1 265.2 858.5 261.0 857.6 252.6 C856.8 244.2 854.6 233.5 851.7 224.4 C848.7 215.3 844.7 206.3 839.7 197.9 C834.7 189.5 828.7 181.3 821.7 174.0 C814.8 166.7 806.2 159.9 797.8 154.3 C789.4 148.8 780.2 144.1 771.3 140.7 C762.5 137.3 749.8 135.7 744.8 133.8 C739.9 132.0 748.5 132.8 741.4 129.6 C734.3 126.3 713.9 118.5 702.1 114.2 C690.3 109.9 682.5 107.3 670.5 103.9 C658.5 100.5 644.0 96.7 630.3 93.7 C616.6 90.7 601.6 88.0 588.4 86.0 C575.3 84.0 562.1 82.7 551.7 81.7 C541.3 80.7 539.0 80.3 526.1 80.0 C513.1 79.7 489.7 79.4 473.9 80.0 C458.1 80.6 445.7 81.7 431.2 83.4 C416.7 85.1 402.2 87.3 386.8 90.3 C371.4 93.2 353.7 97.4 338.9 101.4 C324.1 105.4 311.3 109.5 297.9 114.2 C284.5 118.9 265.7 126.3 258.6 129.6 C251.5 132.8 260.1 132.0 255.2 133.8 C250.2 135.7 236.1 138.1 228.7 140.7 C221.3 143.2 216.0 146.4 210.7 149.2 C205.5 152.1 201.6 154.5 197.1 157.8 C192.5 161.0 188.5 163.7 183.4 168.9 C178.3 174.0 171.7 180.6 166.3 188.5 Z";
function drawGameCube(D, c) {
  const lab = c.labels, T = at(0.8546, 50.9, 14.2), s = 0.8546;
  const body = "#4741a8", dark = "#25216e";
  const [lx, ly] = T(262, 282), [dx, dy] = T(378, 470), [stx, sty] = T(522, 292), [ax, ay] = T(787, 283),
    [bx, by] = T(690, 332), [cx, cy] = T(660, 470);
  // L and R: grey triggers behind the top corners; Z: a blue button on top of R.
  const LT = "M178 190 C176 128 200 96 236 92 L262 90 Q276 90 278 104 L282 190 Z";
  const Z = "M688 106 C700 92 726 86 752 90 C772 93 790 104 798 120 L792 150 L690 146 Z";
  const trig = D.body("#d4d6de", "#9a9da8"), zf = D.body("#5a74f0", "#2a3fae");
  const shoulders = shoulder("LEFT_TRIGGER", LT, trig, "rgba(0,0,0,0.2)", 236, 110, -18, lab.LEFT_TRIGGER, "#585c68") +
    shoulder("RIGHT_TRIGGER", mirror(LT), trig, "rgba(0,0,0,0.2)", 764, 110, 18, lab.RIGHT_TRIGGER, "#585c68") +
    shoulder("RIGHT_SHOULDER", Z, zf, "rgba(0,0,0,0.25)", 744, 106, 10, lab.RIGHT_SHOULDER, "#e8ecff", 14);
  // The round dish round the control stick and the one round the face buttons.
  const dishes = `<circle cx="${lx}" cy="${ly}" r="${(104 * s).toFixed(1)}" fill="${shade(body, -0.12)}" stroke="rgba(255,255,255,0.10)" stroke-width="1.5" pointer-events="none"/>
    <circle cx="${T(784, 272)[0]}" cy="${T(784, 272)[1]}" r="${(140 * s).toFixed(1)}" fill="${shade(body, -0.06)}" opacity="0.7" pointer-events="none"/>
    <rect x="${dx - 56}" y="${dy - 56}" width="112" height="112" rx="24" fill="${shade(body, -0.38)}" pointer-events="none"/>`;
  const start = `<g class="btn small-btn" data-btn="START">
      <circle cx="${stx}" cy="${sty}" r="${(20 * s + 3).toFixed(1)}" fill="${D.well(body)}"/>
      <circle class="shape" cx="${stx}" cy="${sty}" r="${(20 * s).toFixed(1)}" fill="${D.dome("#e4e6ec", 0.2, -0.3)}" stroke="rgba(0,0,0,0.2)"/>
      <circle class="hit" cx="${stx}" cy="${sty}" r="22" fill="#000" fill-opacity="0"/>
    </g>`;
  const A = roundButton(D, "A", ax, ay, +(50 * s).toFixed(1), "#22c2a8", label(ax, ay + 9, lab.A, 24, "#0e6b5c", "", 600), "face-btn");
  const B = roundButton(D, "B", bx, by, +(31 * s).toFixed(1), "#e2283c", label(bx, by + 7, lab.B, 18, "#7c0d18", "", 600), "face-btn");
  const Y = kidney(D, "Y", ax, ay, 94 * s, 44 * s, -134, -80, "#e1e3e9", lab.Y, "#8b8f9a");
  const X = kidney(D, "X", ax, ay, 97 * s, 44 * s, -40, 20, "#e1e3e9", lab.X, "#8b8f9a");
  const main = gateStick(D, "LSTICK", "LEFT_THUMB", lx, ly, { gate: +(72 * s).toFixed(1), cap: +(56 * s).toFixed(1), octagon: true,
    color: "#e3e5ea", shell: body, arrow: "rgba(255,255,255,0.4)", arrowGap: 24, rings: 3 });
  const cstick = gateStick(D, "RSTICK", "RIGHT_THUMB", cx, cy, { gate: +(64 * s).toFixed(1), cap: +(40 * s).toFixed(1), octagon: true,
    color: "#f6b51e", shell: body, arrow: "rgba(255,255,255,0.4)", arrowGap: 14, stem: +(26 * s).toFixed(1) });
  return `${shoulders}
    ${ground(D, 500, 650, 330, 26)}
    ${shell(D, GC_BODY, shade(body, 0.08), dark, `stroke="rgba(0,0,0,0.35)" stroke-width="1.2"`)}
    ${dishes}
    ${main}${cstick}
    ${crossDpad(D, dx, dy, 52, 17, "#d9dbe2", "#9a9ea9")}
    ${start}${Y}${X}${B}${A}`;
}

// -- Nintendo 64 (grey). Photo: taken from above, axis x = 421.
const N64_BODY = "M436.9 60.0 C411.7 61.0 420.8 63.6 412.4 66.1 C404.0 68.7 391.3 73.1 386.4 75.3 C381.4 77.5 383.9 77.0 382.5 79.1 C381.1 81.3 379.1 85.4 377.9 88.3 C376.8 91.2 376.8 94.2 375.6 96.7 C374.5 99.3 383.3 100.6 371.0 103.6 C358.8 106.7 316.8 112.3 302.2 115.1 C287.5 117.9 288.9 118.4 283.0 120.5 C277.2 122.5 271.9 124.7 267.0 127.3 C262.0 130.0 255.9 134.1 253.2 136.5 C250.5 139.0 254.7 137.7 250.9 141.9 C247.1 146.1 234.4 157.4 230.2 161.8 C226.0 166.1 228.7 162.8 225.6 167.9 C222.6 173.0 215.3 184.4 211.9 192.4 C208.4 200.4 206.5 205.7 205.0 216.1 C203.4 226.6 204.7 240.7 202.7 255.2 C200.6 269.6 194.9 289.3 192.7 302.6 C190.6 315.9 190.2 321.0 189.7 334.7 C189.2 348.5 189.4 373.3 189.7 385.3 C189.9 397.2 189.0 392.7 191.2 406.7 C193.4 420.7 198.7 452.6 202.7 469.4 C206.6 486.3 211.1 498.9 214.9 507.7 C218.8 516.5 223.1 519.3 225.6 522.2 C228.2 525.2 226.7 523.8 230.2 525.3 C233.8 526.8 243.1 530.4 247.1 531.4 C251.0 532.4 250.8 532.2 254.0 531.4 C257.1 530.7 262.8 527.1 266.2 526.8 C269.6 526.6 270.9 529.4 274.6 529.9 C278.3 530.4 283.4 530.4 288.4 529.9 C293.4 529.4 298.3 528.8 304.5 526.8 C310.6 524.9 319.8 521.4 325.1 518.4 C330.5 515.5 332.1 513.3 336.6 509.2 C341.1 505.2 343.1 503.5 351.9 493.9 C360.7 484.4 380.5 462.3 389.4 451.8 C398.3 441.4 402.0 434.9 405.5 431.2 C408.9 427.5 408.5 429.6 410.1 429.6 C411.6 429.6 413.4 429.9 414.7 431.2 C415.9 432.4 415.4 426.7 417.7 437.3 C420.0 447.9 426.4 484.7 428.4 494.7 C430.5 504.6 429.3 493.9 430.0 497.0 C430.6 500.1 430.1 502.3 432.3 513.1 C434.4 523.8 438.8 545.5 443.0 561.3 C447.2 577.1 452.9 595.6 457.5 608.0 C462.1 620.3 467.2 629.0 470.5 635.5 C473.9 642.0 474.4 643.4 477.4 647.0 C480.5 650.6 484.8 654.8 488.9 656.9 C493.0 659.1 498.2 660.0 501.9 660.0 C505.6 660.0 507.7 659.1 511.1 656.9 C514.5 654.8 518.0 653.6 522.6 647.0 C527.2 640.4 534.9 624.7 538.6 617.1 C542.3 609.6 542.3 608.7 544.8 601.8 C547.2 594.9 551.8 580.8 553.2 575.8 C554.6 570.8 552.8 573.4 553.2 572.0 C553.6 570.6 552.0 582.2 555.5 567.4 C558.9 552.6 570.8 498.1 573.9 483.2 C576.9 468.3 573.1 481.7 573.9 477.9 C574.6 474.0 577.7 464.1 578.4 460.3 C579.2 456.4 578.1 456.7 578.4 454.9 C578.8 453.1 580.1 452.5 580.7 449.5 C581.4 446.6 581.5 440.4 582.3 437.3 C583.0 434.2 584.1 432.4 585.3 431.2 C586.6 429.9 588.4 429.6 589.9 429.6 C591.5 429.6 591.1 427.5 594.5 431.2 C598.0 434.9 601.7 441.4 610.6 451.8 C619.5 462.3 638.3 483.5 648.1 493.9 C657.9 504.4 663.5 509.7 669.5 514.6 C675.5 519.4 679.7 521.0 684.1 523.0 C688.4 525.1 690.9 525.7 695.5 526.8 C700.1 528.0 706.6 529.4 711.6 529.9 C716.6 530.4 721.7 530.4 725.4 529.9 C729.1 529.4 730.4 526.6 733.8 526.8 C737.2 527.1 742.9 530.7 746.0 531.4 C749.2 532.2 749.0 532.4 752.9 531.4 C756.9 530.4 765.6 527.5 769.8 525.3 C774.0 523.1 775.6 521.4 778.2 518.4 C780.7 515.5 782.3 514.5 785.1 507.7 C787.9 500.9 791.6 491.1 795.0 477.9 C798.5 464.6 803.2 443.5 805.7 428.1 C808.3 412.7 809.6 400.8 810.3 385.3 C811.1 369.7 810.6 346.4 810.3 334.7 C810.1 323.1 809.8 323.9 808.8 315.6 C807.8 307.3 806.1 295.1 804.2 285.0 C802.3 274.9 798.7 265.6 797.3 255.2 C795.9 244.7 796.9 231.7 795.8 222.2 C794.6 212.8 792.9 205.8 790.4 198.5 C788.0 191.2 784.7 184.7 781.2 178.6 C777.8 172.5 775.1 167.9 769.8 161.8 C764.4 155.7 752.9 146.1 749.1 141.9 C745.3 137.7 747.4 137.4 746.8 136.5 C746.2 135.6 746.0 137.2 745.3 136.5 C744.5 135.9 744.5 134.4 742.2 132.7 C739.9 131.0 737.2 129.1 731.5 126.6 C725.8 124.0 724.9 121.2 707.8 117.4 C690.7 113.6 642.9 107.1 629.0 103.6 C615.1 100.2 625.5 99.3 624.4 96.7 C623.2 94.2 623.2 91.2 622.1 88.3 C620.9 85.4 618.9 81.3 617.5 79.1 C616.1 77.0 620.0 77.9 613.6 75.3 C607.3 72.8 587.6 66.4 579.2 63.8 C570.8 61.3 586.9 60.6 563.1 60.0 C539.4 59.4 462.0 59.0 436.9 60.0 Z";
function drawN64(D, c) {
  const lab = c.labels, T = at(0.7653, 178.2, 49.3), s = 0.7653;
  const grey = "#b4b4b9";
  const [dx, dy] = T(165, 243), [stx, sty] = T(421, 258), [bx, by] = T(580, 250), [ax, ay] = T(640, 310), [sx, sy] = T(421, 425);
  // L and R ride the top corners; Z is underneath, behind the stick (outlined, as it's on the back).
  const L = "M214 212 L194 182 C204 140 236 114 300 96 L374 86 L380 132 Z";
  const sh = D.body("#7a7b80", "#4b4c51");
  const shoulders = shoulder("LEFT_SHOULDER", L, sh, "rgba(0,0,0,0.3)", 284, 110, -16, lab.LEFT_SHOULDER, "#d8d9de", 15) +
    shoulder("RIGHT_SHOULDER", mirror(L), sh, "rgba(0,0,0,0.3)", 716, 110, 16, lab.RIGHT_SHOULDER, "#d8d9de", 15);
  const [zx, zy] = T(421, 560);
  const Z = `<g class="btn trigger back-btn" data-btn="LEFT_TRIGGER">
      <rect class="shape" x="${zx - 26}" y="${zy - 34}" width="52" height="68" rx="12" fill="#55565b" fill-opacity="0.55" stroke="#3b3c40" stroke-width="1.6" stroke-dasharray="5 4"/>
      ${label(zx, zy + 8, lab.LEFT_TRIGGER, 22, "#f1f1f3")}
    </g>`;
  // The raised middle section, the round dip round the d-pad and the dip round the C buttons.
  const crease = (d) => `<path d="${d}" fill="none" stroke="rgba(0,0,0,0.16)" stroke-width="2" stroke-linecap="round" pointer-events="none"/>
    <path d="${d}" transform="translate(1.5 1.5)" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5" stroke-linecap="round" pointer-events="none"/>`;
  const ridgeL = `M${T(262, 40).join(" ")} C${T(280, 100).join(" ")} ${T(300, 160).join(" ")} ${T(330, 205).join(" ")}`;
  const ledgeL = `M${T(48, 318).join(" ")} C${T(120, 380).join(" ")} ${T(220, 398).join(" ")} ${T(302, 402).join(" ")}`;
  const ridge = crease(ridgeL) + crease(mirror(ridgeL)) + crease(ledgeL) + crease(mirror(ledgeL)) +
    `<path d="M${T(262, 40).join(" ")} L${T(580, 40).join(" ")} L${T(512, 205).join(" ")} L${T(330, 205).join(" ")} Z" fill="#fff" opacity="0.05" pointer-events="none"/>`;
  const [cx0, cy0] = T(700, 205);
  const dips = `<circle cx="${dx}" cy="${dy}" r="${(96 * s).toFixed(1)}" fill="${D.dish(grey)}" opacity="0.6" stroke="rgba(255,255,255,0.35)" stroke-width="2" pointer-events="none"/>
    <circle cx="${cx0}" cy="${cy0}" r="${(72 * s).toFixed(1)}" fill="${shade(grey, -0.08)}" stroke="rgba(0,0,0,0.12)" stroke-width="1.5" pointer-events="none"/>
    <path d="M${bx} ${by} L${ax} ${ay}" stroke="${shade(grey, -0.14)}" stroke-width="${(78 * s).toFixed(1)}" stroke-linecap="round" pointer-events="none"/>`;
  const cr = +(24 * s).toFixed(1);
  const cbtn = (dir, x, y, rot) => { const [px, py] = T(x, y); return roundButton(D, `RSTICK_${dir}`, px, py, cr, "#f6c51f",
    `<path class="glyph-fill" d="M-4.5 3 L0 -4 L4.5 3 Z" transform="translate(${px} ${py}) rotate(${rot})" fill="#b98a0b"/>`, "face-btn c-btn"); };
  const cbs = cbtn("UP", 700, 157, 0) + cbtn("LEFT", 651, 204, 270) + cbtn("RIGHT", 748, 205, 90) + cbtn("DOWN", 701, 252, 180);
  const B = roundButton(D, "X", bx, by, +(32 * s).toFixed(1), "#1f9c52", label(bx, by + 7, lab.X, 18, "#0c4d27", "", 600), "face-btn");
  const A = roundButton(D, "A", ax, ay, +(32 * s).toFixed(1), "#2150c4", label(ax, ay + 7, lab.A, 18, "#0c2463", "", 600), "face-btn");
  const start = roundButton(D, "START", stx, sty, +(28 * s).toFixed(1), "#e2432f", "", "small-btn");
  const st = gateStick(D, "LSTICK", "LEFT_THUMB", sx, sy, { gate: +(88 * s).toFixed(1), cap: +(38 * s).toFixed(1),
    color: "#ececef", shell: grey, gateFill: D.body("#4f5055", "#6c6d72"), arrow: "rgba(0,0,0,0.35)", arrowGap: 8, rings: 3, dot: true, stem: +(22 * s).toFixed(1) });
  return `${shoulders}
    ${ground(D, 500, 670, 300, 24)}
    ${shell(D, N64_BODY, shade(grey, 0.1), shade(grey, -0.2), `stroke="rgba(0,0,0,0.25)" stroke-width="1.2"`)}
    ${ridge}${dips}
    ${crossDpad(D, dx, dy, 52, 18, "#5d5e64", "#3c3d42", { round: 3 })}
    ${Z}${st}${start}${B}${A}${cbs}`;
}

// -- Game Boy Advance (indigo). Outline from the straight-on back photo; buttons from the front photo.
const GBA_BODY = symPath([500, 120], [
  [[400, 120], [320, 122], [289, 125]],
  [[270, 128], [262, 138], [254, 144]],
  [[200, 150], [150, 152], [126, 157]],
  [[106, 162], [96, 170], [91, 179]],
  [[82, 205], [74, 240], [72, 273]],
  [[68, 340], [62, 410], [64, 460]],
  [[66, 500], [68, 520], [74, 538]],
  [[84, 562], [100, 578], [119, 586]],
  [[160, 606], [200, 622], [240, 628]],
  [[330, 640], [420, 640], [500, 640]],
]);
function drawGBA(D, c, o = {}) {
  const lab = c.labels, u = D.uid;
  const body = o.body || "#463f9c", dark = o.dark || "#29236b";
  D.raw(`<clipPath id="${u}gbaclip"><path d="${GBA_BODY}"/></clipPath>`);
  // L and R: the grey top corners.
  const Lc = "M40 120 L270 120 L268 150 C220 160 150 170 110 196 L40 240 Z";
  const grey = D.body("#d3d5dc", "#a3a6af");
  const lr = `<g clip-path="url(#${u}gbaclip)">
      ${shoulder("LEFT_SHOULDER", Lc, grey, "rgba(0,0,0,0.25)", 150, 170, -12, lab.LEFT_SHOULDER, "#5d6170", 15)}
      ${shoulder("RIGHT_SHOULDER", mirror(Lc), grey, "rgba(0,0,0,0.25)", 850, 170, 12, lab.RIGHT_SHOULDER, "#5d6170", 15)}
    </g>`;
  const bezel = `<path d="M318 170 L682 170 Q712 170 715 200 L724 560 Q726 598 690 604 Q500 628 310 604 Q274 598 276 560 L285 200 Q288 170 318 170 Z" fill="${D.body("#3a3b41", "#1d1e22")}" stroke="rgba(255,255,255,0.10)" stroke-width="1.5" pointer-events="none"/>
    <rect x="322" y="200" width="356" height="248" rx="4" fill="${D.body("#b4b9b1", "#8f958d")}" stroke="#141518" stroke-width="2" pointer-events="none"/>
    <rect x="322" y="200" width="356" height="248" rx="4" fill="url(#${u}sheen)" pointer-events="none"/>`;
  let grille = "";
  for (let i = 0; i < 6; i++) grille += `<path d="M756 ${432 + i * 21} L846 ${418 + i * 21}" stroke="${shade(dark, -0.45)}" stroke-width="6" stroke-linecap="round" pointer-events="none"/>`;
  const led = `<circle cx="751" cy="198" r="5" fill="#16171a" stroke="rgba(255,255,255,0.15)" pointer-events="none"/>`;
  const btnC = "#d3d4da";
  const B = roundButton(D, "B", 771, 327, 25, btnC, label(771, 334, lab.B, 18, "#8d909b", "", 600), "face-btn");
  const A = roundButton(D, "A", 836, 299, 25, btnC, label(836, 306, lab.A, 18, "#8d909b", "", 600), "face-btn");
  const pill = (b, x, y, text) => `<rect x="${x - 82}" y="${y - 13}" width="74" height="26" rx="13" fill="${shade(body, -0.25)}" pointer-events="none"/>
    ${label(x - 45, y + 5, text, 12, shade(body, 0.35), `letter-spacing="1"`, 600)}
    ${roundButton(D, b, x, y, 13, btnC, `<circle class="hit" cx="${x}" cy="${y}" r="20" fill="#000" fill-opacity="0"/>`, "small-btn")}`;
  return `${ground(D, 500, 648, 400, 24)}
    ${shell(D, GBA_BODY, shade(body, 0.1), dark, `stroke="rgba(0,0,0,0.35)" stroke-width="1.2"`)}
    ${lr}${bezel}${grille}${led}
    ${crossDpad(D, 205, 302, 56, 19, btnC, "#9a9dab", { well: shade(body, -0.4) })}
    ${pill("START", 248, 443, lab.START.toUpperCase())}${pill("BACK", 236, 505, lab.BACK.toUpperCase())}
    ${B}${A}`;
}

// -- Game Boy Advance SP (cobalt blue), opened, seen from above. Base traced from a photo
// straightened to a top-down view; the lid above is tilted back, so it's shorter.
function drawGBASP(D, c) {
  const lab = c.labels, u = D.uid;
  const body = "#2f62d0", dark = "#183f98", btnC = "#5a5c63";
  const base = "M312 246 L688 246 Q710 246 710 268 L710 610 Q710 642 678 642 L322 642 Q290 642 290 610 L290 268 Q290 246 312 246 Z";
  const lid = "M306 46 L694 46 Q710 46 710 62 L706 212 L294 212 L290 62 Q290 46 306 46 Z";
  // L and R sit at the back corners of the base, by the hinge.
  const Lp = "M266 264 Q266 250 280 250 L300 250 L300 318 L280 318 Q266 318 266 304 Z";
  const sh = D.body("#6a6c74", "#3c3e44");
  const shoulders = shoulder("LEFT_SHOULDER", Lp, sh, "rgba(0,0,0,0.3)", 277, 290, 0, lab.LEFT_SHOULDER, "#e4e6ea", 13) +
    shoulder("RIGHT_SHOULDER", mirror(Lp), sh, "rgba(0,0,0,0.3)", 723, 290, 0, lab.RIGHT_SHOULDER, "#e4e6ea", 13);
  const screen = `<rect x="320" y="62" width="360" height="138" rx="6" fill="${D.body("#2a2b30", "#121316")}" pointer-events="none"/>
    <rect x="342" y="72" width="316" height="118" rx="2" fill="${D.body("#3f4650", "#272b32")}" pointer-events="none"/>
    <rect x="342" y="72" width="316" height="118" fill="url(#${u}sheen)" pointer-events="none"/>
    ${[[304, 58], [696, 58], [304, 200], [696, 200]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${shade(body, -0.2)}" stroke="rgba(255,255,255,0.2)" pointer-events="none"/>`).join("")}`;
  const knuckle = (x0, x1, col) => `<rect x="${x0}" y="214" width="${x1 - x0}" height="30" rx="14" fill="${D.body(shade(col, 0.35), shade(col, -0.3))}" stroke="rgba(0,0,0,0.3)" stroke-width="1" pointer-events="none"/>`;
  const hinge = `${knuckle(292, 350, body)}${knuckle(350, 650, shade(body, -0.08))}${knuckle(650, 708, body)}`;
  const dips = `<circle cx="398" cy="394" r="72" fill="${D.dish(body)}" opacity="0.7" stroke="rgba(255,255,255,0.22)" stroke-width="2" pointer-events="none"/>
    <path d="M575 394 L642 370" stroke="${shade(body, -0.22)}" stroke-width="72" stroke-linecap="round" pointer-events="none"/>
    <path d="M575 394 L642 370" stroke="${shade(body, -0.1)}" stroke-width="62" stroke-linecap="round" pointer-events="none"/>
    <circle cx="464" cy="583" r="25" fill="${shade(body, -0.15)}" pointer-events="none"/><circle cx="538" cy="577" r="25" fill="${shade(body, -0.15)}" pointer-events="none"/>`;
  let holes = "";
  for (const x of [471, 491, 512, 532]) for (const y of [451, 471, 491, 512]) holes += `<circle cx="${x}" cy="${y}" r="2.8" fill="#0c1a3d" pointer-events="none"/>`;
  const light = `<circle cx="508" cy="293" r="12" fill="${D.dome(btnC)}" stroke="rgba(0,0,0,0.3)" pointer-events="none"/>`;
  const B = roundButton(D, "B", 575, 394, 22, btnC, label(575, 400, lab.B, 16, "#c7c9cf", "", 600), "face-btn");
  const A = roundButton(D, "A", 642, 370, 22, btnC, label(642, 376, lab.A, 16, "#c7c9cf", "", 600), "face-btn");
  const small = (b, x, y, text) => `${label(x, y - 30, text, 11, shade(body, 0.45), `letter-spacing="1"`, 600)}
    ${roundButton(D, b, x, y, 15, btnC, `<circle class="hit" cx="${x}" cy="${y}" r="21" fill="#000" fill-opacity="0"/>`, "small-btn")}`;
  return `${ground(D, 500, 650, 260, 22)}
    ${shoulders}
    ${shell(D, lid, shade(body, 0.05), shade(body, -0.15), `stroke="rgba(0,0,0,0.35)" stroke-width="1.2"`)}
    ${screen}
    ${shell(D, base, shade(body, 0.12), dark, `stroke="rgba(0,0,0,0.35)" stroke-width="1.2"`)}
    ${hinge}${dips}${holes}${light}
    ${crossDpad(D, 398, 394, 50, 17, btnC, "#2c2d32")}
    ${small("BACK", 464, 583, lab.BACK.toUpperCase())}${small("START", 538, 577, lab.START.toUpperCase())}
    ${B}${A}`;
}

// ---- public -------------------------------------------------------------------------


// ---- Game Boy Advance and Game Boy Color ---------------------------------------------------
// Played in mGBA: the app sends Xbox A/B/LB/RB/View/Menu/d-pad, and mGBA's mapping (written
// by the app) turns them into these consoles' own buttons, so only their real buttons show.

function gbPill(D, b, x, y, text, shellC, rot = -25) {
  return `<g class="btn small-btn" data-btn="${b}" transform="rotate(${rot} ${x} ${y})">
      <rect x="${x - 26}" y="${y - 9}" width="52" height="18" rx="9" fill="${D.well(shellC)}"/>
      <rect class="shape" x="${x - 22}" y="${y - 6.5}" width="44" height="13" rx="6.5" fill="${D.dome("#5b5f68", 0.3, -0.45)}" stroke="rgba(255,255,255,0.12)"/>
      <rect class="hit" x="${x - 30}" y="${y - 16}" width="60" height="32" fill="#000" fill-opacity="0"/>
      ${label(x, y + 28, text, 15, "rgba(255,255,255,0.75)", "", 600)}
    </g>`;
}

function gbScreen(D, x, y, w, h, bezel, lens) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${D.body(bezel, shade(bezel, -0.35))}" stroke="rgba(255,255,255,0.10)" pointer-events="none"/>
    <rect x="${x + lens}" y="${y + lens * 0.8}" width="${w - lens * 2}" height="${h - lens * 1.8}" rx="4" fill="${D.body("#9fb08a", "#6f7f5c")}" opacity="0.9" pointer-events="none"/>
    <rect x="${x + lens}" y="${y + lens * 0.8}" width="${(w - lens * 2) * 0.45}" height="${h - lens * 1.8}" rx="4" fill="#fff" opacity="0.06" pointer-events="none"/>`;
}

const GBC_BODY = symPath([500, 52], [
  [[420, 52], [360, 52], [344, 58]],
  [[330, 64], [326, 80], [326, 96]],
  [[326, 300], [326, 500], [326, 640]],
  [[326, 668], [340, 684], [372, 684]],
  [[440, 684], [480, 684], [500, 684]],
]);

function drawGBC(D, c) {
  const lab = c.labels, shellC = "#c8243f";
  const ab = (b, x, y) => roundButton(D, b, x, y, 25, "#2d2f36", label(x, y + 7, lab[b], 20, "#d9dbe2"), "face-btn");
  return `${ground(D, 500, 690, 200, 18)}
    ${shell(D, GBC_BODY, "#e04a63", "#a8162f")}
    ${gbScreen(D, 356, 82, 288, 248, "#2a2a33", 38)}
    <g transform="translate(410 466) scale(0.78) translate(-410 -466)">${xboxDpad(D, 410, 466)}</g>
    ${ab("B", 568, 486)}${ab("A", 630, 446)}
    ${gbPill(D, "BACK", 458, 600, lab.BACK, shellC)}${gbPill(D, "START", 540, 600, lab.START, shellC)}`;
}

let svgCount = 0;
function renderController(consoleId) {
  const id = CONSOLES[consoleId] ? consoleId : "xbox";
  const c = CONSOLES[id];
  const D = new Defs(`c${++svgCount}`);
  baseDefs(D);
  const art = id === "playstation" ? drawPlayStation(D, c)
    : id === "switch" || id === "switch2" ? drawNintendo(D, c, id)
    : id === "gamecube" ? drawGameCube(D, c)
    : id === "n64" ? drawN64(D, c)
    : id === "gba" ? drawGBA(D, c)
    : id === "gbasp" ? drawGBASP(D, c)
    : id === "gbc" ? drawGBC(D, c)
    : drawXbox(D, c);
  return `<svg viewBox="40 40 920 650" class="controller console-${id}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c.name} controller">
    ${D}${art}
  </svg>`;
}


// ---- small button icons, shown beside button names everywhere in the app ----------------
// Original simple drawings (no logos): face buttons in each console's style, the D-pad with the
// pressed arm lit, sticks with an arrow, bumpers, triggers and menu buttons as labelled shapes.
const PS_SYMBOL = {
  A: { color: "#8fb3ff", path: '<path d="M8 8l8 8M16 8l-8 8"/>' },
  B: { color: "#ff7a7a", path: '<circle cx="12" cy="12" r="4.6"/>' },
  X: { color: "#f19ad9", path: '<rect x="7.6" y="7.6" width="8.8" height="8.8" rx=".6"/>' },
  Y: { color: "#5fd6ae", path: '<path d="M12 7.2l5 8.6H7z"/>' },
};
const XBOX_FACE = { A: "#6fd264", B: "#f2564f", X: "#4aa3ff", Y: "#f7cf3f" };
function iconText(t, size) {
  return `<text x="12" y="12.2" text-anchor="middle" dominant-baseline="central" font-size="${size}" font-weight="700" ${FONT} fill="currentColor" stroke="none">${t}</text>`;
}
function buttonIcon(consoleId, b) {
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  const wrap = (inner, extra = "") => `<svg class="bicon${extra}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inner}</svg>`;
  const label = (c.labels[b] || b).replace("−", "-");
  if (["A", "B", "X", "Y"].includes(b)) {
    if (consoleId === "playstation") {
      const sym = PS_SYMBOL[b];
      return wrap(`<circle cx="12" cy="12" r="10.5" fill="#262b36" stroke="#3a4150"/><g fill="none" stroke="${sym.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${sym.path}</g>`);
    }
    const col = consoleId === "xbox" ? XBOX_FACE[b] : "#eef0f4";
    return wrap(`<circle cx="12" cy="12" r="10.5" fill="#262b36" stroke="#3a4150"/><g style="color:${col}">${iconText(label, 12)}</g>`);
  }
  const dir = (b.match(/_(UP|DOWN|LEFT|RIGHT)$/) || [])[1];
  if (b.startsWith("DPAD_")) {
    const arm = { UP: "M9 2.5h6v7H9z", DOWN: "M9 14.5h6v7H9z", LEFT: "M2.5 9h7v6h-7z", RIGHT: "M14.5 9h7v6h-7z" }[dir];
    return wrap(`<path d="M9 2.5h6v6.5h6.5v6H15v6.5H9V15H2.5V9H9z" fill="#262b36" stroke="#4a5263" stroke-width="1"/><path d="${arm}" fill="var(--glow, #6fd3ff)"/>`);
  }
  const rot = { UP: 0, RIGHT: 90, DOWN: 180, LEFT: 270 };
  if (b.startsWith("LSTICK_") || b.startsWith("RSTICK_")) {
    return wrap(`<circle cx="12" cy="12" r="10.5" fill="#262b36" stroke="#4a5263"/><circle cx="12" cy="12" r="5.2" fill="#1a1e27" stroke="#4a5263"/>` +
      `<g transform="rotate(${rot[dir]} 12 12)"><path d="M12 1.8l3 3.6H9z" fill="var(--glow, #6fd3ff)"/></g><g style="color:#c9ced8">${iconText(c.cButtons && b[0] === "R" ? "C" : b[0], 6.5)}</g>`);
  }
  if (b === "LEFT_THUMB" || b === "RIGHT_THUMB") {
    return wrap(`<circle cx="12" cy="12" r="10.5" fill="#262b36" stroke="#4a5263"/><circle cx="12" cy="12" r="6.5" fill="#1a1e27" stroke="var(--glow, #6fd3ff)" stroke-width="1.4"/><g style="color:#eef0f4">${iconText(label, label.length > 2 ? 5.5 : 7)}</g>`);
  }
  if (b === "LEFT_SHOULDER" || b === "RIGHT_SHOULDER") {
    return wrap(`<rect x="1.5" y="7" width="21" height="10" rx="5" fill="#262b36" stroke="#4a5263"/><g style="color:#eef0f4">${iconText(label, label.length > 1 ? 7.5 : 9)}</g>`, " wide");
  }
  if (b === "LEFT_TRIGGER" || b === "RIGHT_TRIGGER") {
    return wrap(`<path d="M4 20V9a7 7 0 0 1 7-6.5h2A7 7 0 0 1 20 9v11z" fill="#262b36" stroke="#4a5263"/><g style="color:#eef0f4"><text x="12" y="13.5" text-anchor="middle" dominant-baseline="central" font-size="${label.length > 1 ? 7.5 : 9}" font-weight="700" ${FONT} fill="currentColor">${label}</text></g>`);
  }
  // Menu buttons: a small pill with the console's own name or symbol.
  const sym = { "+": "+", "-": "−", Home: "⌂", PS: "PS", Menu: "≡", View: "⧉", Options: "≡", Create: "✎", Guide: "◎" }[label] || label;
  return wrap(`<rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="#262b36" stroke="#4a5263"/><g style="color:#eef0f4">${iconText(sym, sym.length > 1 ? 7 : 10)}</g>`, " wide");
}

const ALL_BUTTONS = [
  "A", "B", "X", "Y", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
  "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
  "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER", "LEFT_THUMB", "RIGHT_THUMB",
  "START", "BACK", "GUIDE",
];

// How buttons are grouped in every picker, in the order they appear.
const BUTTON_GROUPS = [
  ["Face buttons", ["A", "B", "X", "Y"]],
  ["D-pad", ["DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"]],
  ["Left stick", ["LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "LEFT_THUMB"]],
  ["Right stick", ["RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT", "RIGHT_THUMB"]],
  ["Shoulders and triggers", ["LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER"]],
  ["Menu buttons", ["START", "BACK", "GUIDE"]],
];

// The buttons a console's controller really has. Older pads have fewer than an Xbox pad;
// pickers only offer these, and the picture only draws these.
function buttonsFor(consoleId) {
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  return c.buttons ? ALL_BUTTONS.filter((b) => c.buttons.includes(b)) : ALL_BUTTONS.slice();
}

// BUTTON_GROUPS for one console: missing buttons left out, empty groups dropped, and the
// stick groups named after that pad's sticks (for example "C buttons" on an N64).
function buttonGroups(consoleId) {
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  const have = new Set(buttonsFor(consoleId));
  const names = { "Left stick": (c.sticks || {}).LSTICK, "Right stick": (c.sticks || {}).RSTICK };
  return BUTTON_GROUPS
    .map(([g, bs]) => [names[g] || g, bs.filter((b) => have.has(b))])
    .filter(([, bs]) => bs.length);
}

const API = { CONSOLES, BADGES, CONSOLE_ORDER, renderController, buttonName, shortLabel, buttonIcon, ALL_BUTTONS, BUTTON_GROUPS, buttonsFor, buttonGroups, groupsFor: buttonGroups };
if (typeof window !== "undefined") window.Controllers = API;
if (typeof module !== "undefined") module.exports = API;
