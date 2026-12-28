// Films the home page's console shapes (web/everplay/scene.js), one full turn each, for the header of a console's page.
// A film costs nothing while a game runs, unlike a second 3D picture. Run again after changing a shape:
//   node scripts/turning_icons.js OUT_FOLDER    then   python3 scripts/turning_icons.py OUT_FOLDER
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
const web = path.join(__dirname, "../voice_helper/web"), out = process.argv[2], FRAMES = 144, PX = 288;
const extra = `
export function turnFilm(id, n, size) {
  const o = OPTS[id] ? { g: OPTS[id] } : WORLDS.find((w) => w.id === id), g = o.g, s = new THREE.Scene(), c = new THREE.PerspectiveCamera(20, 1, .1, 50);
  s.add(g); g.visible = true; g.position.set(0, 0, 0); g.scale.setScalar(1); U.uDay.value = 1; U.uT.value = 4;
  g.mats.forEach((u) => { u.uA.value = 1; u.uSat.value = 1 }); g.lines.forEach((m) => { m.opacity = .55 });
  g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
  const tilt = OPTS[id] || id === "playstation" ? .12 : .5, box = new THREE.Box3().setFromObject(g), h = box.max, r = Math.max(Math.hypot(h.x, h.z), h.y * Math.cos(tilt) + Math.hypot(h.x, h.z) * Math.sin(tilt)) * 1.04;
  c.position.z = r / Math.sin(10 * Math.PI / 180); c.updateMatrixWorld();
  const t = new THREE.WebGLRenderTarget(size, size, { samples: 4 }), px = new Uint8Array(size * size * 4), all = [];
  renderer.setClearColor(0, 0);
  for (let i = 0; i < n; i++) {
    g.rotation.set(tilt, i / n * TAU, 0); renderer.setRenderTarget(t); renderer.clear(); renderer.render(s, c); renderer.readRenderTargetPixels(t, 0, 0, size, size, px);
    let b = ""; for (let k = 0; k < px.length; k += 8192) b += String.fromCharCode(...px.subarray(k, k + 8192)); all.push(btoa(b));
  }
  renderer.setRenderTarget(null); return all;
}`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const types = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css" };
  const server = http.createServer((q, a) => {
    if (q.url === "/") return a.writeHead(200, { "content-type": "text/html" }).end(`<canvas id="everCanvas"></canvas>${["everCap", "everName", "everVeil", "everSay"].map((i) => `<div id="${i}"></div>`).join("")}`);
    const f = path.join(web, q.url); if (!f.startsWith(web) || !fs.existsSync(f)) return a.writeHead(404).end();
    a.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }).end(q.url.endsWith("/scene.js") ? fs.readFileSync(f, "utf8") + extra : fs.readFileSync(f));
  }).listen(0);
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage({ viewport: { width: 300, height: 300 } });
  p.on("pageerror", (e) => console.log(e.message)); await p.goto(`http://localhost:${server.address().port}/`);
  for (const id of ["playstation", "xbox", "switch", "switch2", "gamecube", "n64", "gba", "gbasp", "gbc"]) {
    const all = await p.evaluate(async ([id, n, px]) => { const m = await import("/everplay/scene.js"); m.stop(); return m.turnFilm(id, n, px); }, [id, FRAMES, PX]);
    fs.writeFileSync(path.join(out, `${id}.rgba`), Buffer.concat(all.map((x) => Buffer.from(x, "base64")))); console.log(id);
  }
  await b.close(); server.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
