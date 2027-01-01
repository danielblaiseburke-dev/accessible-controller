// Touch controls for a Nintendo 64 game: a stick that starts where the thumb lands, A, B, the four C buttons, Z, R, L and Start.
// Sideways they lie see-through over the picture; upright they are below it. Every press lights its key, also a spoken one.
const LIT = '#ff4f86', C = ['RSTICK_UP', 'RSTICK_DOWN', 'RSTICK_LEFT', 'RSTICK_RIGHT'];

export class Touch64 {
  constructor(canvas, screen, pad, onMenu) {
    Object.assign(this, { canvas, screen, pad, onMenu, fingers: new Map(), down: new Set(), lit: '', thumb: null, st: { buttons: [], lx: 0, ly: 0, rx: 0, ry: 0 } });
    canvas.setAttribute('aria-label', 'Game buttons. Menu opens Save, and Exit');
    canvas.addEventListener('pointerdown', (e) => {
      const x = e.offsetX, y = e.offsetY;
      if (this.hit(this.menu, x, y, 1.2)) { onMenu(); return; }
      canvas.setPointerCapture(e.pointerId);
      const s = this.stick;
      if (!this.thumb && !this.at(x, y) && x < this.W * .45 && y > s.top) { this.thumb = { id: e.pointerId, x, y, dx: 0, dy: 0 }; this.draw(); } else { this.fingers.set(e.pointerId, [x, y]); this.follow(); }
    });
    canvas.addEventListener('pointermove', (e) => {
      const t = this.thumb;
      if (t?.id === e.pointerId) {
        let dx = (e.offsetX - t.x) / this.stick.r, dy = (e.offsetY - t.y) / this.stick.r;
        const d = Math.hypot(dx, dy);
        if (d > 1) { dx /= d; dy /= d; }
        Object.assign(t, { dx, dy });
        pad.stick('L', 'touch', ...(d < .12 ? [0, 0] : [Math.round(dx * 50) / 50, Math.round(-dy * 50) / 50]));
        this.draw();
      } else if (this.fingers.has(e.pointerId)) { this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]); this.follow(); }
    });
    const up = (e) => {
      if (this.thumb?.id === e.pointerId) { this.thumb = null; pad.stick('L', 'touch', 0, 0); this.draw(); }
      if (this.fingers.delete(e.pointerId)) this.follow();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, up);
    this.place();
  }
  hit(k, x, y, slack = 1.25) { return k.w ? Math.abs(x - k.x) <= k.w / 2 * slack && Math.abs(y - k.y) <= k.h / 2 * slack : Math.hypot(x - k.x, y - k.y) <= k.r * slack; }
  /** The key under a finger; where two could be meant, the nearer one. */
  at(x, y) { return this.keys.filter((k) => this.hit(k, x, y)).sort((a, b) => Math.hypot(x - a.x, y - a.y) - Math.hypot(x - b.x, y - b.y))[0]?.b; }
  follow() {
    const now = new Set([...this.fingers.values()].map(([x, y]) => this.at(x, y)).filter(Boolean));
    for (const b of this.down) if (!now.has(b)) this.pad.release(b, 'touch');
    for (const b of now) if (!this.down.has(b)) this.pad.press(b, 'touch');
    this.down = now;
  }
  show(st) {
    const c = [[st.ry > .9, C[0]], [st.ry < -.9, C[1]], [st.rx < -.9, C[2]], [st.rx > .9, C[3]]].filter(([on]) => on).map(([, b]) => b), key = JSON.stringify([st, c]);
    if (key === this.lit) return;
    this.lit = key; this.st = { ...st, buttons: [...st.buttons, ...c] };
    this.draw();
  }

  place() {
    const box = this.canvas.parentElement.getBoundingClientRect(), W = box.width, H = box.height, upright = H > W, notch = parseFloat(getComputedStyle(this.canvas.parentElement).paddingTop) || 0;
    const g = upright ? { x: 0, y: notch + 44, w: W, h: W * .75 } : { x: 0, y: 0, w: W, h: H };
    Object.assign(this.screen.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
    const dpr = devicePixelRatio || 1;
    this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    const y0 = upright ? g.y + g.h : 0, h = H - y0, u = upright ? Math.min(W / 7.6, h / 7) : Math.min(H / 7, W / 14), edge = upright ? u * .5 : u * .9;
    const round = (b, label, x, y, r, colour) => ({ b, label, x, y, r, colour }), bar = (b, label, x, y, w = 1.7, hh = .8) => ({ b, label, x, y, w: w * u, h: hh * u, colour: '#8a90a8' });
    const right = W - edge, low = H - (upright ? h * .2 : u * 1.2), cx = right - u * 1.35, cy = upright ? y0 + u * 2.9 : u * 2.55, top = upright ? y0 + u * .8 : u * .8;
    this.keys = [round('A', 'A', right - u * .75, low, u * .75, '#2f6fe4'), round('B', 'B', right - u * 2.45, low - u * .1, u * .62, '#2f9a55'),
      round(C[0], '▲', cx, cy - u * .8, u * .46, '#e0a012'), round(C[1], '▼', cx, cy + u * .8, u * .46, '#e0a012'), round(C[2], '◀', cx - u * .8, cy, u * .46, '#e0a012'), round(C[3], '▶', cx + u * .8, cy, u * .46, '#e0a012'),
      bar('LEFT_TRIGGER', 'Z', edge + u * .85, top), bar('RIGHT_TRIGGER', 'R', right - u * .85, top), bar('LEFT_SHOULDER', 'L', edge + u * 2.85, top, 1.3), bar('START', 'START', W / 2 + u * 1.2, upright ? H - u * .8 : H - u * .6, 1.9, .7)];
    this.menu = { ...bar('', 'Menu', W / 2 - u * 1.2, upright ? H - u * .8 : H - u * .6, 1.9, .7), b: 'menu' };
    this.stick = { x: edge + u * 1.5, y: low - u * .4, r: u * 1.25, top: top + u * .8 };
    Object.assign(this, { W, H, dpr, u, upright, g });
    this.draw();
  }
  draw() {
    const { W, H, g, u, dpr, upright, st } = this, c = this.canvas.getContext('2d'), lit = new Set(st.buttons);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    if (upright) { c.fillStyle = '#23263a'; c.fillRect(0, 0, W, H); c.clearRect(g.x, g.y, g.w, g.h); }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const disc = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); };
    for (const k of [...this.keys, this.menu]) {
      const on = lit.has(k.b);
      c.globalAlpha = upright || on ? 1 : .5;
      c.beginPath(); if (k.w) c.roundRect(k.x - k.w / 2, k.y - k.h / 2, k.w, k.h, k.h / 2); else c.arc(k.x, k.y, k.r, 0, 7);
      c.fillStyle = on ? LIT : k.colour; c.fill(); c.lineWidth = 2; c.strokeStyle = '#ffffffb0'; c.stroke();
      c.fillStyle = '#fff'; c.font = `700 ${(k.w ? k.h * .5 : k.r * .8)}px Lexend, sans-serif`; c.fillText(k.label, k.x, k.y);
    }
    const s = this.thumb ? { ...this.stick, x: this.thumb.x, y: this.thumb.y } : this.stick;
    c.globalAlpha = upright ? 1 : .5;
    disc(s.x, s.y, s.r); c.fillStyle = '#ffffff30'; c.fill(); c.strokeStyle = '#ffffffb0'; c.stroke();
    disc(s.x + st.lx * s.r * .6, s.y - st.ly * s.r * .6, s.r * .48); c.fillStyle = st.lx || st.ly ? LIT : '#dcdee7'; c.fill();
    c.globalAlpha = 1;
  }
}
