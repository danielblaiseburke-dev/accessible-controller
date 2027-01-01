// The handheld around the game, drawn as in the Android app (TouchPad.java): shoulder buttons, a moulded cross, A and B on a slant,
// Start and Select. Our own drawing, with no maker's name or logo. Every press lights its key, also a spoken one.
const KEY = '#dcdee7', KEY_LO = '#a9acbb', LIT = '#ff4f86', LIT_LO = '#d93a6e', WELL = '#3a3d8e';
const inside = (r, x, y, slack = 0) => x >= r.x - slack && x <= r.x + r.w + slack && y >= r.y - slack && y <= r.y + r.h + slack;

export class Touch {
  constructor(canvas, screen, pad, onMenu) {
    Object.assign(this, { canvas, screen, pad, onMenu, lit: '', fingers: new Map(), down: new Set() });
    canvas.setAttribute('aria-label', 'Game buttons. Menu opens Save, and Exit');
    const move = (e) => { if (e.type === 'pointerdown') { if (!this.fingers.size && inside(this.menu, e.offsetX, e.offsetY, 10)) { onMenu(); return; } canvas.setPointerCapture(e.pointerId); } else if (!this.fingers.has(e.pointerId)) return; this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]); this.follow(); };
    const up = (e) => { if (this.fingers.delete(e.pointerId)) this.follow(); };
    canvas.addEventListener('pointerdown', move); canvas.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, up);
    this.place();
  }
  follow() {
    const now = new Set(), slack = this.u * .25;
    for (const [x, y] of this.fingers.values()) for (const k of this.keys) if (inside(k.r, x, y, slack)) now.add(k.b);
    for (const b of this.down) if (!now.has(b)) this.pad.release(b, 'touch');
    for (const b of now) if (!this.down.has(b)) this.pad.press(b, 'touch');
    this.down = now;
  }
  show(buttons) { const key = buttons.join(); if (key !== this.lit) { this.lit = key; this.draw(); } }

  /** Upright: the game on top, keys below, so a half-folded Flip stands by itself. Sideways: keys at both sides. */
  place() {
    const box = this.canvas.parentElement.getBoundingClientRect(), W = box.width, H = box.height, upright = H > W, notch = parseFloat(getComputedStyle(this.canvas.parentElement).paddingTop) || 0;
    let g;
    if (upright) { const edge = W * .075, w = W - 2 * edge; g = { x: edge, y: notch + edge, w, h: w * 2 / 3 }; } else { let h = H, w = h * 1.5; if (w > W * .74) { w = W * .74; h = w * 2 / 3; } g = { x: (W - w) / 2, y: (H - h) / 2, w, h }; }
    Object.assign(this.screen.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
    const dpr = devicePixelRatio || 1;
    this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    Object.assign(this, { W, H, g, dpr, upright });
    const y0 = upright ? g.y + g.h + W * .1 : 0, h = H - y0, side = upright ? W / 2 : g.x;
    const u = this.u = upright ? Math.min(side / 3.6, h / 7.2) : Math.min(side / 3.3, h / 7);
    const cy = this.cy = y0 + h * (upright ? .47 : .5), cx = this.cx = upright ? Math.max(side / 2, u * 1.9) : side / 2, rx = W - cx, t = (upright ? -16 : 0) * Math.PI / 180, d = u * .95;
    const key = (b, kind, x, y, w, hh, label = '') => ({ b, kind, label, r: { x: x - w / 2, y: y - hh / 2, w, h: hh }, x, y });
    const sw = upright ? W * .34 : side * .8, sh = u * .85, sy = upright ? y0 + sh / 2 + u * .2 : sh / 2 + u * .25, sel = cy + u * 2.75;
    this.keys = [key('DPAD_UP', 'arm', cx, cy - u, u, u), key('DPAD_DOWN', 'arm', cx, cy + u, u, u), key('DPAD_LEFT', 'arm', cx - u, cy, u, u), key('DPAD_RIGHT', 'arm', cx + u, cy, u, u),
      key('B', 'round', rx - Math.cos(t) * d, cy - Math.sin(t) * d + u * .15, u * 1.3, u * 1.3, 'B'), key('A', 'round', rx + Math.cos(t) * d, cy + Math.sin(t) * d + u * .15, u * 1.3, u * 1.3, 'A'),
      key('LEFT_SHOULDER', 'shoulder', upright ? sw / 2 : cx, sy, sw, sh, 'L'), key('RIGHT_SHOULDER', 'shoulder', upright ? W - sw / 2 : rx, sy, sw, sh, 'R'),
      key('BACK', 'small', cx - u * .75, sel, u * .62, u * .62, 'SELECT'), key('START', 'small', cx + u * .75, sel, u * .62, u * .62, 'START')];
    const mw = u * 2.1, mh = u * .62;
    this.menu = { x: (upright ? W / 2 : rx) - mw / 2, y: upright ? y0 + u * .25 : H - mh - u * .3, w: mw, h: mh };
    this.rx = rx;
    this.draw();
  }

  draw() {
    const { W, H, g, u, cx, cy, rx, upright } = this, c = this.canvas.getContext('2d'), lit = new Set(this.lit.split(','));
    const fade = (x0, y0, x1, y1, a, b) => { const f = c.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, a); f.addColorStop(1, b); return f; };
    const disc = (x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const round = (r, radii, fill) => { c.fillStyle = fill; c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, radii); c.fill(); };
    const text = (s, x, y, size, fill, font = 'Lexend, sans-serif') => { c.fillStyle = fill; c.font = `700 ${size}px ${font}`; c.fillText(s, x, y); };
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = fade(0, 0, 0, H, '#6266cc', '#383b92'); c.fillRect(0, 0, W, H);
    if (upright) {
      const b = g.w * .04;
      round({ x: g.x - b, y: g.y - b * 1.2, w: g.w + 2 * b, h: g.h + b * 2.8 }, b * 1.1, '#1b1c2e');
      c.fillStyle = '#ffffff26'; c.fillRect(g.x - b * .6, g.y - b * .85, g.w + b * 1.2, b * .1);
    } else { c.fillStyle = '#1b1c2e'; c.fillRect(g.x - u * .18, 0, g.w + u * .36, H); }
    c.clearRect(g.x, g.y, g.w, g.h);
    disc(cx, cy, u * 1.78, WELL);
    for (const k of this.keys) {
      const on = lit.has(k.b), { r } = k, drop = on ? 0 : u * .08, rad = r.w / 2;
      if (k.kind === 'arm') {
        c.fillStyle = '#00000055'; c.fillRect(r.x, r.y + drop, r.w, r.h);
        c.fillStyle = fade(0, r.y, 0, r.y + r.h, on ? LIT : KEY, on ? LIT_LO : KEY_LO); c.fillRect(r.x, r.y, r.w, r.h);
        c.save(); c.translate(k.x, k.y); c.rotate({ DPAD_UP: 0, DPAD_RIGHT: 1, DPAD_DOWN: 2, DPAD_LEFT: 3 }[k.b] * Math.PI / 2);
        const s = u * .16; c.fillStyle = on ? '#ffffffcc' : '#6e718488'; c.beginPath(); c.moveTo(0, -s); c.lineTo(-s, s * .6); c.lineTo(s, s * .6); c.fill(); c.restore();
      } else if (k.kind === 'round') {
        disc(k.x, k.y, rad * 1.22, WELL); disc(k.x, k.y + drop, rad, '#00000055');
        const f = c.createRadialGradient(k.x - rad * .3, k.y - rad * .35, 0, k.x - rad * .3, k.y - rad * .35, rad * 1.4); f.addColorStop(0, on ? '#ff8ab0' : '#f1f2f6'); f.addColorStop(1, on ? LIT : KEY_LO);
        disc(k.x, k.y, rad, f); text(k.label, k.x, k.y, rad * .85, on ? '#fff' : '#8a8da0', 'serif');
      } else if (k.kind === 'small') {
        disc(k.x, k.y, rad * 1.3, WELL); disc(k.x, k.y, rad, on ? LIT : KEY); text(k.label, k.x, r.y + r.h + rad * .5 + u * .14, u * .24, '#e6e8ffcc');
      } else {
        const big = r.h * .9, small = r.h * .2, left = k.label === 'L';
        round(r, left ? [big, small, small, big * .8] : [small, big, big * .8, small], fade(0, r.y, 0, r.y + r.h, on ? LIT : '#e9eaf0', on ? LIT_LO : KEY_LO)); text(k.label, k.x, k.y, r.h * .42, on ? '#fff' : '#6e7184');
      }
    }
    c.fillStyle = KEY; c.fillRect(cx - u / 2 - 1, cy - u / 2, u + 2, u); disc(cx, cy, u * .16, '#00000022');       // the middle of the cross
    if (upright) {
      c.save(); c.translate(rx, cy + u * 2.7); c.rotate(-16 * Math.PI / 180);
      for (let row = 0; row < 4; row++) for (let col = 0; col < 6; col++) disc((col - 2.5) * u * 2.2 / 6, (row - 1.5) * u * .3, u * .055, '#00000055');
      c.restore();
      disc(rx + u * 1.5, cy - u * 1.9, u * .07, '#7dff9a');
    }
    round(this.menu, this.menu.h / 2, '#00000033'); text('Menu', this.menu.x + this.menu.w / 2, this.menu.y + this.menu.h / 2, this.menu.h * .48, '#ffffffee');
  }
}
