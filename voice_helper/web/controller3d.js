// <controller-3d>: a 3D controller the player can turn in every direction.
//
// The model is built from the 2D drawing in controllers.js: each outline (body, panels, buttons) is
// traced from the SVG and given depth, and each button's own drawing (letters, symbols) is printed on
// its top. Nothing here copies a console maker's model or logo, and a restyled drawing restyles the model.
//
// Turning: drag (mouse, touch or pen), the turn buttons under the view, or pinch / Ctrl+wheel to zoom.
// Double-click the empty space to reset. "Reduce motion" in Windows makes every turn instant.
import * as THREE from "./lib/three/three.module.min.js";

const C = window.Controllers;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const BLACK = new THREE.Color(0, 0, 0);
const FRONT = 0.52;                 // z of the body's front face
const TURN = Math.PI / 6;           // one press of a turn button
const HOME = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.36, 0, 0));   // a little from above

function cssColor(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return new THREE.Color(v || fallback);
}

// "rgb(1, 2, 3)" / "rgba(1, 2, 3, .5)" / "#abc" -> [THREE.Color, alpha], or null for "none" and gradients
function parseColor(s) {
  if (!s || s === "none" || s.startsWith("url")) return null;
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    const c = new THREE.Color().setRGB(p[0] / 255, p[1] / 255, p[2] / 255, THREE.SRGBColorSpace);
    return [c, p.length > 3 ? p[3] : 1];
  }
  try { return [new THREE.Color(s), 1]; } catch { return null; }
}

// ---------------------------------------------------------------- reading the drawing
// SVG units -> 3D units: 100 SVG px = 1 unit, centred on the drawing, y up.
const to3 = (x, y) => new THREE.Vector2((x - 500) / 100, (360 - y) / 100);

function rootMatrix(svg, el) {
  return svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
}

function outline(el, m) {
  const len = el.getTotalLength();
  const n = Math.max(40, Math.min(260, Math.round(len / 2.5)));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p = el.getPointAtLength((len * i) / n);
    const q = new DOMPoint(p.x, p.y).matrixTransform(m);
    const v = to3(q.x, q.y);
    if (!pts.length || pts[pts.length - 1].distanceToSquared(v) > 1e-8) pts.push(v);
  }
  return pts;
}

// Straight-line paths only (the stick arrows): the corner points, in 3D units.
function polyline(el, m) {
  const nums = (el.getAttribute("d") || "").match(/-?\d*\.?\d+/g) || [];
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const q = new DOMPoint(Number(nums[i]), Number(nums[i + 1])).matrixTransform(m);
    pts.push(to3(q.x, q.y));
  }
  return pts;
}

function bounds(pts) {
  const b = new THREE.Box2();
  pts.forEach((p) => b.expandByPoint(p));
  return b;
}

function inside(p, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

const STYLE_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
  "stroke-linejoin", "opacity", "font-family", "font-size", "font-weight", "text-anchor", "dominant-baseline"];

// A button's own drawing (its shape, letter or symbol) as a picture, to print on its top.
function drawingImage(svg, g, box, defs = "") {
  const clone = g.cloneNode(true);
  const src = [g, ...g.querySelectorAll("*")];
  const dst = [clone, ...clone.querySelectorAll("*")];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    dst[i].setAttribute("style", STYLE_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";"));
  });
  const pm = rootMatrix(svg, g.parentNode);
  const pad = 2;
  const x = box.x - pad, y = box.y - pad, w = box.w + 2 * pad, h = box.h + 2 * pad;
  const scale = 320 / Math.max(w, h);
  const W = Math.max(8, Math.round(w * scale)), H = Math.max(8, Math.round(h * scale));
  const body = new XMLSerializer().serializeToString(clone);
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${x} ${y} ${w} ${h}">${defs}` +
    `<g transform="matrix(${pm.a} ${pm.b} ${pm.c} ${pm.d} ${pm.e} ${pm.f})">${body}</g></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
  return { img, W, H, rect: { x, y, w, h } };
}

// The colour an element is painted with. Gradients give their middle colour, and their first and
// last colours for shells shaded top to bottom. Returns null for no paint.
function paintOf(svg, el, prop = "fill") {
  const attr = el.getAttribute(prop);
  const cs = getComputedStyle(el);
  const v = cs.getPropertyValue(prop).trim();
  if (attr === "none" || !v || v === "none") return null;
  // an unset fill is black by default; the drawings never rely on that, so treat it as no fill
  if (prop === "fill" && attr === null && v === "rgb(0, 0, 0)" && !(el.getAttribute("style") || "").includes("fill")) return null;
  let alpha = (parseFloat(cs.opacity) || 1) * (parseFloat(cs.getPropertyValue(`${prop}-opacity`)) || 1);
  if (v.startsWith("url")) {
    const id = (v.match(/#([^"')]+)/) || [])[1];
    const grad = id && svg.querySelector(`#${CSS.escape(id)}`);
    const stops = grad ? [...grad.querySelectorAll("stop")].map((st) => {
      const sc = getComputedStyle(st);
      const c = parseColor(sc.stopColor || st.getAttribute("stop-color"));
      return c && { off: parseFloat(st.getAttribute("offset")) || 0, color: c[0], a: c[1] * (parseFloat(sc.stopOpacity) || 1) };
    }).filter(Boolean) : [];
    if (!stops.length) return null;
    const mid = stops.reduce((a, st) => (Math.abs(st.off - 0.5) < Math.abs(a.off - 0.5) ? st : a));
    return { color: mid.color, top: stops[0].color, bottom: stops[stops.length - 1].color, alpha: alpha * mid.a };
  }
  const c = parseColor(v);
  if (!c) return null;
  return { color: c[0], top: c[0], bottom: c[0], alpha: alpha * c[1] };
}

const SHADOW = /soft|ground|drop|shadow/i;

// Everything the 3D model needs, read from the 2D drawing while it sits off screen.
function readDrawing(consoleId) {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-4000px;top:0;width:920px;height:640px;visibility:hidden;pointer-events:none;contain:strict";
  host.innerHTML = C.renderController(consoleId);
  document.body.appendChild(host);
  const svg = host.querySelector("svg");
  const out = { body: null, shells: [], decals: [], lines: [], buttons: [] };
  const defs = [...svg.querySelectorAll("defs")].map((d) => new XMLSerializer().serializeToString(d)).join("");
  try {
    // Shells: the biggest is the controller body; others (Joy-Cons) sit on it.
    const shells = [...svg.querySelectorAll(".body")].filter((el) => !el.closest(".btn")).map((el) => {
      const pts = outline(el, rootMatrix(svg, el));
      const b = bounds(pts);
      const p = paintOf(svg, el) || { color: new THREE.Color(0x2a2c30), top: new THREE.Color(0x303338), bottom: new THREE.Color(0x1c1e21) };
      return { pts, top: p.top, bottom: p.bottom, area: (b.max.x - b.min.x) * (b.max.y - b.min.y) };
    }).sort((a, b) => b.area - a.area);
    out.body = shells[0] || null;
    out.shells = shells.slice(1);

    for (const el of svg.querySelectorAll("path, rect, circle, ellipse, polygon")) {
      if (el.closest(".btn") || el.closest("defs") || el.closest("clipPath") || el.closest("mask")) continue;
      const cls = el.classList;
      if (cls.contains("body") || cls.contains("body-sheen") || cls.contains("body-rim") || cls.contains("ground")) continue;
      const filter = el.getAttribute("filter") || "";
      if (SHADOW.test(filter)) continue;
      const fill = paintOf(svg, el, "fill");
      if (fill && fill.alpha >= 0.04) {
        out.decals.push({ pts: outline(el, rootMatrix(svg, el)), color: fill.color, alpha: Math.min(1, fill.alpha), kind: cls[0] || "" });
        continue;
      }
      const stroke = paintOf(svg, el, "stroke");
      const width = parseFloat(getComputedStyle(el).strokeWidth) || 1;
      if (!stroke || stroke.alpha < 0.3 || width < 1.8) continue;
      const closed = el.tagName === "circle" || el.tagName === "ellipse" || el.tagName === "rect" || /z\s*$/i.test(el.getAttribute("d") || "");
      out.lines.push({ pts: outline(el, rootMatrix(svg, el)), color: stroke.color, alpha: stroke.alpha, width, closed, glow: /glow/i.test(filter) });
    }

    for (const g of svg.querySelectorAll(".btn[data-btn]")) {
      const b = g.dataset.btn;
      const cls = g.classList;
      const shape = g.querySelector(".shape");
      if (!shape) continue;
      const m = rootMatrix(svg, shape);
      const item = { b, kind: "button", cls: [...cls] };
      if (cls.contains("dir")) {
        item.kind = "arrow";
        item.pts = polyline(shape, m);
        const hit = g.querySelector(".hit");
        item.hit = hit ? bounds(outline(hit, rootMatrix(svg, hit))) : bounds(item.pts);
        const st = paintOf(svg, shape, "stroke");
        item.color = st ? [st.color, st.alpha] : [new THREE.Color(0xffffff), 0.3];
        item.width = (parseFloat(getComputedStyle(shape).strokeWidth) || 3) / 100;
      } else if (cls.contains("stick-cap")) {
        item.kind = "stick";
        item.pts = outline(shape, m);
        item.color = paintOf(svg, shape)?.color || new THREE.Color(0x26292d);
        const ring = g.querySelector(".cap-ring") || [...g.querySelectorAll("circle")].find((c) => c !== shape && paintOf(svg, c, "stroke"));
        const rs = ring && paintOf(svg, ring, "stroke");
        item.ring = rs ? rs.color : null;
      } else {
        item.pts = outline(shape, m);
        item.color = paintOf(svg, shape)?.color || new THREE.Color(0x222222);
        const glow = g.querySelector(".guide-glow");
        if (glow) item.glow = { pts: outline(glow, rootMatrix(svg, glow)), color: (() => { const p = paintOf(svg, glow); return p && [p.color, p.alpha]; })() };
        // The picture printed on top covers the whole drawn group (shape, letter, symbol).
        const gb = g.getBBox();
        const gm = rootMatrix(svg, g);
        const corners = [[gb.x, gb.y], [gb.x + gb.width, gb.y], [gb.x, gb.y + gb.height], [gb.x + gb.width, gb.y + gb.height]]
          .map(([x, y]) => new DOMPoint(x, y).matrixTransform(gm));
        const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
        const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
        item.picture = drawingImage(svg, g, box, defs);
      }
      out.buttons.push(item);
    }
  } finally {
    host.remove();
  }
  return out;
}

// ---------------------------------------------------------------- building the model
// Extruded outline whose edges are rounded and smooth (vertices merged so the bevel shades softly).
function smoothSlab(pts, depth, bevel, segments = 10) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: segments, curveSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  const pos = g.attributes.position;
  const map = new Map(), verts = [], index = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${Math.round(x * 2e3)},${Math.round(y * 2e3)},${Math.round(z * 2e3)}`;
    let j = map.get(k);
    if (j === undefined) { j = verts.length / 3; map.set(k, j); verts.push(x, y, z); }
    index.push(j);
  }
  g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  out.setIndex(index);
  out.computeVertexNormals();
  return out;
}

// Extruded outline for buttons: front cap (index 0) can carry the button's printed drawing.
function capSlab(pts, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 1,
  });
  // Only the front cap shows the printed drawing: move the back cap's picture coordinates off the
  // picture, so it takes the plain button colour instead of a mirrored label.
  const cap = g.groups.find((gr) => gr.materialIndex === 0);
  if (cap) {
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = cap.start; i < cap.start + cap.count; i++) if (pos.getZ(i) < depth / 2) uv.setXY(i, -100, -100);
    uv.needsUpdate = true;
  }
  return g;   // spans z = -bevel .. depth + bevel
}

function plastic(color, opts = {}) {
  const lum = color.r * 0.3 + color.g * 0.59 + color.b * 0.11;
  return new THREE.MeshPhysicalMaterial({
    color, roughness: opts.roughness ?? (lum > 0.45 ? 0.38 : 0.55), metalness: 0,
    clearcoat: opts.clearcoat ?? 0.35, clearcoatRoughness: 0.45, ...opts.extra,
  });
}

function blend(under, over, alpha) {
  return under.clone().lerp(over, Math.max(0, Math.min(1, alpha)));
}

// Consoles with a sculpted shell (built offline from photos and the app's drawing, see
// scripts/make_shell.py). Their outline matches the drawing, so the drawn buttons sit on it.
const SHAPES_VERSION = "3";   // bump when the shapes change, so no old copy is used from a cache
const SHELLS = { playstation: "shapes/playstation.json", xbox: "shapes/xbox.json", switch: "shapes/switch.json", switch2: "shapes/switch2.json" };

function b64array(Type, s) {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
}

async function loadShell(consoleId) {
  const rel = SHELLS[consoleId];
  if (!rel) return null;
  try {
    const r = await fetch(new URL(`${rel}?v=${SHAPES_VERSION}`, import.meta.url));
    if (!r.ok) return null;
    const j = await r.json();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(b64array(Float32Array, j.position), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(b64array(Float32Array, j.normal), 3));
    if (j.color) g.setAttribute("color", new THREE.BufferAttribute(b64array(Float32Array, j.color), 3));
    g.setIndex(new THREE.BufferAttribute(b64array(Uint32Array, j.index), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    let mask = null;
    if (j.mask) {
      const img = new Image();
      img.src = "data:image/png;base64," + j.mask.png;
      await img.decode();
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.NoColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      mask = { ...j.mask, texture: tex };
    }
    return { geometry: g, front: j.front, back: j.back, bend: j.bend || 0, bumper: j.bumper ?? 0.6, trigger: j.trigger ?? 1.45, colors: j.colors, height: j.height, mask };
  } catch (err) {
    console.warn("shell model not loaded, using the drawn shape", err);
    return null;
  }
}

// The shell's front surface as a grid of heights (from its forward-facing vertices), filled outwards
// past the rim so lookups near the edge stay sensible.
function heightMap(shell) {
  let h, nx, ny, x0, y0, cell;
  if (shell.height) {
    // measured exactly when the shape was made
    ({ nx, ny, x0, y0, cell } = shell.height);
    h = b64array(Float32Array, shell.height.z).map((v) => (Number.isNaN(v) ? -Infinity : v));
  } else {
    const geo = shell.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, bb = geo.boundingBox;
    cell = 0.05;
    nx = Math.ceil((bb.max.x - bb.min.x) / cell) + 3; ny = Math.ceil((bb.max.y - bb.min.y) / cell) + 3;
    x0 = bb.min.x - cell; y0 = bb.min.y - cell;
    h = new Float32Array(nx * ny).fill(-Infinity);
    for (let i = 0; i < pos.count; i++) {
      if (nor.getZ(i) < 0.05) continue;
      const k = Math.round((pos.getY(i) - y0) / cell) * nx + Math.round((pos.getX(i) - x0) / cell);
      if (pos.getZ(i) > h[k]) h[k] = pos.getZ(i);
    }
  }
  for (let pass = 0; pass < 400; pass++) {           // fill gaps from the neighbours
    let empty = 0;
    const next = h.slice();
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x;
      if (h[k] > -Infinity) continue;
      let sum = 0, n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue;
        const v = h[Y * nx + X];
        if (v > -Infinity) { sum += v; n++; }
      }
      if (n) next[k] = sum / n; else empty++;
    }
    h = next;
    if (!empty) break;
  }
  const g = (x, y) => h[Math.min(ny - 1, Math.max(0, y)) * nx + Math.min(nx - 1, Math.max(0, x))];
  return {
    at(px, py) {
      const fx = (px - x0) / cell, fy = (py - y0) / cell;
      const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      return (g(ix, iy) * (1 - tx) + g(ix + 1, iy) * tx) * (1 - ty) + (g(ix, iy + 1) * (1 - tx) + g(ix + 1, iy + 1) * tx) * ty;
    },
  };
}

// A grid over a panel's box, lying on the surface (u, v run over the box, for the outline mask).
function skin(pts, hm, lift) {
  const b = bounds(pts);
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  const geo = new THREE.PlaneGeometry(w, h, Math.max(2, Math.ceil(w / 0.05)), Math.max(2, Math.ceil(h / 0.05)));
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (b.min.x + b.max.x) / 2, y = pos.getY(i) + (b.min.y + b.max.y) / 2;
    pos.setXYZ(i, x, y, hm.at(x, y) + lift);
  }
  geo.computeVertexNormals();
  return geo;
}

// The panel's outline as a white-on-black mask over its box.
function outlineMask(pts) {
  const b = bounds(pts);
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  const k = 512 / Math.max(w, h);
  const cv = document.createElement("canvas");
  cv.width = Math.max(8, Math.ceil(w * k)); cv.height = Math.max(8, Math.ceil(h * k));
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#fff"; ctx.beginPath();
  pts.forEach((p, i) => { const X = (p.x - b.min.x) / w * cv.width, Y = (b.max.y - p.y) / h * cv.height; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
  ctx.closePath(); ctx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// Two-tone like the real pad: the front panel is dark where the mask says so and in front of the
// seam; the grip tips are dark underneath; the rest is white. Done per pixel so the edge stays crisp.
function paintShell(mat, m, colors, track) {
  track(m.texture);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uMask: { value: m.texture },
      uBox: { value: new THREE.Vector4(m.x0, m.x1, m.y0, m.y1) },
      uZ: { value: new THREE.Vector3(m.z0, m.z1, m.tipY) },
      uLight: { value: colors.base },
      uDark: { value: colors.left },
      uRight: { value: colors.right },
    });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShellPos;\nvarying vec3 vShellN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShellPos = position;\nvShellN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uMask;\nuniform vec4 uBox;\nuniform vec3 uZ;\nuniform vec3 uLight;\nuniform vec3 uDark;\nuniform vec3 uRight;\nvarying vec3 vShellPos;\nvarying vec3 vShellN;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 muv = vec2((vShellPos.x - uBox.x) / (uBox.y - uBox.x), (vShellPos.y - uBox.z) / (uBox.w - uBox.z));
        vec4 mk = texture2D(uMask, muv);
        float seam = mix(uZ.x, uZ.y, mk.g);
        float front = smoothstep(seam - 0.02, seam + 0.02, vShellPos.z);
        float tip = (1.0 - smoothstep(uZ.z - 0.03, uZ.z + 0.03, vShellPos.y)) * (1.0 - smoothstep(-0.4, -0.2, normalize(vShellN).y));
        float dark = max(smoothstep(0.4, 0.6, mk.r) * front, tip);
        float right = smoothstep(0.4, 0.6, mk.b) * front * (1.0 - dark);
        diffuseColor.rgb = mix(mix(uLight, uDark, dark), uRight, right);`);
  };
}

function buildModel(consoleId, shell = null) {
  const d = readDrawing(consoleId);
  const group = new THREE.Group();
  const parts = new Map();
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const pending = [];

  // Body: one rounded shell, coloured top to bottom like the drawing's gradient.
  let bodyBox = new THREE.Box2(new THREE.Vector2(-4, -3), new THREE.Vector2(4, 2));
  const bodyColorAt = (y) => {
    if (!d.body) return new THREE.Color(0x2a2c30);
    const t = (bodyBox.max.y - y) / Math.max(0.01, bodyBox.max.y - bodyBox.min.y);
    return d.body.top.clone().lerp(d.body.bottom, Math.max(0, Math.min(1, t)));
  };
  let shellMesh = null;
  if (d.body) bodyBox = bounds(d.body.pts);
  if (shell) {
    const mat = track(new THREE.MeshPhysicalMaterial({ vertexColors: !shell.mask, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
    if (shell.mask) {
      // colours: the shape's own, or the drawing's (body, then the left and right shells such as Joy-Cons)
      const mid = (p) => p.top.clone().lerp(p.bottom, 0.5);
      const side = [...d.shells].sort((a, b) => bounds(a.pts).getCenter(new THREE.Vector2()).x - bounds(b.pts).getCenter(new THREE.Vector2()).x);
      const fixed = shell.colors && shell.colors !== "drawing" ? shell.colors : null;
      const base = fixed ? new THREE.Color(...fixed.base) : d.body ? mid(d.body) : new THREE.Color(0x2a2c30);
      const left = fixed ? new THREE.Color(...fixed.left) : side[0] ? mid(side[0]) : base;
      const right = fixed ? new THREE.Color(...(fixed.right || fixed.left)) : side[1] ? mid(side[1]) : left;
      paintShell(mat, shell.mask, { base, left, right }, track);
    }
    shellMesh = new THREE.Mesh(track(shell.geometry), mat);
    group.add(shellMesh);
  } else if (d.body) {
    const geo = track(smoothSlab(d.body.pts, 0.44, 0.3));
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const c = bodyColorAt(pos.getY(i));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = track(plastic(new THREE.Color(1, 1, 1), { extra: { vertexColors: true } }));
    const lum = d.body.top.r * 0.3 + d.body.top.g * 0.59 + d.body.top.b * 0.11;
    mat.roughness = lum > 0.45 ? 0.36 : 0.58;
    group.add(new THREE.Mesh(geo, mat));

    // Grips: rounded handles on the back, where the drawing's outline reaches lowest on each side.
    const gripMat = track(plastic(bodyColorAt(bodyBox.min.y + 0.8)));
    gripMat.roughness = mat.roughness + 0.05;
    const backMat = track(plastic(bodyColorAt((bodyBox.min.y + bodyBox.max.y) / 2)));
    backMat.roughness = mat.roughness + 0.04;
    for (const side of [-1, 1]) {
      const half = d.body.pts.filter((p) => p.x * side > 0.8);
      if (!half.length) continue;
      const low = half.reduce((a, p) => (p.y < a.y ? p : a));
      if (low.y > bodyBox.min.y + 0.6) continue;
      const geoG = track(new THREE.SphereGeometry(1, 40, 28));
      const grip = new THREE.Mesh(geoG, gripMat);
      grip.scale.set(0.82, 1.3, 0.5);
      grip.position.set(low.x - side * 0.18, low.y + 1.18, -0.3);
      grip.rotation.z = side * 0.32;
      group.add(grip);
    }
    // A gently rounded back.
    const backGeo = track(new THREE.SphereGeometry(1, 48, 24));
    const back = new THREE.Mesh(backGeo, backMat);
    const bw = (bodyBox.max.x - bodyBox.min.x) * 0.3;
    back.scale.set(bw, 1.0, 0.24);
    back.position.set(0, bodyBox.max.y - 1.35, -0.4);
    group.add(back);
  }

  const raised = [];     // [polygon, height above the surface] for placing parts on the right surface
  // The front surface: a height map of the sculpted shell where there is one, so every part sits on it.
  const hm = shellMesh ? heightMap(shell) : null;
  const baseAt = (p) => (hm ? hm.at(p.x, p.y) : FRONT);
  const Z = new THREE.Vector3(0, 0, 1);
  const normalAt = (p) => {
    if (!hm) return Z.clone();
    const h = 0.14;
    const gx = (hm.at(p.x + h, p.y) - hm.at(p.x - h, p.y)) / (2 * h);
    const gy = (hm.at(p.x, p.y + h) - hm.at(p.x, p.y - h)) / (2 * h);
    const n = new THREE.Vector3(-gx, -gy, 1).normalize();
    return n.z < 0.55 ? n.setZ(0).normalize().multiplyScalar(0.835).setZ(0.55) : n;   // at most about 57 degrees
  };
  const liftAt = (p) => raised.filter(([poly]) => inside(p, poly)).reduce((z, [, t]) => Math.max(z, t), 0);
  const surfaceAt = (p) => baseAt(p) + liftAt(p);

  // Shells that sit on the body, like the two Joy-Cons on a grip.
  for (const sh of shellMesh ? [] : d.shells) {
    const geo = track(smoothSlab(sh.pts, 0.4, 0.26, 8));
    const b = bounds(sh.pts);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = (b.max.y - pos.getY(i)) / Math.max(0.01, b.max.y - b.min.y);
      const c = sh.top.clone().lerp(sh.bottom, Math.max(0, Math.min(1, t)));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = track(plastic(new THREE.Color(1, 1, 1), { roughness: 0.42, extra: { vertexColors: true } }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = 0.12;
    group.add(mesh);
    raised.push([sh.pts, 0.12 + 0.2 + 0.26 - FRONT]);
  }

  // Panels, wells and details on the front. Bigger panels stand a little proud of the surface.
  const RAISE = { joycon: 0.08, "ps-panel": 0.03, touchpad: 0.045, rail: 0.1, deco: 0.025, capture: 0.025, mute: 0.02 };
  let layer = 0;
  for (const dec of d.decals) {
    const b = bounds(dec.pts);
    const c = b.getCenter(new THREE.Vector2());
    const area = (b.max.x - b.min.x) * (b.max.y - b.min.y);
    const lumD = dec.color.r * 0.3 + dec.color.g * 0.59 + dec.color.b * 0.11;
    if (shellMesh && area > 2 && lumD < 0.15) continue;   // the shell is already coloured there
    const underTop = surfaceAt(c);
    const lift = RAISE[dec.kind] ?? (area > 1.2 ? 0.03 : area > 0.15 ? 0.012 : 0.008);
    const color = dec.alpha >= 0.98 ? dec.color : blend(bodyColorAt(c.y), dec.color, dec.alpha);
    const bevel = Math.min(lift * 0.45, 0.03);
    if (hm) {
      // On a sculpted shell a panel is a thin skin laid over the curved surface, cut to its outline.
      const film = Math.min(lift, 0.012) + (layer++ % 4) * 0.0015;
      const mesh = new THREE.Mesh(track(skin(dec.pts, hm, film)), track(plastic(color, { clearcoat: 0.3 })));
      mesh.material.alphaMap = track(outlineMask(dec.pts));
      mesh.material.alphaTest = 0.5;
      mesh.material.polygonOffset = true;
      mesh.material.polygonOffsetFactor = -2 - layer;
      group.add(mesh);
      if (lift >= 0.012) raised.push([dec.pts, film]);
      continue;
    }
    const geo = track(capSlab(dec.pts, Math.max(0.002, lift - 2 * bevel), bevel));
    const mat = track(plastic(color, { clearcoat: 0.3 }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = underTop - 0.004 + bevel + (layer++ % 4) * 0.0015;
    group.add(mesh);
    if (lift >= 0.012) raised.push([dec.pts, underTop + lift - baseAt(c)]);
  }

  // Light strips and coloured rings: tubes, glowing where the drawing glows.
  for (const line of d.lines) {
    const pts3 = line.pts.map((p) => new THREE.Vector3(p.x, p.y, surfaceAt(p) + 0.012));
    if (pts3.length < 2) continue;
    const curve = new THREE.CatmullRomCurve3(pts3, line.closed);
    const geo = track(new THREE.TubeGeometry(curve, line.closed ? 96 : 64, (line.width / 100) * 0.5, 10, line.closed));
    const color = line.alpha >= 0.98 ? line.color : blend(bodyColorAt(pts3[0].y), line.color, line.alpha);
    const mat = track(new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: line.glow ? line.color : BLACK, emissiveIntensity: line.glow ? 1.6 : 0 }));
    group.add(new THREE.Mesh(geo, mat));
  }

  // Buttons.
  for (const item of d.buttons) {
    const part = { b: item.b, kind: item.kind, mats: [], node: null, anchor: new THREE.Object3D(), normal: new THREE.Vector3(0, 0, 1), radius: 0.2, press: new THREE.Vector3(0, 0, -0.035) };
    const isShoulder = item.cls.includes("trigger") || item.cls.includes("bumper");
    // The drawing floats the shoulder buttons above the body; in 3D they rest on its top edge.
    if (isShoulder && d.body && item.pts) {
      const b0 = bounds(item.pts);
      const cx = (b0.min.x + b0.max.x) / 2;
      const near = d.body.pts.filter((p) => Math.abs(p.x - cx) < 0.3);
      if (near.length) {
        const top = Math.max(...near.map((p) => p.y));
        const dy = Math.min(0, top - (item.cls.includes("trigger") ? 0.06 : 0.16) - b0.min.y);
        if (dy) {
          item.pts = item.pts.map((p) => new THREE.Vector2(p.x, p.y + dy));
          if (item.picture) item.picture.rect.y -= dy * 100;
        }
      }
    }

    if (item.kind === "arrow") {
      const c = item.hit.getCenter(new THREE.Vector2());
      const z = surfaceAt(c) + 0.03;
      const node = new THREE.Group();
      const color = blend(bodyColorAt(c.y), item.color[0], Math.max(0.35, item.color[1]));
      const mat = track(plastic(color, { roughness: 0.4 }));
      part.mats.push(mat);
      const r = item.width / 2;
      for (let i = 0; i + 1 < item.pts.length; i++) {
        const a = item.pts[i], b = item.pts[i + 1];
        const len = a.distanceTo(b);
        const geo = track(new THREE.CapsuleGeometry(r, len, 4, 10));
        const cap = new THREE.Mesh(geo, mat);
        const m = new THREE.Vector2((a.x + b.x) / 2, (a.y + b.y) / 2);
        cap.position.set(m.x, m.y, hm ? surfaceAt(m) + 0.03 : z);
        cap.rotation.z = Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2;
        node.add(cap);
      }
      part.node = node;
      part.anchor.position.set(c.x, c.y, z);
      part.radius = Math.max(item.hit.max.x - item.hit.min.x, item.hit.max.y - item.hit.min.y) / 2;
      group.add(node);
    } else if (item.kind === "stick") {
      const b = bounds(item.pts);
      const c = b.getCenter(new THREE.Vector2());
      const r = (b.max.x - b.min.x) / 2;
      const base = surfaceAt(c);
      const pivot = new THREE.Group();
      // the stick stands square to the surface; its own tilt happens inside that
      const seat = new THREE.Group();
      seat.position.set(c.x, c.y, base - 0.02);
      const sn = normalAt(c);
      seat.quaternion.setFromUnitVectors(Z, sn);
      seat.add(pivot);
      part.normal.copy(sn);
      const mat = track(plastic(item.color, { roughness: 0.75, clearcoat: 0.05 }));
      part.mats.push(mat);
      const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(r * 0.42, r * 0.5, 0.2, 24)), mat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.1;
      pivot.add(shaft);
      const prof = [[0.001, 0], [r * 0.94, 0], [r * 1.03, 0.05], [r, 0.12], [r * 0.9, 0.14], [r * 0.6, 0.118], [0.001, 0.1]]
        .map(([x, y]) => new THREE.Vector2(x, y));
      const capGeo = track(new THREE.LatheGeometry(prof, 48));
      const cap = new THREE.Mesh(capGeo, mat);
      cap.rotation.x = Math.PI / 2;
      cap.position.z = 0.2;
      pivot.add(cap);
      if (item.ring) {
        const ringMat = track(plastic(blend(item.color, item.ring, 0.35), { roughness: 0.6 }));
        part.mats.push(ringMat);
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(r * 0.74, 0.012, 8, 48)), ringMat);
        ring.position.z = 0.2 + 0.112;
        pivot.add(ring);
      }
      part.node = pivot;
      part.tilt = new THREE.Vector2();
      part.tiltTarget = new THREE.Vector2();
      part.anchor.position.set(0, 0, 0.36);
      part.radius = r;
      part.press.set(0, 0, -0.05);
      group.add(seat);
      seat.updateMatrixWorld(true);
      part.anchor.position.applyMatrix4(seat.matrixWorld);
    } else {
      const b = bounds(item.pts);
      const c = b.getCenter(new THREE.Vector2());
      const size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y);
      const isFace = item.cls.includes("face-btn");
      const small = item.cls.includes("small-btn") || item.cls.includes("guide-btn");
      const height = isShoulder ? (item.cls.includes("trigger") ? 0.3 : 0.22) : isFace ? 0.09 : small ? 0.04 : 0.07;
      const bevel = Math.min(0.03, size * 0.12);
      const geo = track(capSlab(item.pts, height, bevel));
      const capMat = track(plastic(new THREE.Color(1, 1, 1), { roughness: 0.45 }));
      const sideMat = track(plastic(item.color, { roughness: 0.45 }));
      capMat.color.copy(item.color);
      part.mats.push(capMat, sideMat);
      const mesh = new THREE.Mesh(geo, [capMat, sideMat]);
      const node = new THREE.Group();
      node.add(mesh);
      let topZ;
      if (isShoulder) {
        // Bumpers sit on the top edge; triggers sit behind them and lean back.
        const trig = item.cls.includes("trigger");
        const zMid = shell ? shell.front - shell.bend * c.x * c.x - (trig ? shell.trigger : shell.bumper) : (trig ? -0.3 : 0.02);
        // pivot on the part's own centre, so leaning it back keeps it in place
        mesh.position.set(-c.x, -c.y, -height / 2);
        node.position.set(c.x, c.y, zMid);
        if (trig) node.rotation.x = -0.32;
        if (shell) {
          // On a sculpted body the bumper lies along the top edge and the trigger leans back behind it,
          // both resting on the top instead of standing up from it.
          const outline = [d.body, ...d.shells].filter(Boolean).flatMap((sh) => sh.pts).filter((p) => Math.abs(p.x - c.x) < 0.35);
          const yTop = outline.length ? Math.max(...outline.map((p) => p.y)) : c.y;
          node.rotation.x = trig ? -0.55 : -0.8;
          node.scale.set(0.86, trig ? 0.62 : 0.5, 1);
          node.position.y = yTop + (trig ? 0.0 : -0.1);
        }
        topZ = shell ? null : zMid + height / 2 + bevel;
        if (shell) part.anchor.position.set(c.x, node.position.y + height, zMid);
        // triggers face up (seen from above, front or back); bumpers face up and forward
        if (trig) part.normal.set(0, 1, 0); else part.normal.set(0, shell ? 0.9 : 0.55, shell ? 0.43 : 0.84).normalize();
        part.press.set(0, -0.05, 0);
        part.facing = -0.15;   // on the top edge: reachable from the front and from behind
      } else if (hm) {
        // square to the surface, sunk a little so no edge floats where the surface curves away
        const n = normalAt(c);
        const sink = 0.02 + size * 0.5 * Math.sqrt(1 - n.z * n.z) * 0.15;
        mesh.position.set(-c.x, -c.y, bevel - sink);
        node.position.set(c.x, c.y, surfaceAt(c));
        node.quaternion.setFromUnitVectors(Z, n);
        part.normal.copy(n);
        topZ = null;
        part.anchor.position.copy(n).multiplyScalar(height + 2 * bevel - sink).add(node.position);
      } else {
        const base = surfaceAt(c);
        mesh.position.z = base + bevel - 0.01;
        topZ = base + height + 2 * bevel - 0.01;
      }
      part.node = node;
      if (topZ !== null) part.anchor.position.set(c.x, c.y, topZ);
      if (isShoulder && item.cls.includes("trigger") && topZ !== null) part.anchor.position.set(c.x, c.y + 0.05, topZ + 0.05);
      // round hit area of about the part's own size (long shoulder buttons get their average size)
      part.radius = Math.sqrt((b.max.x - b.min.x) * (b.max.y - b.min.y)) / 2;
      group.add(node);

      // Print the button's own drawing on its top.
      if (item.picture) {
        const { img, W, H, rect } = item.picture;
        pending.push(img.decode().then(() => {
          const cv = document.createElement("canvas");
          cv.width = W; cv.height = H;
          const ctx = cv.getContext("2d");
          ctx.fillStyle = `#${item.color.getHexString(THREE.SRGBColorSpace)}`;
          ctx.fillRect(0, 0, W, H);
          ctx.drawImage(img, 0, 0, W, H);
          const tex = track(new THREE.CanvasTexture(cv));
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          const x0 = (rect.x - 500) / 100, x1 = (rect.x + rect.w - 500) / 100;
          const yTop = (360 - rect.y) / 100, yBot = (360 - rect.y - rect.h) / 100;
          tex.repeat.set(1 / (x1 - x0), 1 / (yTop - yBot));
          tex.offset.set(-x0 / (x1 - x0), -yBot / (yTop - yBot));
          capMat.map = tex;
          capMat.color.set(0xffffff);
          capMat.needsUpdate = true;
        }).catch(() => { /* keep the plain colour */ }));
      }
      // The glowing ring round a guide button.
      if (item.glow && item.glow.color) {
        const halo = new THREE.Mesh(track(new THREE.ShapeGeometry(new THREE.Shape(item.glow.pts))),
          track(new THREE.MeshBasicMaterial({ color: item.glow.color[0], transparent: true, opacity: 0.55 * item.glow.color[1] + 0.25, depthWrite: false, toneMapped: false })));
        halo.position.z = surfaceAt(c) + 0.004;
        group.add(halo);
      }
    }
    // anchors were placed in model space; hang them on the part so they follow it when it moves
    group.updateMatrixWorld(true);
    part.node.worldToLocal(part.anchor.position);
    part.node.add(part.anchor);
    part.rest = part.node.position.clone();
    parts.set(item.b, part);
  }
  return { group, parts, disposables, ready: Promise.all(pending) };
}

// A small studio for reflections, so the plastic has highlights from every angle.
function studio(renderer) {
  const env = new THREE.Scene();
  const mats = [];
  const room = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x24272d, side: THREE.BackSide }));
  env.add(room);
  const panel = (w, h, x, y, z, rgb) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side: THREE.DoubleSide });
    mats.push(m);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    env.add(p);
  };
  panel(7, 3, 0, 5.8, 1, [5, 5, 5]);
  panel(3, 4, -5.8, 1.5, 2, [2.6, 2.2, 1.9]);
  panel(3, 4, 5.8, 0.5, -1, [1.6, 2.0, 2.6]);
  panel(5, 2, 0, 0.5, 5.8, [1.4, 1.4, 1.5]);
  panel(6, 2, 0, -2, -5.8, [1.2, 1.2, 1.3]);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.035).texture;
  pm.dispose();
  env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return tex;
}

// ---------------------------------------------------------------- the element
class Controller3D extends HTMLElement {
  connectedCallback() {
    this.stage = this.closest(".controller3d");
    this.wrap = this.closest(".c3d-wrap");
    this.ov = this.stage?.querySelector(".c3d-ov");
    if (!this.stage || !this.ov) return;
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    this.appendChild(this.canvas);
    this.overlays = new Map([...this.ov.querySelectorAll(".btn[data-btn]")].map((el) => [el.dataset.btn, el]));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.stage);
    this.mo = new MutationObserver((list) => this.changed(list));
    this.mo.observe(this.ov, { subtree: true, attributes: true, attributeFilter: ["class", "transform"] });
    this.bindPointer();
    this.motionChanged = () => this.requestRender();
    reduceMotion.addEventListener?.("change", this.motionChanged);
  }

  disconnectedCallback() {
    this.ro?.disconnect();
    this.mo?.disconnect();
    reduceMotion.removeEventListener?.("change", this.motionChanged);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.model) this.model.disposables.forEach((o) => o.dispose && o.dispose());
    if (this.envTex) this.envTex.dispose();
    if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss(); }
    this.renderer = null;
  }

  init() {
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch (err) {
      console.warn("3D controller unavailable, showing the flat picture", err);
      C.force2D = true;
      window.rerenderPads?.();
      return false;
    }
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.envTex = studio(r);
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.9;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x1d2330, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(2.5, 4, 6); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6); fill.position.set(-5, 1, 3); this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 1.2); rim.position.set(0, 3, -6); this.scene.add(rim);

    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    this.pivot = new THREE.Group();
    this.radius = 5;
    this.zoom = 1;
    this.pivot.quaternion.copy(HOME);
    this.target = HOME.clone();
    this.spin = new THREE.Vector2();
    this.last = performance.now();
    this.loadModel();
    return true;
  }

  async loadModel() {
    const id = this.getAttribute("console") || "xbox";
    const shell = await loadShell(id);
    if (!this.isConnected || !this.renderer) return;
    this.model = buildModel(id, shell);
    const box = new THREE.Box3().setFromObject(this.model.group);
    const center = box.getCenter(new THREE.Vector3());
    this.model.group.position.sub(center);
    this.pivot.add(this.model.group);
    this.scene.add(this.pivot);
    this.radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    this.fit();
    this.glow = cssColor("--glow", "#6fd3ff");
    this.accent = cssColor("--accent", "#e2805f");
    for (const [b, el] of this.overlays) this.applyState(b, el);
    this.model.ready.then(() => {
      this.stage.classList.add("c3d-ready");
      this.requestRender();
    });
  }

  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (w < 4 || h < 4) return;
    if (!this.renderer && !this.init()) return;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fit();
    this.requestRender();
  }

  fit() {
    const v = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(v / 2) * this.camera.aspect);
    // fit the height, and on narrow (phone) screens the full width too, so nothing is cut off at the sides
    const dist = Math.max((this.radius * 0.7) / Math.sin(v / 2), (this.radius * 0.92) / Math.sin(hfov / 2));
    this.camera.position.set(0, 0, dist * this.zoom);
    this.camera.lookAt(0, 0, 0);
  }

  // ---- turning
  command(act) {
    if (!this.renderer) return;
    const q = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
    if (act === "left") q.setFromAxisAngle(Y, -TURN);
    else if (act === "right") q.setFromAxisAngle(Y, TURN);
    else if (act === "up") q.setFromAxisAngle(X, -TURN);
    else if (act === "down") q.setFromAxisAngle(X, TURN);
    else if (act === "flip") q.setFromAxisAngle(Y, Math.PI);
    if (act === "reset") { this.target.copy(HOME); this.zoom = 1; this.fit(); }
    else this.target.premultiply(q).normalize();
    this.spin.set(0, 0);
    if (reduceMotion.matches) this.pivot.quaternion.copy(this.target);
    this.requestRender();
  }

  rotateBy(dx, dy) {
    const k = (Math.PI * 1.1) / Math.max(320, this.stage.clientWidth);
    const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * k);
    const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy * k);
    this.pivot.quaternion.premultiply(qy).premultiply(qx).normalize();
    this.target.copy(this.pivot.quaternion);
  }

  bindPointer() {
    const pts = new Map();
    let start = null, dragging = false, pinch = 0, suppress = false;
    const el = this.stage;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
        dragging = true;
      } else {
        start = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now() };
        dragging = false;
        this.spin.set(0, 0);
      }
    });
    el.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const dd = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this.zoom = THREE.MathUtils.clamp(this.zoom * (pinch / dd), 0.55, 1.8);
        pinch = dd;
        this.fit();
        this.requestRender();
        return;
      }
      if (!start) return;
      if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) {
        dragging = true;
        el.setPointerCapture?.(e.pointerId);
        el.classList.add("dragging");
      }
      if (dragging) {
        const dx = e.clientX - start.lx, dy = e.clientY - start.ly;
        const now = performance.now();
        const dt = Math.max(1, now - start.t);
        this.spin.set(dx / dt, dy / dt);
        start.lx = e.clientX; start.ly = e.clientY; start.t = now;
        this.rotateBy(dx, dy);
        this.requestRender();
      }
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (pts.size === 0) {
        if (dragging) suppress = true;
        if (performance.now() - (start?.t || 0) > 80) this.spin.set(0, 0);
        dragging = false;
        start = null;
        el.classList.remove("dragging");
        this.requestRender();
      }
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    // A drag that started on a button turns the controller; it does not also press the button.
    el.addEventListener("click", (e) => { if (suppress) { suppress = false; e.stopPropagation(); e.preventDefault(); } }, true);
    el.addEventListener("dblclick", (e) => { if (!e.target.closest(".btn")) this.command("reset"); });
    el.addEventListener("wheel", (e) => {
      if (!e.ctrlKey) return;      // plain scrolling still scrolls the page
      e.preventDefault();
      this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(e.deltaY * 0.002), 0.55, 1.8);
      this.fit();
      this.requestRender();
    }, { passive: false });
  }

  // ---- buttons lighting up
  changed(list) {
    if (!this.model) return;
    const done = new Set();
    for (const m of list) {
      const el = m.target;
      const b = el.dataset?.btn;
      if (!b || done.has(b)) continue;
      done.add(b);
      this.applyState(b, el);
    }
    this.requestRender();
  }

  applyState(b, el) {
    const part = this.model?.parts.get(b);
    if (!part) return;
    const c = el.classList;
    let color = BLACK, power = 0;
    if (c.contains("down") && c.contains("repeating")) { color = this.accent; power = 1.1; }
    else if (c.contains("down")) { color = this.glow; power = 1.15; }
    else if (c.contains("held")) { color = this.glow; power = 0.6; }
    else if (c.contains("selected")) { color = this.accent; power = 0.42; }
    else if (c.contains("voice-focus")) { color = this.glow; power = 0.3; }
    part.held = c.contains("held");
    part.power = power;
    for (const mat of part.mats) { mat.emissive.copy(color); mat.emissiveIntensity = power; }
    const pressed = c.contains("down");
    part.node.position.copy(part.rest);
    if (pressed && part.kind !== "stick") part.node.position.add(part.press);
    if (part.kind === "stick") {
      const t = (el.getAttribute("transform") || "").match(/translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/);
      part.tiltTarget.set(t ? Number(t[1]) / 16 : 0, t ? Number(t[2]) / 16 : 0);
      if (pressed) part.node.position.add(part.press);
    }
  }

  // ---- drawing
  requestRender() {
    if (!this.raf && this.renderer) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  frame(now) {
    this.raf = 0;
    if (!this.renderer || !this.isConnected || !this.model) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const instant = reduceMotion.matches;
    let busy = false;
    // ease towards the chosen view
    if (this.pivot.quaternion.angleTo(this.target) > 0.0005) {
      if (instant) this.pivot.quaternion.copy(this.target);
      else { this.pivot.quaternion.slerp(this.target, 1 - Math.exp(-dt * 10)); busy = true; }
    }
    // a flick keeps turning for a moment
    if (!instant && this.spin.lengthSq() > 1e-5 && !this.stage.classList.contains("dragging")) {
      this.rotateBy(this.spin.x * dt * 1000, this.spin.y * dt * 1000);
      this.spin.multiplyScalar(Math.exp(-dt * 5));
      busy = true;
    }
    for (const part of this.model.parts.values()) {
      if (part.kind === "stick") {
        if (instant) part.tilt.copy(part.tiltTarget);
        else if (part.tilt.distanceTo(part.tiltTarget) > 0.002) { part.tilt.lerp(part.tiltTarget, 1 - Math.exp(-dt * 18)); busy = true; }
        else part.tilt.copy(part.tiltTarget);
        part.node.rotation.set(part.tilt.y * 0.32, part.tilt.x * 0.32, 0);
      }
      if (part.held && !instant) {
        const p = part.power + 0.35 * Math.sin(now / 190);
        for (const mat of part.mats) mat.emissiveIntensity = Math.max(0.1, p);
        busy = true;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.place();
    if (busy) this.requestRender();
  }

  // Move each invisible page button over its part; hide the ones facing away.
  place() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    const v = new THREE.Vector3(), n = new THREE.Vector3(), toCam = new THREE.Vector3(), q = new THREE.Quaternion();
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    this.model.group.getWorldQuaternion(q);
    for (const [b, el] of this.overlays) {
      const part = this.model.parts.get(b);
      if (!part) { el.style.visibility = "hidden"; continue; }
      part.anchor.getWorldPosition(v);
      n.copy(part.normal).applyQuaternion(q);
      toCam.copy(this.camera.position).sub(v).normalize();
      const facing = n.dot(toCam) > (part.facing ?? 0.12);
      const dist = this.camera.position.distanceTo(v);
      const ppu = h / (2 * tanHalf * dist);
      const size = Math.max(34, Math.min(110, part.radius * 2 * ppu + 10));
      v.project(this.camera);
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
      el.style.width = el.style.height = `${size.toFixed(1)}px`;
      el.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px)`;
      el.style.visibility = facing ? "" : "hidden";
      el.style.zIndex = String(Math.round((1 - v.z) * 10000));
    }
  }
}

if (!customElements.get("controller-3d")) customElements.define("controller-3d", Controller3D);
