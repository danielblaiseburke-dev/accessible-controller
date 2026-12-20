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
const BADGES = { xbox: "XB", playstation: "PS", switch: "NS", switch2: "S2" };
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

function label(x, y, text, size, fill, extra = "") {
  return `<text class="lbl" x="${x}" y="${y}" ${FONT} font-size="${size}" font-weight="700" text-anchor="middle" fill="${fill}" pointer-events="none" ${extra}>${text}</text>`;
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

// ---- Xbox One style -------------------------------------------------------------------

const XBOX_BODY = symPath([500, 166], [
  [[420, 164], [360, 168], [318, 176]],
  [[230, 190], [174, 222], [148, 290]],
  [[112, 384], [72, 512], [92, 590]],
  [[110, 650], [184, 662], [224, 612]],
  [[262, 566], [300, 520], [360, 510]],
  [[420, 502], [470, 500], [500, 500]],
]);

function xboxShoulders(D, lab) {
  const LT = "M206 214 C204 150 238 104 292 94 C330 88 356 106 364 138 L370 172 C300 174 248 190 206 214 Z";
  const LB = "M136 300 C154 232 210 190 300 172 L380 160 L382 178 L306 190 C226 206 176 244 156 306 Z";
  const trig = D.body("#3a3d42", "#16181b"), bump = D.body("#34373c", "#1b1d20");
  const e = "rgba(255,255,255,0.08)", ink = "#8f959f";
  return {
    back: shoulder("LEFT_TRIGGER", LT, trig, e, 292, 140, -14, lab.LEFT_TRIGGER, ink) +
      shoulder("RIGHT_TRIGGER", mirror(LT), trig, e, 708, 140, 14, lab.RIGHT_TRIGGER, ink),
    front: shoulder("LEFT_SHOULDER", LB, bump, e, 222, 213, -27, lab.LEFT_SHOULDER, ink, 12) +
      shoulder("RIGHT_SHOULDER", mirror(LB), bump, e, 778, 213, 27, lab.RIGHT_SHOULDER, ink, 12),
  };
}

// One-piece cross that rocks, on a shallow round dish.
function xboxDpad(D, cx, cy) {
  const w = 19, l = 50, r = 7;
  const fill = D.dome("#2a2d31", 0.25, -0.45);
  const rot = { UP: 0, RIGHT: 90, DOWN: 180, LEFT: 270 };
  const arm = (dir) => `<g class="btn" data-btn="DPAD_${dir}" transform="rotate(${rot[dir]} ${cx} ${cy})">
      <path class="shape" d="M${cx - w} ${cy - 6} L${cx - w} ${cy - l + r} Q${cx - w} ${cy - l} ${cx - w + r} ${cy - l} L${cx + w - r} ${cy - l} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r} L${cx + w} ${cy - 6} L${cx} ${cy + 6} Z" fill="${fill}" stroke="rgba(255,255,255,0.09)" stroke-width="1"/>
      <path class="glyph-fill" d="M${cx - 5} ${cy - 30} L${cx} ${cy - 37} L${cx + 5} ${cy - 30} Z" fill="#8a909a"/>
    </g>`;
  const cross = `M${cx - w} ${cy - l} L${cx + w} ${cy - l} L${cx + w} ${cy - w} L${cx + l} ${cy - w} L${cx + l} ${cy + w} L${cx + w} ${cy + w} L${cx + w} ${cy + l} L${cx - w} ${cy + l} L${cx - w} ${cy + w} L${cx - l} ${cy + w} L${cx - l} ${cy - w} L${cx - w} ${cy - w} Z`;
  return `<g class="dpad">
    <circle cx="${cx}" cy="${cy}" r="62" fill="${D.well("#232528")}" opacity="0.75"/>
    <circle cx="${cx}" cy="${cy}" r="62" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1.5"/>
    <path d="${cross}" transform="translate(0 4)" fill="#000" opacity="0.55" filter="url(#${D.uid}soft)"/>
    ${arm("UP")}${arm("RIGHT")}${arm("DOWN")}${arm("LEFT")}
    <circle cx="${cx}" cy="${cy}" r="9" fill="${D.dish("#2a2d31")}" pointer-events="none"/>
  </g>`;
}

function drawXbox(D, c) {
  const lab = c.labels;
  const shellC = "#26282c";
  // The parting line where the two halves of the shell meet.
  const seam = `<path d="${XBOX_BODY}" transform="translate(500 360) scale(0.955 0.93) translate(-500 -360)" fill="none" stroke="rgba(0,0,0,0.55)" stroke-width="1.6" pointer-events="none"/>
    <path d="${XBOX_BODY}" transform="translate(500 361.5) scale(0.955 0.93) translate(-500 -360)" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1.2" pointer-events="none"/>`;
  const face = [["Y", 692, 240], ["X", 642, 290], ["B", 742, 290], ["A", 692, 340]].map(([b, x, y]) =>
    roundButton(D, b, x, y, 25, "#17181b", label(x, y + 8, lab[b], 23, c.faceColors[b]), "face-btn")).join("");
  const view = `<g class="btn small-btn" data-btn="BACK">
      <circle cx="446" cy="292" r="16" fill="${D.well(shellC)}"/>
      <circle class="shape" cx="446" cy="292" r="13" fill="${D.dome("#1c1d20")}" stroke="rgba(255,255,255,0.1)"/>
      <rect class="glyph-line" x="440" y="287" width="8" height="6.5" rx="1.4" fill="none" stroke="#c7ccd4" stroke-width="1.6"/>
      <rect class="glyph-line" x="444" y="290.5" width="8" height="6.5" rx="1.4" fill="#1c1d20" stroke="#c7ccd4" stroke-width="1.6"/>
      <circle class="hit" cx="446" cy="292" r="20" fill="#000" fill-opacity="0"/>
    </g>`;
  const menu = `<g class="btn small-btn" data-btn="START">
      <circle cx="554" cy="292" r="16" fill="${D.well(shellC)}"/>
      <circle class="shape" cx="554" cy="292" r="13" fill="${D.dome("#1c1d20")}" stroke="rgba(255,255,255,0.1)"/>
      <path class="glyph-line" d="M548 288 L560 288 M548 292 L560 292 M548 296 L560 296" stroke="#c7ccd4" stroke-width="1.7" stroke-linecap="round"/>
      <circle class="hit" cx="554" cy="292" r="20" fill="#000" fill-opacity="0"/>
    </g>`;
  // Glossy round guide button with a glowing ring (no logo).
  const guide = `<g class="btn guide-btn" data-btn="GUIDE">
      <circle cx="500" cy="214" r="28" fill="${D.well(shellC)}"/>
      <circle class="shape" cx="500" cy="214" r="24" fill="${D.dome("#202226", 0.35, -0.5)}" stroke="rgba(255,255,255,0.14)"/>
      <circle cx="500" cy="214" r="13" fill="none" stroke="#f4f7fb" stroke-width="5" opacity="0.6" filter="url(#${D.uid}glow)" pointer-events="none"/>
      <circle class="guide-ring" cx="500" cy="214" r="13" fill="none" stroke="#f4f7fb" stroke-width="3" pointer-events="none"/>
      ${spec(D, 500, 214, 24)}
    </g>`;
  const st = { well: 47, cap: 35, color: "#2b2d31", shell: shellC, arrow: "rgba(255,255,255,0.32)" };
  const sh = xboxShoulders(D, lab);
  return `${sh.back}
    ${ground(D, 500, 640, 360, 36)}
    ${shell(D, XBOX_BODY, "#3a3d42", "#17191c")}
    ${seam}${sh.front}
    ${stick(D, "LSTICK", "LEFT_THUMB", 310, 290, st)}
    ${stick(D, "RSTICK", "RIGHT_THUMB", 600, 416, st)}
    ${xboxDpad(D, 400, 416)}
    ${face}${view}${menu}${guide}`;
}

// ---- PlayStation 5 style --------------------------------------------------------------

const PS_BODY = symPath([500, 170], [
  [[420, 168], [340, 168], [296, 178]],
  [[214, 190], [166, 226], [146, 292]],
  [[118, 384], [72, 528], [88, 622]],
  [[100, 690], [180, 704], [226, 652]],
  [[264, 606], [298, 538], [352, 524]],
  [[420, 516], [470, 516], [500, 516]],
]);
// The black centre that the sticks sit in, with white wings and grips around it.
const PS_CORE = symPath([500, 176], [
  [[440, 176], [392, 176], [374, 178]],
  [[362, 252], [344, 330], [308, 398]],
  [[282, 448], [290, 512], [340, 530]],
  [[420, 540], [470, 540], [500, 540]],
]);

function psSymbol(b, x, y, color) {
  const s = 10;
  const st = `stroke="${color}" stroke-width="3" fill="none" pointer-events="none"`;
  if (b === "A") return `<path class="glyph" d="M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}" ${st} stroke-linecap="round"/>`;
  if (b === "B") return `<circle class="glyph" cx="${x}" cy="${y}" r="${s}" ${st}/>`;
  if (b === "X") return `<rect class="glyph" x="${x - s + 1}" y="${y - s + 1}" width="${2 * s - 2}" height="${2 * s - 2}" rx="1.5" ${st}/>`;
  return `<path class="glyph" d="M${x} ${y - s - 1} L${x + s + 1} ${y + s - 3} L${x - s - 1} ${y + s - 3} Z" ${st} stroke-linejoin="round"/>`;
}

function psShoulders(D, lab) {
  const L2 = "M196 222 C190 150 220 104 272 92 C318 82 352 100 360 138 L366 176 C298 178 238 196 196 222 Z";
  const L1 = "M126 298 C144 232 200 192 292 176 L372 166 L374 184 L298 194 C218 208 166 246 146 304 Z";
  const trig = D.body("#fbfbfc", "#c9ccd3"), bump = D.body("#f4f5f7", "#cfd2d8");
  const e = "rgba(0,0,0,0.18)", ink = "#6b7080";
  return {
    back: shoulder("LEFT_TRIGGER", L2, trig, e, 278, 140, -12, lab.LEFT_TRIGGER, ink) +
      shoulder("RIGHT_TRIGGER", mirror(L2), trig, e, 722, 140, 12, lab.RIGHT_TRIGGER, ink),
    front: shoulder("LEFT_SHOULDER", L1, bump, e, 210, 218, -27, lab.LEFT_SHOULDER, ink, 12) +
      shoulder("RIGHT_SHOULDER", mirror(L1), bump, e, 790, 218, 27, lab.RIGHT_SHOULDER, ink, 12),
  };
}

// Four separate arrow-shaped buttons in a cross-shaped dip.
function psDpad(D, cx, cy) {
  const fill = D.dome("#26272c", 0.25, -0.4);
  const one = (dir, rot) => `<g class="btn" data-btn="DPAD_${dir}" transform="rotate(${rot} ${cx} ${cy})">
      <path d="M${cx - 16} ${cy - 66} L${cx + 16} ${cy - 66} L${cx + 16} ${cy - 30} L${cx} ${cy - 13} L${cx - 16} ${cy - 30} Z" transform="translate(0 3)" fill="#000" opacity="0.45" filter="url(#${D.uid}soft)"/>
      <path class="shape" d="M${cx - 16} ${cy - 66} Q${cx - 16} ${cy - 70} ${cx - 12} ${cy - 70} L${cx + 12} ${cy - 70} Q${cx + 16} ${cy - 70} ${cx + 16} ${cy - 66} L${cx + 16} ${cy - 30} L${cx} ${cy - 14} L${cx - 16} ${cy - 30} Z" fill="${fill}" stroke="rgba(255,255,255,0.12)" stroke-width="1" stroke-linejoin="round"/>
      <path class="glyph-fill" d="M${cx - 6} ${cy - 42} L${cx} ${cy - 50} L${cx + 6} ${cy - 42} Z" fill="#9aa0ab"/>
    </g>`;
  const dip = `M${cx - 22} ${cy - 76} L${cx + 22} ${cy - 76} L${cx + 22} ${cy - 22} L${cx + 76} ${cy - 22} L${cx + 76} ${cy + 22} L${cx + 22} ${cy + 22} L${cx + 22} ${cy + 76} L${cx - 22} ${cy + 76} L${cx - 22} ${cy + 22} L${cx - 76} ${cy + 22} L${cx - 76} ${cy - 22} L${cx - 22} ${cy - 22} Z`;
  return `<g class="dpad">
    <path d="${dip}" fill="${D.body("#d9dce1", "#f3f4f6")}" stroke="rgba(0,0,0,0.07)" stroke-width="1.5" stroke-linejoin="round" transform="translate(${cx} ${cy}) scale(0.94) translate(${-cx} ${-cy})"/>
    ${one("UP", 0)}${one("RIGHT", 90)}${one("DOWN", 180)}${one("LEFT", 270)}
  </g>`;
}

function drawPlayStation(D, c) {
  const lab = c.labels;
  const u = D.uid;
  D.raw(`<clipPath id="${u}psclip"><path d="${PS_BODY}"/></clipPath>`);
  const core = `<g clip-path="url(#${u}psclip)" pointer-events="none">
      <path d="${PS_CORE}" fill="${D.body("#202126", "#0f1013")}"/>
      <path d="${PS_CORE}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
    </g>`;
  // Touchpad, with the light strips down both sides.
  const strip = (d) => `<path d="${d}" stroke="#5d9bff" stroke-width="5" stroke-linecap="round" filter="url(#${u}glow)" opacity="0.9" pointer-events="none"/>
    <path d="${d}" stroke="#9cc3ff" stroke-width="2.2" stroke-linecap="round" pointer-events="none"/>`;
  const pad = `<path d="M398 182 L602 182 C610 182 614 188 613 196 L604 302 C603 312 596 318 586 318 L414 318 C404 318 397 312 396 302 L387 196 C386 188 390 182 398 182 Z" fill="${D.body("#fafbfc", "#d7dae0")}" stroke="rgba(0,0,0,0.18)" stroke-width="1.4" pointer-events="none"/>
    <path d="M404 190 L596 190" stroke="#fff" stroke-width="2" opacity="0.8" pointer-events="none"/>
    ${strip("M383 196 L392 306")}${strip("M617 196 L608 306")}`;
  // Speaker holes under the touchpad.
  let grille = "";
  for (let row = 0; row < 3; row++) {
    for (let i = -(4 - row); i <= 4 - row; i++) grille += `<circle cx="${500 + i * 9 + (row % 2) * 4.5}" cy="${336 + row * 8}" r="1.9" fill="#050506" pointer-events="none"/>`;
  }
  const face = [["Y", 738, 244], ["X", 682, 300], ["B", 794, 300], ["A", 738, 356]].map(([b, x, y]) =>
    roundButton(D, b, x, y, 26, "#1e1f24", psSymbol(b, x, y, c.faceColors[b]), "face-btn")).join("");
  const pill = (b, x, y, rot, icon) => `<g class="btn small-btn" data-btn="${b}" transform="rotate(${rot} ${x} ${y})">
      <rect x="${x - 11}" y="${y - 21}" width="22" height="42" rx="11" fill="${D.well("#e5e7eb")}"/>
      <rect class="shape" x="${x - 8}" y="${y - 18}" width="16" height="36" rx="8" fill="${D.dome("#2a2b30")}" stroke="rgba(255,255,255,0.12)"/>
      ${icon}<rect class="hit" x="${x - 18}" y="${y - 24}" width="36" height="48" fill="#000" fill-opacity="0"/>
    </g>`;
  const create = pill("BACK", 366, 206, -14, `<path class="glyph-line" d="M362 200 L366 194 L370 200" fill="none" stroke="#9aa0ab" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`);
  const options = pill("START", 634, 206, 14, `<path class="glyph-line" d="M630 200 L638 200 M630 204 L638 204 M630 208 L638 208" stroke="#9aa0ab" stroke-width="1.6" stroke-linecap="round"/>`);
  const guide = `<g class="btn guide-btn" data-btn="GUIDE">
      <circle cx="500" cy="452" r="21" fill="${D.well("#16171a")}"/>
      <circle class="shape" cx="500" cy="452" r="17" fill="${D.dome("#2c2d32", 0.35, -0.5)}" stroke="rgba(255,255,255,0.14)"/>
      <circle cx="500" cy="452" r="8" fill="none" stroke="#a3a9b4" stroke-width="2" pointer-events="none"/>
      ${spec(D, 500, 452, 17)}
    </g>`;
  const mute = `<rect class="deco mute" x="486" y="484" width="28" height="9" rx="4.5" fill="#f39a3c" opacity="0.8" stroke="#000" stroke-opacity="0.4" pointer-events="none"/>`;
  const st = { well: 46, cap: 34, color: "#26272c", shell: "#18191d", arrow: "rgba(255,255,255,0.32)", arrowGap: 13 };
  const sh = psShoulders(D, lab);
  return `${sh.back}
    ${ground(D, 500, 665, 370, 38)}
    ${shell(D, PS_BODY, "#ffffff", "#cdd0d6", `stroke="rgba(0,0,0,0.16)" stroke-width="1.5"`)}
    ${core}${sh.front}
    ${pad}${grille}
    ${stick(D, "LSTICK", "LEFT_THUMB", 398, 430, st)}
    ${stick(D, "RSTICK", "RIGHT_THUMB", 602, 430, st)}
    ${psDpad(D, 262, 300)}
    ${face}${create}${options}${guide}${mute}`;
}

// ---- Nintendo Switch and Switch 2: two side controllers in a grip ----------------------

const NINTENDO = {
  switch: {
    // Slim side controllers in neon blue and red, in a grey grip.
    x0: 305, x1: 425, y0: 172, y1: 512, r: 60,
    left: "#06b4e4", right: "#ff4a3d", grip: ["#3a3c41", "#1f2124"], button: "#1b1c1f", cap: "#2b2c30",
    btnR: 16, faceR: 18, faceOff: 34, stickWell: 38, stickCap: 29, accent: null, cButton: false,
    arrow: "rgba(0,0,0,0.42)",
  },
  switch2: {
    // Second generation: bigger and rounder, dark grey with blue and red accents and a C button.
    x0: 292, x1: 430, y0: 160, y1: 524, r: 66,
    left: "#2c2e33", right: "#2c2e33", grip: ["#2a2c30", "#141518"], button: "#18191c", cap: "#26272b",
    btnR: 17, faceR: 20, faceOff: 37, stickWell: 42, stickCap: 32, accent: ["#38b6ff", "#ff5148"], cButton: true, lower: 0.6,
    arrow: "rgba(255,255,255,0.32)",
  },
};

function sidePath(N) {
  const { x0, x1, y0, y1, r } = N, k = r * 0.5523;
  return `M${x1} ${y0} L${x0 + r} ${y0} C${x0 + r - k} ${y0} ${x0} ${y0 + r - k} ${x0} ${y0 + r} L${x0} ${y1 - r} C${x0} ${y1 - r + k} ${x0 + r - k} ${y1} ${x0 + r} ${y1} L${x1} ${y1} Z`;
}

function gripPath(N) {
  const { x1, y0, y1 } = N;
  const top = y0 + 44;
  return symPath([500, top], [
    [[470, top - 2], [440, top - 4], [x1 - 6, top - 2]],
    [[x1 - 70, top + 10], [x1 - 100, top + 90], [x1 - 104, y1 - 110]],
    [[x1 - 106, y1 - 60], [x1 - 124, y1 - 30], [x1 - 136, y1 + 10]],
    [[x1 - 156, y1 + 70], [x1 - 162, y1 + 132], [x1 - 124, y1 + 154]],
    [[x1 - 84, y1 + 172], [x1 - 46, y1 + 128], [x1 - 16, y1 + 86]],
    [[x1 + 14, y1 + 52], [470, y1 + 46], [500, y1 + 46]],
  ]);
}

function nintendoShoulders(D, N, lab) {
  const { x0, x1, y0, r } = N;
  // L hugs the top outer corner; ZL sits further back, behind it.
  const cx = x0 + r, cy = y0 + r, o1 = r + 14, o2 = r + 36, k = 0.5523;
  // A curved band around the corner, rounded off at the inner end.
  const band = (ri, ro, xr) => { const m = (ro - ri) / 2;
    return `M${cx - ro} ${cy + 6} C${cx - ro} ${cy - ro * k} ${cx - ro * k} ${cy - ro} ${cx} ${cy - ro} L${xr - m} ${cy - ro} Q${xr} ${cy - ro} ${xr} ${cy - ro + m} Q${xr} ${cy - ri} ${xr - m} ${cy - ri} L${cx} ${cy - ri} C${cx - ri * k} ${cy - ri} ${cx - ri} ${cy - ri * k} ${cx - ri} ${cy + 6} Z`; };
  const ZL = band(o1 - 4, o2, x1 - 18), L = band(r - 2, o1, x1 - 6);
  const trig = D.body("#3b3d42", "#1a1b1e"), bump = D.body("#4a4c52", "#26282c");
  const e = "rgba(255,255,255,0.08)", ink = "#c3c7cf";
  const zr = (o1 + o2) / 2, lr = (r + o1) / 2;
  const zlx = cx - zr * 0.62, zly = cy - zr * 0.8 + 5, lx = cx - lr * 0.55, ly = cy - lr * 0.84 + 5;
  return shoulder("LEFT_TRIGGER", ZL, trig, e, zlx, zly, -36, lab.LEFT_TRIGGER, ink) +
    shoulder("RIGHT_TRIGGER", mirror(ZL), trig, e, 1000 - zlx, zly, 36, lab.RIGHT_TRIGGER, ink) +
    shoulder("LEFT_SHOULDER", L, bump, e, lx, ly, -32, lab.LEFT_SHOULDER, ink) +
    shoulder("RIGHT_SHOULDER", mirror(L), bump, e, 1000 - lx, ly, 32, lab.RIGHT_SHOULDER, ink);
}

// Four round direction buttons with small triangles.
function nintendoDpad(D, N, cx, cy) {
  const off = N.faceOff, r = N.btnR;
  const tri = (x, y, rot) => `<path class="glyph-fill" d="M-5 4 L0 -4.5 L5 4 Z" transform="translate(${x} ${y}) rotate(${rot})" fill="#d4d7dd"/>`;
  const one = (dir, x, y, rot) => roundButton(D, `DPAD_${dir}`, x, y, r, N.button,
    `<circle class="hit" cx="${x}" cy="${y}" r="${r + 6}" fill="#000" fill-opacity="0"/>${tri(x, y, rot)}`);
  return `<g class="dpad">${one("UP", cx, cy - off, 0)}${one("DOWN", cx, cy + off, 180)}${one("LEFT", cx - off, cy, 270)}${one("RIGHT", cx + off, cy, 90)}</g>`;
}

function drawNintendo(D, c, id) {
  const N = NINTENDO[id], lab = c.labels;
  const SL = sidePath(N), SR = mirror(SL);
  const lcx = (N.x0 + N.x1) / 2 - 2, rcx = 1000 - lcx;
  const h = N.y1 - N.y0;
  const upper = N.y0 + h * 0.27, lower = N.y0 + h * (N.lower ?? 0.63);
  const side = (d, color) => shell(D, d, shade(color, 0.12), shade(color, -0.22), `stroke="rgba(0,0,0,0.35)" stroke-width="1.2"`);
  // Rails where each side controller slides onto the grip, with an accent stripe on Switch 2.
  const railL = N.x1, railR = 1000 - N.x1;
  const rails = `<rect x="${railL - 3}" y="${N.y0 + 6}" width="7" height="${h - 12}" rx="3" fill="#0d0e10" opacity="0.8" pointer-events="none"/>
    <rect x="${railR - 4}" y="${N.y0 + 6}" width="7" height="${h - 12}" rx="3" fill="#0d0e10" opacity="0.8" pointer-events="none"/>
    ${N.accent ? `<rect x="${railL - 2}" y="${N.y0 + 14}" width="3.5" height="${h - 28}" rx="1.75" fill="${N.accent[0]}" pointer-events="none"/>
    <rect x="${railR - 1.5}" y="${N.y0 + 14}" width="3.5" height="${h - 28}" rx="1.75" fill="${N.accent[1]}" pointer-events="none"/>` : ""}`;
  const off = N.faceOff;
  const face = [["Y", rcx, upper - off], ["X", rcx - off, upper], ["B", rcx + off, upper], ["A", rcx, upper + off]].map(([b, x, y]) =>
    roundButton(D, b, x, y, N.faceR, N.button, label(x, y + 7, lab[b], N.faceR + 2, c.faceColors[b]), "face-btn")).join("");
  const minusX = N.x1 - 22, plusX = 1000 - minusX, menuY = N.y0 + 24;
  const small = (b, x, y, under, glyph) => `<g class="btn small-btn" data-btn="${b}">
      <circle cx="${x}" cy="${y}" r="15" fill="${D.well(under)}"/>
      <circle class="shape" cx="${x}" cy="${y}" r="12" fill="${D.dome(N.button)}" stroke="rgba(255,255,255,0.12)"/>
      ${glyph}<circle class="hit" cx="${x}" cy="${y}" r="19" fill="#000" fill-opacity="0"/>
    </g>`;
  const g = "#d4d7dd";
  const minus = small("BACK", minusX, menuY, N.left, `<rect class="glyph-fill" x="${minusX - 6.5}" y="${menuY - 1.5}" width="13" height="3" rx="1.5" fill="${g}"/>`);
  const plus = small("START", plusX, menuY, N.right, `<rect class="glyph-fill" x="${plusX - 6.5}" y="${menuY - 1.5}" width="13" height="3" rx="1.5" fill="${g}"/><rect class="glyph-fill" x="${plusX - 1.5}" y="${menuY - 6.5}" width="3" height="13" rx="1.5" fill="${g}"/>`);
  const capY = N.y1 - 44, capX = N.x1 - 30, homeX = 1000 - capX;
  const capture = `<g class="deco capture" pointer-events="none">
      <rect x="${capX - 14}" y="${capY - 14}" width="28" height="28" rx="6" fill="${D.well(N.left)}"/>
      <rect x="${capX - 11}" y="${capY - 11}" width="22" height="22" rx="4.5" fill="${D.dome(N.button)}"/>
      <circle cx="${capX}" cy="${capY}" r="6" fill="none" stroke="#5a5d64" stroke-width="2.5"/>
    </g>`;
  const home = `<g class="btn small-btn" data-btn="GUIDE">
      <circle cx="${homeX}" cy="${capY}" r="18" fill="${D.well(N.right)}"/>
      <circle class="shape" cx="${homeX}" cy="${capY}" r="15" fill="${D.dome("#222327", 0.3, -0.5)}" stroke="rgba(255,255,255,0.14)"/>
      <circle cx="${homeX}" cy="${capY}" r="10" fill="none" stroke="#c9ccd3" stroke-width="2.2" pointer-events="none"/>
      <path class="glyph-fill" d="M${homeX - 4.5} ${capY + 3.5} L${homeX - 4.5} ${capY - 0.5} L${homeX} ${capY - 4.5} L${homeX + 4.5} ${capY - 0.5} L${homeX + 4.5} ${capY + 3.5} Z" fill="#c9ccd3"/>
    </g>`;
  const cBtn = N.cButton ? `<g class="deco cbtn" pointer-events="none">
      <circle cx="${homeX - 4}" cy="${capY - 38}" r="13" fill="${D.well(N.right)}"/>
      <circle cx="${homeX - 4}" cy="${capY - 38}" r="10.5" fill="${D.dome(N.button)}"/>
      ${label(homeX - 4, capY - 33.5, "C", 13, "#c9ccd3")}
    </g>` : "";
  const st = (s) => ({ well: N.stickWell, cap: N.stickCap, color: N.cap, shell: s === "L" ? N.left : N.right,
    arrow: N.arrow, arrowGap: 11, accent: N.accent ? N.accent[s === "L" ? 0 : 1] : null });
  return `${ground(D, 500, N.y1 + 160, 330, 34)}
    ${nintendoShoulders(D, N, lab)}
    ${shell(D, gripPath(N), N.grip[0], N.grip[1], `stroke="rgba(255,255,255,0.06)" stroke-width="1.2"`)}
    ${side(SL, N.left)}${side(SR, N.right)}
    ${rails}
    ${stick(D, "LSTICK", "LEFT_THUMB", lcx, upper, st("L"))}
    ${stick(D, "RSTICK", "RIGHT_THUMB", rcx, lower, st("R"))}
    ${nintendoDpad(D, N, lcx, lower)}
    ${face}${minus}${plus}${capture}${home}${cBtn}`;
}

// ---- public -------------------------------------------------------------------------

let svgCount = 0;
function renderController(consoleId) {
  const id = CONSOLES[consoleId] ? consoleId : "xbox";
  const c = CONSOLES[id];
  const D = new Defs(`c${++svgCount}`);
  baseDefs(D);
  const art = id === "playstation" ? drawPlayStation(D, c)
    : id === "switch" || id === "switch2" ? drawNintendo(D, c, id)
    : drawXbox(D, c);
  return `<svg viewBox="40 40 920 650" class="controller console-${id}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c.name} controller">
    ${D}${art}
  </svg>`;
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

const API = { CONSOLES, BADGES, CONSOLE_ORDER, renderController, buttonName, shortLabel, ALL_BUTTONS, BUTTON_GROUPS };
if (typeof window !== "undefined") window.Controllers = API;
if (typeof module !== "undefined") module.exports = API;
