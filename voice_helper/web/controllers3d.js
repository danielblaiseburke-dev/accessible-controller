// The big controller on the Play, Controls and Combos pages, as a 3D model the player can turn freely.
// The model itself is built by controller3d.js (a module, using three.js) from the same drawings
// as controllers.js, so a restyled controller also changes its 3D model.
//
// The page keeps a layer of invisible buttons (class "btn", data-btn) on top of the 3D view, one per
// controller button, moved to follow the model as it turns. app.js lights, selects and focuses those
// exactly as it does the 2D drawing; the 3D view watches them and lights the matching part.
(function () {
  const C = window.Controllers;
  const KEY = "ac.controllerView";

  let webgl = null;
  function webglOK() {
    if (webgl === null) {
      try { webgl = !!document.createElement("canvas").getContext("webgl2"); } catch { webgl = false; }
    }
    return webgl;
  }
  const hasPhotos = (id) => !!(C.photoSets && C.photoSets[id]);
  let sessionMode = null;   // when storage is unavailable
  function mode(id) {
    let want = sessionMode;
    try { want = localStorage.getItem(KEY) || want; } catch { /* private mode */ }
    if (want === "2d") return "2d";
    if (want !== "3d" && hasPhotos(id)) return "photo";     // the player's own photos come first
    if (want === "photo" && hasPhotos(id)) return "photo";
    if (C.force2D || !webglOK()) return hasPhotos(id) ? "photo" : "2d";
    return "3d";
  }
  function setMode(m) {
    sessionMode = m;
    try { localStorage.setItem(KEY, m); } catch { /* private mode: keep for this session only */ }
    if (m === "3d") C.force2D = false;
    if (window.rerenderPads) window.rerenderPads();
  }

  const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  const ICONS = {
    left: I("M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"),
    right: I("M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h2"),
    up: I("M14 9 9 4 4 9M9 4v10a6 6 0 0 0 12 0v-2"),
    down: I("M14 15l-5 5-5-5M9 20V10a6 6 0 0 1 12 0v2"),
    flip: I("M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"),
    reset: I("M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"),
    flat: I("M4 6h16v12H4z"),
    cube: I("M12 3 4 7.5v9L12 21l8-4.5v-9L12 3zM4 7.5 12 12l8-4.5M12 12v9"),
    photo: I("M4 7h3l2-2h6l2 2h3v12H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"),
  };
  const tool = (act, label, icon, text = "") =>
    `<button type="button" class="c3d-tool" data-c3d="${act}" aria-label="${label}" title="${label}">${ICONS[icon]}${text ? `<span>${text}</span>` : ""}</button>`;

  // Which buttons the drawing has, with the classes the page and its styles look for.
  function buttonsIn(svg) {
    const out = [];
    const seen = new Set();
    for (const m of svg.matchAll(/<g class="([^"]*)" data-btn="([A-Z_]+)"/g)) {
      const cls = m[1].split(/\s+/);
      if (!cls.includes("btn") || seen.has(m[2])) continue;
      seen.add(m[2]);
      out.push([m[2], cls.filter((c) => c !== "btn").join(" ")]);
    }
    return out;
  }

  function renderStage(consoleId) {
    const id = C.CONSOLES[consoleId] ? consoleId : "xbox";
    const svg = C.renderController(id);
    const m = mode(id);
    const photoTool = hasPhotos(id) ? tool("photo", "Show the photos of the real controller", "photo", "Photos") : "";
    if (m === "2d") {
      const back = (webglOK() ? tool("3d", "Show the 3D controller", "cube", "3D") : "") + photoTool;
      return `<div class="c3d-wrap is-2d">${svg}${back ? `<div class="c3d-tools">${back}</div>` : ""}</div>`;
    }
    const style = (svg.match(/style="([^"]*)"/) || [, ""])[1];
    const name = C.CONSOLES[id].name;
    const overlay = buttonsIn(svg)
      .map(([b, cls]) => `<span class="btn ov ${cls}" data-btn="${b}"></span>`).join("");
    if (m === "photo") {
      return `<div class="c3d-wrap">
      <div class="controller controller3d controllerphoto console-${id}" style="${style}" role="group"
           aria-label="${name} controller, photos. Drag sideways to turn it, or use the turn buttons.">
        <controller-photos console="${id}"></controller-photos>
        <div class="c3d-ov">${overlay}</div>
        <div class="c3d-loading" aria-hidden="true">Loading the photos…</div>
      </div>
      <div class="c3d-tools" role="toolbar" aria-label="Turn the controller">
        ${tool("left", "Turn left", "left")}${tool("right", "Turn right", "right")}
        ${tool("flip", "Turn round to see the back", "flip")}${tool("reset", "Back to the front", "reset")}
        ${webglOK() ? tool("3d", "Show the 3D model instead", "cube", "3D") : ""}${tool("2d", "Show the flat picture instead", "flat", "2D")}
      </div>
    </div>`;
    }
    return `<div class="c3d-wrap">
      <div class="controller controller3d console-${id}" style="${style}" role="group"
           aria-label="${name} controller, 3D. Drag to turn it, or use the turn buttons.">
        <controller-3d console="${id}"></controller-3d>
        <div class="c3d-ov">${overlay}</div>
        <div class="c3d-loading" aria-hidden="true">Building the 3D controller…</div>
      </div>
      <div class="c3d-tools" role="toolbar" aria-label="Turn the controller">
        ${tool("left", "Turn left", "left")}${tool("right", "Turn right", "right")}
        ${tool("up", "Tilt up", "up")}${tool("down", "Tilt down", "down")}
        ${tool("flip", "Flip over to see the back", "flip")}${tool("reset", "Reset the view", "reset")}
        ${tool("2d", "Show the flat picture instead", "flat", "2D")}${photoTool}
      </div>
    </div>`;
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest("[data-c3d]");
    if (!t) return;
    const act = t.dataset.c3d;
    if (act === "2d" || act === "3d" || act === "photo") return setMode(act);
    const view = t.closest(".c3d-wrap")?.querySelector("controller-3d, controller-photos");
    if (view && typeof view.command === "function") view.command(act);
  });

  C.renderStage = renderStage;
  C.setControllerView = setMode;
})();
