// Drawings for the story: the people, their rooms, and the two-hand lock. Plain canvas, drawn once into textures.
const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")] };
const limb = (g, w, ...p) => { g.lineWidth = w; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke() };
const curve = (g, w, x0, y0, x1, y1, x2, y2) => { g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x1, y1, x2, y2); g.stroke() };
const oval = (g, x, y, a, b, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill() };
const ring = (g, x, y, r, w) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke() };
const set = (g, c) => { g.fillStyle = g.strokeStyle = c };
const path = (g, d) => g.fill(new Path2D(d));
const LIGHT = Object.fromEntries(["metal", "hair", "legs", "shoe", "top", "top2", "skin"].map((k) => [k, "#fff"]));

// Each person stands on y = 0 and faces right. p = colours.
export const PEOPLE = {
  // A woman in a wheelchair, chin up, hands resting on her lap
  woman(g, p) {
    set(g, p.metal); limb(g, 6, -44, -104, -56, -206, -80, -212); limb(g, 6, 66, -100, 96, -30, 128, -28); ring(g, 92, -17, 14, 6);
    set(g, p.hair); path(g, "M-14-306C-40-300-46-262-40-232C-38-216-20-214-12-228L14-262L20-300Z");
    set(g, p.legs); limb(g, 40, -14, -122, 74, -128); limb(g, 29, 74, -126, 92, -50); set(g, p.shoe); limb(g, 19, 94, -38, 122, -35);
    set(g, p.top); path(g, "M-40-108C-46-160-44-214-22-234C-6-246 18-240 24-222C34-190 28-140 26-108Z");
    set(g, p.skin); limb(g, 17, 0, -236, 4, -262); oval(g, 10, -286, 25, 31, .08); path(g, "M31-294Q39-281 37-277L30-274Z");
    set(g, p.hair); path(g, "M34-302C30-326-2-330-16-312C-28-298-26-270-20-254C-10-262-6-280 0-292C12-290 26-294 34-302Z");
    const A = { point: [38, -196, 90, -226, 104, -233], wave: [48, -228, 68, -290, 72, -308] }[p.pose] || [8, -158, 58, -150, 70, -149];
    set(g, p.top2); limb(g, 23, -4, -214, A[0], A[1]); limb(g, 20, A[0], A[1], A[2], A[3]); set(g, p.skin); oval(g, A[4], A[5], 12, 10); if (p.pose === "point") limb(g, 7, A[4], A[5], 124, -243);
    set(g, p.metal); ring(g, -4, -70, 66, 8); ring(g, -4, -70, 54, 3); for (let i = 0; i < 9; i++) { const a = i * .698 + .2; limb(g, 1.6, -4, -70, -4 + Math.cos(a) * 62, -70 + Math.sin(a) * 62) } oval(g, -4, -70, 8, 8);
    if (p.face) { set(g, p.face); oval(g, 24, -290, 2.6, 3.4); curve(g, 2.4, 17, -300, 23, -304, 30, -301); set(g, "#fff"); path(g, "M12-274Q24-270 33-276Q29-259 19-261Q13-264 12-274Z"); set(g, "#8a4a44"); curve(g, 1.8, 12, -274, 23, -270, 33, -276) }
  },
  // A man with a crutch
  man(g, p) {
    set(g, p.metal); limb(g, 7, 50, 0, 34, -196); limb(g, 7, 38, -140, 60, -142);
    set(g, p.legs); limb(g, 34, -10, -170, -22, -90, -28, -14); limb(g, 34, 8, -170, 14, -88, 12, -14); set(g, p.shoe); limb(g, 19, -28, -9, -8, -8); limb(g, 19, 12, -9, 34, -8);
    set(g, p.top); path(g, "M-34-160C-42-220-46-280-30-304C-12-320 18-318 28-300C40-262 34-210 30-160Z");
    set(g, p.skin); limb(g, 19, -2, -306, 0, -332); oval(g, 4, -354, 26, 32); path(g, "M27-360Q35-348 33-344L26-341Z");
    set(g, p.hair); path(g, "M30-368C24-394-12-396-22-374C-28-360-26-342-20-330C-14-340-12-354-6-362C8-358 22-360 30-368Z"); path(g, "M-10-338C-8-322 8-316 22-324C28-330 28-338 26-340C14-334 0-334-10-338Z");
    set(g, p.top2); limb(g, 24, 2, -286, 20, -226, 52, -146); set(g, p.skin); oval(g, 55, -142, 11, 10);
  },
  // A child sitting on the ground, looking up
  child(g, p) {
    set(g, p.legs); limb(g, 27, -24, -16, 32, -46); limb(g, 23, 32, -46, 52, -10); set(g, p.shoe); limb(g, 15, 54, -8, 70, -8);
    set(g, p.top); path(g, "M-48-6C-54-60-44-108-26-118C-10-124 6-116 8-100C14-60 4-20-2-4Z");
    set(g, p.skin); limb(g, 14, -14, -118, -11, -134); oval(g, -6, -160, 27, 30, -.12); path(g, "M17-169Q24-161 22-157L17-154Z");
    set(g, p.hair); path(g, "M20-176C16-204-26-206-36-182C-42-162-36-144-28-136C-24-150-20-164-12-172C0-168 12-170 20-176Z");
    set(g, p.top2); limb(g, 18, -16, -102, 6, -66, 34, -58); set(g, p.skin); oval(g, 38, -57, 8, 8);
  },
  // A person with a white cane
  cane(g, p) {
    set(g, p.metal); limb(g, 5, 44, -166, 116, 0);
    set(g, p.legs); path(g, "M-34-190C-44-120-46-70-50-40L40-40C34-90 34-140 26-190Z"); limb(g, 20, -20, -40, -20, -12); limb(g, 20, 16, -40, 18, -12); set(g, p.shoe); limb(g, 16, -20, -8, -2, -8); limb(g, 16, 18, -8, 36, -8);
    set(g, p.top); path(g, "M-32-180C-38-230-38-274-24-290C-8-302 14-300 22-286C32-250 30-214 28-180Z");
    set(g, p.skin); limb(g, 16, -2, -292, 0, -314); oval(g, 4, -336, 24, 30); path(g, "M26-342Q33-331 31-327L25-324Z"); set(g, p.hair); oval(g, -14, -362, 17, 16); path(g, "M28-348C24-374-10-376-19-354C-24-338-20-322-14-314C-10-326-8-336-2-344C10-340 22-342 28-348Z");
    set(g, p.top2); limb(g, 21, 0, -272, 12, -216, 44, -170); set(g, p.skin); oval(g, 46, -168, 10, 9);
  },
  // An older person with a walking frame
  walker(g, p) {
    set(g, p.metal); limb(g, 6, 34, -158, 24, 0); limb(g, 6, 58, -158, 92, -10); limb(g, 6, 24, -158, 74, -158); limb(g, 4, 30, -80, 74, -80); ring(g, 92, -9, 7, 5);
    set(g, p.legs); limb(g, 32, -26, -156, -22, -82, -32, -14); limb(g, 32, -14, -156, 4, -84, -4, -14); set(g, p.shoe); limb(g, 18, -32, -9, -12, -8); limb(g, 18, -4, -9, 16, -8);
    set(g, p.top); path(g, "M-50-146C-56-200-40-256-18-276C-2-288 22-280 26-264C30-226 10-180 4-146Z");
    set(g, p.skin); limb(g, 17, 8, -274, 16, -292); oval(g, 22, -314, 24, 29, .15); path(g, "M43-316Q50-305 48-301L41-299Z"); set(g, p.hair); path(g, "M46-322C44-350 8-354-2-332C-8-316-4-300 2-292C6-304 10-314 16-322C28-316 40-318 46-322Z");
    set(g, p.top2); limb(g, 22, 4, -252, 14, -200, 48, -166); set(g, p.skin); oval(g, 50, -163, 10, 9);
  },
  // A person with a running-blade leg, one hand raised a little
  blade(g, p) {
    set(g, p.legs); limb(g, 32, -8, -170, -20, -92, -26, -14); limb(g, 32, 8, -170, 20, -104); set(g, p.shoe); limb(g, 18, -26, -9, -6, -8);
    set(g, p.metal); limb(g, 12, 20, -100, 20, -76); curve(g, 8, 20, -78, -14, -34, 22, -6); limb(g, 8, 22, -5, 40, -5);
    set(g, p.top); path(g, "M-30-160C-38-220-40-276-26-298C-10-312 16-310 24-294C36-256 32-210 28-160Z");
    set(g, p.skin); limb(g, 17, -2, -300, 0, -324); oval(g, 4, -346, 25, 31); path(g, "M27-352Q34-341 32-337L26-334Z"); set(g, p.hair); for (const [x, y, r] of [[-16, -362, 15], [-4, -376, 16], [14, -376, 14], [-22, -346, 12], [-18, -332, 10]]) oval(g, x, y, r, r);
    set(g, p.top2); limb(g, 22, 0, -280, 26, -234, 62, -258); set(g, p.skin); oval(g, 66, -262, 10, 11);
  },
  // Her brother, hurrying to walk beside her
  brother(g, p) {
    set(g, p.legs); limb(g, 32, -6, -176, 40, -112, 34, -34); limb(g, 32, -10, -172, -34, -98, -82, -66); set(g, p.shoe); limb(g, 18, 34, -24, 56, -18); limb(g, 18, -86, -64, -92, -46);
    set(g, p.top); path(g, "M-32-164C-34-220-28-274-8-300C8-312 34-306 40-290C46-250 34-206 22-162Z");
    set(g, p.skin); limb(g, 18, 14, -302, 20, -326); oval(g, 26, -348, 25, 31, .08); path(g, "M50-354Q57-343 55-339L49-336Z"); set(g, p.hair); path(g, "M54-360C50-388 14-392 2-370C-6-354-2-338 4-330C10-338 12-350 18-358C32-354 46-354 54-360Z");
    set(g, p.top2); limb(g, 22, 22, -282, 44, -232, 84, -250); limb(g, 20, 6, -280, -30, -246, -44, -204); set(g, p.skin); oval(g, 90, -253, 10, 9);
  },
};
// All side by side as white shapes: figures of light on the plain
export const KIND = ["woman", "man", "child", "cane", "walker", "blade", "brother", "wave"];
export function peopleSheet() {
  const [c, g] = cv(256 * 8, 420);
  KIND.forEach((k, i) => { g.save(); g.translate(i * 256 + 112, 408); k === "wave" ? PEOPLE.woman(g, { ...LIGHT, pose: k }) : PEOPLE[k](g, LIGHT); g.restore() });
  return c;
}

const grad = (g, x0, y0, x1, y1, ...s) => { const q = g.createLinearGradient(x0, y0, x1, y1); s.forEach((c, i) => q.addColorStop(i / (s.length - 1), c)); return q };
const glow = (g, x, y, r, c) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2) };
const pad = (g, x, y, s, c1, c2) => { g.save(); g.translate(x, y); g.scale(s, s); set(g, c1); path(g, "M-34-14C-50-14-58 14-52 26C-46 34-36 24-26 14L26 14C36 24 46 34 52 26C58 14 50-14 34-14Z"); set(g, c2); oval(g, -32, -1, 7, 7); oval(g, 32, -1, 7, 7); limb(g, 3, -8, -5, 8, -5); g.restore() };


// Her room: warm and lived in. Nobody here is sad: what does not fit is the gate.
export const ROOMS = [
  // She knows this game by heart: she points and calls the moves while a friend holds the controller
  () => { const [c, g] = cv(1000, 720);
    g.fillStyle = grad(g, 0, 0, 1000, 0, "#7a4a38", "#8f5a3f", "#5f3a33"); g.fillRect(0, 0, 1000, 570); g.fillStyle = grad(g, 0, 570, 0, 720, "#5a382d", "#3a241f"); g.fillRect(0, 570, 1000, 150);
    glow(g, 90, 120, 420, "rgba(255,196,120,.55)"); set(g, "#ffdca4"); path(g, "M50 90L130 90L152 158L28 158Z"); set(g, "#4a2c25"); limb(g, 7, 90, 158, 90, 570);
    g.fillStyle = "#2c1b1b"; g.fillRect(470, 60, 470, 290); g.save(); g.beginPath(); g.rect(484, 74, 442, 262); g.clip(); g.fillStyle = grad(g, 0, 74, 0, 336, "#5aa9c9", "#bfe0d2"); g.fillRect(484, 74, 442, 262); set(g, "#fff0c4"); oval(g, 850, 125, 24, 24); set(g, "#4d9a86"); path(g, "M484 270L590 170L690 270L790 190L926 300L926 340L484 340Z"); set(g, "#2f7a5c"); g.fillRect(484, 290, 180, 50); g.fillRect(740, 290, 190, 50); set(g, "#d98544"); g.fillRect(676, 236, 52, 16); set(g, "#f7f2e4"); oval(g, 664, 182, 10, 11); limb(g, 14, 660, 200, 656, 214); limb(g, 7, 656, 216, 642, 226); limb(g, 7, 658, 216, 670, 228); limb(g, 6, 660, 202, 678, 194); set(g, "#ffd35c"); for (const [x, y] of [[702, 160], [734, 150], [766, 160]]) oval(g, x, y, 8, 8); g.restore();
    glow(g, 700, 260, 380, "rgba(160,220,215,.20)");
    set(g, "#a5563f"); path(g, "M600 720L600 530C600 496 640 486 700 486L1000 486L1000 720Z"); set(g, "#b8654a"); path(g, "M560 720L560 590C560 556 630 556 630 590L630 720Z");
    g.save(); g.translate(806, 470); set(g, "#2f6f73"); path(g, "M-86 110C-92 20-60-20 0-24C60-20 92 20 86 110Z"); set(g, "#c08a6a"); limb(g, 30, -4, -40, -4, -20); set(g, "#a8794f"); oval(g, -4, -78, 44, 50); set(g, "#3b2320"); path(g, "M46-70C54-138-30-154-48-104C-58-70-46-44-30-34C-34-52-32-66-24-74C-4-66 26-66 46-70Z"); path(g, "M-30-34C0-20 34-26 42-50L46-74L-24-76Z"); set(g, "#3a8086"); limb(g, 32, -72, 16, -104, 70, -128, 78); set(g, "#a8794f"); oval(g, -140, 76, 15, 13); g.restore(); pad(g, 646, 546, .82, "#f0e6d6", "#7a5a48");
    g.fillStyle = "rgba(30,14,10,.4)"; oval(g, 270, 646, 200, 20); g.save(); g.translate(262, 644); g.scale(1.46, 1.46); PEOPLE.woman(g, { metal: "#c9b7a6", hair: "#2a1a1c", legs: "#4b4560", shoe: "#2a2030", top: "#c25573", top2: "#d56a87", skin: "#d9a07e", face: "#2a1a1c", pose: "point" }); g.restore();
    return c },
];

// The lock: the outline of two hands, always the same two
function handShape(g, grow) {
  const f = [[-46, -60, -66, -128], [-18, -72, -24, -160], [12, -72, 16, -156], [40, -60, 52, -128], [52, 6, 96, -44]];
  for (const [a, b, x, y] of f) limb(g, 26 + grow, a, b, x, y); for (let y = -28; y <= 30; y += 2) limb(g, 62 + grow, -24 + (y + 28) * .12, y, 22 - (y + 28) * .12, y);
}
export function lockSheet() {      // left half: the outline. right half: the hands that fit it
  const [c, g] = cv(1024, 512);
  for (const fill of [0, 1]) for (const s of [-1, 1]) {
    const [t, q] = cv(256, 512); q.translate(128, 300); q.scale(-s * .98, .98); q.rotate(-s * 0); set(q, "#fff");
    handShape(q, 0); if (!fill) { q.globalCompositeOperation = "destination-out"; handShape(q, -9) }
    g.drawImage(t, fill * 512 + (s < 0 ? 0 : 256), 0);
  }
  return c;
}
