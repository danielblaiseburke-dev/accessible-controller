// Controller pictures for each console, drawn as SVG.
// Buttons are named by position, Xbox style (A = bottom face button), whatever the console;
// each console only changes the picture and the names shown.

const CONSOLES = {
  xbox: {
    name: "Xbox / PC",
    short: "Xbox",
    labels: {
      A: "A", B: "B", X: "X", Y: "Y", START: "Menu", BACK: "View", GUIDE: "Guide",
      LEFT_SHOULDER: "LB", RIGHT_SHOULDER: "RB", LEFT_TRIGGER: "LT", RIGHT_TRIGGER: "RT",
      LEFT_THUMB: "LS", RIGHT_THUMB: "RS",
    },
    faceColors: { A: "#5DC15A", B: "#E2463F", X: "#3D8FE0", Y: "#EFC338" },
  },
  playstation: {
    name: "PlayStation",
    short: "PlayStation",
    labels: {
      A: "Cross", B: "Circle", X: "Square", Y: "Triangle", START: "Options", BACK: "Create", GUIDE: "PS",
      LEFT_SHOULDER: "L1", RIGHT_SHOULDER: "R1", LEFT_TRIGGER: "L2", RIGHT_TRIGGER: "R2",
      LEFT_THUMB: "L3", RIGHT_THUMB: "R3",
    },
    faceColors: { A: "#C9CDD5", B: "#C9CDD5", X: "#C9CDD5", Y: "#C9CDD5" },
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
    faceColors: { A: "#E6E8EC", B: "#E6E8EC", X: "#E6E8EC", Y: "#E6E8EC" },
  },
};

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

// ---- drawing --------------------------------------------------------------------
// Each console has its own body, colours and button styles, drawn after the real controller
// (no logos). Button positions differ per console too, as on the real thing.

const XBOX_BODY =
  "M330 172 C410 156 590 156 670 172 C765 184 822 214 850 282 C890 372 930 512 905 587 " +
  "C885 642 815 652 780 607 C740 557 700 512 640 504 C560 497 440 497 360 504 " +
  "C300 512 260 557 220 607 C185 652 115 642 95 587 C70 512 110 372 150 282 C178 214 235 184 330 172 Z";

const PS_BODY =
  "M300 176 C380 162 620 162 700 176 C792 188 842 218 864 284 C898 386 940 526 918 606 " +
  "C902 662 830 674 790 624 C750 574 712 522 655 514 L345 514 C288 522 250 574 210 624 " +
  "C170 674 98 662 82 606 C60 526 102 386 136 284 C158 218 208 188 300 176 Z";
const PS_PANEL =
  "M366 178 L634 178 C646 252 662 334 694 404 C710 446 696 504 655 514 L345 514 " +
  "C304 504 290 446 306 404 C338 334 354 252 366 178 Z";

const GRIP_BODY =
  "M330 178 C420 166 580 166 670 178 C760 190 812 220 838 286 C878 380 918 516 896 590 " +
  "C878 642 812 650 778 608 C740 560 702 520 640 512 C560 505 440 505 360 512 " +
  "C298 520 260 560 222 608 C188 650 122 642 104 590 C82 516 122 380 162 286 C188 220 240 190 330 178 Z";
const JOYCON_L = "M392 160 L296 160 C244 160 214 196 214 250 L214 446 C214 498 246 530 296 530 L392 530 Z";
const JOYCON_R = "M608 160 L704 160 C756 160 786 196 786 250 L786 446 C786 498 754 530 704 530 L608 530 Z";

const THEMES = {
  xbox: {
    vars: "--btn:#1f2226;--btn-stroke:rgba(255,255,255,.10);--lbl:#cfd3da;--small:#8e949e;--trig:#1a1c1f;--cap:#26292d;--well:rgba(0,0,0,.25)",
    grad: ["#34383e", "#191b1e"],
  },
  playstation: {
    vars: "--btn:#1d1e23;--btn-stroke:rgba(255,255,255,.12);--lbl:#d5d8de;--small:#9aa0ab;--trig:#e4e6ea;--trig-lbl:#5c6170;--cap:#202126;--well:rgba(0,0,0,.35)",
    grad: ["#fbfbfc", "#d3d6dc"],
  },
  switch: {
    vars: "--btn:#1b1c1f;--btn-stroke:rgba(255,255,255,.12);--lbl:#e6e8ec;--small:#e8eaee;--trig:#2a2c31;--cap:#1d1e21;--well:rgba(0,0,0,.28)",
    grad: ["#3a3d43", "#222428"],
  },
};

const LAYOUTS = {
  xbox: { ls: [300, 284], dpad: [392, 404], rs: [608, 404], face: [722, 284], faceOff: 54, faceR: 27,
          back: [440, 284], start: [560, 284], guide: [500, 212], stickScale: 1 },
  playstation: { ls: [396, 414], dpad: [262, 300], rs: [604, 414], face: [736, 296], faceOff: 56, faceR: 26,
                 back: [376, 214], start: [624, 214], guide: [500, 452], stickScale: 0.95 },
  switch: { ls: [303, 262], dpad: [303, 408], rs: [697, 408], face: [697, 262], faceOff: 46, faceR: 22,
            back: [368, 198], start: [632, 198], guide: [664, 488], capture: [336, 488], stickScale: 0.82 },
};

function psSymbol(b, x, y, color) {
  const s = 10;
  const st = `stroke="${color}" stroke-width="3" fill="none"`;
  if (b === "A") return `<path class="glyph" d="M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}" ${st} stroke-linecap="round"/>`;
  if (b === "B") return `<circle class="glyph" cx="${x}" cy="${y}" r="${s}" ${st}/>`;
  if (b === "X") return `<rect class="glyph" x="${x - s + 1}" y="${y - s + 1}" width="${2 * s - 2}" height="${2 * s - 2}" rx="1.5" ${st}/>`;
  return `<path class="glyph" d="M${x} ${y - s - 1} L${x + s + 1} ${y + s - 3} L${x - s - 1} ${y + s - 3} Z" ${st} stroke-linejoin="round"/>`;
}

function stick(prefix, thumb, cx, cy, label, k = 1) {
  const d = 72 * k;
  const arrows = [["UP", cx, cy - d, 0], ["DOWN", cx, cy + d, 180], ["LEFT", cx - d, cy, 270], ["RIGHT", cx + d, cy, 90]]
    .map(([dir, x, y, rot]) =>
      `<g class="btn dir" data-btn="${prefix}_${dir}" transform="translate(${x} ${y}) rotate(${rot})">
         <circle class="hit" r="17"/>
         <path class="shape" d="M-9 5 L0 -6 L9 5" fill="none" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
       </g>`).join("");
  return `<g class="stick" data-stick="${prefix}">
    <circle class="stick-well" cx="${cx}" cy="${cy}" r="${54 * k}"/>
    ${arrows}
    <g class="btn stick-cap" data-btn="${thumb}">
      <circle class="shape" cx="${cx}" cy="${cy}" r="${36 * k}"/>
      <circle class="cap-ring" cx="${cx}" cy="${cy}" r="${26 * k}"/>
      <circle class="cap-dish" cx="${cx}" cy="${cy}" r="${20 * k}"/>
      <text x="${cx}" y="${cy + 5}" class="lbl small">${label}</text>
    </g>
  </g>`;
}


// Xbox: one-piece cross on a round dish.
function dpadCross(cx, cy, dish) {
  const w = 18, l = 50, r = 6;
  const rot = { UP: 0, RIGHT: 90, DOWN: 180, LEFT: 270 };
  const arm = (d, path, tx, ty) =>
    `<g class="btn" data-btn="DPAD_${d}"><path class="shape" d="${path}"/><path class="glyph-fill dim" d="M-5 3 L0 -4 L5 3 Z" transform="translate(${tx} ${ty}) rotate(${rot[d]})"/></g>`;
  return `<g class="dpad">
    ${dish ? `<circle class="dpad-dish" cx="${cx}" cy="${cy}" r="58"/>` : `<circle class="well" cx="${cx}" cy="${cy}" r="66"/>`}
    ${arm("UP", `M${cx - w} ${cy - 8} V${cy - l + r} Q${cx - w} ${cy - l} ${cx - w + r} ${cy - l} H${cx + w - r} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r} V${cy - 8} L${cx} ${cy + 4} Z`, cx, cy - 32)}
    ${arm("DOWN", `M${cx - w} ${cy + 8} V${cy + l - r} Q${cx - w} ${cy + l} ${cx - w + r} ${cy + l} H${cx + w - r} Q${cx + w} ${cy + l} ${cx + w} ${cy + l - r} V${cy + 8} L${cx} ${cy - 4} Z`, cx, cy + 32)}
    ${arm("LEFT", `M${cx - 8} ${cy - w} H${cx - l + r} Q${cx - l} ${cy - w} ${cx - l} ${cy - w + r} V${cy + w - r} Q${cx - l} ${cy + w} ${cx - l + r} ${cy + w} H${cx - 8} L${cx + 4} ${cy} Z`, cx - 32, cy)}
    ${arm("RIGHT", `M${cx + 8} ${cy - w} H${cx + l - r} Q${cx + l} ${cy - w} ${cx + l} ${cy - w + r} V${cy + w - r} Q${cx + l} ${cy + w} ${cx + l - r} ${cy + w} H${cx + 8} L${cx - 4} ${cy} Z`, cx + 32, cy)}
  </g>`;
}

// PlayStation: four separate arrow-shaped buttons pointing outwards.
function dpadArrows(cx, cy) {
  const one = (d, rot) => {
    const shape = `M-15 -12 L15 -12 L15 10 L0 25 L-15 10 Z`;  // points down, rotated into place
    return `<g class="btn" data-btn="DPAD_${d}" transform="translate(${cx} ${cy}) rotate(${rot}) translate(0 -40)">
      <path class="shape" d="${shape}" transform="rotate(180)" stroke-linejoin="round"/>
      <path class="glyph-line" d="M-6 3 L0 -4 L6 3" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`;
  };
  return `<g class="dpad">${one("UP", 0)}${one("RIGHT", 90)}${one("DOWN", 180)}${one("LEFT", 270)}</g>`;
}

// Joy-Con: four round buttons with small triangles.
function dpadButtons(cx, cy) {
  const one = (d, x, y, rot) => `<g class="btn" data-btn="DPAD_${d}"><circle class="shape" cx="${x}" cy="${y}" r="20"/>
    <path class="glyph-fill" d="M-6 4 L0 -5 L6 4 Z" transform="translate(${x} ${y}) rotate(${rot})"/></g>`;
  return `<g class="dpad">${one("UP", cx, cy - 44, 0)}${one("DOWN", cx, cy + 44, 180)}${one("LEFT", cx - 44, cy, 270)}${one("RIGHT", cx + 44, cy, 90)}</g>`;
}

function faceButtons(consoleId, L, c) {
  const [fx, fy] = L.face, off = L.faceOff, r = L.faceR;
  return [["Y", fx, fy - off], ["X", fx - off, fy], ["B", fx + off, fy], ["A", fx, fy + off]].map(([b, x, y]) => {
    const color = c.faceColors[b];
    const inner = consoleId === "playstation"
      ? psSymbol(b, x, y, color)
      : `<text x="${x}" y="${y + (consoleId === "switch" ? 7 : 8)}" class="lbl face" style="fill:${color}">${c.labels[b]}</text>`;
    return `<g class="btn face-btn" data-btn="${b}"><circle class="shape" cx="${x}" cy="${y}" r="${r}"/>${inner}</g>`;
  }).join("");
}

function shoulders(consoleId, lab) {
  if (consoleId === "switch") {
    return `
    <g class="btn trigger" data-btn="LEFT_TRIGGER"><path class="shape" d="M232 150 C250 112 300 104 360 108 L360 150 Z"/><text x="300" y="138" class="lbl tiny strong">${lab.LEFT_TRIGGER}</text></g>
    <g class="btn trigger" data-btn="RIGHT_TRIGGER"><path class="shape" d="M768 150 C750 112 700 104 640 108 L640 150 Z"/><text x="700" y="138" class="lbl tiny strong">${lab.RIGHT_TRIGGER}</text></g>
    <g class="btn bumper" data-btn="LEFT_SHOULDER"><path class="shape" d="M222 178 C232 152 262 140 300 140 L380 140 L380 162 L300 162 C276 162 250 170 222 178 Z"/><text x="330" y="157" class="lbl tiny strong">${lab.LEFT_SHOULDER}</text></g>
    <g class="btn bumper" data-btn="RIGHT_SHOULDER"><path class="shape" d="M778 178 C768 152 738 140 700 140 L620 140 L620 162 L700 162 C724 162 750 170 778 178 Z"/><text x="670" y="157" class="lbl tiny strong">${lab.RIGHT_SHOULDER}</text></g>`;
  }
  const ps = consoleId === "playstation";
  const tY = ps ? 92 : 88, bY = ps ? 150 : 148;
  return `
    <g class="btn trigger" data-btn="LEFT_TRIGGER"><rect class="shape" x="204" y="${tY}" width="108" height="${ps ? 62 : 58}" rx="${ps ? 26 : 20}" transform="rotate(-11 258 ${tY + 30})"/><text x="256" y="${tY + 28}" class="lbl small trig-lbl" transform="rotate(-11 258 ${tY + 30})">${lab.LEFT_TRIGGER}</text></g>
    <g class="btn trigger" data-btn="RIGHT_TRIGGER"><rect class="shape" x="688" y="${tY}" width="108" height="${ps ? 62 : 58}" rx="${ps ? 26 : 20}" transform="rotate(11 742 ${tY + 30})"/><text x="744" y="${tY + 28}" class="lbl small trig-lbl" transform="rotate(11 742 ${tY + 30})">${lab.RIGHT_TRIGGER}</text></g>
    <g class="btn bumper" data-btn="LEFT_SHOULDER"><rect class="shape" x="176" y="${bY}" width="164" height="28" rx="14" transform="rotate(-11 258 ${bY + 14})"/><text x="256" y="${bY + 19}" class="lbl tiny strong trig-lbl" transform="rotate(-11 258 ${bY + 14})">${lab.LEFT_SHOULDER}</text></g>
    <g class="btn bumper" data-btn="RIGHT_SHOULDER"><rect class="shape" x="660" y="${bY}" width="164" height="28" rx="14" transform="rotate(11 742 ${bY + 14})"/><text x="744" y="${bY + 19}" class="lbl tiny strong trig-lbl" transform="rotate(11 742 ${bY + 14})">${lab.RIGHT_SHOULDER}</text></g>`;
}

function bodyArt(consoleId, uid) {
  if (consoleId === "playstation") {
    return `<path class="body" d="${PS_BODY}" fill="url(#${uid}body)"/>
      <path class="ps-panel" d="${PS_PANEL}"/>
      <rect class="touchpad" x="404" y="182" width="192" height="122" rx="16"/>
      <path class="lightbar" d="M398 192 C392 230 388 268 384 300"/>
      <path class="lightbar" d="M602 192 C608 230 612 268 616 300"/>
      <path class="body-sheen" d="${PS_BODY}" fill="url(#${uid}sheen)"/>
      <rect class="deco mute" x="486" y="486" width="28" height="9" rx="4.5"/>`;
  }
  if (consoleId === "switch") {
    return `<path class="body" d="${GRIP_BODY}" fill="url(#${uid}body)"/>
      <path class="joycon left" d="${JOYCON_L}"/>
      <path class="joycon right" d="${JOYCON_R}"/>
      <path class="body-sheen" d="${GRIP_BODY}" fill="url(#${uid}sheen)"/>
      <rect class="rail" x="389" y="164" width="8" height="362" rx="3"/>
      <rect class="rail" x="603" y="164" width="8" height="362" rx="3"/>`;
  }
  return `<path class="body" d="${XBOX_BODY}" fill="url(#${uid}body)"/>
    <path class="body-sheen" d="${XBOX_BODY}" fill="url(#${uid}sheen)"/>
    <rect class="deco share" x="487" y="300" width="26" height="15" rx="7.5"/>`;
}

function menuButtons(consoleId, L, lab) {
  if (consoleId === "switch") {
    return `<g class="btn small-btn" data-btn="BACK"><circle class="shape" cx="${L.back[0]}" cy="${L.back[1]}" r="13"/><rect class="glyph-fill" x="${L.back[0] - 7}" y="${L.back[1] - 1.6}" width="14" height="3.2" rx="1.6"/></g>
      <g class="btn small-btn" data-btn="START"><circle class="shape" cx="${L.start[0]}" cy="${L.start[1]}" r="13"/><rect class="glyph-fill" x="${L.start[0] - 7}" y="${L.start[1] - 1.6}" width="14" height="3.2" rx="1.6"/><rect class="glyph-fill" x="${L.start[0] - 1.6}" y="${L.start[1] - 7}" width="3.2" height="14" rx="1.6"/></g>
      <rect class="deco capture" x="${L.capture[0] - 13}" y="${L.capture[1] - 13}" width="26" height="26" rx="5"/><circle class="capture-dot" cx="${L.capture[0]}" cy="${L.capture[1]}" r="7"/>
      <g class="btn small-btn" data-btn="GUIDE"><circle class="shape" cx="${L.guide[0]}" cy="${L.guide[1]}" r="16"/><circle class="home-ring" cx="${L.guide[0]}" cy="${L.guide[1]}" r="10"/></g>`;
  }
  if (consoleId === "playstation") {
    const pill = (b, x, y) => `<g class="btn small-btn" data-btn="${b}"><rect class="shape" x="${x - 8}" y="${y - 17}" width="16" height="34" rx="8"/><text x="${x}" y="${y + 36}" class="lbl tiny panel-lbl">${lab[b]}</text></g>`;
    return pill("BACK", L.back[0], L.back[1]) + pill("START", L.start[0], L.start[1]) +
      `<g class="btn guide-btn" data-btn="GUIDE"><circle class="shape" cx="${L.guide[0]}" cy="${L.guide[1]}" r="18"/><text x="${L.guide[0]}" y="${L.guide[1] + 5}" class="lbl small">PS</text></g>`;
  }
  // Xbox: round View and Menu buttons with their icons, glowing round guide button.
  const [vx, vy] = L.back, [mx, my] = L.start, [gx, gy] = L.guide;
  return `<g class="btn small-btn" data-btn="BACK"><circle class="shape" cx="${vx}" cy="${vy}" r="15"/>
      <rect class="glyph-line" x="${vx - 6}" y="${vy - 5}" width="9" height="7" rx="1.5" fill="none" stroke-width="1.8"/><rect class="glyph-line" x="${vx - 2}" y="${vy - 1}" width="9" height="7" rx="1.5" fill="none" stroke-width="1.8"/>
      <text x="${vx}" y="${vy + 34}" class="lbl tiny">${lab.BACK}</text></g>
    <g class="btn small-btn" data-btn="START"><circle class="shape" cx="${mx}" cy="${my}" r="15"/>
      <path class="glyph-line" d="M${mx - 6} ${my - 4}h12M${mx - 6} ${my}h12M${mx - 6} ${my + 4}h12" stroke-width="1.8" stroke-linecap="round"/>
      <text x="${mx}" y="${my + 34}" class="lbl tiny">${lab.START}</text></g>
    <g class="btn guide-btn xbox-guide" data-btn="GUIDE"><circle class="guide-glow" cx="${gx}" cy="${gy}" r="27"/><circle class="shape" cx="${gx}" cy="${gy}" r="23"/><circle class="guide-ring" cx="${gx}" cy="${gy}" r="14"/></g>`;
}

let svgCount = 0;
function renderController(consoleId) {
  const uid = `c${++svgCount}`;
  const id = THEMES[consoleId] ? consoleId : "xbox";
  const c = CONSOLES[id], L = LAYOUTS[id], T = THEMES[id], lab = c.labels;
  const k = L.stickScale;
  const dpad = id === "playstation" ? dpadArrows(...L.dpad) : id === "switch" ? dpadButtons(...L.dpad) : dpadCross(...L.dpad, true);
  return `<svg viewBox="40 40 920 640" class="controller console-${id}" style="${T.vars}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c.name} controller">
    <defs>
      <linearGradient id="${uid}body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.grad[0]}"/><stop offset="1" stop-color="${T.grad[1]}"/></linearGradient>
      <radialGradient id="${uid}sheen" cx="0.5" cy="0.1" r="0.75"><stop offset="0" stop-color="rgba(255,255,255,0.13)"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></radialGradient>
    </defs>
    ${shoulders(id, lab)}
    ${bodyArt(id, uid)}
    ${stick("LSTICK", "LEFT_THUMB", L.ls[0], L.ls[1], lab.LEFT_THUMB, k)}
    ${stick("RSTICK", "RIGHT_THUMB", L.rs[0], L.rs[1], lab.RIGHT_THUMB, k)}
    ${dpad}
    ${faceButtons(id, L, c)}
    ${menuButtons(id, L, lab)}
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

window.Controllers = { CONSOLES, renderController, buttonName, shortLabel, ALL_BUTTONS, BUTTON_GROUPS };
