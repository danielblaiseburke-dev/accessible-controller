// Everplay's home without 3D: a still picture of it, and a plain way into a console.
// Used where 3D can't start, or gives up. Same functions as scene.js, so nothing else needs to know.
import { NAME, MOTTO, door, group, spots as places, pickSpots } from "./story.js";
export { NAME, MOTTO, door, group };
export const flat = true, ready = Promise.resolve();

const pic = document.createElement("div"); pic.id = "everFlat"; document.querySelector("#skinBg").append(pic);
const show = () => { pic.style.backgroundImage = `url("${new URL(`stills/${innerWidth < innerHeight ? "tall" : "wide"}-home.jpg`, import.meta.url).href}")`; };
export function start() { show(); return Promise.resolve(); }      // the introduction needs 3D
export function skip() {}
export const home = show;
// The picture covers the window (cut at the sides or the bottom), so the shapes move with it.
export function spots() {
  const [w, h] = innerWidth < innerHeight ? [720, 1500] : [1280, 820], k = Math.max(innerWidth / w, innerHeight / h);
  return places(w, h).map((p) => ({ id: p.id, x: innerWidth / 2 + (p.x - w / 2) * k, y: p.y * k, r: p.r * k }));
}
// The consoles behind a shape: the page draws them itself here, as small pictures.
export function pick() {}
export function point() {}
export function optionSpots(n) {
  const [w, h] = innerWidth < innerHeight ? [720, 1500] : [1280, 820], k = Math.max(innerWidth / w, innerHeight / h);
  return pickSpots(n, w, h).map((p) => ({ x: innerWidth / 2 + (p.x - w / 2) * k, y: p.y * k, r: p.r * k }));
}
export function hold() {}
export function stop() {}
export function quiet() {}
// Into a console: its own colour opens from the middle of the gate, and closes again on the way back.
function round(id, from, to, s) {
  const el = document.createElement("div"), [a, b] = door(id); el.className = "ever-round"; el.style.cssText = `background:radial-gradient(farthest-corner,${a},${b});clip-path:circle(${from}% at 50% 30%);transition:clip-path ${s}s ease-in-out`;
  document.querySelector("#skinBg").append(el); void el.offsetWidth; el.style.clipPath = `circle(${to}% at 50% 30%)`;
  return new Promise((ok) => setTimeout(() => { ok(); setTimeout(() => el.remove(), 60); }, s * 1000));
}
export function enter(id) { return round(id, 0, 130, .9); }
export function leave(id) { show(); return round(id, 130, 0, .9); }
addEventListener("resize", () => { if (pic.style.backgroundImage) show(); });
