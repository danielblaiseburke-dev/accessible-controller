// The words of the introduction, and where each console's shape leads. Used with 3D (scene.js) and without it (flat.js).
export const NAME = "Everplay";      // the only place the name is set
export const MOTTO = `${NAME} plays for all.`;      // Daniel's motto, word for word
export const CAPTIONS = [
  [.5, 4.1, "Play began as one light, and became many worlds.", "One small light scatters into six glowing glass worlds, shaped like game consoles."],
  [4.7, 8.1, "But every gate was made for the same pair of hands.", "A tall gate, locked by the outline of two hands. Every gate has the same lock."],
  [8.7, 12.1, "She knew every world by heart. No gate would open for her.", "A woman in a wheelchair grins and points, calling the moves for a friend."],
  [12.8, 16, "So she sent one word across the distance.", "On a plain of glass under the stars, a line of light runs out from her."],
  [16.4, 19.9, "Thousands answered. Where their paths met, the Evers woke.", "Lines of every colour cross, and tall figures of light rise."],
  [20.4, 23.6, "Nobody had to change. Together, they changed the gate.", "The six worlds join into one great open gate, with the people in front."],
  [24.9, 28, MOTTO, "The plain blooms into gardens and glass towers, and everyone goes in."],
];
export const STILLS = [[3.2, 4], [7, 4], [10.6, 4.2], [15, 4], [19, 4.2], [22.8, 4], [26.6, 4.4]];      // the calm version: a moment, and how long it stays
// Each console: its shape in the gate, and the first colours of its own opening
export const DOOR = { playstation: ["playstation", "#000208"], xbox: ["xbox", "#060c07", "#040805"], switch: ["switch", "#2d2d2d"], switch2: ["switch", "#101013"], gamecube: ["gamecube", "#000000"], n64: ["n64", "#4b4e5a", "#0d0e11"],
  gba: ["gameboy", "#fbfcff"], gbasp: ["gameboy", "#070b1c"], gbc: ["gameboy", "#f6f3e2"] };
export const door = (id) => DOOR[id] && [DOOR[id][1], DOOR[id][2] || DOOR[id][1]];

// The six shapes of the gate, round the hexagon, and the consoles each one stands for
export const SHAPES = ["gamecube", "xbox", "playstation", "switch", "n64", "gameboy"], RING = 2.15, VIEW = Math.tan(20 * Math.PI / 180);
export const group = (shape) => Object.keys(DOOR).filter((c) => DOOR[c][0] === shape);
// Where they are on the home page, in pixels: the same sums as the camera in scene.js
// (unit = pixels per step in the scene; the top shape stays just under the bar at the top of the page)
export const eye = (w, h) => h / 2 / (VIEW * Math.min(w / 5.35, h * .105)), lift = (w, h) => { const unit = h / 2 / (VIEW * eye(w, h)); return h / 2 - (w < 761 ? 70 : 84) - (RING + .62) * unit; };
export function spots(w, h) {
  const unit = h / 2 / (VIEW * eye(w, h));
  const list = SHAPES.map((id, i) => { const a = Math.PI * (i / 3 + 1 / 6); return { id, x: w / 2 + Math.cos(a) * RING * unit, y: h / 2 - Math.sin(a) * RING * unit - lift(w, h), r: .74 * unit }; });
  list.mid = { x: w / 2, y: h / 2 - lift(w, h), r: 1.4 * unit };      // where the one you point at goes
  return list;
}
// An opened shape: its consoles stand in the middle of the hexagon to choose from. A single one is the shape itself, larger.
export const PICK_Z = .6, picks = (n) => (n < 2 ? [[0, .25]] : n < 3 ? [[-.74, .22], [.74, .22]] : [[0, .98], [-.78, -.4], [.78, -.4]]);
export function pickSpots(n, w, h) {
  const e = eye(w, h), unit = h / 2 / (VIEW * e) * e / (e - PICK_Z);
  return picks(n).map(([x, y]) => ({ x: w / 2 + x * unit, y: h / 2 - y * unit - lift(w, h), r: (n < 2 ? 1.22 : .56) * unit }));
}
