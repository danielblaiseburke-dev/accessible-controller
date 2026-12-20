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
    faceColors: { A: "#6CCB78", B: "#EE6A5F", X: "#5B9CF0", Y: "#EDCB55" },
  },
  playstation: {
    name: "PlayStation",
    short: "PlayStation",
    labels: {
      A: "Cross", B: "Circle", X: "Square", Y: "Triangle", START: "Options", BACK: "Create", GUIDE: "PS",
      LEFT_SHOULDER: "L1", RIGHT_SHOULDER: "R1", LEFT_TRIGGER: "L2", RIGHT_TRIGGER: "R2",
      LEFT_THUMB: "L3", RIGHT_THUMB: "R3",
    },
    faceColors: { A: "#7FA7F5", B: "#F27A86", X: "#E58AD3", Y: "#4FD1B8" },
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
    faceColors: { A: "#D7DBE6", B: "#D7DBE6", X: "#D7DBE6", Y: "#D7DBE6" },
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

const BODY =
  "M330 170 C420 152 580 152 670 170 C760 180 820 210 850 280 C890 370 930 510 905 585 " +
  "C885 640 815 650 780 605 C740 555 700 510 640 502 C560 495 440 495 360 502 " +
  "C300 510 260 555 220 605 C185 650 115 640 95 585 C70 510 110 370 150 280 C180 210 240 180 330 170 Z";

const LAYOUTS = {
  xbox: { ls: [300, 282], dpad: [392, 402], rs: [608, 402], face: [720, 282], back: [440, 282], start: [560, 282], guide: [500, 214] },
  switch: { ls: [300, 282], dpad: [392, 402], rs: [608, 402], face: [720, 282], back: [440, 236], start: [560, 236], guide: [560, 306], capture: [440, 306] },
  playstation: { ls: [394, 412], dpad: [290, 290], rs: [606, 412], face: [710, 290], back: [392, 214], start: [608, 214], guide: [500, 352], touchpad: true },
};

function psSymbol(b, x, y, color) {
  const s = 11;
  if (b === "A") return `<path class="glyph" d="M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}" stroke="${color}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
  if (b === "B") return `<circle class="glyph" cx="${x}" cy="${y}" r="${s}" stroke="${color}" stroke-width="3.2" fill="none"/>`;
  if (b === "X") return `<rect class="glyph" x="${x - s + 1}" y="${y - s + 1}" width="${2 * s - 2}" height="${2 * s - 2}" rx="2" stroke="${color}" stroke-width="3.2" fill="none"/>`;
  return `<path class="glyph" d="M${x} ${y - s} L${x + s + 1} ${y + s - 2} L${x - s - 1} ${y + s - 2} Z" stroke="${color}" stroke-width="3.2" stroke-linejoin="round" fill="none"/>`;
}

function stick(prefix, thumb, cx, cy, label) {
  const arrows = [
    ["UP", cx, cy - 72, 0], ["DOWN", cx, cy + 72, 180], ["LEFT", cx - 72, cy, 270], ["RIGHT", cx + 72, cy, 90],
  ].map(([d, x, y, rot]) =>
    `<g class="btn dir" data-btn="${prefix}_${d}" transform="translate(${x} ${y}) rotate(${rot})">
       <circle class="hit" r="17"/>
       <path class="shape" d="M-10 5 L0 -7 L10 5" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
     </g>`).join("");
  return `<g class="stick" data-stick="${prefix}">
    <circle class="stick-well" cx="${cx}" cy="${cy}" r="54"/>
    ${arrows}
    <g class="btn stick-cap" data-btn="${thumb}" data-cx="${cx}" data-cy="${cy}">
      <circle class="shape" cx="${cx}" cy="${cy}" r="36"/>
      <circle class="cap-ring" cx="${cx}" cy="${cy}" r="25"/>
      <text x="${cx}" y="${cy + 5}" class="lbl small">${label}</text>
    </g>
  </g>`;
}

function dpad(cx, cy) {
  const w = 19, l = 52, r = 6;
  const arm = (d, path, tx, ty) =>
    `<g class="btn" data-btn="DPAD_${d}"><path class="shape" d="${path}"/><text x="${tx}" y="${ty}" class="lbl arrow">${{ UP: "▲", DOWN: "▼", LEFT: "◀", RIGHT: "▶" }[d]}</text></g>`;
  return `<g class="dpad">
    <circle class="well" cx="${cx}" cy="${cy}" r="66"/>
    ${arm("UP", `M${cx - w} ${cy - 8} V${cy - l + r} Q${cx - w} ${cy - l} ${cx - w + r} ${cy - l} H${cx + w - r} Q${cx + w} ${cy - l} ${cx + w} ${cy - l + r} V${cy - 8} L${cx} ${cy + 4} Z`, cx, cy - 28)}
    ${arm("DOWN", `M${cx - w} ${cy + 8} V${cy + l - r} Q${cx - w} ${cy + l} ${cx - w + r} ${cy + l} H${cx + w - r} Q${cx + w} ${cy + l} ${cx + w} ${cy + l - r} V${cy + 8} L${cx} ${cy - 4} Z`, cx, cy + 36)}
    ${arm("LEFT", `M${cx - 8} ${cy - w} H${cx - l + r} Q${cx - l} ${cy - w} ${cx - l} ${cy - w + r} V${cy + w - r} Q${cx - l} ${cy + w} ${cx - l + r} ${cy + w} H${cx - 8} L${cx + 4} ${cy} Z`, cx - 32, cy + 5)}
    ${arm("RIGHT", `M${cx + 8} ${cy - w} H${cx + l - r} Q${cx + l} ${cy - w} ${cx + l} ${cy - w + r} V${cy + w - r} Q${cx + l} ${cy + w} ${cx + l - r} ${cy + w} H${cx + 8} L${cx - 4} ${cy} Z`, cx + 32, cy + 5)}
  </g>`;
}

let svgCount = 0;
function renderController(consoleId) {
  const uid = `c${++svgCount}`;
  const c = CONSOLES[consoleId] || CONSOLES.xbox;
  const L = LAYOUTS[consoleId] || LAYOUTS.xbox;
  const lab = c.labels;
  const [fx, fy] = L.face;
  const off = 54;
  const face = [["Y", fx, fy - off], ["X", fx - off, fy], ["B", fx + off, fy], ["A", fx, fy + off]].map(([b, x, y]) => {
    const color = c.faceColors[b];
    const inner = consoleId === "playstation"
      ? psSymbol(b, x, y, color)
      : `<text x="${x}" y="${y + 8}" class="lbl face" fill="${color}">${lab[b]}</text>`;
    return `<g class="btn face-btn" data-btn="${b}" style="--accent:${color}"><circle class="shape" cx="${x}" cy="${y}" r="28"/>${inner}</g>`;
  }).join("");

  const pill = (b, x, y, w = 46, h = 22, text = lab[b]) =>
    `<g class="btn small-btn" data-btn="${b}"><rect class="shape" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}"/><text x="${x}" y="${y + 30}" class="lbl tiny">${text}</text></g>`;

  const guide = consoleId === "switch"
    ? `<g class="btn small-btn" data-btn="GUIDE"><circle class="shape" cx="${L.guide[0]}" cy="${L.guide[1]}" r="15"/><text x="${L.guide[0]}" y="${L.guide[1] + 34}" class="lbl tiny">Home</text></g>`
    : `<g class="btn guide-btn" data-btn="GUIDE"><circle class="shape" cx="${L.guide[0]}" cy="${L.guide[1]}" r="${consoleId === "playstation" ? 17 : 24}"/><text x="${L.guide[0]}" y="${L.guide[1] + 5}" class="lbl small">${lab.GUIDE}</text></g>`;

  const startBack = consoleId === "switch"
    ? `<g class="btn small-btn" data-btn="BACK"><circle class="shape" cx="${L.back[0]}" cy="${L.back[1]}" r="15"/><text x="${L.back[0]}" y="${L.back[1] + 7}" class="lbl">−</text></g>
       <g class="btn small-btn" data-btn="START"><circle class="shape" cx="${L.start[0]}" cy="${L.start[1]}" r="15"/><text x="${L.start[0]}" y="${L.start[1] + 7}" class="lbl">+</text></g>
       <rect class="deco" x="${L.capture[0] - 13}" y="${L.capture[1] - 13}" width="26" height="26" rx="6"/>`
    : pill("BACK", L.back[0], L.back[1], consoleId === "playstation" ? 18 : 40, consoleId === "playstation" ? 34 : 22) +
      pill("START", L.start[0], L.start[1], consoleId === "playstation" ? 18 : 40, consoleId === "playstation" ? 34 : 22);

  const touchpad = L.touchpad ? `<rect class="deco touchpad" x="424" y="186" width="152" height="112" rx="22"/>` : "";

  return `<svg viewBox="40 40 920 640" class="controller console-${consoleId}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c.name} controller">
    <defs>
      <linearGradient id="${uid}body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--body-top)"/><stop offset="1" stop-color="var(--body-bottom)"/>
      </linearGradient>
      <radialGradient id="${uid}sheen" cx="0.5" cy="0.15" r="0.7">
        <stop offset="0" stop-color="rgba(255,255,255,0.10)"/><stop offset="1" stop-color="rgba(255,255,255,0)"/>
      </radialGradient>
    </defs>
    <g class="btn trigger" data-btn="LEFT_TRIGGER"><rect class="shape" x="208" y="86" width="104" height="58" rx="22" transform="rotate(-11 260 115)"/><text x="258" y="112" class="lbl small" transform="rotate(-11 260 115)">${lab.LEFT_TRIGGER}</text></g>
    <g class="btn trigger" data-btn="RIGHT_TRIGGER"><rect class="shape" x="688" y="86" width="104" height="58" rx="22" transform="rotate(11 740 115)"/><text x="742" y="112" class="lbl small" transform="rotate(11 740 115)">${lab.RIGHT_TRIGGER}</text></g>
    <g class="btn bumper" data-btn="LEFT_SHOULDER"><rect class="shape" x="178" y="146" width="160" height="30" rx="15" transform="rotate(-11 258 161)"/><text x="256" y="166" class="lbl tiny strong" transform="rotate(-11 258 161)">${lab.LEFT_SHOULDER}</text></g>
    <g class="btn bumper" data-btn="RIGHT_SHOULDER"><rect class="shape" x="662" y="146" width="160" height="30" rx="15" transform="rotate(11 742 161)"/><text x="744" y="166" class="lbl tiny strong" transform="rotate(11 742 161)">${lab.RIGHT_SHOULDER}</text></g>
    <path class="body" d="${BODY}" fill="url(#${uid}body)"/>
    <path class="body-sheen" d="${BODY}" fill="url(#${uid}sheen)"/>
    ${touchpad}
    ${stick("LSTICK", "LEFT_THUMB", L.ls[0], L.ls[1], lab.LEFT_THUMB)}
    ${stick("RSTICK", "RIGHT_THUMB", L.rs[0], L.rs[1], lab.RIGHT_THUMB)}
    ${dpad(L.dpad[0], L.dpad[1])}
    <circle class="well" cx="${fx}" cy="${fy}" r="96"/>
    ${face}
    ${startBack}
    ${guide}
  </svg>`;
}

const ALL_BUTTONS = [
  "A", "B", "X", "Y", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
  "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
  "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER", "LEFT_THUMB", "RIGHT_THUMB",
  "START", "BACK", "GUIDE",
];

window.Controllers = { CONSOLES, renderController, buttonName, shortLabel, ALL_BUTTONS };
