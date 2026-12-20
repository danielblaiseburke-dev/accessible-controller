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
  gba: {
    name: "Game Boy Advance",
    short: "GBA",
    labels: { A: "A", B: "B", START: "Start", BACK: "Select", LEFT_SHOULDER: "L", RIGHT_SHOULDER: "R" },
    faceColors: { A: "#eceef2", B: "#eceef2" },
    // Only the buttons the real console has.
    buttons: ["A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER", "START", "BACK"],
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
};

// Two-letter badge shown next to profile names, and the order consoles are offered in.
const BADGES = { xbox: "XB", playstation: "PS", switch: "NS", switch2: "S2", gba: "GBA", gbc: "GBC" };
const CONSOLE_ORDER = ["playstation", "xbox", "switch", "switch2"];

const DIR_NAMES = { UP: "up", DOWN: "down", LEFT: "left", RIGHT: "right" };

function buttonName(consoleId, b) {
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  if (b.startsWith("DPAD_")) return `D-pad ${DIR_NAMES[b.slice(5)]}`;
  if (b.startsWith("LSTICK_")) return `Left stick ${DIR_NAMES[b.slice(7)]}`;
  if (b.startsWith("RSTICK_")) return `Right stick ${DIR_NAMES[b.slice(7)]}`;
  const label = c.labels[b] || b;
  const kind = {
    LEFT_SHOULDER: "bumper", RIGHT_SHOULDER: "bumper", LEFT_TRIGGER: "trigger", RIGHT_TRIGGER: "trigger",
    LEFT_THUMB: "stick press", RIGHT_THUMB: "stick press", START: "button", BACK: "button", GUIDE: "button",
  }[b];
  if (kind && (consoleId === "gba" || consoleId === "gbc")) return `${label} ${b.endsWith("SHOULDER") ? "shoulder button" : "button"}`;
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

const GBA_BODY = symPath([500, 150], [
  [[400, 150], [250, 146], [170, 160]],
  [[110, 172], [84, 230], [84, 330]],
  [[84, 430], [104, 520], [170, 548]],
  [[230, 570], [300, 556], [340, 540]],
  [[400, 528], [460, 528], [500, 528]],
]);

function drawGBA(D, c) {
  const lab = c.labels, shellC = "#5d4fc4";
  const sh = (b, d, lx, ly, rot) => shoulder(b, d, D.body("#7a70d6", "#4b3fae"), "rgba(255,255,255,0.18)", lx, ly, rot, lab[b], "#e9e6ff", 18);
  const L = "M120 188 C140 140 200 118 270 116 L330 118 Q344 120 340 136 L332 158 C260 156 190 162 140 196 Z";
  const ab = (b, x, y) => roundButton(D, b, x, y, 30, "#3d3f46", label(x, y + 8, lab[b], 24, "#d9dbe2"), "face-btn");
  return `${sh("LEFT_SHOULDER", L, 214, 140, -12)}${sh("RIGHT_SHOULDER", mirror(L), 786, 140, 12)}
    ${ground(D, 500, 560, 400, 28)}
    ${shell(D, GBA_BODY, "#7367d8", "#4636a8")}
    ${gbScreen(D, 318, 196, 364, 268, "#24232e", 34)}
    ${xboxDpad(D, 196, 318)}
    ${ab("B", 760, 360)}${ab("A", 842, 300)}
    ${gbPill(D, "START", 206, 440, lab.START, shellC, 0)}${gbPill(D, "BACK", 206, 500, lab.BACK, shellC, 0)}`;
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
    : id === "gba" ? drawGBA(D, c)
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
      `<g transform="rotate(${rot[dir]} 12 12)"><path d="M12 1.8l3 3.6H9z" fill="var(--glow, #6fd3ff)"/></g><g style="color:#c9ced8">${iconText(b[0], 6.5)}</g>`);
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

// The buttons a console really has (every button for modern pads), and the groups that hold them.
function buttonsFor(consoleId) { return (CONSOLES[consoleId] || {}).buttons || ALL_BUTTONS; }
function groupsFor(consoleId) {
  const has = new Set(buttonsFor(consoleId));
  return BUTTON_GROUPS.map(([g, bs]) => [g, bs.filter((b) => has.has(b))]).filter(([, bs]) => bs.length);
}

const API = { CONSOLES, BADGES, CONSOLE_ORDER, renderController, buttonName, shortLabel, buttonIcon, ALL_BUTTONS, BUTTON_GROUPS, buttonsFor, groupsFor };
if (typeof window !== "undefined") window.Controllers = API;
if (typeof module !== "undefined") module.exports = API;
