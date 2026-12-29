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
    ${arrows}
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
  // One solid plus-shaped piece with square inner corners: the four arms meet the centre at
  // right angles. Each arm is a clear press area on top, so it still lights up when pressed.
  const fill = D.dome(color, 0.3, -0.35);
  const rot = { UP: 0, RIGHT: 90, DOWN: 180, LEFT: 270 };
  const r = o.round ?? 4;
  const edge = o.edge || "rgba(0,0,0,0.25)";
  const armD = `M${cx - w} ${cy - w} L${cx - w} ${cy - l + r} Q${cx - w} ${cy - l} ${cx - w + r} ${cy - l} L${cx + w - r} ${cy - l} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r} L${cx + w} ${cy - w} Z`;
  const arm = (dir) => `<g class="btn" data-btn="DPAD_${dir}" transform="rotate(${rot[dir]} ${cx} ${cy})">
      <path class="shape" d="${armD}" fill="transparent" stroke="none"/>
      ${ink ? `<path class="glyph-fill" d="M${cx - w * 0.3} ${cy - l * 0.56} L${cx} ${cy - l * 0.74} L${cx + w * 0.3} ${cy - l * 0.56} Z" fill="${ink}"/>` : ""}
      <rect class="hit" x="${cx - w - 4}" y="${cy - l - 4}" width="${2 * w + 8}" height="${l - w + 4}" fill="#000" fill-opacity="0"/>
    </g>`;
  // The plus outline, with the arm ends rounded and the inner corners square.
  const q = (x0, y0, x1, y1, x2, y2) => `L${x0} ${y0} Q${x1} ${y1} ${x2} ${y2}`;
  const cross = `M${cx - w} ${cy - l + r} ${q(cx - w, cy - l + r, cx - w, cy - l, cx - w + r, cy - l)} L${cx + w - r} ${cy - l} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r}
    L${cx + w} ${cy - w} L${cx + l - r} ${cy - w} Q${cx + l} ${cy - w} ${cx + l} ${cy - w + r} L${cx + l} ${cy + w - r} Q${cx + l} ${cy + w} ${cx + l - r} ${cy + w}
    L${cx + w} ${cy + w} L${cx + w} ${cy + l - r} Q${cx + w} ${cy + l} ${cx + w - r} ${cy + l} L${cx - w + r} ${cy + l} Q${cx - w} ${cy + l} ${cx - w} ${cy + l - r}
    L${cx - w} ${cy + w} L${cx - l + r} ${cy + w} Q${cx - l} ${cy + w} ${cx - l} ${cy + w - r} L${cx - l} ${cy - w + r} Q${cx - l} ${cy - w} ${cx - l + r} ${cy - w}
    L${cx - w} ${cy - w} Z`;
  return `<g class="dpad">
    ${o.well ? `<path d="${cross}" fill="${o.well}" stroke="${o.well}" stroke-width="7" stroke-linejoin="round" pointer-events="none"/>` : ""}
    <path d="${cross}" transform="translate(0 3)" fill="#000" opacity="0.45" filter="url(#${D.uid}soft)" pointer-events="none"/>
    <path d="${cross}" fill="${fill}" stroke="${edge}" stroke-width="1.2" pointer-events="none"/>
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
    ${arrows}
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

const GC_BODY = "M166.3 188.5 C160.9 196.5 154.8 207.0 150.9 216.7 C147.1 226.4 144.5 237.0 143.2 246.6 C141.9 256.3 143.6 268.0 143.2 274.8 C142.8 281.7 142.2 274.1 140.7 287.7 C139.1 301.2 136.2 326.4 133.8 356.0 C131.4 385.7 127.4 437.6 126.1 465.4 C124.8 493.2 125.6 505.7 126.1 522.7 C126.7 539.6 128.3 555.6 129.5 567.1 C130.8 578.6 131.8 583.6 133.8 591.9 C135.8 600.1 139.1 610.4 141.5 616.7 C143.9 622.9 146.2 626.1 148.3 629.5 C150.5 632.9 151.6 634.5 154.3 637.2 C157.0 639.9 161.3 643.7 164.6 645.7 C167.9 647.7 170.0 648.4 174.0 649.1 C178.0 649.9 183.4 650.7 188.5 650.0 C193.6 649.3 199.8 647.9 204.7 644.9 C209.7 641.9 214.3 637.6 218.4 632.1 C222.5 626.5 226.5 618.5 229.5 611.5 C232.5 604.6 234.8 596.3 236.4 590.2 C237.9 584.1 237.5 579.5 238.9 574.8 C240.4 570.1 243.1 570.7 244.9 562.0 C246.8 553.3 248.9 529.8 250.0 522.7 C251.2 515.5 251.5 521.4 251.7 519.3 C252.0 517.1 250.9 517.1 251.7 509.9 C252.6 502.6 256.0 483.8 256.9 475.7 C257.7 467.5 256.3 465.0 256.9 461.1 C257.4 457.3 259.3 456.4 260.3 452.6 C261.3 448.7 261.9 441.3 262.9 438.1 C263.9 434.8 264.9 434.1 266.3 432.9 C267.7 431.8 269.4 430.9 271.4 431.2 C273.4 431.5 276.2 432.4 278.2 434.6 C280.2 436.9 281.7 440.2 283.4 444.9 C285.1 449.6 286.4 457.2 288.5 462.8 C290.6 468.5 291.9 472.5 296.2 479.1 C300.5 485.6 308.4 496.0 314.1 502.2 C319.8 508.3 322.5 511.6 330.4 515.8 C338.2 520.1 351.3 525.7 361.1 527.8 C371.0 529.9 382.8 528.8 389.3 528.7 C395.9 528.5 396.5 527.9 400.4 526.9 C404.4 525.9 407.7 525.1 413.3 522.7 C418.8 520.2 427.2 517.3 433.8 512.4 C440.3 507.6 447.3 500.4 452.6 493.6 C457.8 486.8 462.4 477.8 465.4 471.4 C468.4 465.0 469.2 464.1 470.5 455.2 C471.8 446.2 473.8 427.4 473.1 417.6 C472.4 407.7 469.7 404.3 466.2 396.2 C462.8 388.1 459.6 378.2 452.6 368.8 C445.6 359.4 429.6 345.6 424.4 339.8 C419.1 334.0 421.2 335.9 421.0 333.8 C420.7 331.7 421.2 328.7 422.7 327.0 C424.1 325.3 422.9 324.0 429.5 323.6 C436.0 323.1 450.7 323.6 462.0 324.4 C473.2 325.3 482.1 328.8 497.0 328.7 C512.0 328.5 539.5 324.4 551.7 323.6 C564.0 322.7 566.2 323.0 570.5 323.6 C574.8 324.1 575.9 325.8 577.3 327.0 C578.8 328.1 579.0 328.7 579.0 330.4 C579.0 332.1 582.6 330.8 577.3 337.2 C572.1 343.6 554.3 360.0 547.4 368.8 C540.6 377.7 539.6 382.9 536.3 390.2 C533.0 397.5 529.3 405.9 527.8 412.4 C526.2 419.0 526.8 423.1 526.9 429.5 C527.1 435.9 527.8 445.0 528.6 450.9 C529.5 456.7 529.6 458.4 532.0 464.6 C534.5 470.7 537.5 479.7 543.2 487.6 C548.9 495.6 559.0 506.6 566.2 512.4 C573.5 518.3 580.5 520.1 586.7 522.7 C593.0 525.2 596.7 526.8 603.8 527.8 C611.0 528.8 623.6 528.7 629.5 528.7 C635.3 528.7 632.2 529.9 638.9 527.8 C645.6 525.7 661.8 520.1 669.6 515.8 C677.5 511.6 680.2 508.3 685.9 502.2 C691.6 496.0 699.5 485.6 703.8 479.1 C708.1 472.5 709.4 468.5 711.5 462.8 C713.6 457.2 714.9 449.6 716.6 444.9 C718.3 440.2 719.8 436.9 721.8 434.6 C723.8 432.4 726.6 431.5 728.6 431.2 C730.6 430.9 732.3 431.8 733.7 432.9 C735.1 434.1 736.1 434.8 737.1 438.1 C738.1 441.3 738.7 448.7 739.7 452.6 C740.7 456.4 742.6 457.3 743.1 461.1 C743.7 465.0 742.6 470.0 743.1 475.7 C743.7 481.4 745.7 488.1 746.5 495.3 C747.4 502.6 747.7 514.7 748.3 519.3 C748.8 523.8 748.8 515.5 750.0 522.7 C751.1 529.8 753.2 553.3 755.1 562.0 C756.9 570.7 758.9 567.7 761.1 574.8 C763.2 581.9 764.8 595.6 767.9 604.7 C771.0 613.8 777.0 624.2 779.9 629.5 C782.7 634.8 782.4 633.8 785.0 636.3 C787.6 638.9 790.8 642.6 795.3 644.9 C799.7 647.2 806.4 649.3 811.5 650.0 C816.6 650.7 822.0 649.9 826.0 649.1 C830.0 648.4 833.0 646.9 835.4 645.7 C837.8 644.6 837.8 645.0 840.5 642.3 C843.3 639.6 848.7 633.8 851.7 629.5 C854.6 625.2 856.1 622.9 858.5 616.7 C860.9 610.4 864.2 600.1 866.2 591.9 C868.2 583.6 869.2 578.6 870.5 567.1 C871.7 555.6 873.3 539.6 873.9 522.7 C874.4 505.7 874.2 476.8 873.9 465.4 C873.6 454.0 872.7 463.8 872.2 454.3 C871.6 444.8 872.2 432.1 870.5 408.2 C868.7 384.2 864.2 333.0 861.9 310.7 C859.6 288.5 857.5 284.5 856.8 274.8 C856.1 265.2 858.5 261.0 857.6 252.6 C856.8 244.2 854.6 233.5 851.7 224.4 C848.7 215.3 844.7 206.3 839.7 197.9 C834.7 189.5 828.7 181.3 821.7 174.0 C814.8 166.7 806.2 159.9 797.8 154.3 C789.4 148.8 780.2 144.1 771.3 140.7 C762.5 137.3 749.8 135.7 744.8 133.8 C739.9 132.0 748.5 132.8 741.4 129.6 C734.3 126.3 713.9 118.5 702.1 114.2 C690.3 109.9 682.5 107.3 670.5 103.9 C658.5 100.5 644.0 96.7 630.3 93.7 C616.6 90.7 601.6 88.0 588.4 86.0 C575.3 84.0 562.1 82.7 551.7 81.7 C541.3 80.7 539.0 80.3 526.1 80.0 C513.1 79.7 489.7 79.4 473.9 80.0 C458.1 80.6 445.7 81.7 431.2 83.4 C416.7 85.1 402.2 87.3 386.8 90.3 C371.4 93.2 353.7 97.4 338.9 101.4 C324.1 105.4 311.3 109.5 297.9 114.2 C284.5 118.9 265.7 126.3 258.6 129.6 C251.5 132.8 260.1 132.0 255.2 133.8 C250.2 135.7 236.1 138.1 228.7 140.7 C221.3 143.2 216.0 146.4 210.7 149.2 C205.5 152.1 201.6 154.5 197.1 157.8 C192.5 161.0 188.5 163.7 183.4 168.9 C178.3 174.0 171.7 180.6 166.3 188.5 Z";
// GameCube moulding, traced from a straight-on photo: soft light and shadow areas and the
// seams round the two raised domes, the bridge and the lower lobes.
const GC_LIGHT = {"light":[["M754.2 509.9 L761.1 560.3 L767.1 573.1 L772.2 597.9 L780.7 618.4 L787.6 619.2 L767.9 532.9 L759.4 509.9 Z","M248.3 484.2 L243.2 484.2 L234.7 497.9 L214.1 585.9 L200.5 620.1 L188.5 634.6 L189.4 640.6 L200.5 639.7 L207.3 635.5 L223.5 609.8 L232.9 573.1 L238.9 560.3 Z","M681.6 491.0 L677.3 482.5 L666.2 481.6 L650.0 488.5 L631.2 503.0 L621.8 506.4 L597.0 504.7 L568.8 491.0 L560.2 491.0 L559.4 497.0 L569.6 507.3 L590.2 517.5 L603.8 521.8 L629.5 522.7 L638.0 521.8 L666.2 510.7 L680.7 498.7 Z","M462.0 457.7 L447.4 457.7 L403.0 497.9 L391.9 503.9 L362.8 506.4 L333.8 497.9 L325.2 498.7 L325.2 503.9 L342.3 515.0 L362.0 521.8 L389.3 522.7 L409.8 517.5 L430.4 507.3 L447.4 490.2 L459.4 469.7 Z","M230.4 390.2 L218.4 388.5 L205.6 393.6 L198.8 387.6 L191.1 389.4 L184.2 403.9 L174.8 437.2 L173.1 466.3 L175.7 474.0 L182.5 472.2 L200.5 438.1 L207.3 459.4 L212.4 459.4 L216.7 453.4 L235.5 407.3 L235.5 397.0 Z","M852.5 290.2 L844.8 290.2 L830.3 311.6 L808.1 329.5 L791.8 338.9 L739.7 360.3 L717.5 379.1 L691.9 411.6 L688.4 426.1 L689.3 449.2 L685.0 462.8 L685.0 469.7 L690.1 469.7 L706.4 427.0 L723.5 403.9 L748.3 388.5 L773.0 385.1 L775.6 387.6 L767.9 395.3 L767.9 406.4 L779.9 432.9 L794.4 447.5 L822.6 512.4 L827.7 518.4 L835.4 519.3 L838.8 515.0 L842.3 500.4 L842.3 468.8 L833.7 415.8 L819.2 356.9 L832.9 340.6 L838.0 338.9 L843.1 342.4 L846.5 357.7 L853.4 450.0 L849.1 585.9 L845.7 605.6 L840.5 616.7 L826.9 632.1 L820.9 634.6 L820.9 639.7 L838.0 636.3 L850.8 618.4 L860.2 590.2 L865.3 556.0 L867.9 467.1 L860.2 357.7 Z","M794.4 294.5 L790.1 290.2 L782.4 289.4 L767.1 301.3 L733.7 308.2 L720.1 321.0 L720.1 333.8 L731.2 341.5 L740.6 343.2 L754.2 341.5 L770.5 334.7 L789.3 315.9 L795.3 302.2 Z"],["M242.3 515.8 L237.2 515.8 L232.9 528.7 L225.3 573.9 L230.4 573.9 L238.9 556.0 Z","M673.9 493.6 L669.6 489.3 L663.7 489.3 L639.7 505.6 L626.9 510.7 L603.8 511.6 L581.6 508.1 L581.6 513.3 L603.8 521.8 L638.0 521.8 L666.2 510.7 L673.9 502.2 Z","M456.8 467.1 L446.6 467.1 L412.4 497.0 L397.9 506.4 L381.6 510.7 L342.3 509.0 L342.3 514.1 L370.5 522.7 L396.2 521.8 L409.8 517.5 L430.4 507.3 L447.4 490.2 L456.8 474.8 Z","M227.8 393.6 L220.1 393.6 L215.0 398.8 L211.6 415.8 L213.3 434.6 L220.1 432.9 L230.4 412.4 L232.1 398.8 Z","M808.1 344.1 L748.3 370.6 L731.2 384.2 L731.2 389.4 L777.3 375.7 L784.1 375.7 L786.7 378.2 L789.3 413.3 L808.1 472.2 L821.7 500.4 L825.2 503.9 L831.1 503.9 L836.3 486.8 L833.7 442.3 L821.7 385.1 L817.5 373.1 L808.9 362.0 L813.2 344.1 Z","M779.0 306.5 L742.3 313.3 L735.4 319.3 L733.7 329.5 L738.0 333.0 L748.3 333.8 L766.2 327.0 L777.3 316.7 Z"]],"shadow":[["M744.0 399.6 L726.9 412.4 L722.6 419.3 L722.6 426.1 L732.0 426.1 L740.6 431.2 L749.1 464.6 L760.2 478.2 L767.9 493.6 L797.8 597.9 L806.4 611.5 L813.2 615.0 L820.9 614.1 L826.9 609.0 L830.3 600.4 L830.3 584.2 L820.0 536.3 L805.5 505.6 L779.9 463.7 L755.1 400.5 Z","M255.2 388.5 L246.6 387.6 L244.1 390.2 L243.2 405.6 L231.2 446.6 L231.2 465.4 L239.8 463.7 L254.3 450.9 L256.9 436.4 L262.9 427.8 L271.4 425.2 L278.2 427.8 L286.8 426.1 L285.9 417.6 L279.9 406.4 L269.7 396.2 Z","M161.2 326.1 L152.6 336.4 L150.1 349.2 L141.5 454.3 L141.5 519.3 L150.1 575.7 L156.0 597.0 L168.0 612.4 L180.8 615.8 L191.1 607.3 L197.9 589.3 L202.2 564.5 L203.0 537.2 L191.9 501.3 L184.2 500.4 L175.7 506.4 L170.6 506.4 L163.7 491.0 L162.9 458.6 L166.3 433.8 L178.3 384.2 L182.5 373.1 L189.4 365.4 L189.4 356.9 L167.1 326.1 Z","M606.4 201.3 L600.4 202.2 L585.9 231.3 L581.6 249.2 L577.3 298.8 L570.5 305.6 L559.4 309.9 L559.4 315.9 L573.9 318.4 L582.5 323.6 L591.0 321.0 L598.7 299.6 L601.3 230.4 Z"],["M174.8 537.2 L166.3 544.0 L157.7 544.0 L157.7 558.6 L163.7 590.2 L172.3 601.3 L179.1 602.1 L183.4 597.9 L185.9 589.3 L186.8 558.6 L182.5 538.9 Z","M740.6 406.4 L732.0 413.3 L729.5 422.7 L740.6 431.2 L755.9 462.8 L765.3 471.4 L770.5 471.4 L770.5 463.7 L756.8 416.7 L750.8 406.4 Z","M257.7 397.0 L249.2 398.8 L238.9 435.5 L239.8 449.2 L249.2 446.6 L262.9 427.8 L276.5 422.7 L276.5 415.0 L273.1 409.0 Z","M165.4 343.2 L160.3 343.2 L157.7 347.5 L153.5 385.9 L148.3 488.5 L151.8 529.5 L156.9 529.5 L156.9 447.5 L176.5 363.7 L174.0 351.8 Z"]]};
const GC_SEAMS = {"domeL":"M142.4 296.2 C142.9 293.6 144.7 285.9 145.6 280.8 C146.4 275.7 147.0 270.8 147.4 265.6 C147.8 260.4 147.4 254.8 148.0 249.4 C148.6 243.9 149.7 238.2 150.9 232.9 C152.2 227.7 153.8 222.6 155.6 217.9 C157.4 213.1 159.2 209.5 161.5 204.2 C163.9 199.0 166.3 191.8 169.5 186.5 C172.7 181.2 176.8 176.8 180.7 172.6 C184.6 168.5 188.6 165.0 193.0 161.7 C197.4 158.3 202.5 155.2 207.0 152.4 C211.5 149.6 215.6 147.0 220.1 144.8 C224.7 142.5 229.2 140.6 234.2 139.0 C239.1 137.4 244.7 136.0 249.8 135.1 C254.9 134.2 259.8 133.9 264.8 133.3 C269.8 132.8 275.1 132.0 280.0 131.9 C285.0 131.7 289.3 131.9 294.4 132.5 C299.4 133.2 305.3 134.6 310.3 135.9 C315.4 137.3 320.1 138.9 324.7 140.8 C329.4 142.7 333.9 144.9 338.2 147.2 C342.6 149.5 346.6 151.7 350.6 154.5 C354.7 157.3 358.6 160.5 362.6 163.9 C366.6 167.3 370.8 171.3 374.5 174.8 C378.2 178.4 382.0 181.5 385.1 185.4 C388.1 189.2 390.5 193.4 392.9 198.0 C395.4 202.5 397.6 207.6 399.6 212.6 C401.5 217.5 403.2 222.7 404.6 227.9 C406.0 233.2 407.1 238.7 407.8 244.1 C408.5 249.5 408.8 254.9 408.9 260.3 C409.0 265.7 408.5 271.1 408.3 276.6 C408.2 282.0 407.3 287.7 408.1 293.1 C408.9 298.5 412.4 306.4 413.3 309.0","domeR":"M585.9 309.0 C586.3 306.5 587.8 298.8 588.2 293.6 C588.7 288.5 587.7 283.4 588.3 278.2 C588.9 273.1 590.9 267.8 591.7 262.6 C592.5 257.3 592.9 251.8 593.2 246.7 C593.5 241.7 592.2 237.2 593.4 232.3 C594.6 227.3 598.3 222.2 600.3 217.1 C602.3 212.0 603.2 206.4 605.6 201.6 C608.0 196.8 611.4 192.6 614.6 188.4 C617.7 184.2 621.0 180.4 624.7 176.6 C628.3 172.7 632.3 168.9 636.4 165.5 C640.5 162.0 644.7 158.8 649.1 155.9 C653.6 153.0 658.2 150.5 662.9 148.1 C667.6 145.7 672.4 143.5 677.4 141.6 C682.4 139.7 687.3 137.9 692.8 136.7 C698.3 135.6 704.9 135.2 710.4 134.9 C716.0 134.5 720.9 134.6 726.0 134.7 C731.2 134.9 736.0 135.0 741.2 135.7 C746.3 136.3 751.8 137.5 756.8 138.8 C761.9 140.1 766.5 141.5 771.3 143.4 C776.2 145.2 781.1 147.5 786.0 150.1 C790.8 152.7 795.7 155.5 800.4 158.7 C805.0 162.0 809.7 165.8 813.9 169.7 C818.0 173.6 821.8 177.7 825.3 182.0 C828.8 186.4 832.0 190.9 835.0 195.8 C838.0 200.7 840.9 206.2 843.2 211.3 C845.5 216.4 847.4 221.3 849.0 226.4 C850.5 231.6 851.5 236.8 852.5 242.2 C853.4 247.5 854.1 253.2 854.7 258.6 C855.2 263.9 855.3 269.0 855.9 274.3 C856.5 279.6 857.7 287.6 858.1 290.2","bridge":"M413.3 309.0 C416.1 308.9 424.6 308.5 430.2 308.0 C435.8 307.5 441.4 306.5 446.8 305.9 C452.1 305.3 457.1 304.7 462.3 304.2 C467.6 303.7 472.7 303.3 478.0 303.1 C483.3 302.8 488.9 302.6 494.2 302.5 C499.5 302.4 504.4 302.3 509.6 302.5 C514.9 302.7 520.5 303.2 525.8 303.7 C531.1 304.1 536.3 304.5 541.4 305.1 C546.6 305.8 551.7 306.8 556.8 307.5 C561.9 308.2 567.2 309.3 572.0 309.5 C576.9 309.8 583.6 309.1 585.9 309.0","bridgeLow":"M419.2 332.1 C421.9 331.0 429.8 326.7 435.1 325.4 C440.3 324.1 445.6 324.4 450.9 324.5 C456.1 324.6 461.0 325.4 466.4 325.8 C471.7 326.3 477.5 326.8 483.0 327.3 C488.6 327.7 494.2 328.4 499.8 328.5 C505.4 328.5 511.0 328.0 516.7 327.6 C522.5 327.2 528.3 326.6 534.0 326.1 C539.8 325.6 545.2 324.5 551.1 324.7 C556.9 325.0 566.0 327.1 569.0 327.6","lobeL":"M138.9 343.2 C141.7 343.5 149.6 343.9 155.4 345.0 C161.2 346.1 168.2 348.1 173.7 349.9 C179.1 351.7 183.2 353.8 188.1 355.7 C192.9 357.5 197.9 359.1 202.7 361.1 C207.4 363.1 211.8 365.5 216.6 367.7 C221.4 369.8 226.7 371.8 231.6 373.9 C236.5 376.0 241.3 377.6 246.0 380.1 C250.7 382.6 255.8 385.4 259.9 388.8 C263.9 392.2 267.2 396.1 270.5 400.5 C273.7 404.9 276.7 410.2 279.4 415.2 C282.1 420.2 284.5 425.4 286.6 430.7 C288.7 436.0 290.0 441.8 291.9 447.1 C293.8 452.3 296.0 456.9 297.9 462.0 C299.8 467.1 300.9 472.8 303.4 477.5 C305.8 482.2 308.9 486.5 312.5 490.3 C316.2 494.0 321.2 495.8 325.3 499.8 C329.4 503.9 332.9 511.1 337.2 514.7 C341.5 518.3 346.1 519.8 351.0 521.2 C355.9 522.7 361.3 522.5 366.6 523.3 C371.8 524.2 377.2 525.7 382.5 526.3 C387.8 526.8 393.1 527.4 398.5 526.8 C403.8 526.1 409.5 524.2 414.6 522.3 C419.8 520.3 424.5 518.0 429.1 515.1 C433.7 512.3 438.2 508.8 442.2 505.2 C446.1 501.6 449.7 497.8 452.8 493.5 C456.0 489.2 459.2 484.5 461.3 479.6 C463.4 474.8 464.2 469.6 465.6 464.5 C466.9 459.4 468.9 454.1 469.5 449.0 C470.2 443.8 469.9 438.7 469.5 433.5 C469.1 428.2 467.8 422.8 467.0 417.5 C466.3 412.1 466.3 406.5 465.3 401.5 C464.2 396.5 462.6 392.5 460.7 387.5 C458.7 382.5 456.5 376.6 453.7 371.7 C451.0 366.9 447.6 362.4 444.2 358.4 C440.8 354.3 436.8 351.1 433.2 347.4 C429.6 343.7 424.4 338.0 422.7 336.1","lobeR":"M579.0 331.2 C577.0 333.5 571.1 340.6 567.0 344.9 C562.9 349.2 558.2 352.9 554.5 357.2 C550.7 361.4 547.4 365.7 544.4 370.4 C541.4 375.0 538.5 380.1 536.5 385.1 C534.4 390.1 533.1 395.3 531.9 400.5 C530.6 405.7 529.6 410.9 529.1 416.2 C528.6 421.5 528.5 427.1 528.7 432.3 C529.0 437.4 529.8 442.1 530.7 447.3 C531.6 452.4 533.0 458.0 534.2 463.2 C535.4 468.4 535.6 473.8 537.7 478.8 C539.7 483.7 543.2 488.5 546.6 492.6 C550.1 496.8 554.5 500.1 558.4 503.7 C562.4 507.2 566.1 511.2 570.4 514.0 C574.7 516.9 579.4 518.8 584.4 520.6 C589.4 522.4 595.1 523.9 600.5 525.0 C605.8 526.1 611.3 526.9 616.6 527.1 C621.8 527.4 627.1 527.3 632.2 526.5 C637.4 525.8 642.4 524.1 647.5 522.6 C652.5 521.1 657.9 519.8 662.4 517.6 C667.0 515.4 670.9 512.5 674.9 509.2 C678.9 505.9 682.8 501.8 686.4 497.9 C690.1 494.0 693.7 490.0 696.8 485.8 C699.9 481.6 702.6 477.5 704.9 472.7 C707.2 467.9 708.7 462.0 710.7 456.9 C712.7 451.8 714.4 446.8 716.8 442.2 C719.2 437.5 723.0 434.0 725.0 429.0 C727.0 424.0 726.9 417.0 728.8 412.2 C730.7 407.4 733.2 403.9 736.5 400.2 C739.7 396.5 744.3 393.3 748.2 390.0 C752.2 386.7 756.2 383.4 760.4 380.4 C764.6 377.4 768.8 374.5 773.5 372.0 C778.2 369.5 783.3 367.3 788.3 365.4 C793.4 363.5 798.7 362.2 803.8 360.6 C808.9 359.0 813.8 357.4 818.8 355.9 C823.9 354.4 828.3 353.3 833.9 351.9 C839.4 350.5 849.2 348.2 852.2 347.5"};

// Soft light and shadow areas traced from a photo ({ light: [[d] per level], shadow: [...] }),
// blurred and drawn inside `clip`.
function lightMap(D, S, clip, o = {}) {
  const blur = D.make(`mapblur${o.blur ?? 7}`, (id) => `<filter id="${id}" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${o.blur ?? 7}"/></filter>`);
  const band = (list, fill, op) => list.map((lv) => `<path d="${lv.join(" ")}" fill="${fill}" fill-opacity="${op}" filter="${blur}"/>`).join("");
  return `<g class="moulding" clip-path="url(#${clip})" pointer-events="none">${band(S.shadow, "#000", o.shadow ?? 0.18)}${band(S.light, "#fff", o.light ?? 0.1)}</g>`;
}

// A moulded seam: a dark groove with a lit edge just below it.
function seam(d, o = {}) {
  return `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${((o.hi ?? 0.22) * 0.7).toFixed(2)}" stroke-width="${o.w ?? 1.2}" stroke-linecap="round" stroke-linejoin="round" transform="translate(0.4 1.2)" pointer-events="none"/>
    <path d="${d}" fill="none" stroke="#000" stroke-opacity="${((o.lo ?? 0.42) * 0.6).toFixed(2)}" stroke-width="${o.w ?? 1.2}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
}

// -- GameCube (indigo). Photo: straight-on indigo controller, axis x = 525.5. The back, top-edge
// and angled photos show the two raised domes (stick and face buttons), the lower lobes for the
// d-pad and C stick with a clear plastic lip underneath, and round handles under them.
function drawGameCube(D, c) {
  const lab = c.labels, T = at(0.8546, 50.9, 14.2), s = 0.8546, u = D.uid;
  const body = "#4741a8", dark = "#25216e";
  const [lx, ly] = T(262, 268), [dx, dy] = T(378, 470), [stx, sty] = T(522, 292), [ax, ay] = T(787, 283),
    [bx, by] = T(690, 332), [cx, cy] = T(662, 468);
  // L and R: grey triggers peeking over the top corners; Z: a blue button on the back of R.
  const LT = "M188 176 C186 132 204 106 236 100 L252 98 Q279 97 280 122 L282 176 Z";
  const Z = "M690 130 C702 116 726 110 752 114 C772 117 790 128 797 142 Q800 150 796 160 L792 170 L692 166 Z";
  const trig = D.body("#e1e3ea", "#a2a5b0"), zf = D.body("#6a82f4", "#2a3fae");
  const shoulders = shoulder("LEFT_TRIGGER", LT, trig, "rgba(0,0,0,0.25)", 236, 118, -18, lab.LEFT_TRIGGER, "#585c68") +
    shoulder("RIGHT_TRIGGER", mirror(LT), trig, "rgba(0,0,0,0.25)", 764, 118, 18, lab.RIGHT_TRIGGER, "#585c68") +
    shoulder("RIGHT_SHOULDER", Z, zf, "rgba(0,0,0,0.3)", 744, 130, 10, lab.RIGHT_SHOULDER, "#e8ecff", 14);
  D.raw(`<clipPath id="${u}gcclip"><path d="${GC_BODY}"/></clipPath>`);
  const blur = D.make("gcblur", (id) => `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>`);
  // Round handles: lit down the middle, darker at both edges.
  const tube = D.make("gctube", (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.35"/><stop offset="0.38" stop-color="#fff" stop-opacity="0.16"/><stop offset="0.62" stop-color="#fff" stop-opacity="0.04"/><stop offset="1" stop-color="#000" stop-opacity="0.32"/></linearGradient>`);
  const [h1x, h1y] = T(92, 380), [h2x] = T(262, 0), [h3x] = T(792, 0), [h4x] = T(972, 0);
  // Everything below the domes and outside the lobes is handle.
  const lobeL = `${GC_SEAMS.lobeL} L${T(424, 345).join(" ")} L${T(108, 330).join(" ")} Z`;
  const lobeR = `${GC_SEAMS.lobeR} L${T(946, 335).join(" ")} L${T(628, 345).join(" ")} Z`;
  D.raw(`<mask id="${u}gchandles" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="800"><rect x="0" y="0" width="1000" height="800" fill="#fff"/><path d="${lobeL} ${lobeR}" fill="#000"/><rect x="0" y="0" width="1000" height="${h1y}" fill="#000"/></mask>`);
  const handles = `<g mask="url(#${u}gchandles)"><rect x="${h1x}" y="${h1y}" width="${h2x - h1x}" height="${660 - h1y}" fill="${tube}"/>
    <rect x="${h3x}" y="${h1y}" width="${h4x - h3x}" height="${660 - h1y}" fill="${tube}" transform="translate(${h3x + h4x} 0) scale(-1 1)"/></g>`;
  // The two domes catch the light at the top; the lobes cast a soft shadow on the handles.
  const domeGlow = D.make("gcdome", (id) => `<radialGradient id="${id}" cx="0.4" cy="0.2" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="0.2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`);
  const domeL = `${GC_SEAMS.domeL} L${T(300, 400).join(" ")} L${T(100, 400).join(" ")} Z`;
  const domeR = `${GC_SEAMS.domeR} L${T(950, 400).join(" ")} L${T(760, 400).join(" ")} Z`;
  const lobes = `${GC_SEAMS.lobeL} ${GC_SEAMS.lobeR}`;
  const form = `<g clip-path="url(#${u}gcclip)" pointer-events="none">
      ${handles}
      <path d="${lobes}" fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="12" transform="translate(0 9)" filter="${blur}"/>
      <path d="${lobes}" fill="none" stroke="#c9ccff" stroke-opacity="0.3" stroke-width="5" transform="translate(0 5)"/>
      <path d="${domeL}" fill="${domeGlow}"/><path d="${domeR}" fill="${domeGlow}"/>
      <path d="${GC_SEAMS.bridgeLow} L${T(618, 400).join(" ")} L${T(432, 400).join(" ")} Z" fill="#000" fill-opacity="0.22" filter="${blur}"/>
    </g>
    ${lightMap(D, GC_LIGHT, `${u}gcclip`, { light: 0.08, shadow: 0.14 })}
    ${seam(GC_SEAMS.domeL)}${seam(GC_SEAMS.domeR)}${seam(GC_SEAMS.bridge)}${seam(GC_SEAMS.bridgeLow, { lo: 0.3 })}
    ${seam(GC_SEAMS.lobeL, { lo: 0.5 })}${seam(GC_SEAMS.lobeR, { lo: 0.5 })}`;
  // The dish round the control stick and the square well round the d-pad.
  const dishes = `<circle cx="${lx}" cy="${ly}" r="${(100 * s).toFixed(1)}" fill="${D.dish(body)}" opacity="0.55" pointer-events="none"/>
    <circle cx="${lx}" cy="${ly}" r="${(100 * s).toFixed(1)}" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="1.6" pointer-events="none"/>
    <rect x="${dx - 56}" y="${dy - 56}" width="112" height="112" rx="22" fill="${shade(body, -0.45)}" stroke="rgba(255,255,255,0.12)" stroke-width="1.2" pointer-events="none"/>`;
  const start = `<g class="btn small-btn" data-btn="START">
      <circle cx="${stx}" cy="${sty}" r="${(20 * s + 3).toFixed(1)}" fill="${D.well(body)}"/>
      <circle class="shape" cx="${stx}" cy="${sty}" r="${(20 * s).toFixed(1)}" fill="${D.dome("#e4e6ec", 0.2, -0.3)}" stroke="rgba(0,0,0,0.2)"/>
      <circle class="hit" cx="${stx}" cy="${sty}" r="22" fill="#000" fill-opacity="0"/>
    </g>`;
  const A = roundButton(D, "A", ax, ay, +(50 * s).toFixed(1), "#22c2a8", label(ax, ay + 9, lab.A, 24, "#0e6b5c", "", 600), "face-btn");
  const B = roundButton(D, "B", bx, by, +(31 * s).toFixed(1), "#e2283c", label(bx, by + 7, lab.B, 18, "#7c0d18", "", 600), "face-btn");
  const Y = kidney(D, "Y", ax, ay, 94 * s, 44 * s, -134, -80, "#e1e3e9", lab.Y, "#8b8f9a");
  const X = kidney(D, "X", ax, ay, 97 * s, 44 * s, -40, 20, "#e1e3e9", lab.X, "#8b8f9a");
  const main = gateStick(D, "LSTICK", "LEFT_THUMB", lx, ly, { gate: +(72 * s).toFixed(1), cap: +(58 * s).toFixed(1), octagon: true,
    color: "#e3e5ea", shell: body, arrow: "rgba(255,255,255,0.45)", arrowGap: 26, rings: 3 });
  const cstick = gateStick(D, "RSTICK", "RIGHT_THUMB", cx, cy, { gate: +(70 * s).toFixed(1), cap: +(42 * s).toFixed(1), octagon: true,
    color: "#f6b51e", shell: body, arrow: "rgba(255,255,255,0.45)", arrowGap: 14, stem: +(28 * s).toFixed(1) });
  return `${shoulders}
    ${ground(D, 500, 650, 330, 26)}
    ${shell(D, GC_BODY, shade(body, 0.08), dark, `stroke="rgba(0,0,0,0.35)" stroke-width="1.2"`)}
    ${form}${dishes}
    ${main}${cstick}
    ${crossDpad(D, dx, dy, 52, 17, "#d9dbe2", "#9a9ea9")}
    ${start}${Y}${X}${B}${A}`;
}

// -- Nintendo 64 (grey). Photo: taken from above, axis x = 421.
const N64_BODY = "M497.4 62.0 C495.0 62.0 495.8 63.4 492.8 63.5 C489.8 63.6 488.8 61.9 479.2 62.8 C469.6 63.6 450.6 65.5 435.4 68.8 C420.1 72.1 396.8 79.4 387.7 82.4 C378.6 85.4 384.2 81.4 380.9 87.0 C377.6 92.5 371.8 110.4 368.1 115.7 C364.3 121.0 367.9 117.2 358.2 118.7 C348.5 120.2 322.3 122.9 309.8 124.8 C297.4 126.6 291.6 127.7 283.4 130.0 C275.2 132.4 266.7 136.2 260.7 139.1 C254.6 142.0 252.1 143.8 247.1 147.4 C242.0 151.1 236.2 154.7 230.5 161.0 C224.7 167.3 216.6 178.6 212.3 185.2 C208.0 191.9 206.9 195.6 204.7 201.1 C202.6 206.7 200.7 213.1 199.5 218.5 C198.2 223.9 197.8 225.3 197.2 233.6 C196.6 242.0 197.2 257.1 195.7 268.4 C194.2 279.8 190.3 290.0 188.1 301.7 C186.0 313.4 184.1 323.0 182.8 338.7 C181.6 354.5 180.0 375.5 180.5 396.2 C181.1 416.9 183.8 445.6 185.8 462.7 C187.9 479.9 190.1 488.1 192.6 499.0 C195.2 510.0 198.4 521.7 201.0 528.5 C203.5 535.3 205.6 537.1 207.8 539.9 C209.9 542.6 210.3 543.1 213.8 545.1 C217.3 547.2 224.7 550.8 228.9 552.0 C233.2 553.1 236.1 552.5 239.5 552.0 C242.9 551.4 246.6 550.2 249.4 548.9 C252.1 547.7 253.5 547.4 256.2 544.4 C258.8 541.4 259.8 544.3 265.2 530.8 C270.7 517.3 282.2 484.0 288.7 463.5 C295.1 442.9 300.6 420.3 303.8 407.5 C306.9 394.8 306.3 391.7 307.6 387.1 C308.8 382.6 309.8 382.2 311.4 380.3 C312.9 378.4 314.3 377.0 316.6 375.8 C319.0 374.5 318.5 372.9 325.7 372.8 C332.9 372.6 350.4 373.9 359.7 375.0 C369.1 376.2 375.9 377.4 381.7 379.6 C387.5 381.7 390.9 384.7 394.5 387.9 C398.2 391.0 401.0 393.7 403.6 398.5 C406.2 403.3 408.0 405.3 410.4 416.6 C412.8 428.0 413.6 441.4 418.0 466.5 C422.4 491.6 432.3 544.5 436.9 567.1 C441.4 589.6 442.2 590.8 445.2 601.9 C448.2 612.9 451.2 623.7 455.0 633.6 C458.8 643.6 464.5 655.2 467.9 661.6 C471.3 668.0 472.4 669.3 475.4 672.2 C478.5 675.1 482.6 677.3 486.0 679.0 C489.4 680.6 492.8 681.5 495.8 682.0 C498.9 682.5 500.4 682.9 504.2 682.0 C507.9 681.1 514.9 678.6 518.5 676.7 C522.2 674.8 523.8 673.2 526.1 670.7 C528.4 668.1 529.0 667.8 532.1 661.6 C535.3 655.4 541.2 643.6 545.0 633.6 C548.8 623.7 551.8 612.9 554.8 601.9 C557.8 590.8 558.6 589.6 563.1 567.1 C567.7 544.5 577.6 491.6 582.0 466.5 C586.4 441.4 587.2 428.0 589.6 416.6 C592.0 405.3 593.8 403.3 596.4 398.5 C599.0 393.7 601.8 391.0 605.5 387.9 C609.1 384.7 612.5 381.7 618.3 379.6 C624.1 377.4 630.9 376.2 640.3 375.0 C649.6 373.9 667.3 372.8 674.3 372.8 C681.2 372.8 679.6 373.9 681.8 375.0 C684.1 376.2 686.1 377.5 687.9 379.6 C689.7 381.6 691.0 382.5 692.4 387.1 C693.8 391.8 693.1 394.8 696.2 407.5 C699.4 420.3 704.9 442.9 711.3 463.5 C717.8 484.0 729.9 517.8 734.8 530.8 C739.7 543.8 738.7 538.6 740.8 541.4 C743.0 544.1 744.3 545.7 747.6 547.4 C750.9 549.2 756.6 551.2 760.5 552.0 C764.4 552.7 767.7 552.6 771.1 552.0 C774.5 551.3 777.4 550.2 780.9 548.2 C784.4 546.2 788.7 544.5 792.2 539.9 C795.8 535.2 798.9 530.0 802.1 520.2 C805.2 510.4 808.7 493.5 811.1 480.9 C813.5 468.3 815.0 461.8 816.4 444.6 C817.8 427.3 819.5 396.1 819.5 377.3 C819.5 358.5 817.7 344.5 816.4 331.9 C815.2 319.3 813.9 312.3 811.9 301.7 C809.9 291.1 805.8 279.8 804.3 268.4 C802.8 257.1 803.4 242.0 802.8 233.6 C802.2 225.3 801.8 223.9 800.5 218.5 C799.3 213.1 797.4 206.7 795.3 201.1 C793.1 195.6 792.0 191.9 787.7 185.2 C783.4 178.6 775.3 167.3 769.5 161.0 C763.8 154.7 758.0 151.1 752.9 147.4 C747.9 143.8 745.4 142.0 739.3 139.1 C733.3 136.2 734.3 133.8 716.6 130.0 C699.0 126.3 648.1 119.7 633.5 116.4 C618.8 113.2 631.3 115.3 628.9 110.4 C626.5 105.5 621.9 91.6 619.1 87.0 C616.3 82.3 617.7 84.6 612.3 82.4 C606.9 80.3 595.9 76.6 586.6 74.1 C577.2 71.6 567.3 69.2 556.3 67.3 C545.4 65.4 529.0 63.4 520.8 62.8 C512.6 62.1 511.1 63.6 507.2 63.5 C503.3 63.4 499.7 62.0 497.4 62.0 Z";
const N64_LIGHT = {"light":[["M201.0 316.8 L198.0 327.4 L201.0 365.2 L205.5 373.5 L210.8 373.5 L222.9 356.1 L225.9 344.7 L210.8 321.3 L206.3 316.8 Z","M217.6 221.5 L209.3 240.4 L207.0 267.6 L219.9 300.9 L239.5 322.8 L263.7 335.7 L291.0 342.5 L354.5 346.3 L365.8 345.5 L368.8 342.5 L371.1 325.1 L367.3 322.1 L336.3 321.3 L299.3 326.6 L283.4 322.8 L267.5 315.3 L249.4 313.0 L241.8 309.2 L237.3 299.4 L236.5 282.0 L232.0 263.8 L232.7 223.8 L229.0 217.7 L222.9 217.7 Z"],[]],"shadow":[["M549.5 527.0 L495.9 527.7 L478.5 532.3 L446.7 531.5 L442.9 536.0 L442.9 564.0 L455.8 618.5 L472.4 658.5 L478.5 667.6 L489.1 674.4 L504.2 676.7 L517.8 670.6 L527.6 658.5 L535.2 643.4 L549.5 600.3 L555.6 567.8 L555.6 536.8 Z","M330.3 362.1 L306.8 353.1 L250.1 344.0 L251.6 352.3 L260.7 362.9 L273.6 370.5 L287.2 375.0 L291.0 378.8 L290.2 388.6 L285.7 397.7 L279.6 403.0 L255.4 400.7 L247.1 403.7 L241.1 409.0 L226.7 432.5 L212.3 446.1 L206.3 444.6 L196.4 434.7 L191.9 434.7 L190.4 455.1 L201.0 510.3 L207.8 530.0 L216.9 540.6 L229.7 546.6 L239.5 546.6 L249.4 542.8 L257.7 533.8 L283.4 461.9 L302.3 385.6 L306.8 377.3 L313.6 371.2 L331.0 367.4 Z","M802.8 285.0 L797.5 285.0 L794.5 288.0 L781.7 313.7 L756.7 334.9 L729.5 346.3 L690.2 353.1 L672.0 362.1 L672.0 367.4 L686.4 371.2 L693.2 377.3 L697.7 385.6 L714.4 454.4 L740.1 529.2 L746.9 539.8 L760.5 546.6 L770.3 546.6 L783.2 540.6 L790.0 533.8 L796.8 518.6 L805.9 479.3 L811.9 436.2 L814.2 394.6 L811.9 358.4 L806.6 357.6 L794.5 410.5 L788.5 421.1 L780.2 426.4 L772.6 423.4 L743.9 399.9 L735.5 396.9 L716.6 398.4 L709.1 390.1 L706.8 381.0 L710.6 376.5 L728.0 371.2 L741.6 362.9 L766.5 341.7 L788.5 317.5 L800.6 311.5 L805.1 303.9 Z","M623.6 111.1 L616.8 113.4 L613.8 124.7 L613.1 157.2 L616.1 168.6 L620.6 168.6 L624.4 164.8 L636.5 134.5 L635.7 122.5 L628.9 120.2 Z"],["M537.4 584.4 L508.0 584.4 L492.8 589.0 L465.6 589.7 L461.1 593.5 L460.3 607.1 L467.1 638.9 L474.7 657.8 L485.3 670.6 L496.6 675.2 L505.7 674.4 L516.3 669.1 L524.6 659.3 L531.4 644.9 L539.0 618.5 L541.2 592.0 Z","M287.2 429.4 L282.6 429.4 L264.5 452.9 L233.5 479.3 L220.6 484.6 L204.8 482.4 L203.2 494.5 L209.3 525.5 L213.8 533.0 L226.7 543.6 L233.5 545.9 L244.1 545.1 L250.9 541.3 L257.7 533.0 L282.6 461.2 Z","M807.4 424.1 L802.8 424.1 L788.5 449.8 L782.4 455.9 L772.6 460.4 L757.5 460.4 L736.3 455.9 L730.3 451.4 L719.7 436.2 L715.1 436.2 L717.4 452.9 L740.8 525.5 L746.9 537.6 L756.7 545.1 L773.3 545.1 L783.2 539.8 L793.8 527.0 L807.4 469.5 Z","M265.2 350.8 L265.2 356.1 L294.0 370.5 L301.5 377.3 L306.8 377.3 L320.4 367.4 L320.4 362.9 L317.4 359.9 L308.3 356.1 Z","M749.9 344.7 L692.4 355.3 L682.6 359.9 L680.3 367.4 L692.4 376.5 L699.3 376.5 L709.1 370.5 L737.1 359.9 L749.9 349.3 Z","M621.4 118.7 L618.3 125.5 L618.3 142.1 L619.9 146.6 L624.4 146.6 L630.4 134.5 L631.2 125.5 L628.2 119.4 Z"]]};
const N64_SEAMS = {"centreL":"M368.8 108.1 C369.0 110.5 368.9 117.7 369.7 122.6 C370.5 127.5 372.4 132.7 373.8 137.4 C375.2 142.1 376.5 146.3 378.0 150.9 C379.4 155.4 380.7 159.9 382.5 164.5 C384.3 169.2 387.4 174.1 388.8 178.8 C390.2 183.6 390.3 188.4 391.1 193.1 C391.9 197.9 392.3 202.7 393.4 207.2 C394.5 211.7 396.9 217.9 397.6 220.0","centreR":"M628.2 107.3 C626.7 109.7 621.1 116.9 619.2 121.6 C617.2 126.4 617.3 131.0 616.6 135.8 C615.9 140.6 615.6 145.6 615.1 150.4 C614.5 155.3 613.8 160.1 613.3 164.8 C612.8 169.6 612.5 174.1 612.1 178.9 C611.7 183.7 611.2 188.8 610.7 193.5 C610.2 198.2 609.5 204.9 609.3 207.1","ledgeL":"M195.7 279.7 C196.8 281.8 200.2 288.1 202.6 292.4 C204.9 296.8 207.3 301.5 209.8 305.7 C212.3 309.8 214.8 313.6 217.7 317.3 C220.6 320.9 223.9 324.2 227.1 327.5 C230.4 330.7 233.7 333.9 237.4 336.9 C241.0 339.9 244.9 342.9 248.9 345.4 C252.9 347.9 257.1 350.2 261.5 352.1 C265.8 354.1 270.4 355.8 274.9 357.3 C279.5 358.8 283.9 360.0 288.6 361.2 C293.4 362.4 300.8 364.1 303.2 364.7","ledgeR":"M803.6 279.0 C802.8 281.2 800.6 288.0 798.7 292.6 C796.8 297.1 794.5 301.9 792.0 306.2 C789.5 310.5 787.0 314.9 783.9 318.3 C780.7 321.7 776.6 323.8 773.0 326.6 C769.4 329.4 765.8 332.3 762.2 335.0 C758.6 337.7 755.2 340.4 751.2 342.7 C747.3 344.9 742.4 346.3 738.4 348.7 C734.4 351.1 731.4 354.8 727.1 356.9 C722.9 359.0 717.9 360.0 713.1 361.4 C708.4 362.8 701.1 364.7 698.7 365.4","handleL":"M190.4 322.1 C190.2 324.4 189.4 331.3 189.1 335.9 C188.7 340.4 188.4 344.9 188.1 349.3 C187.9 353.7 188.0 357.7 187.8 362.4 C187.6 367.0 187.1 372.3 187.0 377.2 C187.0 382.0 187.1 386.9 187.6 391.6 C188.2 396.3 188.9 401.1 190.3 405.3 C191.7 409.5 195.2 412.7 196.0 416.8 C196.8 420.9 196.0 424.9 195.1 429.7 C194.3 434.5 191.7 440.5 190.8 445.6 C189.9 450.7 189.2 455.5 189.8 460.4 C190.5 465.4 193.5 470.8 194.5 475.2 C195.6 479.7 195.6 482.4 196.1 487.2 C196.5 492.0 196.3 498.9 197.2 504.0 C198.2 509.1 199.4 513.4 202.0 517.7 C204.6 522.1 209.7 526.0 212.6 530.2 C215.6 534.4 218.7 540.7 219.9 542.8","handleR":"M805.9 322.1 C806.2 324.2 807.1 330.3 807.7 335.0 C808.2 339.7 809.1 345.4 809.2 350.1 C809.2 354.8 808.1 358.9 808.0 363.3 C807.9 367.7 808.2 372.1 808.4 376.6 C808.7 381.1 809.3 385.6 809.6 390.3 C809.8 394.9 809.6 399.9 809.7 404.6 C809.9 409.2 810.5 413.8 810.4 418.2 C810.3 422.7 809.3 426.8 808.9 431.3 C808.5 435.9 808.6 440.9 808.1 445.5 C807.6 450.1 806.7 454.2 805.9 458.9 C805.1 463.6 804.1 468.9 803.4 473.7 C802.7 478.4 802.4 482.4 801.7 487.3 C800.9 492.2 800.0 498.0 798.9 502.9 C797.8 507.8 796.8 512.2 795.1 516.7 C793.3 521.1 790.7 525.3 788.3 529.5 C786.0 533.8 782.1 540.0 780.9 542.1","prongL":"M426.3 459.7 C426.5 461.8 427.3 468.0 427.7 472.4 C428.1 476.8 428.2 481.5 428.7 486.1 C429.2 490.6 430.2 495.2 430.6 499.7 C431.0 504.3 430.7 508.8 431.1 513.4 C431.5 517.9 432.4 522.4 433.1 526.9 C433.8 531.4 434.5 535.7 435.3 540.2 C436.2 544.8 437.2 549.5 438.2 554.1 C439.2 558.7 440.5 563.2 441.1 567.8 C441.7 572.4 441.3 577.1 441.7 581.6 C442.1 586.2 442.6 590.7 443.7 595.2 C444.8 599.7 446.8 604.3 448.6 608.7 C450.4 613.1 453.0 617.1 454.7 621.5 C456.5 625.8 457.5 630.4 459.0 634.8 C460.6 639.2 461.9 643.8 464.3 647.9 C466.6 652.0 469.9 655.8 473.3 659.5 C476.7 663.2 482.6 668.1 484.5 669.9","prongR":"M582.8 458.9 C582.4 461.3 581.1 468.5 580.2 473.2 C579.3 477.9 578.4 482.7 577.5 487.2 C576.7 491.6 575.9 495.6 575.3 500.0 C574.6 504.4 574.1 509.0 573.8 513.5 C573.4 518.0 573.5 522.5 572.9 527.0 C572.4 531.5 571.3 536.1 570.5 540.6 C569.6 545.1 568.6 549.7 567.7 554.2 C566.8 558.7 566.1 563.0 565.1 567.6 C564.2 572.1 563.0 576.8 561.9 581.3 C560.8 585.7 559.8 590.1 558.6 594.5 C557.4 598.9 556.1 603.3 554.8 607.8 C553.4 612.4 551.8 617.2 550.3 621.6 C548.8 626.1 547.4 630.1 545.7 634.4 C543.9 638.7 542.2 643.4 539.7 647.5 C537.1 651.6 533.8 655.3 530.6 659.0 C527.3 662.8 521.8 668.1 520.1 669.9"};

// Rounded edges: a dark band just inside the outline, so the shell reads as curved, not flat.
function edgeFalloff(D, d, clip, w = 26, op = 0.22) {
  const blur = D.make(`edgeblur${w}`, (id) => `<filter id="${id}" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(w / 3).toFixed(1)}"/></filter>`);
  return `<path d="${d}" fill="none" stroke="#000" stroke-opacity="${op}" stroke-width="${w}" clip-path="url(#${clip})" filter="${blur}" pointer-events="none"/>`;
}

function drawN64(D, c) {
  const lab = c.labels, T = at(0.7561, 166.2, 35.5), s = 0.7561, u = D.uid;
  const grey = "#b9b9be";
  const [dx, dy] = T(182, 285), [stx, sty] = T(447, 307), [bx, by] = T(605, 303), [ax, ay] = T(665, 365), [sx, sy] = T(447, 472);
  // L and R ride the top corners, mostly hidden behind the shell; Z is underneath, behind the stick.
  // L and R ride along the top edge of each outer wing, from the outer corner in to the side of
  // the raised centre, as in the front photos; drawn behind the body, so only a band shows.
  const Lp = "M214 210 L186 192 Q192 146 228 120 Q262 96 306 89 L364 83 Q381 82 381 96 L376 132 L300 140 L236 172 Z";
  const sh = D.body("#9a9ba1", "#5a5b60");
  const [llx, lly] = [292, 113];
  const shoulders = shoulder("LEFT_SHOULDER", Lp, sh, "rgba(0,0,0,0.3)", llx, lly, -14, lab.LEFT_SHOULDER, "#e2e3e8", 14) +
    shoulder("RIGHT_SHOULDER", mirror(Lp), sh, "rgba(0,0,0,0.3)", 1000 - llx, lly, 14, lab.RIGHT_SHOULDER, "#e2e3e8", 14);
  const [zx, zy] = T(447, 655);
  const Z = `<g class="btn trigger back-btn" data-btn="LEFT_TRIGGER">
      <rect class="shape" x="${zx - 26}" y="${zy - 34}" width="52" height="68" rx="12" fill="#55565b" fill-opacity="0.5" stroke="#3b3c40" stroke-width="1.6" stroke-dasharray="5 4"/>
      ${label(zx, zy + 8, lab.LEFT_TRIGGER, 22, "#f1f1f3")}
    </g>`;
  D.raw(`<clipPath id="${u}n64clip"><path d="${N64_BODY}"/></clipPath>`);
  // The raised middle section between the two front ridges catches the light.
  const centre = `${N64_SEAMS.centreL} L${T(585, 228).join(" ")} ${N64_SEAMS.centreR.replace(/^M/, "L")} Z`;
  const glow = D.make("n64glow", (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  const form = `${edgeFalloff(D, N64_BODY, `${u}n64clip`, 30, 0.26)}
    ${lightMap(D, N64_LIGHT, `${u}n64clip`, { light: 0.08, shadow: 0.16, blur: 6 })}
    <path d="M${T(268, 40).join(" ")} L${T(608, 40).join(" ")} L${T(585, 228).join(" ")} L${T(305, 245).join(" ")} Z" fill="${glow}" clip-path="url(#${u}n64clip)" pointer-events="none"/>
    ${seam(N64_SEAMS.centreL, { lo: 0.3 })}${seam(N64_SEAMS.centreR, { lo: 0.3 })}
    ${seam(N64_SEAMS.ledgeL, { lo: 0.32 })}${seam(N64_SEAMS.ledgeR, { lo: 0.32 })}
    ${seam(N64_SEAMS.handleL, { lo: 0.12, hi: 0.3 })}${seam(N64_SEAMS.handleR, { lo: 0.12, hi: 0.3 })}
    ${seam(N64_SEAMS.prongL, { lo: 0.12, hi: 0.3 })}${seam(N64_SEAMS.prongR, { lo: 0.12, hi: 0.3 })}`;
  // The round dip round the d-pad, the dip round the C buttons and the slot joining B and A.
  const [cx0, cy0] = T(727, 256);
  const dips = `<circle cx="${dx}" cy="${dy}" r="${(92 * s).toFixed(1)}" fill="${D.dish(grey)}" opacity="0.55" stroke="rgba(255,255,255,0.4)" stroke-width="2" pointer-events="none"/>
    <circle cx="${cx0}" cy="${cy0}" r="${(70 * s).toFixed(1)}" fill="${shade(grey, -0.07)}" stroke="rgba(0,0,0,0.14)" stroke-width="1.5" pointer-events="none"/>
    <path d="M${bx} ${by} L${ax} ${ay}" stroke="${shade(grey, -0.12)}" stroke-width="${(80 * s).toFixed(1)}" stroke-linecap="round" pointer-events="none"/>
    <circle cx="${stx}" cy="${sty}" r="${(42 * s).toFixed(1)}" fill="${shade(grey, -0.1)}" pointer-events="none"/>`;
  const cr = +(25 * s).toFixed(1);
  const cbtn = (dir, x, y, rot) => { const [px, py] = T(x, y); return roundButton(D, `RSTICK_${dir}`, px, py, cr, "#f6c51f",
    `<path class="glyph-fill" d="M-4.5 3 L0 -4 L4.5 3 Z" transform="translate(${px} ${py}) rotate(${rot})" fill="#b98a0b"/>`, "face-btn c-btn"); };
  const cbs = cbtn("UP", 727, 207, 0) + cbtn("LEFT", 677, 256, 270) + cbtn("RIGHT", 777, 256, 90) + cbtn("DOWN", 727, 305, 180);
  const B = roundButton(D, "X", bx, by, +(33 * s).toFixed(1), "#1f9c52", label(bx, by + 7, lab.X, 18, "#0c4d27", "", 600), "face-btn");
  const A = roundButton(D, "A", ax, ay, +(33 * s).toFixed(1), "#2150c4", label(ax, ay + 7, lab.A, 18, "#0c2463", "", 600), "face-btn");
  const start = roundButton(D, "START", stx, sty, +(32 * s).toFixed(1), "#e2432f", "", "small-btn");
  const st = gateStick(D, "LSTICK", "LEFT_THUMB", sx, sy, { gate: +(90 * s).toFixed(1), cap: +(40 * s).toFixed(1),
    color: "#ececef", shell: grey, gateFill: D.body("#4f5055", "#76777c"), arrow: "rgba(0,0,0,0.4)", arrowGap: 8, rings: 3, dot: true, stem: +(30 * s).toFixed(1) });
  return `${shoulders}
    ${ground(D, 500, 682, 300, 22)}
    ${shell(D, N64_BODY, shade(grey, 0.12), shade(grey, -0.18), `stroke="rgba(0,0,0,0.25)" stroke-width="1.2"`)}
    ${form}${dips}
    ${crossDpad(D, dx, dy, 55, 20, "#5d5e64", "#3c3d42", { round: 3 })}
    ${Z}${st}${start}${B}${A}${cbs}`;
}

// -- Game Boy Advance (indigo). The face outline is traced from a straight-on front photo and
// made symmetric. The low, angled, clear-shell and back photos show the grey bumpers that wrap
// all four corners (L and R are the top two), a narrow indigo side wall, and a lower lip.
const GBA_FACE = "M500.0 143.0 C473.3 143.0 448.3 142.9 420.0 143.0 C391.7 143.1 350.2 143.0 330.0 143.5 C309.8 144.0 307.7 144.6 299.0 146.0 C290.3 147.4 284.8 149.6 278.0 152.0 C271.2 154.4 264.7 157.5 258.0 160.5 C251.3 163.5 244.7 167.1 238.0 170.0 C231.3 172.9 224.7 175.4 218.0 178.0 C211.3 180.6 204.8 183.2 198.0 185.5 C191.2 187.8 184.2 189.8 177.0 191.5 C169.8 193.2 162.2 194.3 155.0 196.0 C147.8 197.7 140.5 198.8 134.0 201.5 C127.5 204.2 120.5 206.8 116.0 212.0 C111.5 217.2 108.9 225.3 107.0 233.0 C105.1 240.7 104.9 247.7 104.5 258.0 C104.1 268.3 104.8 281.3 104.5 295.0 C104.2 308.7 103.5 325.0 103.0 340.0 C102.5 355.0 102.0 370.0 101.5 385.0 C101.0 400.0 100.2 415.8 100.0 430.0 C99.8 444.2 99.2 459.0 100.0 470.0 C100.8 481.0 102.2 488.7 105.0 496.0 C107.8 503.3 112.3 508.7 117.0 514.0 C121.7 519.3 127.5 523.8 133.0 528.0 C138.5 532.2 143.7 535.8 150.0 539.0 C156.3 542.2 164.0 545.0 171.0 547.5 C178.0 550.0 185.2 551.9 192.0 554.0 C198.8 556.1 205.2 558.2 212.0 560.0 C218.8 561.8 226.0 563.2 233.0 565.0 C240.0 566.8 247.0 569.2 254.0 571.0 C261.0 572.8 268.0 574.3 275.0 576.0 C282.0 577.7 285.2 578.7 296.0 581.0 C306.8 583.3 322.7 587.6 340.0 590.0 C357.3 592.4 380.0 594.2 400.0 595.5 C420.0 596.8 443.3 597.1 460.0 597.5 C476.7 597.9 486.7 598.0 500.0 598.0 C513.3 598.0 523.3 597.9 540.0 597.5 C556.7 597.1 580.0 596.8 600.0 595.5 C620.0 594.2 642.7 592.4 660.0 590.0 C677.3 587.6 693.2 583.3 704.0 581.0 C714.8 578.7 718.0 577.7 725.0 576.0 C732.0 574.3 739.0 572.8 746.0 571.0 C753.0 569.2 760.0 566.8 767.0 565.0 C774.0 563.2 781.2 561.8 788.0 560.0 C794.8 558.2 801.2 556.1 808.0 554.0 C814.8 551.9 822.0 550.0 829.0 547.5 C836.0 545.0 843.7 542.2 850.0 539.0 C856.3 535.8 861.5 532.2 867.0 528.0 C872.5 523.8 878.3 519.3 883.0 514.0 C887.7 508.7 892.2 503.3 895.0 496.0 C897.8 488.7 899.2 481.0 900.0 470.0 C900.8 459.0 900.2 444.2 900.0 430.0 C899.8 415.8 899.0 400.0 898.5 385.0 C898.0 370.0 897.5 355.0 897.0 340.0 C896.5 325.0 895.8 308.7 895.5 295.0 C895.2 281.3 895.9 268.3 895.5 258.0 C895.1 247.7 894.9 240.7 893.0 233.0 C891.1 225.3 888.5 217.2 884.0 212.0 C879.5 206.8 872.5 204.2 866.0 201.5 C859.5 198.8 852.2 197.7 845.0 196.0 C837.8 194.3 830.2 193.2 823.0 191.5 C815.8 189.8 808.8 187.8 802.0 185.5 C795.2 183.2 788.7 180.6 782.0 178.0 C775.3 175.4 768.7 172.9 762.0 170.0 C755.3 167.1 748.7 163.5 742.0 160.5 C735.3 157.5 728.8 154.4 722.0 152.0 C715.2 149.6 709.7 147.4 701.0 146.0 C692.3 144.6 690.2 144.0 670.0 143.5 C649.8 143.0 608.3 143.1 580.0 143.0 C551.7 142.9 526.7 143.0 500.0 143.0 Z";
const GBA_SHELL = "M500.0 139.0 C466.7 139.0 428.3 138.9 400.0 139.0 C371.7 139.1 347.0 139.5 330.0 139.5 C313.0 139.5 308.7 138.8 298.0 139.0 C287.3 139.2 277.3 139.8 266.0 141.0 C254.7 142.2 242.0 144.6 230.0 146.5 C218.0 148.4 205.3 150.6 194.0 152.5 C182.7 154.4 171.7 155.8 162.0 158.0 C152.3 160.2 143.7 162.2 136.0 166.0 C128.3 169.8 121.5 174.7 116.0 181.0 C110.5 187.3 106.1 194.8 103.0 204.0 C99.9 213.2 98.2 224.2 97.5 236.0 C96.8 247.8 98.7 259.3 99.0 275.0 C99.3 290.7 99.6 311.7 99.5 330.0 C99.4 348.3 98.8 368.3 98.5 385.0 C98.2 401.7 97.6 416.2 97.5 430.0 C97.4 443.8 97.2 457.2 98.0 468.0 C98.8 478.8 99.7 486.8 102.0 495.0 C104.3 503.2 107.7 510.3 112.0 517.0 C116.3 523.7 122.0 529.7 128.0 535.0 C134.0 540.3 139.8 544.5 148.0 549.0 C156.2 553.5 166.3 558.1 177.0 562.0 C187.7 565.9 199.5 569.2 212.0 572.5 C224.5 575.8 238.0 578.3 252.0 581.5 C266.0 584.7 280.5 588.3 296.0 591.5 C311.5 594.7 327.7 598.0 345.0 600.5 C362.3 603.0 380.8 605.0 400.0 606.5 C419.2 608.0 443.3 608.9 460.0 609.5 C476.7 610.1 486.7 610.0 500.0 610.0 C513.3 610.0 523.3 610.1 540.0 609.5 C556.7 608.9 580.8 608.0 600.0 606.5 C619.2 605.0 637.7 603.0 655.0 600.5 C672.3 598.0 688.5 594.7 704.0 591.5 C719.5 588.3 734.0 584.7 748.0 581.5 C762.0 578.3 775.5 575.8 788.0 572.5 C800.5 569.2 812.3 565.9 823.0 562.0 C833.7 558.1 843.8 553.5 852.0 549.0 C860.2 544.5 866.0 540.3 872.0 535.0 C878.0 529.7 883.7 523.7 888.0 517.0 C892.3 510.3 895.7 503.2 898.0 495.0 C900.3 486.8 901.2 478.8 902.0 468.0 C902.8 457.2 902.6 443.8 902.5 430.0 C902.4 416.2 901.8 401.7 901.5 385.0 C901.2 368.3 900.6 348.3 900.5 330.0 C900.4 311.7 900.7 290.7 901.0 275.0 C901.3 259.3 903.2 247.8 902.5 236.0 C901.8 224.2 900.1 213.2 897.0 204.0 C893.9 194.8 889.5 187.3 884.0 181.0 C878.5 174.7 871.7 169.8 864.0 166.0 C856.3 162.2 847.7 160.2 838.0 158.0 C828.3 155.8 817.3 154.4 806.0 152.5 C794.7 150.6 782.0 148.4 770.0 146.5 C758.0 144.6 745.3 142.2 734.0 141.0 C722.7 139.8 712.7 139.2 702.0 139.0 C691.3 138.8 687.0 139.5 670.0 139.5 C653.0 139.5 628.3 139.1 600.0 139.0 C571.7 138.9 533.3 139.0 500.0 139.0 Z";
const GBA_L = "M303.8 139.0 L298.0 139.0 L291.6 139.2 L285.4 139.4 L279.1 139.8 L272.6 140.4 L266.0 141.0 L259.1 141.9 L251.9 142.9 L244.6 144.1 L237.3 145.3 L230.0 146.5 L222.7 147.7 L215.4 148.9 L208.1 150.1 L200.9 151.3 L194.0 152.5 L187.3 153.6 L180.6 154.6 L174.2 155.7 L168.0 156.8 L162.0 158.0 L156.3 159.3 L150.9 160.7 L145.7 162.2 L140.7 163.9 L136.0 166.0 L131.5 168.4 L127.2 171.1 L123.2 174.1 L119.5 177.4 L116.0 181.0 L112.8 184.9 L109.9 189.2 L107.3 193.7 L105.0 198.7 L103.0 204.0 L101.3 209.7 L99.9 215.8 L98.8 222.3 L98.0 229.0 L97.5 236.0 L97.4 243.1 L97.6 250.3 L98.1 257.9 L98.4 261.9 Q101.6 265.1 104.4 261.2 L104.5 258.0 L104.7 252.2 L105.0 247.0 L105.4 242.2 L106.0 237.6 L107.0 233.0 L108.2 228.4 L109.7 223.8 L111.4 219.4 L113.5 215.4 L116.0 212.0 L119.0 209.2 L122.4 206.8 L126.2 204.9 L130.1 203.1 L134.0 201.5 L138.0 200.1 L142.1 198.9 L146.4 197.9 L150.7 197.0 L155.0 196.0 L159.4 195.0 L163.8 194.2 L168.2 193.3 L172.6 192.5 L177.0 191.5 L181.3 190.4 L185.5 189.3 L189.7 188.1 L193.9 186.8 L198.0 185.5 L202.0 184.1 L206.0 182.6 L210.0 181.1 L214.0 179.6 L218.0 178.0 L222.0 176.4 L226.0 174.9 L230.0 173.3 L234.0 171.7 L238.0 170.0 L242.0 168.2 L246.0 166.3 L250.0 164.3 L254.0 162.4 L258.0 160.5 L262.0 158.7 L266.0 156.9 L270.0 155.2 L274.0 153.5 L278.0 152.0 L282.0 150.6 L285.8 149.3 L289.8 148.0 L294.1 146.9 L299.0 146.0 L303.6 145.3 Q307.5 142.0 303.8 139.0 Z";
const GBA_CAP = "M97.4 442.3 L97.4 450.1 L97.5 457.6 L97.8 464.7 L98.2 471.2 L98.8 477.0 L99.4 482.5 L100.3 487.6 L101.4 492.5 L102.7 497.4 L104.4 502.1 L106.2 506.6 L108.4 510.8 L110.7 515.0 L113.3 519.0 L116.2 522.8 L119.4 526.5 L122.7 530.0 L126.2 533.4 L129.8 536.6 L133.4 539.5 L137.2 542.3 L141.2 545.0 L145.6 547.7 L150.5 550.4 L155.9 553.1 L161.6 555.7 L167.6 558.3 L173.8 560.8 L180.2 563.2 L186.9 565.4 L193.8 567.5 L200.9 569.5 L208.3 571.5 L215.8 573.5 L223.5 575.3 L231.4 577.0 L239.5 578.8 Q246.5 574.3 239.3 566.7 L235.1 565.6 L230.9 564.5 L226.7 563.5 L222.4 562.5 L218.2 561.5 L214.1 560.5 L210.0 559.5 L206.0 558.3 L202.0 557.1 L198.0 555.9 L194.0 554.6 L189.9 553.4 L185.8 552.1 L181.6 550.9 L177.3 549.6 L173.1 548.2 L168.9 546.7 L164.6 545.2 L160.2 543.5 L156.0 541.8 L151.9 539.9 L148.1 538.0 L144.6 536.0 L141.2 533.9 L137.9 531.6 L134.6 529.2 L131.3 526.7 L128.0 524.1 L124.7 521.4 L121.5 518.6 L118.4 515.6 L115.6 512.4 L112.9 509.2 L110.3 505.8 L107.9 502.1 L105.9 498.1 L104.2 493.8 L102.8 489.2 L101.8 484.4 L100.9 479.1 L100.3 473.2 L99.8 466.6 L99.6 459.2 L99.6 451.2 L99.8 442.8 Q98.6 441.1 97.4 442.3 Z";
const GBA_BEZEL = "M308.9 194.3 C312.6 193.8 323.9 192.0 331.1 191.1 C338.4 190.3 345.2 189.9 352.5 189.2 C359.8 188.6 367.4 187.8 374.9 187.2 C382.3 186.5 389.7 186.0 397.1 185.6 C404.5 185.1 411.7 184.8 419.1 184.4 C426.5 184.0 434.0 183.5 441.4 183.2 C448.8 182.8 456.2 182.5 463.6 182.4 C471.0 182.3 478.5 182.4 485.8 182.4 C493.2 182.4 500.4 182.4 507.8 182.4 C515.2 182.4 522.8 182.3 530.2 182.4 C537.5 182.4 544.8 182.5 552.1 182.8 C559.5 183.0 567.0 183.6 574.3 184.0 C581.6 184.4 588.8 184.7 596.2 185.2 C603.5 185.6 610.9 186.2 618.4 186.9 C625.8 187.5 633.6 188.4 640.9 189.1 C648.3 189.8 655.2 190.3 662.4 191.0 C669.7 191.7 677.4 191.4 684.3 193.5 C691.2 195.7 699.4 198.8 704.1 203.8 C708.8 208.8 710.7 216.4 712.5 223.4 C714.2 230.3 713.8 238.1 714.5 245.5 C715.1 252.8 715.6 260.3 716.2 267.7 C716.8 275.0 717.5 282.2 718.0 289.6 C718.6 297.0 719.1 304.6 719.5 312.0 C720.0 319.4 720.3 326.6 720.7 333.9 C721.1 341.3 721.5 348.7 721.9 356.1 C722.3 363.5 722.7 371.0 723.0 378.3 C723.2 385.7 723.3 392.8 723.5 400.2 C723.7 407.5 724.1 415.0 724.3 422.4 C724.4 429.7 724.3 436.8 724.3 444.2 C724.2 451.6 724.5 459.2 724.0 466.7 C723.5 474.3 722.8 482.3 721.1 489.6 C719.4 496.9 716.6 504.0 713.7 510.5 C710.9 517.0 708.3 523.8 704.0 528.5 C699.8 533.2 695.0 536.3 688.4 538.7 C681.8 541.1 672.1 541.2 664.3 542.6 C656.5 544.0 649.0 545.9 641.5 547.3 C634.0 548.8 626.9 550.1 619.4 551.3 C611.9 552.5 604.1 553.6 596.7 554.4 C589.3 555.3 582.4 555.7 575.1 556.4 C567.8 557.0 560.2 557.6 552.8 558.1 C545.3 558.7 537.9 559.3 530.4 559.5 C522.9 559.8 515.6 559.6 508.1 559.6 C500.6 559.7 492.9 559.8 485.5 559.6 C478.0 559.5 470.7 559.2 463.3 558.8 C456.0 558.4 448.7 557.9 441.2 557.2 C433.7 556.6 426.0 555.7 418.5 554.9 C411.0 554.1 403.5 553.4 396.2 552.4 C388.9 551.4 381.6 550.2 374.5 548.9 C367.4 547.7 361.1 546.5 353.7 544.9 C346.2 543.4 337.3 541.6 329.8 539.7 C322.3 537.8 314.6 536.3 308.7 533.4 C302.8 530.5 298.2 527.6 294.5 522.5 C290.7 517.5 288.5 510.0 286.2 503.2 C283.9 496.4 281.8 489.1 280.5 481.6 C279.3 474.1 278.5 465.8 278.6 458.2 C278.7 450.6 280.8 443.5 281.2 436.2 C281.5 428.9 280.7 421.5 280.8 414.3 C280.9 407.1 281.2 399.9 281.6 392.8 C282.0 385.8 282.7 379.2 283.2 371.9 C283.6 364.7 283.7 356.8 284.0 349.2 C284.4 341.6 285.2 333.8 285.4 326.3 C285.5 318.9 284.9 311.8 284.9 304.4 C284.9 297.1 285.1 289.7 285.4 282.3 C285.8 275.0 286.6 267.5 286.8 260.1 C287.1 252.8 286.2 245.6 287.0 238.3 C287.9 231.0 289.2 223.0 291.9 216.4 C294.6 209.8 301.4 201.7 303.3 198.8 Z";
const GBA_GLASS = "M317.3 220.5 C320.8 220.5 331.1 220.5 338.3 220.5 C345.5 220.5 352.9 220.5 360.2 220.5 C367.6 220.5 375.2 220.5 382.6 220.5 C390.0 220.5 397.2 220.5 404.5 220.5 C411.9 220.5 419.3 220.5 426.7 220.5 C434.2 220.5 441.6 220.5 449.0 220.5 C456.3 220.5 463.5 220.5 470.9 220.5 C478.3 220.5 485.9 220.5 493.3 220.5 C500.7 220.5 507.9 220.5 515.2 220.5 C522.6 220.5 530.0 220.5 537.4 220.5 C544.8 220.5 552.3 220.5 559.6 220.5 C567.0 220.5 574.2 220.5 581.6 220.5 C589.0 220.5 596.6 220.5 603.9 220.5 C611.3 220.5 618.5 220.5 625.9 220.5 C633.3 220.5 640.7 220.4 648.1 220.5 C655.5 220.5 664.1 219.3 670.2 220.7 C676.3 222.1 682.2 224.0 684.9 228.8 C687.6 233.6 686.0 242.3 686.2 249.4 C686.4 256.6 686.2 264.3 686.2 271.6 C686.2 278.9 686.2 285.8 686.2 293.1 C686.2 300.3 686.3 307.9 686.2 315.3 C686.1 322.6 686.0 329.9 685.8 337.1 C685.6 344.3 685.2 351.3 685.0 358.5 C684.9 365.8 685.0 373.4 685.0 380.7 C685.0 388.0 685.0 395.3 685.0 402.5 C685.0 409.8 685.0 416.8 685.0 424.1 C685.0 431.4 685.5 439.7 685.0 446.4 C684.5 453.1 685.4 460.7 682.1 464.3 C678.7 467.9 671.2 467.4 664.8 468.0 C658.3 468.6 650.5 468.0 643.3 468.0 C636.2 468.0 629.1 468.0 621.9 468.0 C614.8 468.0 607.6 468.0 600.5 468.0 C593.4 468.0 586.2 468.0 579.1 468.0 C571.9 468.0 564.8 468.0 557.7 468.0 C550.5 468.0 543.4 468.0 536.2 468.0 C529.1 468.0 522.0 468.0 514.8 468.0 C507.7 468.0 500.6 468.0 493.3 468.0 C485.9 468.0 478.3 468.0 470.9 468.0 C463.5 468.0 456.3 468.0 449.0 468.0 C441.6 468.0 434.2 468.0 426.7 468.0 C419.3 468.0 411.9 468.0 404.5 468.0 C397.2 468.0 390.0 468.1 382.6 468.0 C375.2 467.9 367.6 467.6 360.2 467.5 C352.9 467.5 345.2 468.2 338.6 467.7 C331.9 467.1 324.0 467.9 320.3 464.3 C316.6 460.7 317.2 452.9 316.5 446.1 C315.8 439.4 316.1 431.3 316.1 424.0 C316.0 416.7 316.1 409.8 316.1 402.5 C316.1 395.3 316.1 388.0 316.1 380.7 C316.1 373.4 316.1 365.8 316.1 358.5 C316.1 351.3 316.1 344.3 316.1 337.1 C316.1 329.9 316.1 322.6 316.1 315.3 C316.1 307.9 316.1 300.3 316.1 293.1 C316.1 285.8 316.1 278.9 316.1 271.6 C316.1 264.3 316.0 256.8 316.1 249.4 C316.2 242.1 316.5 231.2 316.6 227.6 Z";
function drawGBA(D, c) {
  const lab = c.labels, u = D.uid, T = at(1.1901, -48.1, -0.9), s = 1.1901;
  const body = "#5a62ae", dark = "#424a8e", side = "#3d447f", btnC = "#dfe3ea";
  const P = (x, y) => T(x, y).join(" ");
  D.raw(`<clipPath id="${u}gbaclip"><path d="${GBA_FACE}"/></clipPath>`);
  // Outer shell: a narrow indigo side wall and lower lip around the face, with grey corner
  // bumpers. L and R are the top two, sitting flush with the outline.
  const pale = D.body("#e9eaee", "#bfc2cb");
  const back = `<path d="${GBA_SHELL}" fill="${D.body(shade(side, 0.12), shade(side, -0.18))}" stroke="rgba(0,0,0,0.45)" stroke-width="1.2" filter="url(#${u}drop)" pointer-events="none"/>
    <path d="${GBA_CAP}" fill="${pale}" stroke="rgba(0,0,0,0.2)" stroke-width="1" pointer-events="none"/>
    <path d="${mirror(GBA_CAP)}" fill="${pale}" stroke="rgba(0,0,0,0.2)" stroke-width="1" pointer-events="none"/>`;
  const lr = shoulder("LEFT_SHOULDER", GBA_L, pale, "rgba(0,0,0,0.22)", 194, 172, -16, lab.LEFT_SHOULDER, "#6a6e7c", 14) +
    shoulder("RIGHT_SHOULDER", mirror(GBA_L), pale, "rgba(0,0,0,0.22)", 806, 172, 16, lab.RIGHT_SHOULDER, "#6a6e7c", 14);
  // Dark screen surround: square top corners, the bottom swelling into a shallow curve.
  const bezelD = GBA_BEZEL;
  const [sx0, sy0] = T(305, 186), [sx1, sy1] = T(617, 395);
  const bezel = `<path d="${bezelD}" fill="${D.body("#3a3b44", "#1c1d23")}" stroke="rgba(0,0,0,0.5)" stroke-width="1.5" pointer-events="none"/>
    <path d="${bezelD}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" transform="translate(0 2)" pointer-events="none"/>
    <path d="${GBA_GLASS}" fill="${D.body("#2c3230", "#1a1e1d")}" stroke="#0d0e10" stroke-width="2" pointer-events="none"/>
    <path d="M${sx0} ${sy0} L${sx0 + (sx1 - sx0) * 0.55} ${sy0} L${sx0} ${sy0 + (sy1 - sy0) * 0.7} Z" fill="#fff" opacity="0.05" pointer-events="none"/>`;
  // Five slanted speaker slots, the power light, and the recessed pills by Start and Select.
  let grille = "";
  for (let i = 0; i < 5; i++) {
    const a = P(668, 370 + i * 15.5), b = P(742, 354 + i * 15.5);
    grille += `<path d="M${a} L${b}" stroke="${shade(body, -0.55)}" stroke-width="${(6 * s).toFixed(1)}" stroke-linecap="round" pointer-events="none"/>
      <path d="M${a} L${b}" stroke="#fff" stroke-opacity="0.18" stroke-width="1.4" stroke-linecap="round" transform="translate(0 ${(4 * s).toFixed(1)})" pointer-events="none"/>`;
  }
  const [lx, ly] = T(690, 182);
  const led = `<circle cx="${lx}" cy="${ly}" r="${(6 * s).toFixed(1)}" fill="#151519" stroke="rgba(255,255,255,0.18)" pointer-events="none"/>
    ${label(lx + 30, ly + 4, "POWER", 10, shade(body, 0.35), `letter-spacing="0.5"`, 600)}`;
  const B = roundButton(D, "B", ...T(690, 292), +(21.5 * s).toFixed(1), btnC, label(T(690, 292)[0], T(690, 292)[1] + 7, lab.B, 18, "#9a9daa", "", 600), "face-btn");
  const A = roundButton(D, "A", ...T(755, 268), +(21.5 * s).toFixed(1), btnC, label(T(755, 268)[0], T(755, 268)[1] + 7, lab.A, 18, "#9a9daa", "", 600), "face-btn");
  const pill = (b, y, text) => {
    const [x, yy] = T(250, y), [px] = T(183, y), w = x - px + 16, h = 22 * s;
    return `<rect x="${px}" y="${yy - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${shade(body, -0.22)}" stroke="rgba(255,255,255,0.1)" pointer-events="none"/>
      ${label(px + (w - 30) / 2, yy + 4.5, text, 11, shade(body, 0.4), `letter-spacing="1"`, 600)}
      ${roundButton(D, b, x, yy, +(9.5 * s).toFixed(1), btnC, `<circle class="hit" cx="${x}" cy="${yy}" r="20" fill="#000" fill-opacity="0"/>`, "small-btn")}`;
  };
  const [dx, dy] = T(202, 278);
  // Rounded face edge: a lit band just inside the outline, then a soft fall-off.
  const form = `${edgeFalloff(D, GBA_FACE, `${u}gbaclip`, 22, 0.18)}
    <path d="${GBA_FACE}" fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width="7" clip-path="url(#${u}gbaclip)" transform="translate(0 1.5)" pointer-events="none"/>`;
  return `${ground(D, 500, 640, 400, 22)}
    ${back}${lr}
    ${shell(D, GBA_FACE, shade(body, 0.1), dark, `stroke="rgba(0,0,0,0.45)" stroke-width="1.2" pointer-events="none"`)}
    ${form}${bezel}${grille}${led}
    ${crossDpad(D, dx, dy, +(49 * s).toFixed(1), +(17.5 * s).toFixed(1), btnC, "#a3a6b2", { well: shade(body, -0.5) })}
    ${pill("START", 376, lab.START.toUpperCase())}${pill("BACK", 415, lab.BACK.toUpperCase())}
    ${B}${A}`;
}

// -- Game Boy Advance SP (cobalt blue), lying fully open, seen from straight above, as in the
// flat open photo of a cobalt one. The angled, side, closed and underside photos give the hinge
// knuckles, the depth of the edges, L and R at the back corners of the base and the cartridge edge.
function drawGBASP(D, c) {
  const lab = c.labels, u = D.uid, T = at(0.775, 306.25, 32), s = 0.775;
  const P = (x, y) => T(x, y).join(" ");
  const body = "#2b4fd0", dark = "#1a37a0", btnC = "#4f525b";
  const rr = (x0, y0, x1, y1, r) => `M${P(x0 + r, y0)} L${P(x1 - r, y0)} Q${P(x1, y0)} ${P(x1, y0 + r)} L${P(x1, y1 - r)} Q${P(x1, y1)} ${P(x1 - r, y1)} L${P(x0 + r, y1)} Q${P(x0, y1)} ${P(x0, y1 - r)} L${P(x0, y0 + r)} Q${P(x0, y0)} ${P(x0 + r, y0)} Z`;
  const lid = rr(38, 14, 464, 392, 16), base = rr(40, 450, 462, 842, 18);
  // L and R: small grey buttons at the back corners of the base, beside the hinge.
  const Lp = `M${P(40, 470)} Q${P(40, 452)} ${P(58, 452)} L${P(92, 452)} Q${P(101, 452)} ${P(101, 461)} Q${P(101, 470)} ${P(90, 472)} Q${P(66, 477)} ${P(52, 494)} Q${P(44, 504)} ${P(40, 508)} Z`;
  const sh = D.body("#7c7f88", "#454850");
  const [llx, lly] = T(60, 472);
  const shoulders = shoulder("LEFT_SHOULDER", Lp, sh, "rgba(0,0,0,0.35)", llx, lly, 0, lab.LEFT_SHOULDER, "#eceef2", 13) +
    shoulder("RIGHT_SHOULDER", mirror(Lp), sh, "rgba(0,0,0,0.35)", 1000 - llx, lly, 0, lab.RIGHT_SHOULDER, "#eceef2", 13);
  // Lid: rubber feet, the black screen surround and the screen.
  const pad = (x, y, r) => { const [px, py] = T(x, y); return `<circle cx="${px}" cy="${py}" r="${(r * s).toFixed(1)}" fill="${D.dome(shade(body, -0.3), 0.25, -0.3)}" stroke="rgba(0,0,0,0.35)" pointer-events="none"/>`; };
  const screen = `<path d="${rr(64, 50, 440, 342, 10)}" fill="${D.body("#24262c", "#111215")}" stroke="rgba(255,255,255,0.08)" pointer-events="none"/>
    <path d="${rr(95, 82, 412, 300, 3)}" fill="${D.body("#454d57", "#272c33")}" pointer-events="none"/>
    <path d="M${P(95, 82)} L${P(260, 82)} L${P(95, 250)} Z" fill="#fff" opacity="0.06" pointer-events="none"/>
    ${pad(72, 40, 12)}${pad(251, 32, 9)}${pad(430, 40, 12)}${pad(70, 366, 12)}${pad(432, 366, 12)}`;
  // Hinge: one rounded bar across the full width, split into sections by small seams.
  const [h0, ht] = T(40, 394), [h1, hb] = T(462, 448);
  const seamsX = [74, 250, 402, 428].map((x) => T(x, 0)[0]);
  const hinge = `<rect x="${h0}" y="${ht}" width="${h1 - h0}" height="${hb - ht}" rx="${((hb - ht) / 2).toFixed(1)}" fill="${D.body(shade(body, 0.35), shade(body, -0.4))}" stroke="rgba(0,0,0,0.4)" stroke-width="1" pointer-events="none"/>
    <rect x="${h0 + 6}" y="${ht + 4}" width="${h1 - h0 - 12}" height="${((hb - ht) * 0.28).toFixed(1)}" rx="4" fill="#fff" opacity="0.18" pointer-events="none"/>
    ${seamsX.map((x) => `<path d="M${x} ${ht + 2} L${x} ${hb - 2}" stroke="#000" stroke-opacity="0.45" stroke-width="1.5" pointer-events="none"/><path d="M${x + 1.5} ${ht + 2} L${x + 1.5} ${hb - 2}" stroke="#fff" stroke-opacity="0.2" stroke-width="1" pointer-events="none"/>`).join("")}`;
  // Base: the dip round the d-pad, the slot joining B and A, speaker holes, the light, Select and Start.
  const [dx, dy] = T(133, 583), [bx, by] = T(325, 596), [ax, ay] = T(390, 572);
  const dips = `<circle cx="${dx}" cy="${dy}" r="${(64 * s).toFixed(1)}" fill="${D.dish(body)}" opacity="0.7" stroke="rgba(255,255,255,0.3)" stroke-width="2" pointer-events="none"/>
    <path d="M${bx} ${by} L${ax} ${ay}" stroke="${shade(body, -0.25)}" stroke-width="${(64 * s).toFixed(1)}" stroke-linecap="round" pointer-events="none"/>
    <path d="M${bx} ${by} L${ax} ${ay}" stroke="${shade(body, -0.1)}" stroke-width="${(54 * s).toFixed(1)}" stroke-linecap="round" pointer-events="none"/>`;
  let holes = "";
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const [hx, hy] = T(218 + i * 23, 648 + j * 22); holes += `<circle cx="${hx}" cy="${hy}" r="2.6" fill="#0a1640" pointer-events="none"/>`; }
  const [lx, ly] = T(250, 493);
  const light = `<circle cx="${lx}" cy="${ly}" r="${(12 * s).toFixed(1)}" fill="${D.well(body)}" pointer-events="none"/><circle cx="${lx}" cy="${ly}" r="${(8 * s).toFixed(1)}" fill="${D.dome(btnC)}" pointer-events="none"/>`;
  const B = roundButton(D, "B", bx, by, +(21 * s).toFixed(1), btnC, label(bx, by + 6, lab.B, 15, "#c7c9cf", "", 600), "face-btn");
  const A = roundButton(D, "A", ax, ay, +(21 * s).toFixed(1), btnC, label(ax, ay + 6, lab.A, 15, "#c7c9cf", "", 600), "face-btn");
  const small = (b, x, text) => { const [px, py] = T(x, 777); return `<circle cx="${px}" cy="${py}" r="${(31 * s).toFixed(1)}" fill="${shade(body, -0.22)}" stroke="rgba(255,255,255,0.18)" stroke-width="2" pointer-events="none"/>
    ${label(px, T(x, 738)[1], text, 11, shade(body, 0.55), `letter-spacing="1"`, 600)}
    ${roundButton(D, b, px, py, +(17 * s).toFixed(1), btnC, `<circle class="hit" cx="${px}" cy="${py}" r="21" fill="#000" fill-opacity="0"/>`, "small-btn")}`; };
  D.raw(`<clipPath id="${u}spbase"><path d="${base}"/></clipPath><clipPath id="${u}splid"><path d="${lid}"/></clipPath>`);
  return `${ground(D, 500, 690, 210, 14)}
    ${shell(D, lid, shade(body, 0.1), shade(body, -0.12), `stroke="rgba(0,0,0,0.45)" stroke-width="1.2"`)}
    ${edgeFalloff(D, lid, `${u}splid`, 18, 0.3)}
    ${screen}
    ${shell(D, base, shade(body, 0.08), dark, `stroke="rgba(0,0,0,0.45)" stroke-width="1.2"`)}
    ${edgeFalloff(D, base, `${u}spbase`, 20, 0.3)}
    <g clip-path="url(#${u}spbase)">${shoulders}</g>
    ${hinge}${dips}${holes}${light}
    ${crossDpad(D, dx, dy, +(47 * s).toFixed(1), +(15 * s).toFixed(1), btnC, "#2c2d32")}
    ${small("BACK", 212, lab.BACK.toUpperCase())}${small("START", 295, lab.START.toUpperCase())}
    ${B}${A}`;
}

// ---- public -------------------------------------------------------------------------


// ---- Game Boy Color ----------------------------------------------------------------------
// Played in mGBA: the app sends Xbox A/B/View/Menu/d-pad, and mGBA's mapping (written by the
// app) turns them into the Game Boy Color's own buttons, so only its real buttons show.
//
// Traced from a straight-on front photo of a teal museum unit (axis x = 308.5); the angled,
// side, top-edge, bottom-edge and back photos give the edge depth, the grip ridges on the upper
// sides and the shape of the screen surround. Positions below are in the photo's pixels.

const GBC_T = at(0.92, 216.2, -79.8);
// A left-right symmetric path from its left half, given in photo pixels.
const gbcSym = (start, segs) => symPath(GBC_T(...start), segs.map((s) => s.map((p) => GBC_T(...p))));

// Body: small rounded top corners, straight sides, larger bottom corners and a shallow curved bottom.
const GBC_BODY = gbcSym([308.5, 152], [
  [[240, 152], [150, 152], [131, 152.5]],
  [[124, 153], [120, 157], [120, 165]],
  [[120, 350], [120, 600], [120, 752]],
  [[120, 772], [128, 790], [150, 799]],
  [[190, 806], [260, 806.5], [308.5, 806.5]],
]);
// The dark screen surround: square-ish top corners, the bottom curving down to the middle.
const GBC_BEZEL = gbcSym([308.5, 180], [
  [[250, 180], [160, 180], [146, 180]],
  [[142, 180], [140, 182], [140, 186]],
  [[140, 300], [140, 400], [140, 456]],
  [[140, 466], [147, 470], [160, 472]],
  [[210, 478], [270, 481], [308.5, 481]],
]);
// The holes behind the speaker grille, measured from the photo: open holes, with blind
// dimples between them down each slanted column.
const GBC_HOLES = [[448.6, 691.1], [426.6, 695.1], [405.3, 698], [459.4, 699.8], [437.6, 703.9], [415.9, 707.2], [470.5, 708], [394.4, 709.9],
  [448.6, 712.7], [426.8, 716.5], [405.2, 719.2], [459.5, 721], [437.7, 725.5], [415.9, 729], [470.3, 729.6], [394.2, 731.2], [448.5, 734],
  [426.7, 738], [405.1, 740.9], [459.5, 742.9], [437.6, 746.9], [415.8, 750.1], [470.4, 751], [394.4, 752.8], [448.4, 755.6], [426.6, 759.1],
  [405.1, 762.2], [459.5, 764], [437.6, 768.2], [415.8, 771.1]];

function drawGBC(D, c) {
  const lab = c.labels, u = D.uid, T = GBC_T, s = 0.92, k = 1.06; // k: buttons a touch larger than life
  const body = "#0093ba", btnC = "#3a3f47";
  const P = (x, y) => T(x, y).join(" ");
  D.raw(`<clipPath id="${u}gbcclip"><path d="${GBC_BODY}"/></clipPath>`);
  // Grip ridges on the upper sides, just proud of the edge (front, angled and side photos).
  let ridges = "";
  for (let i = 0; i < 5; i++) {
    const [x0, y0] = T(116.5, 210 + i * 15);
    ridges += `<rect x="${x0}" y="${y0}" width="${(5 * s).toFixed(1)}" height="${(7 * s).toFixed(1)}" rx="1.5" fill="${shade(body, -0.25)}" pointer-events="none"/>
      <rect x="${(1000 - x0 - 5 * s).toFixed(1)}" y="${y0}" width="${(5 * s).toFixed(1)}" height="${(7 * s).toFixed(1)}" rx="1.5" fill="${shade(body, -0.25)}" pointer-events="none"/>`;
  }
  // Rounded edge: a lit band just inside the outline, then a soft fall-off. (The shell is drawn
  // here rather than with shell(): its shadow sits on a copy behind it, so the tall body's fill
  // is never run through the shadow filter, which some renderers band on a portrait shape.)
  const form = `${edgeFalloff(D, GBC_BODY, `${u}gbcclip`, 20, 0.2)}
    <path d="${GBC_BODY}" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="5" clip-path="url(#${u}gbcclip)" transform="translate(0 1.5)" pointer-events="none"/>`;
  // Screen surround, screen, and the power light with its three arcs.
  const [gx0, gy0] = T(200, 214), [gx1, gy1] = T(417, 414);
  const [lx, ly] = T(155, 273.5);
  const arcs = [0, 1, 2].map((i) => { const x = lx + 6 + i * 5.5; return `<path d="M${x} ${ly - 4.5} Q${x + 3.5} ${ly} ${x} ${ly + 4.5}" fill="none" stroke="#8d97a5" stroke-width="1.4" stroke-linecap="round" pointer-events="none"/>`; }).join("");
  const screen = `<path d="${GBC_BEZEL}" fill="${D.body("#2a303a", "#171b22")}" stroke="rgba(0,0,0,0.55)" stroke-width="1.4" pointer-events="none"/>
    <path d="${GBC_BEZEL}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.4" transform="translate(0 1.5)" pointer-events="none"/>
    <rect x="${gx0}" y="${gy0}" width="${(gx1 - gx0).toFixed(1)}" height="${(gy1 - gy0).toFixed(1)}" rx="3" fill="${D.body("#2a3337", "#151a1d")}" stroke="#0b0d10" stroke-width="2" pointer-events="none"/>
    <path d="M${gx0} ${gy0} L${(gx0 + (gx1 - gx0) * 0.55).toFixed(1)} ${gy0} L${gx0} ${(gy0 + (gy1 - gy0) * 0.7).toFixed(1)} Z" fill="#fff" opacity="0.05" pointer-events="none"/>
    <circle cx="${lx}" cy="${ly}" r="3.2" fill="#121417" stroke="rgba(255,255,255,0.15)" pointer-events="none"/>${arcs}
    ${label(T(168, 290)[0], T(168, 290)[1], "POWER", 9, "#8d97a5", `letter-spacing="0.4"`, 500)}`;
  // Speaker: open holes and the blind dimples between them.
  let grille = "";
  for (const [hx, hy] of GBC_HOLES) {
    const [px, py] = T(hx, hy), [qx, qy] = T(hx, hy + 10.7);
    grille += `<circle cx="${px}" cy="${py}" r="2.7" fill="#04303d" pointer-events="none"/><circle cx="${px}" cy="${py + 0.9}" r="2.7" fill="none" stroke="#fff" stroke-opacity="0.18" stroke-width="0.8" pointer-events="none"/>`;
    if (hy + 10.7 < 776) grille += `<circle cx="${qx}" cy="${qy}" r="2.5" fill="${shade(body, -0.22)}" pointer-events="none"/><circle cx="${qx}" cy="${qy + 0.8}" r="2.5" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="0.8" pointer-events="none"/>`;
  }
  // D-pad in its cross-shaped hole, with a dimple in the middle.
  const [dx, dy] = T(195, 583.5);
  const dpad = `${crossDpad(D, dx, dy, +(46 * s * k).toFixed(1), +(15.5 * s * k).toFixed(1), "#4b525a", "#2c3137", { well: shade(body, -0.55) })}
    <circle cx="${dx}" cy="${dy}" r="${(7 * s).toFixed(1)}" fill="${D.dish("#4b525a")}" opacity="0.8" pointer-events="none"/>`;
  // B and A, with their letters moulded in.
  const ab = (b, x, y) => { const [px, py] = T(x, y); return roundButton(D, b, px, py, +(22.5 * s * k).toFixed(1), btnC, label(px, py + 6.5, lab[b], 17, "#868d97", "", 600), "face-btn"); };
  // Select and Start: small flat pills side by side, with their names moulded below.
  const pill = (b, x, text) => {
    const [px, py] = T(x, 693.5), w = 33 * s * 1.12, h = 14 * s * 1.12;
    const [, ty] = T(x, 724);
    return `<g class="btn small-btn" data-btn="${b}">
        <rect x="${(px - w / 2 - 3).toFixed(1)}" y="${(py - h / 2 - 3).toFixed(1)}" width="${(w + 6).toFixed(1)}" height="${(h + 6).toFixed(1)}" rx="${(h / 2 + 3).toFixed(1)}" fill="${D.well(body)}"/>
        <rect class="shape" x="${(px - w / 2).toFixed(1)}" y="${(py - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="${D.dome("#4b525a", 0.3, -0.45)}" stroke="rgba(255,255,255,0.1)"/>
        <rect class="hit" x="${(px - w / 2 - 8).toFixed(1)}" y="${(py - h / 2 - 12).toFixed(1)}" width="${(w + 16).toFixed(1)}" height="${(h + 24).toFixed(1)}" fill="#000" fill-opacity="0"/>
      </g>${label(px, ty, text, 10, shade(body, -0.28), `letter-spacing="1"`, 600)}`;
  };
  return `${ground(D, 500, 668, 190, 14)}
    ${ridges}
    <path d="${GBC_BODY}" fill="#000" filter="url(#${u}drop)" pointer-events="none"/>
    <path class="body" d="${GBC_BODY}" fill="${D.body(shade(body, 0.2), shade(body, -0.1))}" stroke="rgba(0,0,0,0.4)" stroke-width="1.2"/>
    <path class="body-sheen" d="${GBC_BODY}" fill="url(#${u}sheen)" pointer-events="none"/>
    <path class="body-rim" d="${GBC_BODY}" fill="none" stroke="url(#${u}rim)" stroke-width="2.2" pointer-events="none"/>
    ${form}${screen}${grille}
    ${dpad}
    ${pill("BACK", 278.5, lab.BACK.toUpperCase())}${pill("START", 334, lab.START.toUpperCase())}
    ${ab("B", 372.5, 597.5)}${ab("A", 442.5, 575.5)}`;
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
  // The Create button (Share on the DualShock 4) carries three short rays, not a pencil: that one means Edit.
  if (label === "Create") return wrap(`<rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="#262b36" stroke="#4a5263"/><path d="M8.6 10.2l1.2 3.6M12 9.6v4.2M15.4 10.2l-1.200 3.600" stroke="#eef0f4" stroke-width="1.500" stroke-linecap="round" fill="none"/>`, " wide");
  // Menu buttons: a small pill with the console's own name or symbol.
  const sym = { "+": "+", "-": "−", Home: "⌂", PS: "PS", Menu: "≡", View: "⧉", Options: "≡", Guide: "◎" }[label] || label;
  return wrap(`<rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="#262b36" stroke="#4a5263"/><g style="color:#eef0f4">${iconText(sym, sym.length > 5 ? 4.6 : sym.length > 3 ? 5.6 : sym.length > 1 ? 7 : 10)}</g>`, " wide");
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
