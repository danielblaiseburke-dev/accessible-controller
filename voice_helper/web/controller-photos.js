// <controller-photos>: the player's own controller, as a ring of photos that spins as you drag.
//
// Photos live in web/photos/<folder>/, listed in web/photos/photos.json:
//   { "<console id>": { "folder": "playstation", "frames": ["01.jpg", ...],
//                       "hotspots": { "0": { "A": [x, y, r], ... } } } }
// frames go round the controller in order, the first one facing the front. hotspots say where each
// button is on a frame, as fractions of the photo's width and height (r: radius, of the width).
// Buttons are clickable, light up and take focus on frames that list them; when a button lights
// up or takes focus on another frame, the spin swings back to the nearest frame that shows it.
(function () {
  const C = window.Controllers;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sets = {};
  C.photoSets = sets;
  // photos sit beside this script: /static/photos/ in the app
  const HERE = (document.currentScript && document.currentScript.src) ? new URL(".", document.currentScript.src).href : "/static/";

  // Load the list once; redraw the controllers if a console gains photos.
  C.photosReady = fetch(new URL("photos/photos.json", HERE), { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((data) => {
      for (const [id, s] of Object.entries(data || {})) {
        if (s && Array.isArray(s.frames) && s.frames.length) sets[id] = s;
      }
      if (Object.keys(sets).length && window.rerenderPads) window.rerenderPads();
      return sets;
    });

  class ControllerPhotos extends HTMLElement {
    connectedCallback() {
      this.stage = this.closest(".controllerphoto");
      this.ov = this.stage?.querySelector(".c3d-ov");
      const set = sets[this.getAttribute("console")];
      if (!this.stage || !this.ov || !set) return;
      this.set = set;
      this.n = set.frames.length;
      this.frame = 0;
      this.shown = -1;
      this.img = document.createElement("img");
      this.img.alt = "";
      this.img.draggable = false;
      this.appendChild(this.img);
      const base = new URL(`photos/${encodeURIComponent(set.folder || this.getAttribute("console"))}/`, HERE).href;
      this.srcs = set.frames.map((f) => base + encodeURIComponent(f));
      this.cache = this.srcs.map((src) => { const im = new Image(); im.decoding = "async"; im.src = src; return im; });
      this.cache[0].decode?.().catch(() => {}).finally(() => this.stage.classList.add("c3d-ready"));
      this.overlays = new Map([...this.ov.querySelectorAll(".btn[data-btn]")].map((el) => [el.dataset.btn, el]));
      this.ro = new ResizeObserver(() => this.place());
      this.ro.observe(this.stage);
      this.mo = new MutationObserver((list) => this.changed(list));
      this.mo.observe(this.ov, { subtree: true, attributes: true, attributeFilter: ["class"] });
      this.ov.addEventListener("focusin", (e) => this.bringIntoView(e.target.dataset?.btn));
      this.bindPointer();
      this.show();
    }

    disconnectedCallback() {
      this.ro?.disconnect();
      this.mo?.disconnect();
      cancelAnimationFrame(this.raf || 0);
    }

    spots(f) { return (this.set.hotspots || {})[String(f)] || {}; }

    // nearest frame (going either way round) whose hotspots include button b
    frameFor(b) {
      let best = null;
      for (const key of Object.keys(this.set.hotspots || {})) {
        if (!this.spots(key)[b]) continue;
        const f = Number(key);
        const d = Math.min((f - this.frame + this.n) % this.n, (this.frame - f + this.n) % this.n);
        if (best === null || d < best[0]) best = [d, f];
      }
      return best ? best[1] : null;
    }

    bringIntoView(b) {
      if (!b || this.spots(this.frame)[b]) return;
      const f = this.frameFor(b);
      if (f !== null) this.goTo(f);
    }

    changed(list) {
      for (const m of list) {
        const el = m.target;
        if (el.classList?.contains("down") || el.classList?.contains("selected") || el.classList?.contains("voice-focus")) {
          this.bringIntoView(el.dataset.btn);
        }
      }
    }

    command(act) {
      const step = Math.max(1, Math.round(this.n / 12));
      if (act === "left") this.goTo(this.frame - step);
      else if (act === "right") this.goTo(this.frame + step);
      else if (act === "flip") this.goTo(this.frame + Math.round(this.n / 2));
      else if (act === "reset") this.goTo(0);
    }

    // Turn to a frame: frame by frame the short way round, or at once with reduce motion on.
    goTo(target) {
      target = ((Math.round(target) % this.n) + this.n) % this.n;
      cancelAnimationFrame(this.raf || 0);
      if (reduceMotion.matches) { this.frame = target; this.show(); return; }
      const fwd = (target - this.frame + this.n) % this.n;
      const dir = fwd <= this.n / 2 ? 1 : -1;
      let last = 0;
      const tick = (t) => {
        if (this.frame === target) return;
        if (t - last > 28) { last = t; this.frame = (this.frame + dir + this.n) % this.n; this.show(); }
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }

    show() {
      if (this.shown !== this.frame) { this.img.src = this.srcs[this.frame]; this.shown = this.frame; }
      this.place();
    }

    // Put each page button over the button in the photo; hide the ones this photo doesn't show.
    place() {
      const im = this.cache?.[this.frame];
      const w = this.stage.clientWidth, h = this.stage.clientHeight;
      const iw = im?.naturalWidth || 4, ih = im?.naturalHeight || 3;
      const s = Math.min(w / iw, h / ih);
      const dw = iw * s, dh = ih * s, ox = (w - dw) / 2, oy = (h - dh) / 2;
      const spots = this.spots(this.frame);
      for (const [b, el] of this.overlays) {
        const p = spots[b];
        if (!p) { el.style.visibility = "hidden"; continue; }
        const size = Math.max(36, Math.min(110, 2 * (p[2] || 0.03) * dw + 8));
        el.style.visibility = "";
        el.style.width = el.style.height = `${size.toFixed(1)}px`;
        el.style.transform = `translate(${(ox + p[0] * dw - size / 2).toFixed(1)}px, ${(oy + p[1] * dh - size / 2).toFixed(1)}px)`;
      }
      if (im && !im.complete) im.addEventListener("load", () => this.place(), { once: true });
    }

    bindPointer() {
      const el = this.stage;
      let start = null, dragging = false, suppress = false;
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        start = { x: e.clientX, frame: this.frame, id: e.pointerId };
        dragging = false;
      });
      el.addEventListener("pointermove", (e) => {
        if (!start || e.pointerId !== start.id) return;
        const dx = e.clientX - start.x;
        if (!dragging && Math.abs(dx) > 6) { dragging = true; el.setPointerCapture?.(e.pointerId); el.classList.add("dragging"); }
        if (!dragging) return;
        const per = Math.max(320, el.clientWidth) / this.n;     // one turn across the width
        const f = ((start.frame - Math.round(dx / per)) % this.n + this.n) % this.n;
        if (f !== this.frame) { cancelAnimationFrame(this.raf || 0); this.frame = f; this.show(); }
      });
      const end = (e) => {
        if (!start || e.pointerId !== start.id) return;
        if (dragging) suppress = true;
        start = null; dragging = false;
        el.classList.remove("dragging");
      };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      el.addEventListener("click", (e) => { if (suppress) { suppress = false; e.stopPropagation(); e.preventDefault(); } }, true);
      el.addEventListener("dblclick", (e) => { if (!e.target.closest(".btn")) this.goTo(0); });
    }
  }

  if (!customElements.get("controller-photos")) customElements.define("controller-photos", ControllerPhotos);
})();
