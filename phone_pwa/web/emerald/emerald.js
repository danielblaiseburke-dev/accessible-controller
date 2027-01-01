/* 3D view: Emerald Lab, github.com/NathanMabasa/emerald-lab, MIT, see LICENSE.txt. Source of this screen: phone_pwa/emerald/play.ts */
var e = 4608, t = 9344, n = 4096, r = {
	wide: 112,
	tall: 80,
	middle: 60,
	beats: 5
}, i = r.wide * r.tall * 4, a = 205824 + i * r.beats, o = [
	"up",
	"down",
	"left",
	"right"
], s = 24, c = 12, l = 24, u = 40, d = class {
	data = null;
	figures = /* @__PURE__ */ new Map();
	swimmers = /* @__PURE__ */ new Map();
	starts = [];
	get ready() {
		return this.data !== null;
	}
	async load() {
		try {
			let e = await fetch("/art/black.pack", { headers: { "x-rom-lab": "1" } });
			if (!e.ok || !e.body) return;
			let n = new Uint8Array(await new Response(e.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()), r = 386 * t + a * 2;
			for (let e = 0; e < 386; e++) this.starts.push(r), r += 129 + 3 * (n[r] ?? 0) ** 2;
			n.length === r && (this.data = n);
		} catch {}
	}
	mon(n, r, i) {
		if (!this.data || n < 1 || n > 386) return null;
		let a = `${n}${r}${i}`, o = this.figures.get(a);
		if (o) return o;
		let s = (n - 1) * t, c = s + (r ? e : 0), l = /* @__PURE__ */ new Uint8Array(9216), u = s + e * 2 + (i ? 64 : 0), d = 96, f = 0, p = 96, m = 0;
		for (let e = 0; e < l.length; e++) {
			let t = (this.data[c + (e >> 1)] ?? 0) >> (e & 1 ? 4 : 0) & 15, n = e % 96, r = Math.floor(e / 96);
			t && (l[e] = t, d = Math.min(d, n), f = Math.max(f, n + 1), p = Math.min(p, r), m = Math.max(m, r + 1));
		}
		let h = {
			px: l,
			colours: this.data.subarray(u, u + 64),
			left: d,
			right: f,
			top: p,
			bottom: m
		};
		return this.figures.set(a, h), h;
	}
	swimmer(e, t, n, r) {
		let i = this.starts[e - 1], a = `${e}${t}${n}${r}`, o = this.swimmers.get(a);
		if (o) return o;
		if (!this.data || i === void 0) return null;
		let { data: c } = this, l = c[i] ?? 32, u = i + 1 + (t ? 64 : 0), d = (n === "up" ? 0 : n === "down" ? 2 : 4) + r, f = i + 1 + 128 + d * l * l / 2, p = (e, t) => {
			let r = t * l + (n === "right" ? l - 1 - e : e);
			return (c[f + (r >> 1)] ?? 0) >> (r & 1 ? 4 : 0) & 15;
		}, m = l, h = 0, g = l, _ = 0;
		for (let e = 0; e < l; e++) for (let t = 0; t < l; t++) p(t, e) && (m = Math.min(m, t), h = Math.max(h, t + 1), g = Math.min(g, e), _ = Math.max(_, e + 1));
		let v = h - m, y = _ - g, b = (e, t) => e >= 0 && t >= 0 && e < v && t < y ? p(m + e, g + t) : 0, x = Math.max(1, Math.min(1.6, s / v)), S = Math.round(v * x), C = Math.round(y * x), w = new Uint32Array(S * C);
		for (let e = 0; e < C; e++) for (let t = 0; t < S; t++) {
			let n = Math.floor((t + .5) / S * v * 2), r = Math.floor((e + .5) / C * y * 2), i = n >> 1, a = r >> 1, o = b(i + (n & 1 ? 1 : -1), a), s = b(i, a + (r & 1 ? 1 : -1)), l = b(i + (n & 1 ? -1 : 1), a), d = b(i, a + (r & 1 ? -1 : 1)), f = x > 1 && o === s && o !== d && s !== l ? o : b(i, a);
			f && (w[e * S + t] = (0xff000000 | (c[u + f * 4 + 2] ?? 0) << 16 | (c[u + f * 4 + 1] ?? 0) << 8 | (c[u + f * 4] ?? 0)) >>> 0);
		}
		let T = {
			px: w,
			wide: S,
			tall: C
		};
		return this.swimmers.set(a, T), T;
	}
	walker(e, t, r, i) {
		let a = o.indexOf(r);
		return this.image(e, (t === "swim" ? u + a : (t === "run" ? c : t === "bike" ? l : 0) + a * 3 + i) * n, 32);
	}
	pose(e) {
		return this.image(e, 44 * n, 80);
	}
	thrower(e, t) {
		return this.image(e, 205824 + t * i, r.wide, r.tall);
	}
	image(e, n, r, i = r) {
		if (!this.data) return null;
		let o = 386 * t + (e === "girl" ? a : 0) + n;
		return new ImageData(new Uint8ClampedArray(this.data.slice(o, o + r * i * 4)), r, i);
	}
}, f = [
	[0, {
		tint: [
			92,
			104,
			176
		],
		dark: .5,
		shadow: .16,
		sx: 2,
		sy: 3,
		lamp: 1
	}],
	[5, {
		tint: [
			104,
			112,
			180
		],
		dark: .45,
		shadow: .16,
		sx: 2,
		sy: 3,
		lamp: 1
	}],
	[7, {
		tint: [
			255,
			214,
			196
		],
		dark: .22,
		shadow: .3,
		sx: -8,
		sy: 5,
		lamp: .1
	}],
	[10, {
		tint: [
			255,
			252,
			244
		],
		dark: .14,
		shadow: .36,
		sx: -4,
		sy: 4,
		lamp: 0
	}],
	[15, {
		tint: [
			255,
			250,
			236
		],
		dark: .14,
		shadow: .36,
		sx: 4,
		sy: 4,
		lamp: 0
	}],
	[18, {
		tint: [
			255,
			190,
			140
		],
		dark: .26,
		shadow: .34,
		sx: 9,
		sy: 5,
		lamp: .2
	}],
	[20, {
		tint: [
			128,
			118,
			184
		],
		dark: .45,
		shadow: .18,
		sx: 3,
		sy: 3,
		lamp: .9
	}],
	[24, {
		tint: [
			92,
			104,
			176
		],
		dark: .5,
		shadow: .16,
		sx: 2,
		sy: 3,
		lamp: 1
	}]
], p = (e, t, n) => e + (t - e) * n;
function m(e, t, n) {
	return {
		tint: [
			0,
			1,
			2
		].map((r) => p(e.tint[r] ?? 0, t.tint[r] ?? 0, n)),
		dark: p(e.dark, t.dark, n),
		shadow: p(e.shadow, t.shadow, n),
		sx: p(e.sx, t.sx, n),
		sy: p(e.sy, t.sy, n),
		lamp: p(e.lamp, t.lamp, n)
	};
}
function h(e) {
	let t = Math.max(1, f.findIndex(([t]) => t > e)), [n, r] = f[t - 1], [i, a] = f[t];
	return m(r, a, (e - n) / (i - n));
}
var g = {
	tint: [
		255,
		246,
		230
	],
	dark: .12,
	shadow: 0,
	sx: 0,
	sy: 0,
	lamp: 0
}, _ = 24e4, v = [
	"clear",
	"clear",
	"rain",
	"clear",
	"fog",
	"clear",
	"clear",
	"snow"
], y = class {
	hour = "auto";
	weather = "auto";
	light = g;
	amount = {
		rain: 0,
		fog: 0,
		snow: 0
	};
	last = 0;
	drops = Array.from({ length: 170 }, () => ({
		x: Math.random(),
		y: Math.random(),
		z: .5 + Math.random() * .5
	}));
	update(e, t) {
		let n = Math.min(.1, (e - this.last) / 1e3), r = 1 - Math.exp(-n * 2.2), i = /* @__PURE__ */ new Date();
		this.last = e;
		let a = this.hour === "auto" ? i.getHours() + i.getMinutes() / 60 : this.hour, o = t ? h(a) : g;
		this.light = m(this.light, o, r);
		let s = t ? this.weather === "auto" ? v[Math.floor(Date.now() / _) % v.length] : this.weather : "clear";
		for (let e of [
			"rain",
			"fog",
			"snow"
		]) this.amount[e] += (+(e === s) - this.amount[e]) * r;
		let c = Math.max(this.amount.rain, this.amount.fog, this.amount.snow * .6);
		return {
			...this.light,
			tint: this.light.tint.map((e, t) => e * p(1, t === 2 ? .88 : .76, c)),
			shadow: this.light.shadow * (1 - c * .75),
			calm: 1 - c,
			...this.amount
		};
	}
	draw(e, t, n, r) {
		let { width: i, height: a } = e.canvas, { rain: o, fog: s, snow: c } = this.amount, l = t / 1e3, u = (e, t) => (e % t + t) % t;
		if (o > .02) {
			e.strokeStyle = `rgba(196, 216, 255, ${.42 * o})`, e.lineWidth = 2, e.beginPath();
			for (let t of this.drops) {
				let o = u(t.x * i - l * 190 * t.z - n, i + 40) - 20, s = u(t.y * a + l * 1150 * t.z - r, a + 60) - 30;
				e.moveTo(o, s), e.lineTo(o - 5 * t.z, s + 30 * t.z);
			}
			e.stroke();
		}
		if (c > .02) {
			e.fillStyle = `rgba(255, 255, 255, ${.85 * c})`;
			for (let t of this.drops) {
				let o = u(t.x * i + Math.sin(l * .9 + t.y * 20) * 22 - n, i + 20) - 10, s = u(t.y * a + l * 90 * t.z - r, a + 20) - 10, c = Math.round(3 + t.z * 4);
				e.fillRect(Math.round(o), Math.round(s), c, c);
			}
		}
		if (s > .02) {
			e.fillStyle = `rgba(214, 224, 232, ${.26 * s})`, e.fillRect(0, 0, i, a);
			for (let t = 0; t < 7; t++) {
				let r = u(t * 260 + l * (14 + t * 3) - n, i + 700) - 350, o = a * (.1 + t * .37 % .85), c = 240 + t * 22, d = e.createRadialGradient(r, o, 0, r, o, c);
				d.addColorStop(0, `rgba(236, 242, 246, ${.3 * s})`), d.addColorStop(1, "rgba(236, 242, 246, 0)"), e.fillStyle = d, e.fillRect(r - c, o - c, c * 2, c * 2);
			}
		}
	}
}, b = [
	"#7fb24a",
	"#a9c65a",
	"#d0a24a",
	"#5f9a48"
], x = 90, S = class {
	motes = Array.from({ length: 26 }, (e, t) => ({
		x: Math.random(),
		y: Math.random(),
		phase: Math.random() * 6.3,
		pace: .6 + Math.random() * .8,
		colour: b[t % b.length] ?? "#7fb24a"
	}));
	puffs = [];
	last = {
		x: 0,
		y: 0,
		at: 0,
		puff: 0
	};
	draw(e, t, n, r, i, a) {
		let o = (t - this.last.at) / 1e3, s = Math.hypot(n - this.last.x, r - this.last.y);
		o > 0 && o < .3 && s / o > x && t - this.last.puff > 90 && (this.puffs.push({
			x: n + (Math.random() - .5) * 6,
			y: r,
			at: t,
			size: 1.6 + Math.random() * 1.4
		}), this.last.puff = t), this.last = {
			...this.last,
			x: n,
			y: r,
			at: t
		}, this.puffs = this.puffs.filter((e) => t - e.at < 480), e.save();
		for (let i of this.puffs) {
			let a = (t - i.at) / 480, o = 480 + (i.x - n) * 4.4, s = 346 + (i.y - r) * 3.6 - a * 8;
			Math.hypot(o - 480, s - 346) < 14 || (e.fillStyle = `rgba(236, 226, 196, ${.5 * (1 - a)})`, e.beginPath(), e.arc(o, s, i.size * 4 * (.6 + a), 0, Math.PI * 2), e.fill());
		}
		let { width: c, height: l } = e.canvas, u = (e, t) => (e % t + t) % t, d = t / 1e3;
		for (let t of this.motes) {
			let o = Math.sin(d * t.pace + t.phase);
			if (i > .4) {
				let s = u(t.x * c + o * 34 - n * 4.4, c), f = u(t.y * l + Math.cos(d * t.pace * .7 + t.phase) * 26 - r * 3.6, l), p = Math.max(0, Math.sin(d * 1.7 * t.pace + t.phase * 2)) * i * a;
				if (p < .05) continue;
				e.fillStyle = `rgba(226, 255, 130, ${p * .2})`, e.beginPath(), e.arc(s, f, 11, 0, Math.PI * 2), e.fill(), e.fillStyle = `rgba(244, 255, 190, ${p})`, e.fillRect(s - 2, f - 2, 4, 4);
			} else if (t.x < .4) {
				let i = u(t.y * c * 2.5 + d * 46 * t.pace + o * 20 - n * 4.4, c + 40) - 20, s = u(t.x * l * 2.5 + d * 26 * t.pace - r * 3.6, l + 40) - 20;
				e.save(), e.translate(i, s), e.rotate(d * t.pace + t.phase), e.globalAlpha = .85 * a, e.fillStyle = t.colour, e.fillRect(-5, -2.5, 10, 5 * Math.abs(o) + 1), e.restore();
			}
		}
		e.restore();
	}
}, C = 3167828, w = 2048, T = {
	boy: {
		walk: 4818936,
		reflection: 4824088,
		battle: 0xd61a30,
		frames: 4814328,
		picture: 71
	},
	girl: {
		walk: 4866680,
		reflection: 4866712,
		battle: 0xd61d58,
		frames: 4862072,
		picture: 72
	}
}, E = {
	Ember: { colours: {
		skin: "#b57a50",
		hair: "#b5562f",
		outfit: "#4a78b8",
		shirt: "#e0592f",
		trim: "#ffd05a"
	} },
	Tide: { colours: {
		skin: "#f2c9a5",
		hair: "#d9873c",
		outfit: "#38a8b8",
		shirt: "#f4f1e4",
		trim: "#d7f06a"
	} },
	Dusk: { colours: {
		skin: "#9a6444",
		hair: "#7a55a8",
		outfit: "#5b78c0",
		shirt: "#b56be0",
		trim: "#ffb45e"
	} },
	Grove: { colours: {
		skin: "#e0a878",
		hair: "#4cc46c",
		outfit: "#a8784c",
		shirt: "#efe2bd",
		trim: "#e2703a"
	} }
}, D = () => ({
	art: "game",
	slot: "boy",
	...structuredClone(E.Ember)
}), O = (e, t) => e + 5 + t * 2 + (t >> 2);
function ee(e) {
	if (e.length !== 16777216) return !1;
	let t = new DataView(e.buffer);
	return Object.values(T).every((n) => e[n.battle] === 16 && e[n.battle + 1] === 32 && [
		4,
		13,
		22,
		31
	].every((t) => e[n.battle + t] === 0) && t.getUint32(C + n.picture * 8 + 4, !0) === (w | n.picture << 16));
}
var te = (e, t) => O(T[e].battle, t);
function k() {
	return Object.values(T).flatMap((e) => [
		{
			at: e.walk,
			size: 32,
			colour: (t) => e.walk + t * 2
		},
		{
			at: e.reflection,
			size: 32,
			colour: (t) => e.reflection + t * 2
		},
		{
			at: e.battle,
			size: O(0, 15) + 2,
			colour: (t) => O(e.battle, t)
		}
	]);
}
// src/panels.ts
var A = 240, ne = 160, re = 4, ie = 112, ae = 0xfffaf6f2, oe = 0xffffc45a, se = 0xff3d3029, ce = 34, le = 0xff00e7ff, ue = "#4aa8ff", de = "#ff5d6c", et = [28671, 228], tt = [32767, 16095], nt = class {
	boxes = /* @__PURE__ */ new Map();
	strip = null;
	cursor = null;
	shown = {
		x: 0,
		y: 0,
		at: 0
	};
	begin() {
		this.boxes = /* @__PURE__ */ new Map(), this.strip = null, this.cursor = null;
	}
	skin(e, t) {
		let n = ([n, r]) => e[t + 2] === n && e[t + 7] === r;
		return n(et) ? "box" : n(tt) ? "bar" : null;
	}
	health(e, t, n, r, i, a, o) {
		if (e === "bar") return t === 1 || t === 3 || t === 6 ? 0 : t === 2 || t === 4 ? 0xff6b5a4f : t === 5 ? se : n;
		if (t !== 6) {
			let e = `${a + 32 < A / 2 ? "theirs" : "ours"}${o}`, t = this.boxes.get(e);
			t ? (t.left = Math.min(t.left, r), t.right = Math.max(t.right, r + 1), t.top = Math.min(t.top, i), t.bottom = Math.max(t.bottom, i + 1)) : this.boxes.set(e, {
				left: r,
				right: r + 1,
				top: i,
				bottom: i + 1
			});
		}
		return i - o >= ce && (t === 3 || t === 4) ? t === 4 && i - o === ce ? le : se : t === 1 ? ae : t >= 9 ? n : 0;
	}
	text(e, t, n, r) {
		let i = /* @__PURE__ */ new Uint16Array(38400);
		for (let n = 0; n < ne; n++) for (let r = 0; r < A; r++) (t[n * A + r] ?? 0) & 1 && (i[n * A + r] = e(r, n));
		let a = new Uint8Array(A / 8 * (ne / 8)).fill(1);
		i.forEach((e, t) => {
			e !== 1 && e !== 7 && e !== 9 && (a[(t % A >> 3) + (Math.floor(t / A) >> 3) * (A / 8)] = 0);
		});
		for (let e = 0; e < ne; e++) for (let t = 0; t < A; t++) {
			let o = e * A + t, s = i[o] ?? 0;
			if (!s) continue;
			e >= ie && (this.strip = {
				left: 0,
				right: A,
				top: Math.min(this.strip?.top ?? e, e),
				bottom: e + 1
			});
			let c = a[(t >> 3) + (e >> 3) * (A / 8)] === 1;
			if (c && s === 9) {
				let n = this.cursor;
				this.cursor = n ? {
					left: Math.min(n.left, t),
					right: Math.max(n.right, t + 1),
					top: Math.min(n.top, e),
					bottom: Math.max(n.bottom, e + 1)
				} : {
					left: t,
					right: t + 1,
					top: e,
					bottom: e + 1
				}, r(o, oe);
			} else if (s === 92 || s === 93) {
				let e = n[s] ?? 0, t = e & 255, i = e >> 8 & 255, a = e >> 16 & 255;
				r(o, Math.max(t, i, a) - Math.min(t, i, a) > 40 ? e : ae);
			} else s === 1 && !c ? r(o, ae) : s > 1 && s < 6 ? r(o, n[s] ?? 0) : e < ie && r(o, 0xeb2b1c15);
		}
	}
	draw(e, t, n) {
		e.save(), e.scale(re, re);
		for (let [t, n] of this.boxes) this.box(e, n, t.startsWith("ours"));
		this.strip && this.message(e, this.strip, t), n < .97 && this.strip && (e.fillStyle = `rgba(0, 0, 0, ${1 - n})`, e.fillRect(0, this.strip.top, A, this.strip.bottom - this.strip.top)), e.restore();
	}
	box(e, { left: t, right: n, top: r, bottom: i }, a) {
		let o = t - 3, s = n + 4, c = (t, n) => {
			e.beginPath(), e.moveTo(o + 5 + t, r + n), e.lineTo(s + t, r + n), e.lineTo(s - 5 + t, i + 1 + n), e.lineTo(o + t, i + 1 + n), e.closePath();
		};
		e.fillStyle = "rgba(0, 0, 0, 0.28)", c(1.5, 1.5), e.fill();
		let l = e.createLinearGradient(0, r, 0, i);
		l.addColorStop(0, "rgba(38, 45, 62, 0.95)"), l.addColorStop(1, "rgba(15, 19, 29, 0.95)"), e.fillStyle = l, c(0, 0), e.fill(), e.save(), e.clip(), e.fillStyle = a ? ue : de, e.beginPath(), a ? (e.moveTo(s - 1.5, r), e.lineTo(s, r), e.lineTo(s - 5, i + 1), e.lineTo(s - 5 - 1.5, i + 1)) : (e.moveTo(o + 5, r), e.lineTo(o + 5 + 1.5, r), e.lineTo(o + 1.5, i + 1), e.lineTo(o, i + 1)), e.fill(), e.fillStyle = "rgba(255, 255, 255, 0.12)", e.fillRect(o, r, s - o, .5), e.restore();
	}
	message(e, { top: t, bottom: n }, r) {
		let i = e.createLinearGradient(0, ie, 0, ne);
		if (i.addColorStop(0, "#242b3b"), i.addColorStop(1, "#0e121b"), e.fillStyle = i, e.fillRect(0, t, A, n - t), t <= 113) {
			let n = e.createLinearGradient(0, 0, A, 0);
			n.addColorStop(0, ue), n.addColorStop(1, "rgba(74, 168, 255, 0.1)"), e.fillStyle = n, e.fillRect(0, t, A, .75);
		}
		let a = this.cursor;
		if (!a || a.top < ie) return;
		let o = a.left - 2, s = (a.top + a.bottom) / 2 - 7.5, c = a.left >= 120 ? 52 : 66;
		(this.shown.x !== o || this.shown.y !== s) && (this.shown = {
			x: o,
			y: s,
			at: r
		});
		let l = 1 - (1 - Math.min(1, (r - this.shown.at) / 140)) ** 2;
		e.globalAlpha = .35 + l * .65, e.fillStyle = "rgba(74, 168, 255, 0.26)", e.beginPath(), e.roundRect(o, s, c * (.85 + l * .15), 15, 3), e.fill(), e.strokeStyle = `rgba(120, 196, 255, ${.65 + Math.sin(r / 320) * .2})`, e.lineWidth = .6, e.stroke(), e.globalAlpha = 1;
	}
}, j = 960, rt = 640, M = 142, it = 690, at = 70, ot = 760, st = 230, ct = 60, N = 512, lt = 470, ut = M + Math.round(it * at / lt), dt = [[
	90,
	166,
	230
], [
	214,
	236,
	246
]], en = [[
	104,
	122,
	232
], [
	255,
	232,
	176
]], tn = [[
	38,
	42,
	84
], [
	128,
	146,
	190
]], nn = [[
	132,
	146,
	162
], [
	196,
	206,
	212
]], P = (e, t, n) => [
	0,
	1,
	2
].map((r) => Math.round((e[r] ?? 0) + ((t[r] ?? 0) - (e[r] ?? 0)) * n)), F = (e, t = 1) => `rgba(${e.join(",")},${t})`, rn = (e, t) => Object.assign(document.createElement("canvas"), {
	width: e,
	height: t
}), an = (e) => () => (e = e * 1664525 + 0x3c6ef35f >>> 0) / 4294967296, on = class {
	key = "";
	ground = rn(N, N);
	average = [
		120,
		180,
		120
	];
	plants = [];
	trees = [];
	snowy = {
		tree: null,
		grass: null
	};
	plaster = null;
	high = dt[0];
	low = dt[1];
	paint(e, t, n, r, i, a) {
		this.key !== t.key && this.prepare(t);
		let o = t.terrain === "field", s = o && !t.water ? n.snow : 0;
		if (o && this.mixSky(n), e.save(), e.translate(j / 2, 300), e.scale(2 - i, 2 - i), e.translate(-480, -300), t.terrain === "field" ? (this.sky(e, r, a, 1 - n.lamp * .7), (t.shore || t.water) && this.sea(e, a, t.water), t.water || this.hills(e, r, t.shore ? .45 : 1, s)) : t.terrain === "room" ? this.walls(e, t, r) : this.rocks(e, r, t.terrain === "deep"), this.floor(e, t, r, a), t.terrain === "room" && this.skirting(e), o && this.weathered(e, t, n, a), e.imageSmoothingEnabled = !1, t.tree) for (let i of this.trees) {
			let a = it / i.z, o = i.size * a, c = this.across(i.x, i.z, r), l = M + at * a;
			if (c < -o - ct || c > j + o + ct) continue;
			e.fillStyle = `rgba(11, 18, 48, ${.08 + n.shadow * .45})`, e.beginPath(), e.ellipse(c, l - o * .04, o * .46, o * .09, 0, 0, Math.PI * 2), e.fill();
			let u = o * t.tree.height / t.tree.width;
			e.drawImage(t.tree, c - o / 2, l - u, o, u), s > .03 && this.snowy.tree && (e.globalAlpha = s, e.drawImage(this.snowy.tree, c - o / 2, l - u, o, u), e.globalAlpha = 1);
		}
		t.terrain === "deep" && this.depths(e, a);
		let c = t.terrain === "field" ? this.low : this.gloom(t.terrain === "deep"), l = e.createLinearGradient(0, 72, 0, 262);
		if (l.addColorStop(0, F(c, 0)), l.addColorStop(.45, F(c, t.terrain === "field" ? .34 : .5)), l.addColorStop(1, F(c, 0)), e.fillStyle = l, t.terrain !== "room" && e.fillRect(-60, 72, 1080, 190), o && n.fog > .02) {
			let t = e.createLinearGradient(0, 12, 0, 470);
			t.addColorStop(0, F(this.low, .35 * n.fog)), t.addColorStop(.32, F(this.low, .88 * n.fog)), t.addColorStop(1, F(this.low, 0)), e.fillStyle = t, e.fillRect(-60, 12, 1080, 460);
		}
		if (this.clearing(e, 712, 284, 205, 30, t.water), this.clearing(e, 284, 462, 300, 52, t.water), t.grass) for (let i of this.plants) {
			let o = it / i.z, c = i.size * o, l = this.across(i.x, i.z, r), u = M + at * o, d = t.grass.height / 2, f = Math.sin(a / 900 + i.phase) * c * (.035 + n.rain * .05 + n.snow * .02);
			e.drawImage(t.grass, 0, d, 16, d, l - c / 2, u - c / 2, c, c / 2), e.drawImage(t.grass, 0, 0, 16, d, l - c / 2 + f, u - c, c, c / 2 + .6), s > .03 && this.snowy.grass && (e.globalAlpha = s, e.drawImage(this.snowy.grass, 0, 0, 16, d, l - c / 2 + f, u - c, c, c / 2 + .6), e.globalAlpha = 1);
		}
		e.restore();
	}
	shine(e, t, n) {
		let r = Math.max(0, t.lamp - .25) * 1.33 * t.calm;
		if (r < .03) return;
		let i = an(19);
		for (let t = 0; t < 60; t++) {
			let a = i() * j, o = i() * 74, s = i() < .2 ? 4 : 2;
			e.fillStyle = `rgba(240, 246, 255, ${r * (.45 + .4 * Math.sin(n / 800 + t * 2.3))})`, e.fillRect(Math.round(a), Math.round(o), s, s);
		}
		let a = e.createRadialGradient(560, 44, 12, 560, 44, 90);
		a.addColorStop(0, `rgba(226, 236, 255, ${.35 * r})`), a.addColorStop(1, "rgba(226, 236, 255, 0)"), e.fillStyle = a, e.fillRect(470, 0, 180, 134), e.fillStyle = `rgba(250, 248, 226, ${r})`, e.beginPath(), e.arc(560, 44, 20, 0, Math.PI * 2), e.fill(), e.fillStyle = `rgba(214, 212, 196, ${r})`;
		for (let [t, n, r] of [
			[
				553,
				38,
				5
			],
			[
				567,
				49,
				4
			],
			[
				556,
				53,
				3
			]
		]) e.beginPath(), e.arc(t, n, r, 0, Math.PI * 2), e.fill();
	}
	mixSky(e) {
		let t = Math.max(0, Math.min(1, (e.tint[0] - e.tint[2] - 25) / 80)) * (1 - e.lamp * .5), n = e.lamp;
		[this.high, this.low] = [0, 1].map((r) => P(P(P(dt[r], en[r], t), tn[r], n), P(nn[r], tn[r], n * .8), 1 - e.calm));
	}
	weathered(e, t, n, r) {
		if (n.snow > .02 && !t.water && (e.fillStyle = `rgba(240, 246, 255, ${.66 * n.snow})`, e.fillRect(-60, 192, 1080, 508)), !(n.rain < .02)) {
			e.fillStyle = `rgba(16, 34, 66, ${.24 * n.rain})`, e.fillRect(-60, 192, 1080, 508), e.lineWidth = 2;
			for (let t = 0; t < 46; t++) {
				let i = r / 620 + t * .37, a = i % 1, o = an(Math.floor(i) * 131 + t * 977 >>> 0);
				o();
				let s = o() * j, c = 214 + o() * 236, l = (c - M) / 330;
				e.strokeStyle = `rgba(226, 240, 255, ${.6 * (1 - a) * n.rain})`, e.beginPath(), e.ellipse(s, c, (4 + 22 * a) * l, (1.5 + 6 * a) * l, 0, 0, Math.PI * 2), e.stroke();
			}
		}
	}
	dusted(e) {
		if (!e) return null;
		let t = rn(e.width, e.height), n = t.getContext("2d");
		if (!n) return null;
		n.drawImage(e, 0, 0), n.globalCompositeOperation = "source-atop";
		let r = n.createLinearGradient(0, 0, 0, t.height);
		return r.addColorStop(0, "rgba(246, 250, 255, 0.95)"), r.addColorStop(.45, "rgba(236, 244, 255, 0.6)"), r.addColorStop(1, "rgba(226, 238, 255, 0.12)"), n.fillStyle = r, n.fillRect(0, 0, t.width, t.height), t;
	}
	across(e, t, n) {
		return j / 2 + e * it / t + n * 4 * (1 - st / t);
	}
	sky(e, t, n, r) {
		let i = e.createLinearGradient(0, -60, 0, M);
		i.addColorStop(0, F(this.high)), i.addColorStop(1, F(this.low)), e.fillStyle = i, e.fillRect(-60, -60, 1080, 206);
		let a = an(11);
		for (let i = 0; i < 6; i++) {
			let i = 90 + a() * 120, o = 1460, s = (a() * o + n * .006 + t * 4) % o - 250, c = 6 + a() * 74;
			for (let [t, n, a, o] of [
				[
					0,
					0,
					1,
					.16
				],
				[
					-.18,
					-.09,
					.5,
					.2
				],
				[
					.16,
					-.13,
					.42,
					.24
				]
			]) e.fillStyle = F(P(this.low, [
				255,
				255,
				255
			], .6), .62 * r), e.beginPath(), e.ellipse(s + t * i, c + n * i, a * i / 2, o * i / 2, 0, 0, Math.PI * 2), e.fill();
		}
	}
	hills(e, t, n, r) {
		for (let [i, a, o, s] of [[
			62,
			.62,
			.0061,
			2.6
		], [
			34,
			.4,
			.0104,
			3
		]]) {
			e.fillStyle = F(P(P(P(this.average, [
				40,
				90,
				90
			], .35), [
				236,
				244,
				252
			], r * .75), this.low, a)), e.beginPath(), e.moveTo(-60, 154);
			for (let r = -60; r <= 1020; r += 8) {
				let a = (r - t * s) * o;
				e.lineTo(r, M - i * n * (.45 + .3 * Math.sin(a + i) + .25 * Math.sin(a * 2.3 + 1)));
			}
			e.lineTo(1020, 154), e.fill();
		}
	}
	sea(e, t, n) {
		e.fillStyle = n ? F(P(this.average, this.low, .3)) : "#4f93cf", e.fillRect(-60, 128, 1080, 82), e.fillStyle = "rgba(255, 255, 255, 0.45)";
		let r = an(5);
		for (let n = 0; n < 40; n++) {
			let i = r() * j, a = 131 + r() * 40, o = 14 + r() * 34;
			e.globalAlpha = .35 + .35 * Math.sin(t / 700 + n * 1.7), e.fillRect(Math.round(i), Math.round(a), o, 2);
		}
		e.globalAlpha = 1;
	}
	gloom(e) {
		return e ? [
			28,
			92,
			150
		] : P(this.average, [
			22,
			18,
			34
		], .72);
	}
	rocks(e, t, n) {
		e.fillStyle = F(P(this.gloom(n), n ? [
			90,
			180,
			220
		] : [
			8,
			6,
			14
		], n ? .25 : .55)), e.fillRect(-60, -60, 1080, 292);
		let r = n ? P(this.average, [
			40,
			110,
			160
		], .6) : this.average;
		for (let [i, a, o, s, c, l] of [
			[
				0,
				164,
				150,
				74,
				.74,
				2
			],
			[
				1,
				186,
				100,
				96,
				.52,
				2.6
			],
			[
				2,
				204,
				56,
				120,
				.34,
				3.2
			]
		]) {
			let u = an(31 + i * 17), d = P(r, n ? [
				20,
				60,
				110
			] : [
				16,
				12,
				26
			], c), f = P(d, [
				0,
				0,
				10
			], .28);
			for (let n = -180; n < 1140; n += s * .62) {
				let r = s * (.8 + u() * .7), i = o * (.55 + u() * .6), c = n + t * l, p = c + r * (.3 + u() * .3), m = a - i;
				e.fillStyle = F(d), e.beginPath(), e.moveTo(c, a + 40), e.lineTo(c + r * .08, m + i * .35), e.lineTo(p, m), e.lineTo(c + r * .86, m + i * .28), e.lineTo(c + r, a + 40), e.fill(), e.fillStyle = F(f), e.beginPath(), e.moveTo(p, m), e.lineTo(c + r * .86, m + i * .28), e.lineTo(c + r, a + 40), e.lineTo(p + r * .12, a + 40), e.lineTo(p - r * .04, m + i * .5), e.fill();
			}
			if (!n) for (let n = -60; n < 1020; n += s * .8) {
				let r = s * (.24 + u() * .3), a = n + u() * s * .5 + t * l, o = (24 + u() * 60) * (.6 + i * .25);
				e.fillStyle = F(d), e.beginPath(), e.moveTo(a, -60), e.lineTo(a + r, -60), e.lineTo(a + r * .55, o), e.fill();
			}
		}
	}
	depths(e, t) {
		e.save(), e.globalCompositeOperation = "screen";
		for (let n = 0; n < 6; n++) {
			let r = 80 + n * 170 + Math.sin(t / 2600 + n) * 26, i = e.createLinearGradient(0, -60, 0, 420);
			i.addColorStop(0, `rgba(150, 220, 255, ${.2 + .08 * Math.sin(t / 1500 + n * 2)})`), i.addColorStop(1, "rgba(150, 220, 255, 0)"), e.fillStyle = i, e.beginPath(), e.moveTo(r, -60), e.lineTo(r + 50, -60), e.lineTo(r - 30, 420), e.lineTo(r - 130, 420), e.fill();
		}
		e.restore();
		let n = an(3);
		e.strokeStyle = "rgba(214, 242, 255, 0.55)", e.lineWidth = 2;
		for (let r = 0; r < 22; r++) {
			let i = 440 - (n() * 480 + t * (.02 + n() * .03)) % 480, a = n() * j + Math.sin(t / 600 + r) * 6;
			e.beginPath(), e.arc(a, i, 3 + n() * 5, 0, Math.PI * 2), e.stroke();
		}
	}
	walls(e, t, n) {
		let r = t.wall, i = n * 4 * (1 - st / lt);
		if (e.fillStyle = F(this.plaster ?? P(this.average, [
			70,
			66,
			84
		], .55)), e.fillRect(-60, -60, 1080, 306), !r) return;
		let a = 4.2, o = r.height * a, s = r.width * a;
		e.imageSmoothingEnabled = !1;
		for (let t = j / 2 - s / 2 + i - Math.ceil(j / s) * s; t < 1020; t += s) e.drawImage(r, t, 246 - o, s + .5, o);
		let c = e.createLinearGradient(0, -60, 0, 246);
		c.addColorStop(0, "rgba(14, 12, 30, 0.55)"), c.addColorStop(1, "rgba(14, 12, 30, 0.06)"), e.fillStyle = c, e.fillRect(-60, -60, 1080, 306);
	}
	skirting(e) {
		let t = e.createLinearGradient(0, ut, 0, 271);
		t.addColorStop(0, "rgba(14, 12, 30, 0.42)"), t.addColorStop(1, "rgba(14, 12, 30, 0)"), e.fillStyle = t, e.fillRect(-60, ut, 1080, 26);
	}
	floor(e, t, n, r) {
		let i = t.terrain === "room" ? ut : M + (t.terrain === "field" ? 0 : 50);
		e.fillStyle = F(P(this.average, t.terrain === "field" ? this.low : this.gloom(t.terrain === "deep"), .35)), t.shore && t.terrain === "field" || e.fillRect(-60, i, 1080, rt - i + ct), e.imageSmoothingEnabled = !0;
		let a = Math.max(i, M + Math.ceil(it * at / ot));
		for (let i = a; i < 700; i++) {
			let a = it * at / (i + .5 - M), o = it / a, s = N * o, c = t.water ? Math.sin(a / 9 + r / 700) * 3 * o : 0, l = Math.floor(a + (t.water ? r / 90 : 0)) % N, u = this.across(-256, a, n) + c;
			for (; u > -60;) u -= s;
			for (; u < 1020; u += s) e.drawImage(this.ground, 0, l, N, 1, u, i, s + .5, 1.4);
		}
	}
	clearing(e, t, n, r, i, a) {
		if (a) {
			e.strokeStyle = "rgba(235, 248, 255, 0.5)", e.lineWidth = 3;
			for (let a of [.62, .84]) e.beginPath(), e.ellipse(t, n, r * a, i * a, 0, 0, Math.PI * 2), e.stroke();
			return;
		}
		let o = P(this.average, [
			255,
			250,
			214
		], .42), s = P(this.average, [
			28,
			52,
			40
		], .4);
		for (let [a, c, l] of [
			[
				1,
				s,
				.4
			],
			[
				.96,
				o,
				.55
			],
			[
				.8,
				o,
				.45
			]
		]) e.fillStyle = F(c, l), e.beginPath(), e.ellipse(t, n, r * a, i * a, 0, 0, Math.PI * 2), e.fill();
	}
	fillGaps(e) {
		let t = e?.getContext("2d");
		if (!e || !t) return null;
		let { width: n, height: r } = e, i = t.getImageData(0, 0, n, r), a = new Uint32Array(i.data.buffer), o = /* @__PURE__ */ new Map(), s = (e) => !(e >>> 24) || !(e & 0xe0e0e0);
		for (let e = 0; e < n * Math.min(12, r); e++) {
			let t = a[e] ?? 0;
			s(t) || o.set(t, (o.get(t) ?? 0) + 1);
		}
		let c = [...o].sort((e, t) => t[1] - e[1])[0]?.[0];
		if (c === void 0) return null;
		for (let e = 0; e < n; e++) for (let t = 0; t < r && s(a[t * n + e] ?? 0); t++) a[t * n + e] = c;
		return t.putImageData(i, 0, 0), [
			c & 255,
			c >> 8 & 255,
			c >> 16 & 255
		];
	}
	prepare(e) {
		this.key = e.key;
		let t = this.ground.getContext("2d"), n = e.floor.getContext("2d")?.getImageData(0, 0, 16, 16).data;
		if (!t || !n) return;
		let r = [
			0,
			0,
			0
		];
		for (let e = 0; e < n.length; e += 4) for (let t = 0; t < 3; t++) r[t] = (r[t] ?? 0) + (n[e + t] ?? 0) / 256;
		this.average = r.map(Math.round);
		for (let n = 0; n < N; n += 16) for (let r = 0; r < N; r += 16) t.drawImage(e.floor, r, n);
		let i = an(7);
		for (let n = 0; n < (e.terrain === "room" ? 0 : 70); n++) {
			let e = i() * N, r = i() * N, a = 18 + i() * 46, o = n % 2 == 0;
			for (let n of [
				-512,
				0,
				N
			]) for (let i of [
				-512,
				0,
				N
			]) {
				let s = t.createRadialGradient(e + n, r + i, 0, e + n, r + i, a);
				s.addColorStop(0, o ? F(P(this.average, [
					10,
					30,
					50
				], .7), .2) : "rgba(255, 250, 190, 0.15)"), s.addColorStop(1, o ? F(P(this.average, [
					10,
					30,
					50
				], .7), 0) : "rgba(255, 250, 190, 0)"), t.fillStyle = s, t.fillRect(e + n - a, r + i - a, a * 2, a * 2);
			}
		}
		this.plaster = this.fillGaps(e.wall), this.snowy = {
			tree: this.dusted(e.tree),
			grass: this.dusted(e.grass)
		}, this.trees = [];
		for (let [e, t, n] of [
			[
				720,
				54,
				92
			],
			[
				600,
				66,
				96
			],
			[
				500,
				84,
				98
			]
		]) for (let r = -620; r < 620; r += t) e === 500 && Math.abs(r) < 210 || this.trees.push({
			x: r + (i() - .5) * t * .5,
			z: e + (i() - .5) * 40,
			size: n * (.88 + i() * .24),
			phase: 0
		});
		this.plants = [];
		for (let e = 0; e < 150; e++) {
			let e = 165 + i() * 400, t = (i() - .5) * 1.6 * e, n = it / e, r = j / 2 + t * n, a = M + at * n, o = (e, t, n, i) => ((r - e) / n) ** 2 + ((a - t) / i) ** 2 < 1;
			o(712, 288, 235, 44) || o(284, 470, 330, 78) || this.plants.push({
				x: t,
				z: e,
				size: 16 + (e - 165) * .035,
				phase: i() * 6.3
			});
		}
		this.trees.sort((e, t) => t.z - e.z), this.plants.sort((e, t) => t.z - e.z);
	}
}, sn = 13, cn = 15, I = 27, ln = 29, L = 432, un = 464, dn = 1023, er = 226072, tr = 227092, nr = 1500, R = 7, rr = /* @__PURE__ */ new Set([96, 105]), ir = 26, ar = /* @__PURE__ */ new Set([
	2,
	3,
	36
]), z = /* @__PURE__ */ new Set([
	16,
	17,
	18,
	19,
	20,
	21
]), or = 2, sr = 32, cr = 8, lr = 420, ur = 3, B = 4, V = 5, H = 6, dr = 3, ei = 1, ti = 2, ni = 24, ri = 4, ii = 40, ai = {
	sx: 2,
	sy: 3,
	shadow: .24
}, oi = ((e, t, n, r) => ({
	sin: Math.sin(e * Math.PI / 180),
	cos: Math.cos(e * Math.PI / 180),
	stand: t,
	scale: n,
	x: 480,
	y: r,
	panX: 0
}))(54, 1.5, 4.4, 350), si = 96, ci = 208;
function li(e, t, n) {
	let r = Math.min(n, (e[t + 1] ?? 0) | (e[t + 2] ?? 0) << 8 | (e[t + 3] ?? 0) << 16), i = new Uint8Array(r), a = t + 4, o = 0;
	for (; o < r && a < e.length;) {
		let t = e[a++] ?? 0;
		for (let n = 7; n >= 0 && o < r; n--) {
			if (!(t >> n & 1)) {
				i[o++] = e[a++] ?? 0;
				continue;
			}
			let s = (e[a] ?? 0) << 8 | (e[a + 1] ?? 0);
			a += 2;
			for (let e = (s >> 12) + 3; e > 0 && o < r; e--, o++) i[o] = i[o - (s & 4095) - 1] ?? 0;
		}
	}
	return i;
}
var ui = (e, t) => Object.assign(document.createElement("canvas"), {
	width: e,
	height: t
}), di = () => ({
	ground: ui(L, un),
	solid: ui(L, un),
	props: ui(L, un),
	dark: ui(L, un)
}), ea = class {
	art = di();
	stored = null;
	arena = new on();
	place = null;
	lens = oi;
	sprite = ui(64, 64);
	shadows = ui(960, 640);
	plan = null;
	arrived = {
		key: "",
		at: 0
	};
	m;
	colours = /* @__PURE__ */ new Uint32Array(512);
	at(e, t, n) {
		let { sin: r, cos: i, stand: a, scale: o, panX: s, x: c, y: l } = this.lens, u = o * lr / Math.max(40, lr - t * i - n * r);
		return [
			c + (e - s) * u,
			l + (t * r - n * i * a) * u,
			u
		];
	}
	tileset(e) {
		let { u32: t, wram: n, rom: r } = this.m, i = (e) => e - 0x8000000 + r;
		return {
			set: i(t[i(t[n + er >> 2] ?? 0) + (e < 512 ? 16 : 20) >> 2] ?? 0),
			index: e < 512 ? e : e - 512
		};
	}
	behaviour(e) {
		let { set: t, index: n } = this.tileset(e);
		return (this.m.u16[(this.m.u32[t + 16 >> 2] ?? 0) - 0x8000000 + this.m.rom + n * 2 >> 1] ?? 0) & 255;
	}
	overhead(e) {
		let { set: t, index: n } = this.tileset(e);
		return !((this.m.u16[(this.m.u32[t + 16 >> 2] ?? 0) - 0x8000000 + this.m.rom + n * 2 >> 1] ?? 0) >> 12);
	}
	square(e, t, n, r, i) {
		let { u8: a, u16: o, u32: s, rom: c, vram: l, stored: u } = this.m, { set: d, index: f } = this.tileset(e), p = u?.tiles ?? a, m = u ? 0 : l, h = (s[d + 12 >> 2] ?? 0) - 0x8000000 + c + f * 16 + t * 8, g = 0;
		for (let e = 0; e < 4; e++) {
			let t = o[h + e * 2 >> 1] ?? 0, a = m + (t & 1023) * 32, s = t >> 12 << 4;
			for (let o = 0; o < 8; o++) for (let c = 0; c < 8; c++) {
				let l = t & 1024 ? 7 - c : c, u = p[a + (t & 2048 ? 7 - o : o) * 4 + (l >> 1)] ?? 0, d = l & 1 ? u >> 4 : u & 15;
				d && (n[(i + (e >> 1) * 8 + o) * L + r + (e & 1) * 8 + c] = this.colours[s | d] ?? 0, g++);
			}
		}
		return g;
	}
	cell(e, t, n) {
		let { u16: r, u32: i, wram: a, rom: o } = this.m, s = t >= 0 && n >= 0 && t < e.width && n < e.height ? r[a + e.data + (n * e.width + t) * 2 >> 1] ?? 0 : dn;
		return (s & 1023) === dn ? (r[((i[(i[a + er >> 2] ?? 0) - 0x8000000 + o + 8 >> 2] ?? 0) - 0x8000000 + o >> 1) + (t + 1 & 1) + (n + 1 & 1) * 2] ?? 0) | 3072 : s;
	}
	survey(e, t) {
		let n = 0;
		for (let t = 0; t < e.width * e.height; t += 3) n = n * 31 + (this.m.u16[this.m.wram + e.data + t * 2 >> 1] ?? 0) | 0;
		let r = `${this.m.u32[this.m.wram + er >> 2]}:${n}`, i = performance.now();
		if (this.arrived.key !== r) this.arrived = {
			key: r,
			at: i
		};
		else if (this.plan?.key === r && this.plan.settled) return this.plan;
		let a = this.colours;
		return this.colours = this.unfaded(), this.plan = {
			...this.sort(e, t, r),
			settled: i - this.arrived.at > nr
		}, this.colours = a, this.plan;
	}
	forget() {
		this.plan = null, this.place = null, this.arrived = {
			key: "",
			at: 0
		};
	}
	unfaded() {
		if (this.m.stored) return this.m.stored.colours;
		let e = /* @__PURE__ */ new Uint32Array(512), t = this.m.wram + tr >> 1;
		for (let n = 0; n < 512; n++) {
			let r = this.m.u16[t + n] ?? 0;
			e[n] = 0xff000000 | (r >> 10 & 31) << 19 | (r >> 5 & 31) << 11 | (r & 31) << 3;
		}
		return e;
	}
	sort(e, t, n) {
		let { width: r, height: i } = e, a = new Uint8Array(r * i), o = new Uint8Array(r * i), s = new Uint8Array(r * i), c = /* @__PURE__ */ new Map(), l = /* @__PURE__ */ new Map(), u = /* @__PURE__ */ new Map(), d = new Uint32Array(L * 16), f = (e) => {
			let t = u.get(e);
			if (t !== void 0) return t;
			d.fill(0), this.square(e, 0, d, 0, 0), this.square(e, 1, d, 0, 0);
			let n = 0, r = 0, i = 0;
			for (let e = 0; e < 16; e++) for (let t = 0; t < 16; t++) {
				let a = d[e * L + t] ?? 0;
				n += a & 255, r += a >> 8 & 255, i += a >> 16 & 255;
			}
			let a = r > n * 1.1 && r > i * 1.1;
			return u.set(e, a), a;
		};
		if (t) return {
			key: n,
			leafy: f,
			afloat: new Uint8Array(r * i),
			sea: 0,
			lawn: 0,
			front: new Int16Array(r * i),
			...this.surveyRoom(e)
		};
		for (let t = 0; t < r * i; t++) {
			let n = this.cell(e, t % r, Math.floor(t / r)), i = n & 1023, u = this.behaviour(i);
			if (s[t] = +!!rr.has(u), o[t] = s[t] || n & 3072 && !(u >= 56 && u <= 63) ? 1 : 0, o[t]) a[t] = !s[t] && f(i) ? 1 : 0;
			else {
				let e = z.has(u) ? l : c;
				e.set(i, (e.get(i) ?? 0) + 1);
			}
		}
		let p = new Uint8Array(r * i), m = [], h = (t) => this.cell(e, t % r, Math.floor(t / r)) & 1023;
		for (let e = 0; e < r * i; e++) {
			if (!o[e] || a[e] === 1 || p[e]) continue;
			let t = [e];
			p[e] = 1;
			let n = !1;
			for (let e = 0; e < t.length; e++) {
				let c = t[e], l = c % r;
				s[c] && (n = !0);
				for (let e of [
					l > 0 ? c - 1 : -1,
					l < r - 1 ? c + 1 : -1,
					c - r,
					c + r
				]) e >= 0 && e < r * i && o[e] && a[e] !== 1 && !p[e] && (p[e] = 1, t.push(e));
			}
			m.push({
				group: t,
				hasDoor: n
			});
		}
		let g = /* @__PURE__ */ new Set(), _ = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Map();
		for (let e = 0; e < r * i; e++) o[e] && a[e] === 1 && _.set(h(e), (_.get(h(e)) ?? 0) + 1);
		for (let { group: e, hasDoor: t } of m) for (let n of e) {
			let e = h(n);
			_.set(e, (_.get(e) ?? 0) + 1), t || v.set(e, (v.get(e) ?? 0) + 1);
		}
		for (let [e, t] of _) (t >= ni || (v.get(e) ?? 0) * 2 > t) && g.add(e);
		for (let { group: e, hasDoor: t } of m) {
			let n = new Set(e), i = /* @__PURE__ */ new Set(), o = (e, t) => {
				let i = [];
				for (let t = e; n.has(t) && !g.has(h(t)); t -= r) i.push(t);
				for (let a = e + r; n.has(a) && Math.floor(a / r) <= t && !g.has(h(a)); a += r) i.unshift(a);
				return i;
			}, c = e.filter((e) => s[e]).map((e) => ({
				base: Math.floor(e / r),
				run: o(e, Math.floor(e / r))
			}));
			for (let { run: e, base: t } of c) if (e.length && !i.has(e[0])) {
				for (let t of e) i.add(t);
				for (let n = e[0] + r; Math.floor(n / r) <= t && a[n] === 1 && (_.get(h(n)) ?? 0) <= ri; n += r) a[n] = 0, i.add(n);
				for (let a of [-1, 1]) for (let s of e) {
					let l = s % r + a, u = e[0];
					if (l < 0 || l >= r || !n.has(s + a) || i.has(s + a) || g.has(h(s + a))) continue;
					let d = o(s + a, t), f = d[0], p = n.has(f + r) && n.has(f + 2 * r) && n.has(f + 3 * r) && g.has(h(f + 2 * r)), m = d.some((e) => e % r + a >= 0 && e % r + a < r && this.behaviour(h(e + a)) === ii);
					!p && !m && Math.abs(Math.floor(f / r) - Math.floor(u / r)) <= 3 && c.push({
						base: t,
						run: d
					});
				}
			}
			for (let e of [...i]) if (!(i.has(e - r) || i.has(e + r) && i.has(e + 2 * r))) for (let t = e - r; t >= 0 && a[t] === 1 && (_.get(h(t)) ?? 0) <= ri; t -= r) a[t] = 0, i.add(t);
			for (let e of i) {
				let t = e + 1;
				for (; t % r && a[t] === 1 && t - e <= 4;) t++;
				if (t > e + 1 && t % r && i.has(t)) for (let n = e + 1; n < t; n++) a[n] = 0, i.add(n);
			}
			for (let o of [i, new Set(e.filter((e) => !i.has(e)))]) for (let e of o) {
				if (o.has(e - r)) continue;
				let s = 1;
				for (; o.has(e + s * r);) s++;
				let c = t && o === i, l = c && n.has(e - r), u = c && s > or && s <= cr ? 3 : s <= 2 && !l ? 2 : 0;
				for (let t = 0; t < s; t++) a[e + t * r] = u;
			}
		}
		let y = [...c].sort((e, t) => t[1] - e[1])[0]?.[0] ?? 1, b = [...c].filter(([e, t]) => t >= 30 && f(e) && !ar.has(this.behaviour(e))).sort((e, t) => t[1] - e[1])[0]?.[0] ?? y, x = [...l].sort((e, t) => t[1] - e[1])[0]?.[0] ?? y, S = new Uint8Array(r * i), C = new Uint8Array(r * i), w = [];
		for (let t = 0; t < r * i; t++) o[t] || (C[t] = 1, S[t] = +!!z.has(this.behaviour(this.cell(e, t % r, Math.floor(t / r)) & 1023)), w.push(t));
		for (let e = 0; e < w.length; e++) {
			let t = w[e], n = t % r;
			for (let e of [
				t - r,
				t + r,
				n > 0 ? t - 1 : -1,
				n < r - 1 ? t + 1 : -1
			]) e >= 0 && e < r * i && !C[e] && (C[e] = 1, S[e] = S[t] ?? 0, w.push(e));
		}
		let T = (e) => (d.fill(0), this.square(e, 0, d, 0, 0), this.square(e, 1, d, 0, 0), Array.from({ length: 256 }, (e, t) => d[(t >> 4) * L + (t & 15)] ?? 0)), E = new Set(l.size ? T(x) : []), D = /* @__PURE__ */ new Map();
		for (let t = 0; t < r * i; t++) {
			if (a[t] === 1) {
				S[t] = 0;
				continue;
			}
			if (!o[t] || !l.size) continue;
			let n = this.cell(e, t % r, Math.floor(t / r)) & 1023;
			D.has(n) || D.set(n, T(n).filter((e) => E.has(e)).length > 20), D.get(n) && (S[t] = 1);
		}
		let O = new Uint32Array(L * 16);
		for (let t = r * (i - 1) - 1; t >= 0; t--) {
			let n = this.cell(e, t % r, Math.floor(t / r)) & 1023;
			!o[t] && a[t + r] === ur && this.overhead(n) && this.square(n, 1, O, 0, 0) > 0 && (a[t] = ur);
		}
		return {
			key: n,
			kind: a,
			floor: y,
			leafy: f,
			wall: 0,
			lifted: new Uint8Array(r * i),
			afloat: S,
			sea: x,
			lawn: b,
			front: this.fronts(a, r, i)
		};
	}
	fronts(e, t, n) {
		let r = new Int16Array(t * n), i = (r, i) => r >= 0 && r < t && i >= 0 && i < n && e[i * t + r] === ur, a = (e, t) => i(e, t - 1) ? 0 : i(e, t - 2) ? t - 1 : i(e, t - 3) ? t - 2 : 0;
		for (let e = 0; e < n; e++) for (let n = 0; n < t; n++) {
			if (!i(n, e) || i(n, e + 1)) continue;
			let o = e + 1, s = n, c = n, l = e;
			for (; i(s - 1, e) && !i(s - 1, o);) s--;
			for (; i(c + 1, e) && !i(c + 1, o);) c++;
			for (; i(n, l - 1);) l--;
			let u = Math.max(a(s - 1, o), a(c + 1, o)), d = u - l > or ? u : o;
			for (let i = l; i <= e; i++) r[i * t + n] = d;
		}
		return r;
	}
	surveyRoom(e) {
		let { width: t, height: n } = e, r = new Uint8Array(t * n), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map(), o = new Uint32Array(L * 16), s = (e) => {
			let t = a.get(e);
			if (t === void 0) {
				o.fill(0), this.square(e, 0, o, 0, 0), this.square(e, 1, o, 0, 0), t = !0;
				for (let e = 0; e < 16 && t; e++) for (let n = 0; n < 16; n++) if ((o[e * L + n] ?? 0) & 0xf0f0f0) {
					t = !1;
					break;
				}
				a.set(e, t);
			}
			return t;
		};
		for (let a = 0; a < t * n; a++) {
			let o = a % t, c = Math.floor(a / t), l = this.m.u16[this.m.wram + e.data + a * 2 >> 1] ?? 0, u = l & 1023;
			o < R || c < R || o >= t - R - 1 || c >= n - R || u === dn || s(u) ? r[a] = H : l & 3072 ? r[a] = V : i.set(u, (i.get(u) ?? 0) + 1);
		}
		let c = [];
		for (let e = t; e < t * n; e++) {
			if (r[e] !== V || r[e - t] !== H) continue;
			let n = 1;
			for (; r[e + n * t] === V;) n++;
			r[e + n * t] !== H && c.push([e, n]);
		}
		c.sort(([e], [n]) => e % t - n % t || e - n);
		let l = [];
		for (let e of c) {
			let n = Math.floor(e[0] / t), r = l.find((r) => {
				let i = r[r.length - 1];
				return i && i[0] % t + 1 === e[0] % t && Math.abs(Math.floor(i[0] / t) - n) <= 2;
			});
			r ? r.push(e) : l.push([e]);
		}
		let u = 0;
		for (let e of l) {
			let n = Math.min(...e.map(([e, n]) => Math.floor(e / t) + Math.min(n, dr)));
			for (let [i] of e) {
				for (let e = i; Math.floor(e / t) < n; e += t) r[e] = B;
				u = Math.max(u, n - Math.floor(i / t));
			}
		}
		let d = [...i].sort((e, t) => t[1] - e[1])[0]?.[0] ?? 1, f = new Uint8Array(t * n), p = /* @__PURE__ */ new Map(), m = (n, r) => {
			let i = this.cell(e, n % t, Math.floor(n / t)) & 1023;
			return p.has(i) || (o.fill(0), this.square(i, 1, o, 0, 0), p.set(i, [0, 15].map((e) => Array.from({ length: 16 }, (t, n) => (o[n * L + e] ?? 0) !== 0)))), p.get(i)?.[r] ?? [];
		}, h = (e, t) => {
			for (let n = e + t; r[n] === 0 && !f[n]; n += t) {
				let e = m(n - t, +(t === 1)), r = m(n, t === 1 ? 0 : 1);
				if (e.filter((e, t) => e && r[t]).length < 3) return;
				f[n] = ti;
			}
		};
		for (let i = t * (n - 1) - 1; i >= 0; i--) {
			if (i % t === t - 1) for (let e = i - t + 1; e <= i; e++) r[e] === V && (h(e, 1), h(e, -1));
			if (f[i] || r[i] !== 0 && r[i] !== B || r[i + t] !== V && !f[i + t]) continue;
			let n = this.cell(e, i % t, Math.floor(i / t)) & 1023;
			(r[i] === B || this.overhead(n)) && this.square(n, 1, o, 0, 0) > 0 && (f[i] = ei);
		}
		return {
			kind: r,
			floor: d,
			wall: u,
			lifted: f
		};
	}
	render(e, t, n, r, i, a, o, s) {
		this.m = t, this.colours = n, this.lens = oi;
		let c = o ? {
			...a,
			...ai
		} : a;
		this.paint(e, this.build(this.art, r, c, o), i, c, s && s.water !== "calm" ? () => this.whitecaps(e, r, s.water, s.now) : null);
	}
	isWater(e, t, n, r) {
		return this.m = e, z.has(this.behaviour(this.cell(t, n + R, r + R) & 1023));
	}
	whitecaps(e, t, n, r) {
		let i = n === "rough" ? 1 : .55;
		e.lineCap = "round";
		for (let a = -8; a <= 7; a++) for (let o = -10; o <= 10; o++) {
			let s = t.heroX + o + R, c = t.heroY + a + R, l = (s * 73 ^ c * 151) & 255;
			if (l / 255 > .3 + i * .4 || !z.has(this.behaviour(this.cell(t, s, c) & 1023))) continue;
			let u = (r / (n === "rough" ? 1500 : 2300) + l / 37) % 1, d = Math.sin(u * Math.PI), [f, p, m] = this.at(t.left + o * 16 - 120 + 8 + u * 7 - 3, t.top + a * 16 - 88 + 6 + l % 7, 0), h = (2.5 + d * 4) * m;
			e.strokeStyle = `rgba(240, 248, 255, ${d * .85 * i})`, e.lineWidth = (.6 + d * .7) * m, e.beginPath(), e.moveTo(f - h, p), e.quadraticCurveTo(f, p - d * 3.4 * m * i, f + h, p), e.stroke();
		}
	}
	stage(e, t, n, r, i, a, o, s) {
		this.m = t;
		let c = this.fromCartridge(), l = `${c.place}:${n.heroX}:${n.heroY}`;
		this.place?.key !== l && (this.m = {
			...t,
			stored: c
		}, this.colours = c.colours, this.place = this.sample(n, r, l)), this.arena.paint(e, this.place, i, a, o, s);
	}
	shine(e, t, n) {
		this.arena.shine(e, t, n);
	}
	sample(e, t, n) {
		let { width: r } = e, i = this.survey(e, t === "room").kind, a = e.heroX + R, o = e.heroY + R, s = /* @__PURE__ */ new Map(), c = (t, n) => this.cell(e, t, n) & 1023, l = (t, n) => t >= 0 && t < r && n >= 0 && n < e.height ? i[n * r + t] : -1, u = z.has(this.behaviour(c(a, o))), d = -1;
		for (let t = o - 6; t <= o + 6; t++) for (let n = a - 6; n <= a + 6; n++) {
			let r = c(n, t), i = this.behaviour(r);
			ar.has(i) ? (d < 0 || i === 2) && (d = r) : u !== z.has(i) || !u && this.cell(e, n, t) & 3072 || s.set(r, (s.get(r) ?? 0) + 1);
		}
		let f = [...s].sort((e, t) => t[1] - e[1])[0]?.[0] ?? 1, p = this.picture([[f]]), m = null, h = ir, g = 0;
		for (let e = o - 9; e <= o + 9; e++) for (let t = a - 9; t <= a + 9; t++) z.has(this.behaviour(c(t, e))) && g++;
		let _ = (e, t) => {
			let n = this.cutOut(this.picture(e), p), r = n.getContext("2d")?.getImageData(0, 0, n.width, n.height).data;
			if (!r) return;
			let i = 0;
			for (let e = 3; e < r.length; e += 4) r[e] || i++;
			i / (r.length / 4) < .1 || r[3] || r[n.width * 4 - 1] || (h = t, m = n);
		};
		if (t === "field" && !u) {
			for (let t = 1; t < e.height - 4; t++) for (let e = 1; e < r - 2; e++) {
				let n = Math.hypot(e - a, t - o);
				if (n >= h || l(e, t) !== 1 || l(e + 1, t) !== 1 || l(e, t - 1) === 1 || l(e + 1, t - 1) === 1) continue;
				let r = 1;
				for (; r < 4 && l(e, t + r) === 1 && l(e + 1, t + r) === 1;) r++;
				r < 2 || r > 3 || l(e, t + r) === 1 || l(e + 1, t + r) === 1 || Array.from({ length: r }, (n, r) => l(e - 1, t + r) === 1 || l(e + 2, t + r) === 1).some(Boolean) || _(Array.from({ length: r }, (n, r) => [c(e, t + r), c(e + 1, t + r)]), n);
			}
			let t = [[c(-1, -1), c(-2, -1)], [c(-1, -2), c(-2, -2)]];
			!m && t.flat().every((e) => e !== f && !z.has(this.behaviour(e)) && this.leafy(e)) && _(t, 0);
		}
		return {
			key: n,
			floor: p,
			water: u,
			terrain: t,
			shore: g > 60,
			wall: t === "room" ? this.backWall(e, i, a, o) : null,
			tree: m,
			grass: d >= 0 ? this.cutOut(this.picture([[d]]), p) : null
		};
	}
	backWall(e, t, n, r) {
		let { width: i, height: a } = e, o = (e, n) => e >= 0 && e < i && n >= 0 && n < a && t[n * i + e] === B, s = null, c = -1e400;
		for (let e = 0; e < a; e++) for (let t = 0; t < i; t++) {
			if (!o(t, e) || o(t, e - 1) || o(t - 1, e) && !o(t - 1, e - 1)) continue;
			let i = 1, a = 1;
			for (; o(t, e + i);) i++;
			let l = (t) => {
				for (let n = 0; n < i; n++) if (!o(t, e + n)) return !1;
				return !o(t, e - 1) && !o(t, e + i);
			};
			for (; a < 15 && l(t + a);) a++;
			let u = Math.min(a, 8) * 2 + i * 3 - Math.hypot(t + a / 2 - n, e - r) * .6;
			u > c && (c = u, s = {
				x: t,
				y: e,
				wide: a,
				tall: i
			});
		}
		if (!s) return null;
		let { x: l, y: u, wide: d, tall: f } = s;
		return this.picture(Array.from({ length: f }, (t, n) => Array.from({ length: d }, (t, r) => this.cell(e, l + r, u + n) & 1023)));
	}
	leafy(e) {
		return this.plan?.leafy(e) ?? !1;
	}
	picture(e) {
		let t = new ImageData(L, e.length * 16), n = new Uint32Array(t.data.buffer), r = ui((e[0]?.length ?? 1) * 16, e.length * 16);
		return e.forEach((e, t) => e.forEach((e, r) => {
			this.square(e, 0, n, r * 16, t * 16), this.square(e, 1, n, r * 16, t * 16);
		})), r.getContext("2d")?.putImageData(t, 0, 0), r;
	}
	cutOut(e, t) {
		let n = e.getContext("2d"), r = t.getContext("2d");
		if (!n || !r) return e;
		let { width: i, height: a } = e, o = n.getImageData(0, 0, i, a), s = new Uint32Array(o.data.buffer), c = new Set(new Uint32Array(r.getImageData(0, 0, 16, 16).data.buffer)), l = [];
		for (let e = 0; e < i * a; e++) (e < i || e >= i * (a - 1) || e % i === 0 || e % i === i - 1) && l.push(e);
		for (; l.length;) {
			let e = l.pop(), t = s[e] ?? 0;
			t && c.has(t) && (s[e] = 0, e % i && l.push(e - 1), e % i < i - 1 && l.push(e + 1), e >= i && l.push(e - i), e < i * (a - 1) && l.push(e + i));
		}
		return n.putImageData(o, 0, 0), e;
	}
	fromCartridge() {
		let { u8: e, u16: t, u32: n, wram: r, rom: i } = this.m, a = (e) => e - 0x8000000 + i, o = n[r + er >> 2] ?? 0;
		if (this.stored?.place === o) return this.stored;
		let s = /* @__PURE__ */ new Uint8Array(32768), c = /* @__PURE__ */ new Uint32Array(512);
		for (let [r, i] of [[0, 0], [1, 512]]) {
			let { set: o } = this.tileset(i), l = a(n[o + 4 >> 2] ?? 0), u = a(n[o + 8 >> 2] ?? 0);
			s.set(e[o] ? li(e, l, 16384) : e.slice(l, l + 16384), r * 16384);
			for (let e = r * si; e < (r ? ci : si); e++) {
				let n = t[(u >> 1) + e] ?? 0;
				c[e] = 0xff000000 | (n >> 10 & 31) << 19 | (n >> 5 & 31) << 11 | (n & 31) << 3;
			}
		}
		return this.stored = {
			place: o,
			tiles: s,
			colours: c
		}, this.stored;
	}
	build(e, t, n, r) {
		let i = this.survey(t, r), a = t.heroX + R - sn, o = t.heroY + R - cn, s = (e, n) => e >= 0 && n >= 0 && e < t.width && n < t.height, c = (e, n) => {
			let c = a + e, l = o + n;
			return s(c, l) ? i.kind[l * t.width + c] ?? 0 : r ? H : +!!i.leafy(this.cell(t, c, l) & 1023);
		}, l = (e, n) => s(a + e, o + n) ? i.lifted[(o + n) * t.width + a + e] ?? 0 : 0, u = (e, t) => c(e, t) === V || l(e, t) === ti, d = [
			0,
			1,
			2
		].map(() => new ImageData(L, un)), [f, p, m] = d.map((e) => new Uint32Array(e.data.buffer));
		for (let e = 0; e < ln; e++) for (let n = 0; n < I; n++) {
			let r = this.cell(t, a + n, o + e), u = r & 1023, d = c(n, e), h = n * 16, g = e * 16;
			if (d === H) continue;
			if (l(n, e)) {
				this.square(u, 1, m, h, g), this.square(u, 0, d === B ? p : f, h, g), d === B && this.square(i.floor, 0, f, h, g);
				continue;
			}
			if (!d) {
				this.square(u, 0, f, h, g), this.square(u, 1, f, h, g);
				continue;
			}
			let _ = d === V ? m : p, v = this.square(u, 1, _, h, g), y = d === B || v < 48 || d === ur && !!(r & 3072), b = s(a + n, o + e) && i.afloat[(o + e) * t.width + a + n] === 1, x = d === V && !y ? u : b ? i.sea : d === 1 ? i.lawn : i.floor;
			this.square(x, 0, f, h, g), x !== u && this.square(x, 1, f, h, g), y && (this.square(u, 0, _, h, g), this.square(u, 1, _, h, g));
		}
		[
			e.ground,
			e.solid,
			e.props
		].forEach((e, t) => e.getContext("2d")?.putImageData(d[t], 0, 0)), this.silhouette(e.solid, e.dark);
		let h = t.left - 120 - 208, g = t.top - 88 - 240, _ = n.sx / 9, v = Math.max(.25, n.sy / 9), y = [];
		for (let n = 0; n < I; n++) for (let r = 0; r < ln; r++) {
			let s = c(n, r);
			if (!s || s === H || s === V) continue;
			let l = r + 1;
			for (; l < ln && c(n, l) === s;) l++;
			let u = h + n * 16;
			if (s === B) {
				let { foot: t, draw: i } = this.card(e.solid, e.dark, n * 16, r * 16, 16, (l - r) * 16, u, g + l * 16, _, v);
				y.push({
					foot: t,
					draw: i
				});
			} else if (s === ur) {
				let s = Math.min(l, Math.max(r + 1, (i.front[(o + l - 1) * t.width + a + n] ?? 0) - o || l));
				y.push(this.building(e.solid, u, g, n, r, l, s, c(n - 1, s - 1) !== ur, c(n + 1, s - 1) !== ur, _, v));
			} else for (let c = s === 1 ? this.treeBase(t, i, a + n, o + l) - o : l; c > r; c -= 2) {
				let t = Math.max(0, r, c - 2);
				if (t >= ln) continue;
				let i = this.card(e.solid, e.dark, n * 16, t * 16, 16, (c - t) * 16, u, g + c * 16, _, v);
				y.push(s === 1 ? {
					...i,
					shade: (e) => this.canopy(e, u + 8, g + c * 16, _, v)
				} : i);
			}
			r = l - 1;
		}
		return r && (y.push(this.sideWalls(c, h, g, i.wall * 16, p)), y.push(...this.furniture(e.props, (e, t) => l(e, t) > 0 || u(e, t), u, h, g))), {
			room: r,
			art: e,
			items: y,
			originX: h,
			originY: g
		};
	}
	paint(e, t, n, r, i) {
		let { originX: a, originY: o } = t, { sin: s, cos: c, scale: l, y: u } = this.lens;
		e.imageSmoothingEnabled = !1, e.fillStyle = t.room ? "#000" : "#10142a", e.fillRect(0, 0, 960, 640);
		for (let n = 0; n < 640; n++) {
			let r = (n + .5 - u) / (l * lr), i = r * lr / (s + r * c), d = Math.floor(i - o);
			if (d < 0 || d >= un) continue;
			let [f, , p] = this.at(a, i, 0);
			e.drawImage(t.art.ground, 0, d, L, 1, f, n, L * p, 1);
		}
		i?.();
		let d = r.sx / 9, f = Math.max(.25, r.sy / 9), p = [...t.items, ...n.map((e) => this.actor(e, d, f))].sort((e, t) => e.foot - t.foot), m = this.shadows.getContext("2d");
		if (m && r.shadow > .01) {
			m.clearRect(0, 0, 960, 640), m.imageSmoothingEnabled = !1, m.fillStyle = "#0b1230";
			for (let e of p) e.shade?.(m);
			e.globalAlpha = Math.min(.5, r.shadow * 1.15), e.drawImage(this.shadows, 0, 0), e.globalAlpha = 1;
		}
		for (let t of p) t.draw(e);
	}
	furniture(e, t, n, r, i) {
		let a = /* @__PURE__ */ new Set(), o = [];
		for (let s = 0; s < 783; s++) {
			if (a.has(s) || !t(s % I, Math.floor(s / I))) continue;
			let c = [s];
			a.add(s);
			for (let e = 0; e < c.length; e++) {
				let r = c[e], i = r % I, o = Math.floor(r / I);
				for (let [e, r] of [
					[i - 1, o],
					[i + 1, o],
					[i, o - 1],
					[i, o + 1]
				]) {
					let s = r * I + e;
					e < 0 || e >= I || r < 0 || r >= ln || a.has(s) || !t(e, r) || (r === o ? n(i, o) && n(e, r) : n(i, Math.max(r, o)) || !n(i, Math.min(r, o))) && (a.add(s), c.push(s));
				}
			}
			let l = c.map((e) => Math.floor(e / I)), u = Math.max(...l) + 1, d = i + u * 16;
			o.push({
				foot: d,
				draw: (t) => {
					let { sin: n } = this.lens;
					for (let i of c) {
						let a = i % I, o = Math.floor(i / I), [s, c, l] = this.at(r + a * 16, d, 0);
						t.drawImage(e, a * 16, o * 16, 16, 16, s, c - (u - o) * 16 * n * l, 16 * l + .6, 16 * n * l + .6);
					}
				},
				shade: (e) => {
					for (let t of c) {
						let a = t % I, o = Math.floor(t / I), s = r + a * 16, c = i + (o + 1) * 16;
						n(a, o) && !n(a, o + 1) && this.quad(e, [
							[
								s,
								c - 3,
								0
							],
							[
								s + 16,
								c - 3,
								0
							],
							[
								s + 19,
								c + 5,
								0
							],
							[
								s + 3,
								c + 5,
								0
							]
						]);
					}
				}
			});
		}
		return o;
	}
	treeBase(e, t, n, r) {
		let i = r;
		for (; i < e.height && n >= 0 && n < e.width && t.kind[i * e.width + n] === 1;) i++;
		let a = n >= 0 && n < e.width && i >= 0 && i < e.height, o = a && (this.m.u16[this.m.wram + e.data + (Math.max(0, i - 1) * e.width + n) * 2 >> 1] ?? 0) % 1024 === dn;
		return a && !o || i & 1 ? i : i + 1;
	}
	sideWalls(e, t, n, r, i) {
		let a = [
			0,
			0,
			0
		], o = 0;
		for (let t = 0; t < ln; t++) for (let n = 0; n < I; n++) {
			if (e(n, t) !== B) continue;
			let r = i[(t * 16 + 8) * L + n * 16 + 8] ?? 0;
			for (let e = 0; e < 3; e++) a[e] = (a[e] ?? 0) + (r >> e * 8 & 255);
			o++;
		}
		let s = (e) => `rgb(${a.map((t) => Math.round(t / Math.max(1, o) * e)).join(",")})`;
		return {
			foot: -1e400,
			draw: (i) => {
				if (r && o) for (let a = 0; a < ln; a++) for (let o = 0; o < I; o++) {
					let c = e(o, a);
					if (c === H || c === B) continue;
					let l = t + o * 16, u = n + a * 16, d = u + 16.3;
					for (let [t, n] of [[l, e(o - 1, a) === H && l < 0], [l + 16, e(o + 1, a) === H && l + 16 > 0]]) n && (i.fillStyle = s(.72), this.quad(i, [
						[
							t,
							u,
							0
						],
						[
							t,
							u,
							r
						],
						[
							t,
							d,
							r
						],
						[
							t,
							d,
							0
						]
					]), i.fillStyle = s(.45), this.quad(i, [
						[
							t,
							u,
							0
						],
						[
							t,
							u,
							4
						],
						[
							t,
							d,
							4
						],
						[
							t,
							d,
							0
						]
					]));
				}
			}
		};
	}
	silhouette(e, t) {
		let n = t.getContext("2d");
		n && (n.globalCompositeOperation = "copy", n.drawImage(e, 0, 0), n.globalCompositeOperation = "source-in", n.fillStyle = "#0b1230", n.fillRect(0, 0, t.width, t.height));
	}
	rows(e, t, n, r, i, a, o, s, c = !1) {
		let { cos: l, stand: u } = this.lens, d = (e, t, n) => {
			if (!c) return this.at(e, t, n);
			let [r, i, a] = this.at(e, t, 0);
			return [
				r,
				i - n * l * u * a,
				a
			];
		};
		for (let c = 0; c < a; c++) {
			let [a, l, u] = s(c), [f, p, m] = s(c + 1), [h, g, _] = d(o + a, l, u), [, v] = d(o + f, p, m), y = Math.min(g, v);
			y > 640 || Math.max(g, v) < 0 || e.drawImage(t, n, r + c, i, 1, h, y, i * _ + .6, Math.abs(v - g) + .7);
		}
	}
	card(e, t, n, r, i, a, o, s, c, l) {
		return {
			foot: s,
			draw: (t) => this.rows(t, e, n, r, i, a, o, (e) => [
				0,
				s,
				a - e
			]),
			shade: (e) => this.rows(e, t, n, r, i, a, o, (e) => [
				(a - e) * c,
				s + (a - e) * l,
				0
			])
		};
	}
	canopy(e, t, n, r, i) {
		let [a, o, s] = this.at(t + r * 12, n - 5 + i * 12, 0);
		e.beginPath(), e.ellipse(a, o, 12 * s, 8 * s * this.lens.sin, 0, 0, Math.PI * 2), e.fill();
	}
	quad(e, t) {
		e.beginPath(), t.forEach((t, n) => {
			let [r, i] = this.at(...t);
			n ? e.lineTo(r, i) : e.moveTo(r, i);
		}), e.closePath(), e.fill();
	}
	building(e, t, n, r, i, a, o, s, c, l, u) {
		let d = n + o * 16, f = Math.max(16, (o - i - or) * 16), p = Math.max(sr, (a - i) * 16 - f), m = d - f, h = r * 16, g = i * 16, _ = (e) => sr + Math.sin(Math.min(1, e * 1.25) * Math.PI * .5) * 10;
		return {
			foot: d,
			draw: (n) => {
				this.rows(n, e, h, g, 16, f, t, (e) => [
					0,
					m + (d - m) * e / f,
					_(1 - e / f)
				], !0), this.rows(n, e, h, g + f, 16, p, t, (e) => [
					0,
					d,
					sr - e
				], !0);
			},
			shade: (e) => {
				let n = sr * l, r = sr * u;
				this.quad(e, [
					[
						t,
						d,
						0
					],
					[
						t + 16,
						d,
						0
					],
					[
						t + 16 + n,
						d + r,
						0
					],
					[
						t + n,
						d + r,
						0
					]
				]);
				let i = l > 0 ? c ? t + 16 : null : s ? t : null;
				i !== null && this.quad(e, [
					[
						i,
						d,
						0
					],
					[
						i,
						m,
						0
					],
					[
						i + n,
						m + r,
						0
					],
					[
						i + n,
						d + r,
						0
					]
				]);
			}
		};
	}
	actor({ image: e, x: t, y: n, w: r, h: i, shadow: a, size: o = 1 }, s, c) {
		let l = n + i - 88, u = t - 120, d = (t, n) => {
			let a = this.sprite.getContext("2d");
			if (a) {
				if (a.globalCompositeOperation = "source-over", a.putImageData(e, 0, 0), n) {
					a.globalCompositeOperation = "source-in", a.fillStyle = "#0b1230", a.fillRect(0, 0, 64, 64), this.rows(t, this.sprite, 0, 0, r, i, u, (e) => [
						(i - 3 - e) * s,
						l - 4 + (i - 3 - e) * c,
						0
					]);
					let [e, n, o] = this.at(u + r / 2, l - 2, 0);
					t.beginPath(), t.ellipse(e, n, 6 * o, 2.5 * o, 0, 0, Math.PI * 2), t.fill();
				} else this.rows(t, this.sprite, 0, 0, r, i, u, (e) => [
					0,
					l,
					i - e
				]);
			}
		}, f = (e, t) => {
			if (o === 1) {
				d(e, t);
				return;
			}
			let [n, i] = this.at(u + r / 2, l, 0);
			e.save(), e.translate(n, i), e.scale(o, o), e.translate(-n, -i), d(e, t), e.restore();
		};
		return {
			foot: l + .5,
			draw: (e) => f(e, !1),
			...a ? { shade: (e) => f(e, !0) } : {}
		};
	}
}, U = 240, W = 160, G = 4, ta = 227092, na = 147588, ra = 88, ia = 40, aa = 44, oa = [
	[
		[8, 8],
		[16, 16],
		[32, 32],
		[64, 64]
	],
	[
		[16, 8],
		[32, 8],
		[32, 16],
		[64, 32]
	],
	[
		[8, 16],
		[8, 32],
		[16, 32],
		[32, 64]
	]
], sa = 132656, ca = 68, la = 64, ua = 76, da = 3159672, eo = 3163192, to = 3267714, no = 411, ro = 112, io = .25, ao = [
	2,
	22,
	48,
	74
], oo = .55, so = class {
	black;
	look;
	picture = Object.assign(document.createElement("canvas"), {
		width: U,
		height: W
	});
	image = new ImageData(U, W);
	fighters = [];
	began = 0;
	seen = 0;
	hitAt = -1e400;
	hitPower = 0;
	struck = 0;
	panels = new nt();
	stands = [];
	paints = /* @__PURE__ */ new Map();
	figure = Object.assign(document.createElement("canvas"), {
		width: r.wide,
		height: 96
	});
	constructor(e, t) {
		this.black = e, this.look = t;
	}
	camera(e) {
		e - this.seen > 1e3 && (this.began = e, this.fighters = [], this.hitAt = -1e400), this.seen = e;
		let t = 1 - (1 - Math.min(1, (e - this.began) / 1800)) ** 3, n = e - this.hitAt, r = n < 450 ? (1 - n / 450) * this.hitPower : 0, i = this.struck % 2 ? 1 : -1;
		return {
			pan: Math.sin(e / 3600) * 7 + (1 - t) * 46 + r * i * 5,
			zoom: .86 + t * .14 + Math.sin(e / 5200) * .012 + r * .03,
			shakeX: Math.sin(e / 17) * r * 7,
			shakeY: Math.cos(e / 13) * r * 5
		};
	}
	fade({ u16: e, palette: t, wram: n }) {
		let r = 0, i = 0;
		for (let a = 32; a < 80; a++) {
			let o = e[(t >> 1) + a] ?? 0, s = e[(n + ta >> 1) + a] ?? 0;
			r += (o & 31) + (o >> 5 & 31) + (o >> 10 & 31), i += (s & 31) + (s >> 5 & 31) + (s >> 10 & 31);
		}
		return i ? r / i : 1;
	}
	draw(e, t, n, r, i, a) {
		this.watch(t, a);
		let o = n.map((e) => [
			0,
			8,
			16
		].reduce((t, n, r) => t | Math.round((e >> n & 255) * (1 + ((i[r] ?? 255) / 255 - 1) * oo)) << n, 0xff000000));
		this.image = new ImageData(U, W);
		let s = new Uint32Array(this.image.data.buffer), c = t.io >> 1, l = t.u16[c] ?? 0, u = this.windows(t, l), d = t.u16[c + 40] ?? 0, f = t.u16[c + 41] ?? 0, p = (d >> 6 & 3) == 1, m = Math.min(16, f & 31) / 16;
		this.panels.begin();
		let h = [
			0,
			1,
			2
		].filter((e) => l & 256 << e).map((e) => ({
			bg: e,
			priority: (t.u16[c + 4 + e] ?? 0) & 3
		}));
		for (let c = 3; c >= 0; c--) {
			for (let { bg: e } of h.filter((e) => e.priority === c).reverse()) {
				let t = p && d & 1 << e ? m : 1;
				if (e === 0) this.panels.text((e, t) => r(0, e, t), u, n, (e, n) => {
					n && this.put(s, e, n, n >>> 24 == 255 ? t : .92);
				});
				else for (let i = 0; i < W; i++) for (let a = 0; a < U; a++) {
					let o = i * U + a;
					if (!((u[o] ?? 0) & 1 << e)) continue;
					let c = r(e, a, i);
					c && this.put(s, o, n[c] ?? 0, t);
				}
			}
			l & 4096 && this.sprites(e, s, t, n, o, c, u, m, i, a);
		}
		if (l & 57344) for (let e = 0; e < 38400; e++) (u[e] ?? 0) & 8 || (s[e] = (s[e] ?? 0) >>> 24 ? s[e] ?? 0 : 0xff000000);
		this.panels.draw(e, a, this.fade(t)), this.picture.getContext("2d")?.putImageData(this.image, 0, 0), e.imageSmoothingEnabled = !1, e.drawImage(this.picture, 0, 0, 960, 640), this.drawDanger(e, a);
	}
	introduce(e, t, n, r, i) {
		if (this.look.art !== "black" || !this.black.ready) return !1;
		let { u8: a, u16: o, oam: s, wram: c, rom: l } = t, u = o[t.io >> 1] ?? 0, d = Array.from({ length: 16 }, (e, t) => t).find((e) => Array.from({ length: 15 }, (e, t) => t + 1).every((t) => {
			let n = l + te(this.look.slot, t);
			return o[(c + ta >> 1) + 256 + e * 16 + t] === ((a[n] ?? 0) | (a[n + 1] ?? 0) << 8);
		}));
		if (d === void 0) return !1;
		for (let a = 0; a < 128; a++) {
			let c = (s >> 1) + a * 4, l = o[c] ?? 0, f = o[c + 1] ?? 0, p = o[c + 2] ?? 0;
			if ((l & 768) == 512 || l >> 14 || f >> 14 != 3 || p >> 12 !== d) continue;
			let m = this.black.pose(this.look.slot), h = (f & 511) >= U ? (f & 511) - 512 : f & 511, g = (l & 255) >= W ? (l & 255) - 256 : l & 255;
			if (!m || h <= -64 || g <= -64) return !1;
			this.scene(e, t, n, r, u);
			let _ = (l & 3072) == 1024 ? Math.min(16, (o[(t.io >> 1) + 41] ?? 0) & 31) / 16 : 1;
			return this.show(m), e.globalAlpha = _, e.drawImage(this.figure, 0, 0, 80, 80, (h - 8) * G, (g - 14 + Math.sin(i / 700) * .4) * G, 320, 320), e.globalAlpha = 1, !0;
		}
		return !1;
	}
	scene(e, t, n, r, i) {
		this.image = new ImageData(U, W);
		let a = new Uint32Array(this.image.data.buffer).fill(n[0] ?? 0xff000000), o = this.windows(t, i), s = t.io >> 1, c = t.u16[s + 40] ?? 0, l = Math.min(16, (t.u16[s + 42] ?? 0) & 31) / 16, u = c >> 6 & 3;
		for (let e = 3; e >= 0; e--) for (let d of [
			3,
			2,
			1,
			0
		]) if (i & 256 << d && ((t.u16[s + 4 + d] ?? 0) & 3) === e) for (let e = 0; e < W; e++) for (let t = 0; t < U; t++) {
			let i = e * U + t, s = (o[i] ?? 0) & 1 << d ? r(d, t, e) : 0;
			s && (a[i] = n[s] ?? 0, u >= 2 && c & 1 << d && (o[i] ?? 0) & 32 && this.put(a, i, u === 2 ? 0xffffffff : 0xff000000, l));
		}
		this.picture.getContext("2d")?.putImageData(this.image, 0, 0), e.imageSmoothingEnabled = !1, e.drawImage(this.picture, 0, 0, 960, 640);
	}
	put(e, t, n, r) {
		let i = e[t] ?? 0;
		if (r >= 1) {
			e[t] = n;
			return;
		}
		let a = (i >>> 24) / 255, o = r + a * (1 - r);
		if (o <= 0) return;
		let s = Math.round(o * 255) << 24;
		for (let e of [
			0,
			8,
			16
		]) s |= Math.round(((n >> e & 255) * r + (i >> e & 255) * a * (1 - r)) / o) << e;
		e[t] = s >>> 0;
	}
	windows({ u16: e, io: t }, n) {
		let r = t >> 1, i = /* @__PURE__ */ new Uint8Array(38400);
		if (!(n & 57344)) return i.fill(63);
		let a = e[r + 36] ?? 0, o = (e[r + 37] ?? 0) & 63;
		i.fill(o);
		for (let t of [1, 0]) {
			if (!(n & 8192 << t)) continue;
			let o = e[r + 32 + t] ?? 0, s = e[r + 34 + t] ?? 0, c = o >> 8, l = (o & 255) > U || (o & 255) < c ? U : o & 255, u = s >> 8, d = (s & 255) > W || (s & 255) < u ? W : s & 255;
			for (let e = u; e < d; e++) i.fill(a >> t * 8 & 63, e * U + c, e * U + l);
		}
		return i;
	}
	sprites(e, t, { u8: n, u16: r, oam: i, vram: a, wram: o, rom: s }, c, l, u, d, f, p, m) {
		let h = (e) => r[(i >> 1) + e] ?? 0, g = (e) => e << 16 >> 16;
		for (let i = 127; i >= 0; i--) {
			let _ = h(i * 4), v = h(i * 4 + 1), y = h(i * 4 + 2), b = _ & 256;
			if ((y >> 10 & 3) !== u || !b && _ & 512 || (_ & 3072) == 2048) continue;
			let x = oa[_ >> 14]?.[v >> 14];
			if (!x) continue;
			let [S, C] = x, w = b && _ & 512 ? 2 : 1, T = S * w, E = C * w, D = (v & 511) >= U ? (v & 511) - 512 : v & 511, O = (_ & 255) >= W ? (_ & 255) - 256 : _ & 255;
			if (D <= -T || O <= -E) continue;
			let ee = (v >> 9 & 31) * 16, te = b ? g(h(ee + 3)) : 256, k = b ? g(h(ee + 7)) : 0, A = b ? g(h(ee + 11)) : 0, ne = b ? g(h(ee + 15)) : 256, re = (_ & 3072) == 1024 ? f : 1, ie = u === 2 && S === 64 && C === 64, ae = ie ? l : c;
			if (ie && this.black.ready) {
				let t = {
					x: D + T / 2,
					y: O + E / 2,
					pa: te,
					pb: k,
					pc: A,
					pd: ne,
					flip: !b && !!(v & 4096),
					tile: y & 1023,
					bank: y >> 12,
					alpha: re
				};
				if (this.swap(e, {
					u8: n,
					u16: r,
					wram: o,
					rom: s,
					vram: a
				}, c, t, p, m)) continue;
			}
			let oe = u < 2 ? this.panels.skin(r, (o + ta >> 1) + 256 + (y >> 12) * 16) : null, se = -1, ce = U, le = 0;
			for (let e = 0; e < E; e++) for (let r = 0; r < T; r++) {
				let i = D + r, o = O + e;
				if (i < 0 || i >= U || o < 0 || o >= W) continue;
				let s = r - T / 2, c = e - E / 2, l = (te * s + k * c >> 8) + S / 2, u = (A * s + ne * c >> 8) + C / 2;
				if (l < 0 || u < 0 || l >= S || u >= C) continue;
				!b && v & 4096 && (l = S - 1 - l), !b && v & 8192 && (u = C - 1 - u);
				let f = (y & 1023) + (u >> 3) * (S >> 3) + (l >> 3) & 1023, p = n[a + 65536 + f * 32 + (u & 7) * 4 + ((l & 7) >> 1)] ?? 0, m = l & 1 ? p >> 4 : p & 15;
				if (!m || !((d[o * U + i] ?? 0) & 16)) continue;
				let h = ae[256 + (y >> 12 << 4) + m] ?? 0, g = oe ? this.panels.health(oe, m, h, i, o, D, O) : h;
				g && this.put(t, o * U + i, g, re), se = o, ce = Math.min(ce, i), le = Math.max(le, i);
			}
			ie && se > 40 && se < 100 && le - ce > 14 && (e.fillStyle = "rgba(11, 18, 48, 0.34)", e.beginPath(), e.ellipse(((ce + le) / 2 + 3) * G, (se - 1) * G, (le - ce) * .46 * G, 20, 0, 0, Math.PI * 2), e.fill());
		}
	}
	swap(e, t, n, i, a, o) {
		let { u8: s, u16: c, wram: l, rom: u, vram: d } = t, f = 256 + i.bank * 16, p = Array.from({ length: 16 }, (e, t) => c[(l + ta >> 1) + f + t] ?? 0), m = (e) => (s[u + te(this.look.slot, e)] ?? 0) | (s[u + te(this.look.slot, e) + 1] ?? 0) << 8, h = 64, g = 0, _ = 0;
		for (let e = 0; e < 64; e++) for (let t = 0; t < 64; t++) {
			let n = s[d + 65536 + (i.tile + (e >> 3) * 8 + (t >> 3) & 1023) * 32 + (e & 7) * 4 + ((t & 7) >> 1)] ?? 0;
			(t & 1 ? n >> 4 : n & 15) && (h = Math.min(h, t), g = Math.max(g, t + 1), _ = e + 1);
		}
		if (!_) return !1;
		let v = i.pa * i.pd - i.pb * i.pc;
		if (!v) return !0;
		let y = i.bank === 0 || i.bank === 2, b = (h + g) / 2 - 32;
		if (e.save(), e.globalAlpha = i.alpha, e.imageSmoothingEnabled = !1, this.look.art === "black" && p.every((e, t) => !t || e === m(t))) {
			let n = this.slid(t, i), a = this.black.thrower(this.look.slot, ao.filter((e) => n >= e).length);
			if (a) return this.show(a), e.drawImage(this.figure, 0, 0, r.wide, r.tall, (i.x - r.middle) * G, (ro - r.tall) * G, r.wide * G, r.tall * G), e.restore(), !0;
		}
		let x = this.identify(t, p, i), S = x && this.black.mon(x.dex, y, x.shiny);
		if (!S) return e.restore(), !1;
		let C = `${x.dex}${x.shiny}`, w = this.stands[i.bank];
		(w?.key !== C || _ > w.bottom) && (this.stands[i.bank] = {
			key: C,
			bottom: _
		});
		let T = (this.stands[i.bank]?.bottom ?? _) - 32, E = S.right - S.left, D = S.bottom - S.top, O = y ? Math.max(.8, Math.min(1.5, 74 / D)) : Math.min(1, 74 / D), ee = y ? 3 : 0, k = this.fighters[i.bank], A = k && k.max && k.hp / k.max <= io, ne = k?.asleep ? 1100 : A ? 260 : 520, re = k?.hp === 0 ? 0 : Math.sin(o / ne + i.bank * 1.9), ie = k?.asleep || k?.hp === 0 ? 0 : Math.sin(o / (ne * 2.3) + i.bank) * .02, ae = this.effects(p, n.subarray(f, f + 16), S, a);
		return this.show(ae), e.translate(i.x * G, i.y * G), e.transform(i.pd * 256 / v, -i.pc * 256 / v, -i.pb * 256 / v, i.pa * 256 / v, 0, 0), e.scale(i.flip ? -4 : G, G), !y && _ - 32 >= T - 2 && k?.hp !== 0 && (e.fillStyle = "rgba(11, 18, 48, 0.34)", e.beginPath(), e.ellipse(b + 3, T - 1, E * O * .5, 4 + E * .03, 0, 0, Math.PI * 2), e.fill()), _ - 32 < T - 2 && (e.beginPath(), e.rect(-96, -160, 192, 160 + _ - 32), e.clip()), e.translate(b, T - ee), e.transform(1, 0, ie, 1 + re * .022, 0, 0), e.scale(O, O), e.drawImage(this.figure, -(S.left + S.right) / 2, -S.bottom), e.restore(), !0;
	}
	slid({ u16: e, wram: t }, n) {
		for (let r = 0; r < la; r++) {
			let i = t + sa + r * ca >> 1, a = e[i + 2] ?? 0;
			if ((a & 1023) === n.tile && a >> 12 === n.bank && (e[i + 31] ?? 0) & 1) return -((e[i + 18] ?? 0) << 16 >> 16);
		}
		return 0;
	}
	show(e) {
		let t = this.figure.getContext("2d");
		t?.clearRect(0, 0, r.wide, 96), t?.putImageData(e, 0, 0);
	}
	identify({ u8: e, u16: t, wram: n, rom: r }, i, a) {
		let o = [t[n + na + a.bank * ra >> 1] ?? 0];
		for (let e = 0; e < la; e++) {
			let r = n + sa + e * ca >> 1;
			((t[r + 2] ?? 0) & 1023) === a.tile && (t[r + 2] ?? 0) >> 12 === a.bank && o.unshift(t[r + 25] ?? 0);
		}
		for (let n of o) if (!(n < 1 || n > no)) for (let a of [!1, !0]) {
			let o = this.paint(e, r, n, a);
			if (i.every((e, t) => !t || e === o[t])) return {
				dex: t[r + to + (n - 1) * 2 >> 1] ?? 0,
				shiny: a
			};
		}
		return null;
	}
	paint(e, t, n, r) {
		let i = n * 2 + +!!r, a = this.paints.get(i);
		if (a) return a;
		let o = t + (r ? eo : da) + n * 8, s = t + ((e[o] ?? 0) | (e[o + 1] ?? 0) << 8 | (e[o + 2] ?? 0) << 16), c = new Uint16Array(li(e, s, 32).slice(0, 32).buffer);
		return this.paints.set(i, c), c;
	}
	effects(e, t, n, r) {
		let i = new ImageData(96, 96), a = new Uint32Array(i.data.buffer), o = /* @__PURE__ */ new Uint32Array(16), s = (e, t) => (e >> t * 5 & 31) * 8.226, c = [
			0,
			1,
			2
		].map((n) => {
			let r = 1, i = 1;
			for (let t = 1; t < 16; t++) s(e[t] ?? 0, n) < s(e[r] ?? 0, n) && (r = t), s(e[t] ?? 0, n) > s(e[i] ?? 0, n) && (i = t);
			let a = (e) => (t[e] ?? 0) >> n * 8 & 255, o = s(e[r] ?? 0, n), c = s(e[i] ?? 0, n), l = c - o > 24 ? Math.max(0, Math.min(1, (a(i) - a(r)) / (c - o))) : 1;
			return {
				scale: l,
				add: a(r) - o * l
			};
		});
		for (let e = 1; e < 16; e++) o[e] = c.reduce((t, { scale: i, add: a }, o) => {
			let s = 1 + ((r[o] ?? 255) / 255 - 1) * oo;
			return (t | Math.max(0, Math.min(255, Math.round(((n.colours[e * 4 + o] ?? 0) * i + a) * s))) << o * 8) >>> 0;
		}, 0xff000000);
		return n.px.forEach((e, t) => {
			e && (a[t] = o[e] ?? 0);
		}), i;
	}
	watch({ u16: e, wram: t }, n) {
		let r = [
			0,
			1,
			2,
			3
		].map((n) => {
			let r = t + na + n * ra >> 1;
			return {
				asleep: ((e[r + ua / 2] ?? 0) & 7) > 0,
				species: e[r] ?? 0,
				hp: e[r + ia / 2] ?? 0,
				max: e[r + aa / 2] ?? 0
			};
		});
		r.forEach((e, t) => {
			let r = this.fighters[t];
			!r || !e.species || r.species !== e.species || r.max !== e.max || e.hp >= r.hp || (this.hitAt = n, this.hitPower = .45 + Math.min(1, (r.hp - e.hp) / e.max * 1.6), this.struck = t);
		}), this.fighters = r;
	}
	drawDanger(e, t) {
		let n = this.fighters[0];
		if (!n?.max || !n.hp || n.hp / n.max > io) return;
		let r = e.createRadialGradient(480, 260, 260, 480, 260, 620);
		r.addColorStop(0, "rgba(210, 20, 40, 0)"), r.addColorStop(1, `rgba(210, 20, 40, ${.28 + Math.sin(t / 260) * .12})`), e.fillStyle = r, e.fillRect(0, 0, 960, 448);
	}
}, co = {
	calm: 0,
	choppy: .5,
	rough: 1
}, lo = 148713, uo = 148716, es = 100, ts = 3267714, ns = 5682620, rs = 411, is = 57, as = 4, os = [
	0,
	0,
	0,
	0,
	0,
	0,
	1,
	1,
	2,
	3,
	2,
	3,
	1,
	1,
	2,
	3,
	2,
	3,
	1,
	1,
	2,
	3,
	2,
	3
], ss = [
	1,
	1,
	2,
	3,
	2,
	3,
	0,
	0,
	0,
	0,
	0,
	0,
	2,
	3,
	1,
	1,
	3,
	2,
	2,
	3,
	1,
	1,
	3,
	2
], cs = (e) => e >= 187 && e <= 212 ? String.fromCharCode(65 + e - 187) : e >= 213 && e <= 238 ? String.fromCharCode(97 + e - 213) : e >= 161 && e <= 170 ? String(e - 161) : {
	0: " ",
	27: "é",
	173: ".",
	174: "-",
	180: "'",
	181: "♂",
	182: "♀"
}[e] ?? "";
function ls({ rain: e, snow: t }) {
	return e > .5 ? "rough" : t > .5 ? "choppy" : "calm";
}
function us(e, t, n) {
	let r = new DataView(e.buffer), i = null;
	for (let a = 0; a < Math.min(6, e[t + lo] ?? 0); a++) {
		let o = t + uo + a * es, s = r.getUint32(o, !0), c = r.getUint32(o + 4, !0);
		if ((e[o + 19] ?? 0) & as) continue;
		let l = (e, t) => (r.getUint32(o + 32 + e * 12 + t * 4, !0) ^ s ^ c) >>> 0, u = ss[s % 24] ?? 0, d = [0, 1].flatMap((e) => [l(u, e) & 65535, l(u, e) >>> 16]), f = l(os[s % 24] ?? 0, 0) & 65535;
		if (!d.includes(is) || f < 1 || f > rs) continue;
		let p = r.getUint16(n + ts + (f - 1) * 2, !0), m = r.getUint16(n + ns + p * 32, !0) / 10;
		if (i && i.metres >= m) continue;
		let h = "";
		for (let t = 0; t < 10 && e[o + 8 + t] !== 255; t++) h += cs(e[o + 8 + t] ?? 0);
		i = {
			dex: p,
			name: h,
			metres: m,
			shiny: (s >>> 16 ^ s & 65535 ^ c >>> 16 ^ c & 65535) < 8
		};
	}
	return i;
}
// src/depth.ts
var K = 240, ds = 160, ec = 32, q = 224, J = 5, tc = [
	[
		[8, 8],
		[16, 16],
		[32, 32],
		[64, 64]
	],
	[
		[16, 8],
		[32, 8],
		[32, 16],
		[64, 32]
	],
	[
		[8, 16],
		[8, 32],
		[16, 32],
		[32, 64]
	]
], nc = 8900, rc = 8928, ic = 0x8085e5d, ac = 0x8085e51, oc = 0x8038421, sc = 0x802f6b1, cc = /* @__PURE__ */ new Set([
	0x8036761,
	0x8036fad,
	0x8137201
]), lc = 0x8085dc0, uc = 0x8086300, dc = 23948, el = 24e3, tl = 226095, nl = 7, rl = /* @__PURE__ */ new Set([
	1,
	2,
	3,
	6
]), il = 8, al = 4, ol = 5, sl = 226072, cl = 12, ll = 112, ul = 72, dl = 21 / 26, eu = 226704, tu = 226128, nu = 36, ru = 132656, iu = 68, au = [
	void 0,
	"down",
	"up",
	"left",
	"right"
], ou = 26, Y = 52, su = 8, cu = 3884, lu = 4989, uu = 8, du = 2500, ed = 3200, td = .6, nd = 24, rd = .35, id = 2e3, ad = 1200, od = 4e3, sd = 572928, cd = 537441584, ld = 0x47702000, ud = {
	up: [0, -1],
	down: [0, 1],
	left: [-1, 0],
	right: [1, 0]
}, dd = 24064, ef = 40, tf = 0x8030dc9, nf = 0x8030fd5, rf = 227092, af = 228116, of = class {
	out;
	black;
	look;
	on = !0;
	solid3d = !0;
	world = new ea();
	battle;
	ambience = new S();
	shownAt = 0;
	drawnAt = -1e400;
	unsettled = 0;
	candidates = [];
	sky = new y();
	travelled = {
		x: 0,
		y: 0,
		sx: 0,
		sy: 0
	};
	moved = {
		x: 0,
		y: 0,
		at: 0
	};
	matchedAt = 0;
	water = "calm";
	notice = {
		text: "",
		at: -1e400
	};
	raft = {
		tile: -1,
		way: "down",
		at: -1e400
	};
	last = null;
	hw = null;
	u8 = /* @__PURE__ */ new Uint8Array();
	u16 = /* @__PURE__ */ new Uint16Array();
	u32 = /* @__PURE__ */ new Uint32Array();
	ground = Object.assign(document.createElement("canvas"), {
		width: K,
		height: q
	});
	piece = Object.assign(document.createElement("canvas"), {
		width: 64,
		height: 64
	});
	overlay = Object.assign(document.createElement("canvas"), {
		width: K,
		height: ds
	});
	cover = /* @__PURE__ */ new Uint8Array(53760);
	nextSearch = 0;
	standing = Object.assign(document.createElement("canvas"), {
		width: K,
		height: q
	});
	shade = Object.assign(document.createElement("canvas"), {
		width: K,
		height: q
	});
	still = null;
	anchor = null;
	constructor(e, t, n) {
		this.out = e, this.black = t, this.look = n, this.battle = new so(t, n), e.width = 960, e.height = 640;
	}
	attach(e) {
		this.u8 = new Uint8Array(e.buffer), this.u16 = new Uint16Array(e.buffer), this.u32 = new Uint32Array(e.buffer);
	}
	get searching() {
		return this.on && !this.hw;
	}
	reset() {
		this.hw = null, this.world.forget(), this.candidates = [], this.anchor = null, this.nextSearch = 0;
	}
	choosing() {
		if (!this.hw) return null;
		for (let e = this.hw.iwram + dd, t = 0; t < 16; t++, e += ef) {
			let t = this.u32[e >> 2] ?? 0;
			if (this.u8[e + 4] === 1 && t >= tf && t < nf) return this.u16[e + 8 + 12 >> 1] ? "girl" : "boy";
		}
		return null;
	}
	wear(e) {
		if (!this.hw) return;
		let { u8: t, u16: n } = this, { rom: r, wram: i } = this.hw;
		for (let { at: a, size: o, colour: s } of k()) {
			let c = (e, t) => Array.from({ length: 16 }, (n, r) => (e[t + s(r)] ?? 0) | (e[t + s(r) + 1] ?? 0) << 8), l = c(t, r), u = c(e, 0);
			if (t.set(e.subarray(a, a + o), r + a), !l.every((e, t) => e === u[t])) for (let e = 0; e < 32; e++) {
				let t = (i + rf >> 1) + e * 16, r = (i + af >> 1) + e * 16;
				if (l.every((e, r) => !r || n[t + r] === e)) for (let e = 1; e < 16; e++) n[r + e] === n[t + e] && (n[r + e] = u[e] ?? 0), n[t + e] = u[e] ?? 0;
			}
		}
	}
	weather(e) {
		let t = rl.has(this.u8[this.hw.wram + tl] ?? 0), n = this.sky.update(e, t);
		return this.watchWater(ls(n)), this.guardSurf(t), {
			outdoors: t,
			light: n
		};
	}
	guardSurf(e) {
		let { wram: t, rom: n } = this.hw, r = n + sd >> 2, i = this.u32[r], a = e && this.black.ready ? co[this.water] : 0;
		if (i !== cd && i !== ld) return;
		let o = a && !((this.u8[t + eu] ?? 0) & su) ? us(this.u8, t, n) : null, s = o && o.metres < a ? ld : cd;
		i !== s && (this.u32[r] = s);
	}
	stopsSurf() {
		if (!this.hw || this.callback !== ic || !this.black.ready) return null;
		let { u8: e } = this, { wram: t, rom: n, iwram: r } = this.hw, i = co[this.water], a = this.savedMap(), o = this.hero()?.way;
		if (!i || !a || !o || e[r + cu] || (e[t + eu] ?? 0) & su || !rl.has(e[t + tl] ?? 0)) return null;
		let s = (this.u32[r + dc >> 2] ?? 0) - 33554432, [c, l] = ud[o];
		if (!((e[t + s + lu] ?? 0) & uu) || !this.world.isWater(this.memory(), a, a.heroX + c, a.heroY + l)) return null;
		let u = us(e, t, n);
		return !u || u.metres >= i ? null : (this.tell(`The sea is ${this.water}. ${u.name} is ${u.metres.toFixed(1)} m; you need ${i.toFixed(1)} m or calmer weather.`), this.notice.text);
	}
	tell(e) {
		this.notice = {
			text: e,
			at: performance.now()
		};
	}
	memory() {
		let { u8: e, u16: t, u32: n } = this, { wram: r, rom: i, vram: a } = this.hw;
		return {
			u8: e,
			u16: t,
			u32: n,
			wram: r,
			rom: i,
			vram: a
		};
	}
	drawNotice(e, t) {
		let n = t - this.notice.at;
		if (n > ed) return;
		e.save(), e.globalAlpha = Math.min(1, n / 160, (ed - n) / 400), e.font = "600 24px system-ui, sans-serif";
		let r = Math.min(this.out.width - 40, e.measureText(this.notice.text).width + 48), i = (this.out.width - r) / 2;
		e.fillStyle = "rgba(18, 23, 35, 0.94)", e.fillRect(i, 24, r, 52), e.fillStyle = "#4aa8ff", e.fillRect(i, 24, 4, 52), e.fillStyle = "#f2f6fa", e.textBaseline = "middle", e.fillText(this.notice.text, i + 26, 51, r - 40), e.restore();
	}
	get callback() {
		return this.hw ? this.u32[this.hw.iwram + nc >> 2] ?? 0 : 0;
	}
	isRom(e) {
		return e > 0 && e + 176 < this.u8.length && this.u8[e + 172] === 66 && this.u8[e + 173] === 80 && this.u8[e + 174] === 69 && this.u8[e + 175] === 69;
	}
	locate() {
		let { u32: e } = this, t = [];
		for (let n = 3; n < e.length - 16384; n++) {
			let r = e[n] ?? 0;
			if (r < 65536 || r & 3 || !this.isRom(r)) continue;
			let i = e[n - 1] ?? 0, a = e[n - 2] ?? 0;
			if (i < 65536 || a < 65536 || i & 3 || a & 3 || i >= this.u8.length || a >= this.u8.length) continue;
			let o = this.locateVideo(n, a);
			o && t.push({
				rom: r,
				io: (n + 1) * 4,
				iwram: i,
				wram: a,
				...o
			});
		}
		return t;
	}
	locateVideo(e, t) {
		let { u16: n, u32: r } = this, i = null, a = td;
		for (let o = Math.max(256, e - 16384); o < e + 16384; o++) {
			let e = r[o] ?? 0;
			if (e < 65536 || e & 3 || e + 98304 > this.u8.length) continue;
			let s = 0;
			for (; s < 128 && (n[(o + 1) * 2 + s * 4] ?? 0) >> 14 < 3;) s++;
			if (s < 128) continue;
			let c = o * 4 - 1024, l = this.sameColours(c, t);
			l >= a && (a = l, i = {
				palette: c,
				vram: e,
				oam: (o + 1) * 4
			});
		}
		return i;
	}
	sameColours(e, t) {
		let n = 0, r = 0;
		for (let i = 0; i < 512; i++) {
			let a = this.u16[(t + af >> 1) + i] ?? 0;
			a && (n++, this.u16[(e >> 1) + i] === a && r++);
		}
		return n < nd ? 0 : r / n;
	}
	draw() {
		let e = performance.now();
		if (!this.connect(e)) return this.on && e - this.drawnAt < od;
		let t = this.paint();
		return t && (this.drawnAt = e), t;
	}
	paint() {
		if (!this.hw) return !1;
		if (!this.on) return this.callback === ic && this.weather(performance.now()), !1;
		let e = this.hw.io >> 1, t = this.u16[e] ?? 0, n = this.out.getContext("2d");
		if (!n) return !1;
		let { callback: r } = this, i = !(t & 3840) || !!(t & 128), a = r === ic || r === ac;
		if (cc.has(r) || !a && r >= lc && r < uc || i && (a || r === oc)) return n.fillStyle = "#000", n.fillRect(0, 0, this.out.width, this.out.height), !0;
		if (i || t & 7) return !1;
		if (this.callback === oc && this.solid3d) return this.drawBattle(n);
		if (this.callback === sc) return this.battle.introduce(n, {
			u8: this.u8,
			u16: this.u16,
			...this.hw
		}, this.colours(), (e, t, n) => this.pixel(e, t, n), performance.now());
		if (this.callback !== ic && this.callback !== ac) return !1;
		let o = this.colours(), s = () => [this.u16[e + 10] ?? 0, this.u16[e + 11] ?? 0], [c, l] = s();
		this.drawGround(o, t), s().join() !== `${c},${l}` && ([c, l] = s(), this.drawGround(o, t));
		let u = performance.now(), { outdoors: d, light: f } = this.weather(u), p = this.callback === ac, m = this.battle.fade({
			u8: this.u8,
			u16: this.u16,
			...this.hw
		}) > rd;
		p || this.track(c, l);
		let h = this.findMap(), { u8: g, u16: _, u32: v, hw: y } = this, b = g[y.wram + tl] === il;
		if (h && (d || b) && this.solid3d) return this.world.render(n, {
			u8: g,
			u16: _,
			u32: v,
			wram: y.wram,
			rom: y.rom,
			vram: y.vram
		}, o, h, this.actors(o, !1), f, b, d && m ? {
			water: this.water,
			now: u
		} : null), this.drawLight(n, f), d && m && this.ambience.draw(n, u, this.travelled.x, this.travelled.y, f.lamp, f.calm), m && this.sky.draw(n, u, this.travelled.x * J, this.travelled.y * J), this.drawOverlay(n, o, t), this.drawNotice(n, u), !0;
		let x = h ? this.findSolid(h) : [];
		this.drawStanding(o, t, x);
		let S = this.out.width / 2 - K / 2 * J, C = this.out.height / 2 - ds / 2 * J, w = (e, t, n = 0, r = 0) => e.drawImage(t, S + n * J, C + (r - ec) * J, 1200, 1120);
		return n.imageSmoothingEnabled = !1, n.fillStyle = "#000", n.fillRect(0, 0, this.out.width, this.out.height), w(n, this.ground), this.castShadows(), n.globalAlpha = f.shadow, n.filter = "blur(3px)", w(n, this.shade, f.sx, f.sy), n.filter = "none", n.globalAlpha = 1, w(n, this.standing), this.drawActors(n, o, S, C), this.drawLight(n, f), this.sky.draw(n, u, this.travelled.x * J, this.travelled.y * J), this.drawOverlay(n, o, t), !0;
	}
	connect(e) {
		if (!this.u8.length) return !1;
		if (!this.hw) {
			let t = this.candidates.find(({ hw: e, frame: t }) => this.u32[e.iwram + rc >> 2] !== t);
			if (!t) return performance.now() < this.nextSearch || (this.candidates = this.locate().map((e) => ({
				hw: e,
				frame: this.u32[e.iwram + rc >> 2] ?? 0
			})), this.nextSearch = performance.now() + 1e3), !1;
			this.hw = t.hw, this.shownAt = this.matchedAt = e;
		}
		let t = this.hw.io >> 1, n = this.u16[t] ?? 0;
		return this.u32[(this.hw.io >> 2) - 1] !== this.hw.rom || this.u32[(this.hw.oam >> 2) - 1] !== this.hw.vram || (n & 3840 && (this.shownAt = e), e - this.shownAt > ad) || ((this.callback !== ic && this.callback !== sc || this.sameColours(this.hw.palette, this.hw.wram) >= td || !this.coloursLoaded()) && (this.matchedAt = e), e - this.matchedAt > ad) ? (this.reset(), !1) : !0;
	}
	coloursLoaded() {
		let e = this.hw.wram + af >> 1, t = 0;
		for (let n = 0; n < 512; n++) this.u16[e + n] && t++;
		return t >= nd;
	}
	drawBattle(e) {
		let { u8: t, u16: n, u32: r } = this, i = this.hw, a = t[i.wram + tl] ?? 0, o = rl.has(a), s = o ? "field" : a === al ? "cave" : a === ol ? "deep" : "room", c = this.savedMap();
		if (!c) return !1;
		let l = performance.now(), u = this.sky.update(l, o), { pan: d, zoom: f, shakeX: p, shakeY: m } = this.battle.camera(l), h = {
			u8: t,
			u16: n,
			...i
		};
		e.save(), e.translate(p, m), this.world.stage(e, {
			u8: t,
			u16: n,
			u32: r,
			wram: i.wram,
			rom: i.rom,
			vram: i.vram
		}, c, s, u, d, f, l), this.drawLight(e, {
			...u,
			lamp: u.lamp * .6,
			dark: u.dark * .8
		}), o && (this.world.shine(e, u, l), this.ambience.draw(e, l, this.travelled.x, this.travelled.y, u.lamp, u.calm)), this.sky.draw(e, l, d * J, 0);
		let g = this.battle.fade(h);
		return (g < .97 || g > 1.03) && (e.fillStyle = g < 1 ? `rgba(0, 0, 0, ${1 - g})` : `rgba(255, 255, 255, ${Math.min(1, (g - 1) * 2)})`, e.fillRect(-20, -20, this.out.width + 40, this.out.height + 40)), this.battle.draw(e, h, this.colours(), (e, t, n) => this.pixel(e, t, n), u.tint, l), e.restore(), !0;
	}
	savedMap() {
		let { iwram: e, wram: t } = this.hw, { u16: n, u32: r } = this, i = (r[e + dc >> 2] ?? 0) - 33554432, a = (r[e + el + 8 >> 2] ?? 0) - 33554432, o = r[e + el >> 2] ?? 0, s = r[e + el + 4 >> 2] ?? 0;
		return i < 0 || i > 262140 || i & 3 || a < 0 || a & 1 || o > 512 || s > 512 || a + o * s * 2 > 262144 ? null : {
			data: a,
			width: o,
			height: s,
			heroX: n[t + i >> 1] ?? 0,
			heroY: n[t + i + 2 >> 1] ?? 0,
			left: ll,
			top: ul
		};
	}
	colours() {
		let e = /* @__PURE__ */ new Uint32Array(512), t = this.hw.palette >> 1;
		for (let n = 0; n < 512; n++) {
			let r = this.u16[t + n] ?? 0, i = r & 31, a = r >> 5 & 31, o = r >> 10 & 31;
			e[n] = 0xff000000 | (o << 3 | o >> 2) << 16 | (a << 3 | a >> 2) << 8 | (i << 3 | i >> 2);
		}
		return e;
	}
	castShadows() {
		let e = this.shade.getContext("2d");
		e && (e.globalCompositeOperation = "copy", e.drawImage(this.standing, 0, 0), e.globalCompositeOperation = "source-in", e.fillStyle = "#0b1230", e.fillRect(0, 0, K, q));
	}
	track(e, t) {
		let n = this.travelled, r = (e) => ((e + 128) % 256 + 256) % 256 - 128, i = r(e - n.sx), a = r(t - n.sy);
		Math.abs(i) < 32 && Math.abs(a) < 32 && (n.x += i, n.y += a), n.sx = e, n.sy = t;
	}
	drawLight(e, t) {
		let n = this.out.width / 2, r = this.out.height / 2, { width: i, height: a } = this.out;
		e.globalCompositeOperation = "multiply", e.fillStyle = `rgb(${t.tint.map(Math.round).join(",")})`, e.fillRect(0, 0, i, a);
		let o = e.createRadialGradient(n, r, 140, n, r, i * .66);
		if (o.addColorStop(0, "rgba(16, 20, 56, 0)"), o.addColorStop(1, `rgba(16, 20, 56, ${t.dark})`), e.fillStyle = o, e.fillRect(0, 0, i, a), t.lamp > .02) {
			e.globalCompositeOperation = "soft-light";
			let o = e.createRadialGradient(n, r, 10, n, r, 270);
			o.addColorStop(0, `rgba(255, 214, 140, ${.85 * t.lamp})`), o.addColorStop(1, "rgba(255, 190, 110, 0)"), e.fillStyle = o, e.fillRect(0, 0, i, a);
		}
		e.globalCompositeOperation = "source-over";
	}
	pixel(e, t, n) {
		let { io: r, vram: i } = this.hw, a = this.u16[(r >> 1) + 4 + e] ?? 0, o = t + (this.u16[(r >> 1) + 8 + e * 2] ?? 0), s = n + (this.u16[(r >> 1) + 9 + e * 2] ?? 0), c = a & 16384 ? 1 : 0, l = (a >> 8 & 31) + (c && o & 256 ? 1 : 0) + (a & 32768 && s & 256 ? 1 + c : 0), u = this.u16[i + l * 2048 + (s >> 3 & 31) * 64 + (o >> 3 & 31) * 2 >> 1] ?? 0, d = u & 1024 ? 7 - (o & 7) : o & 7, f = u & 2048 ? 7 - (s & 7) : s & 7, p = this.u8[i + (a >> 2 & 3) * 16384 + (u & 1023) * 32 + f * 4 + (d >> 1)] ?? 0, m = d & 1 ? p >> 4 : p & 15;
		return m ? u >> 12 << 4 | m : 0;
	}
	drawGround(e, t) {
		let n = new ImageData(K, q), r = new Uint32Array(n.data.buffer), i = this.hw.io >> 1, a = [
			1,
			2,
			3
		].filter((e) => t & 256 << e).map((e) => ({
			bg: e,
			priority: (this.u16[i + 4 + e] ?? 0) & 3
		})).sort((e, t) => e.priority - t.priority || e.bg - t.bg);
		this.cover.fill(4);
		for (let t = 0; t < q; t++) for (let n = 0; n < K; n++) {
			let i = t * K + n;
			r[i] = e[0] ?? 0;
			for (let { bg: o, priority: s } of a) {
				let a = this.pixel(o, n, t - ec);
				if (a) {
					r[i] = e[a] ?? 0, this.cover[i] = s;
					break;
				}
			}
		}
		this.ground.getContext("2d")?.putImageData(n, 0, 0);
	}
	actors(e, t) {
		let { oam: n, vram: r } = this.hw, i = [], a = this.black.ready ? this.heroNow() : null, o = this.look.art === "black", s = a?.gait === "swim" ? us(this.u8, this.hw.wram, this.hw.rom) : null;
		for (let c = 127; c >= 0; c--) {
			let l = (n >> 1) + c * 4, u = this.u16[l] ?? 0, d = this.u16[l + 1] ?? 0, f = this.u16[l + 2] ?? 0;
			if ((u & 768) == 512 || u & 8192 || (u & 3072) == 2048) continue;
			let p = tc[u >> 14]?.[d >> 14];
			if (!p) continue;
			let [m, h] = p, g = u & 256, _ = (d & 511) >= K ? (d & 511) - 512 : d & 511, v = (u & 255) >= ds ? (u & 255) - 256 : u & 255;
			if (_ <= -m || v <= -h) continue;
			if (a && (f & 1023) === a.tile && h === 32 && f >> 12 === a.bank) {
				let t = o ? this.black.walker(this.look.slot, a.gait, a.way, a.step) : null;
				if (a.gait === "swim" && s && m === 32) {
					let n = this.afloat(s, a.way, t ?? this.fromScreen(f, !!(d & 4096)));
					if (n) {
						this.follow(n, a.bank, e), i.push({
							image: n,
							x: _ - 16,
							y: v + 30 - Y,
							w: 64,
							h: 64,
							shadow: !1,
							size: o ? dl : 1
						});
						continue;
					}
				}
				if (t) {
					let n = new ImageData(64, 64);
					for (let e = 0; e < 32; e++) n.data.set(t.data.subarray(e * 128, e * 128 + 128), e * 256);
					this.follow(n, a.bank, e), i.push({
						image: n,
						x: _ + m / 2 - 16,
						y: v,
						w: 32,
						h: 32,
						shadow: !0,
						size: dl
					});
					continue;
				}
			}
			if (s && (f & 1023) === a?.float) {
				this.raft = {
					tile: a.float,
					way: a.way,
					at: performance.now()
				};
				continue;
			}
			if (a && !s && (f & 1023) === this.raft.tile && m === 32 && h === 32 && performance.now() - this.raft.at < id) {
				let t = us(this.u8, this.hw.wram, this.hw.rom), n = t && this.afloat(t, this.raft.way, null);
				if (n) {
					this.follow(n, a.bank, e), i.push({
						image: n,
						x: _ - 16,
						y: v + 22 - Y,
						w: 64,
						h: 64,
						shadow: !1,
						size: o ? dl : 1
					});
					continue;
				}
			}
			let y = new ImageData(64, 64), b = new Uint32Array(y.data.buffer), x = f >> 10 & 3;
			for (let n = 0; n < h; n++) for (let i = 0; i < m; i++) {
				let a = _ + i, o = v + n + ec;
				if (t && a >= 0 && a < K && o >= 0 && o < q && (this.cover[o * K + a] ?? 4) < x) continue;
				let s = !g && d & 4096 ? m - 1 - i : i, c = !g && d & 8192 ? h - 1 - n : n, l = (f & 1023) + (c >> 3) * (m >> 3) + (s >> 3), u = this.u8[r + 65536 + (l & 1023) * 32 + (c & 7) * 4 + ((s & 7) >> 1)] ?? 0, p = s & 1 ? u >> 4 : u & 15;
				p && (b[n * 64 + i] = e[256 + (f >> 12 << 4) + p] ?? 0);
			}
			i.push({
				image: y,
				x: _,
				y: v,
				w: m,
				h,
				shadow: x === 2 && h === 32 && m <= 32
			});
		}
		return i;
	}
	watchWater(e) {
		e !== this.water && (this.water = e, (this.u8[this.hw.wram + eu] ?? 0) & su && this.tell(e === "calm" ? "The sea is calm again." : e === "choppy" ? "The sea is getting choppy." : "The sea is turning rough. Hold on!"));
	}
	heroNow() {
		let { oam: e } = this.hw, t = this.hero(), n = performance.now(), r = (t) => Array.from({ length: 128 }, (t, n) => (e >> 1) + n * 4).some((e) => ((this.u16[e] ?? 0) & 768) != 512 && ((this.u16[e + 2] ?? 0) & 1023) === t.tile && (this.u16[e + 2] ?? 0) >> 12 === t.bank);
		return t && r(t) ? (this.last = {
			hero: t,
			at: n
		}, t) : this.last && n - this.last.at < du && r(this.last.hero) ? this.last.hero : t;
	}
	follow(e, t, n) {
		let { wram: r } = this.hw, i = (r + rf >> 1) + 256 + t * 16;
		for (let r = 0; r < 3; r++) {
			let a = Array.from({ length: 15 }, (e, t) => ((this.u16[i + 1 + t] ?? 0) >> r * 5 & 31) * 8.226), o = a.map((e, i) => (n[257 + t * 16 + i] ?? 0) >> r * 8 & 255), s = a.indexOf(Math.min(...a)), c = a.indexOf(Math.max(...a)), l = (a[c] ?? 0) - (a[s] ?? 0), u = l > 24 ? Math.max(0, Math.min(1, ((o[c] ?? 0) - (o[s] ?? 0)) / l)) : 1, d = (o[s] ?? 0) - (a[s] ?? 0) * u;
			if (!(u > .98 && Math.abs(d) < 3)) for (let t = r; t < e.data.length; t += 4) e.data[t] = (e.data[t] ?? 0) * u + d;
		}
	}
	fromScreen(e, t) {
		let { vram: n, wram: r } = this.hw, i = (e) => {
			let t = this.u16[(r + rf >> 1) + e] ?? 0;
			return (0xff000000 | (t >> 10 & 31) << 19 | (t >> 5 & 31) << 11 | (t & 31) << 3) >>> 0;
		}, a = new ImageData(32, 32), o = new Uint32Array(a.data.buffer);
		for (let r = 0; r < 32; r++) for (let a = 0; a < 32; a++) {
			let s = t ? 31 - a : a, c = this.u8[n + 65536 + ((e & 1023) + (r >> 3) * 4 + (s >> 3) & 1023) * 32 + (r & 7) * 4 + ((s & 7) >> 1)] ?? 0, l = s & 1 ? c >> 4 : c & 15;
			l && (o[r * 32 + a] = i(256 + (e >> 12 << 4) + l));
		}
		return a;
	}
	afloat(e, t, n) {
		let r = performance.now(), i = this.travelled;
		(i.x !== this.moved.x || i.y !== this.moved.y) && (this.moved = {
			x: i.x,
			y: i.y,
			at: r
		});
		let a = r - this.moved.at < 160, o = this.black.swimmer(e.dex, e.shiny, t, Math.floor(r / (a ? 190 : 480)) & 1);
		if (!o) return null;
		let s = new ImageData(64, 64), c = new Uint32Array(s.data.buffer), l = n ? new Uint32Array(n.data.buffer) : null, u = this.water === "rough" ? 2.4 : this.water === "choppy" ? 1.6 : .8, d = this.water === "rough" ? 280 : a ? 330 : 520, f = Math.round(Math.sin(r / d) * u), p = Math.round(Math.sin(r / d - .7) * u), { wide: m, tall: h } = o, g = Math.max(3, Math.round(h * .24)), _ = 32 - (m >> 1), v = Y - h + g + f, y = m / 2, b = m < 26, x = () => {
			for (let e = 0; e < h; e++) for (let t = 0; t < m; t++) {
				let n = o.px[e * m + t] ?? 0, r = (v + e) * 64 + _ + t;
				!n || v + e < 0 || v + e >= 64 || _ + t < 0 || _ + t >= 64 || (v + e < Y ? c[r] = n : c[r] || (c[r] = (0x70000000 | ((n >> 16 & 255) + 380) / 3 << 16 | ((n >> 8 & 255) + 180) / 3 << 8 | ((n & 255) + 120) / 3) >>> 0));
			}
		}, S = Math.round(v + h * (t === "down" ? .34 : t === "up" ? .62 : b ? .6 : .42)) - f + p, C = (t === "left" ? 1 : t === "right" ? -1 : 0) * (b ? 4 : Math.round(3 + m * .16)), w = () => {
			for (let e = 0; e < 32; e++) for (let t = 0; t < 32; t++) {
				let n = l?.[e * 32 + t] ?? 0, r = S - 29 + e;
				n >>> 24 && r >= 0 && r < Y && (c[r * 64 + 16 + C + t] = n);
			}
		};
		t === "down" ? (w(), x()) : (x(), w());
		let T = (e, t, n) => {
			let r = Math.round(t) * 64 + Math.round(e);
			e >= 0 && e < 63.5 && t >= 0 && t < 63.5 && (c[r] ?? 0) >>> 24 < 200 && (c[r] = (Math.round(n * 255) << 24 | 0xfff4e0) >>> 0);
		}, E = (e, t, n) => {
			let r = Math.round(e * 3.2);
			for (let i = 0; i <= r; i++) (i + n) % 7 < 5 && T(32 + Math.cos(i / r * Math.PI) * e, Y + Math.sin(i / r * Math.PI) * e * .2, t);
		}, D = r / (a ? 700 : 1500) % 1;
		if (E(y, .9, Math.floor(r / 220)), !a) return E(y + 1 + D * 6, .6 * (1 - D), 0), s;
		let [O, ee] = ud[t];
		for (let e = 0; e < 16; e++) for (let t of [-1, 1]) {
			if ((e + Math.floor(r / 70)) % 5 == 0) continue;
			let n = .85 * (1 - e / 16);
			O ? T(32 - O * (y - 3 + e), Y + t * (1 + e * .28), n) : T(32 + t * (y - 1 + e * .45), Y - ee * e * .75, n);
		}
		for (let e = 0; e < 5; e++) {
			let t = (r / 260 + e / 5) % 1, n = e % 2 ? 1 : -1;
			T(32 + O * (y + t * 3) + (O ? 0 : n * (y * .5 + t * 4)), Y - Math.sin(t * Math.PI) * 4 + (ee > 0 ? 3 : 0), .95 * (1 - t * .5));
		}
		return s;
	}
	hero() {
		let { wram: e, rom: t } = this.hw, { u8: n, u16: r, u32: i } = this, a = n[e + eu] ?? 0, o = e + ru + (n[e + eu + 4] ?? 0) * iu, s = au[(n[e + tu + (n[e + eu + 5] ?? 0) * nu + 24] ?? 0) & 15], c = (e) => e >= 0x8000000 && e < 0x9000000 && !(e & 3) ? e - 0x8000000 + t : 0, l = c(i[o + 8 >> 2] ?? 0), u = l && c(i[(l >> 2) + (n[o + 42] ?? 0)] ?? 0);
		if (!s || !u) return null;
		let d = r[u + (n[o + 43] ?? 0) * 4 >> 1] ?? 0, f = r[o + 4 >> 1] ?? 0, p = d >= 9 && d < 18, m = p ? d - 9 : d, h = a & 8 ? "swim" : a & 6 ? "bike" : p ? "run" : "walk", g = e + tu + (n[e + eu + 5] ?? 0) * nu;
		return {
			float: (r[e + ru + (n[g + ou] ?? 0) * iu + 4 >> 1] ?? 0) & 1023,
			tile: f & 1023,
			bank: f >> 12,
			way: s,
			step: m >= 3 && m < 9 ? 1 + (m - 3 & 1) : 0,
			gait: h
		};
	}
	drawActors(e, t, n, r) {
		for (let { image: i, x: a, y: o, w: s, h: c, shadow: l, size: u = 1 } of this.actors(t, !0)) l && (e.fillStyle = "rgba(11, 18, 48, 0.28)", e.beginPath(), e.ellipse(n + (a + s / 2 + 1) * J, r + (o + c - 1) * J, 35, 2.5 * J, 0, 0, Math.PI * 2), e.fill()), this.piece.getContext("2d")?.putImageData(i, 0, 0), e.drawImage(this.piece, 0, 0, s, c, n + (a + s * (1 - u) / 2) * J, r + (o + c * (1 - u)) * J, s * u * J, c * u * J);
	}
	findMap() {
		let { io: e, iwram: t, wram: n } = this.hw, { u16: r, u32: i, u8: a } = this, o = a[n + tl] ?? 0;
		if (!rl.has(o) && !(o === il && this.solid3d)) return this.anchor = null, null;
		let s = (i[t + dc >> 2] ?? 0) - 33554432, c = (i[t + el + 8 >> 2] ?? 0) - 33554432, l = i[t + el >> 2] ?? 0, u = i[t + el + 4 >> 2] ?? 0;
		if (s < 0 || s > 262140 || s & 3 || c < 0 || c & 1 || l > 512 || u > 512 || c + l * u * 2 > 262144) return null;
		let d = r[n + s >> 1] ?? 0, f = r[n + s + 2 >> 1] ?? 0, p = r[(e >> 1) + 10] ?? 0, m = r[(e >> 1) + 11] ?? 0, h = `${i[n + sl >> 2]}:${l}x${u}`;
		if (this.callback === ac && this.still?.key === h && this.still.view.heroX === d && this.still.view.heroY === f) return this.still.view;
		let g = (p + ll) / 16, _ = (m + ul) / 16, v = (e) => e % 1 < .5 ? Math.ceil(e) : Math.floor(e), y = Number.isInteger(g) && Number.isInteger(_), b = this.anchor, x = b && b.map === h && Math.abs(d - b.x) <= 2 && Math.abs(f - b.y) <= 2, S = b && (d - g - b.dx) % 16 == 0 && (f - _ - b.dy) % 16 == 0;
		this.unsettled = y && x && !S ? this.unsettled + 1 : 0;
		let C = x && (!y || this.unsettled < cl) ? {
			...b,
			x: d,
			y: f
		} : {
			x: d,
			y: f,
			dx: d - v(g),
			dy: f - v(_),
			map: h
		};
		this.anchor = C;
		let w = (e, t) => ((e - t) % 16 + 24) % 16 - 8, T = {
			data: c,
			width: l,
			height: u,
			heroX: d,
			heroY: f,
			left: ll + w(d, g + C.dx) * 16,
			top: ul + w(f, _ + C.dy) * 16
		};
		return this.still = {
			view: T,
			key: h
		}, T;
	}
	findSolid({ data: e, width: t, height: n, heroX: r, heroY: i, left: a, top: o }) {
		let { wram: s } = this.hw, { u16: c } = this, l = (r, i) => {
			let a = r + nl, o = i + nl;
			return a >= 0 && o >= 0 && a < t && o < n && !!((c[s + e + (o * t + a) * 2 >> 1] ?? 0) & 3072);
		}, u = [], d = Math.floor(-a / 16), f = Math.ceil((K - a) / 16), p = Math.floor((-32 - o) / 16), m = Math.ceil((192 - o) / 16);
		for (let e = d; e < f; e++) for (let t = p; t < m; t++) l(r + e, i + t) && u.push({
			x: a + e * 16,
			top: o + t * 16
		});
		return u;
	}
	drawStanding(e, t, n) {
		let r = new ImageData(K, q), i = new Uint32Array(r.data.buffer), a = [
			1,
			2,
			3
		].filter((e) => t & 256 << e);
		for (let { x: t, top: r } of n) {
			let n = /* @__PURE__ */ new Uint8Array(256), o = /* @__PURE__ */ new Uint8Array(256), s = 0;
			for (let e = 0; e < 256; e++) {
				let i = t + (e & 15), c = r + (e >> 4), l = a.map((e) => this.pixel(e, i, c)).filter((e) => e);
				o[e] = l[0] ?? 0, n[e] = l.length, l.length > 1 && s++;
			}
			let c = s > 64;
			for (let a = 0; a < 256; a++) {
				let s = t + (a & 15), l = r + (a >> 4) + ec;
				s < 0 || s >= K || l < 0 || l >= q || o[a] && (!c || (n[a] ?? 0) > 1) && (i[l * K + s] = e[o[a] ?? 0] ?? 0);
			}
		}
		this.standing.getContext("2d")?.putImageData(r, 0, 0);
	}
	drawOverlay(e, t, n) {
		if (!(n & 256)) return;
		let r = new ImageData(K, ds), i = new Uint32Array(r.data.buffer);
		for (let e = 0; e < ds; e++) for (let n = 0; n < K; n++) {
			let r = this.pixel(0, n, e);
			r && (i[e * K + n] = t[r] ?? 0);
		}
		this.overlay.getContext("2d")?.putImageData(r, 0, 0), e.drawImage(this.overlay, 0, 0, this.out.width, this.out.height);
	}
}, sf = 33554432, cf = "f3ae088181bf583e55daf962a92bb46f4f1d07b7";
async function lf(e) {
	if (e.size > sf * 2) throw Error("That file is too large to be a GBA game.");
	let t = new Uint8Array(await e.arrayBuffer()), n = t[0] === 80 && t[1] === 75 ? await uf(t) : t;
	if (n.length < 192 || n.length > sf || n[178] !== 150) throw Error("That does not look like a GBA game.");
	return n;
}
async function uf(e) {
	let t = new DataView(e.buffer), n = e.length - 22;
	for (; n >= 0 && t.getUint32(n, !0) !== 0x6054b50;) n--;
	if (n < 0) throw Error("That zip file is damaged.");
	let r = t.getUint32(n + 16, !0);
	for (let i = t.getUint16(n + 10, !0); i > 0; i--) {
		if (t.getUint32(r, !0) !== 33639248) throw Error("That zip file is damaged.");
		let n = t.getUint16(r + 10, !0), i = t.getUint32(r + 20, !0), a = t.getUint32(r + 24, !0), o = t.getUint16(r + 28, !0), s = t.getUint32(r + 42, !0), c = new TextDecoder().decode(e.subarray(r + 46, r + 46 + o));
		if (/\.gba$/i.test(c)) {
			if (a > sf) throw Error("The game inside that zip is too large.");
			let r = s + 30 + t.getUint16(s + 26, !0) + t.getUint16(s + 28, !0), o = e.slice(r, r + i);
			if (n === 0) return o;
			if (n !== 8) throw Error("That zip uses an unsupported compression method.");
			return df(o, a);
		}
		r += 46 + o + t.getUint16(r + 30, !0) + t.getUint16(r + 32, !0);
	}
	throw Error("There is no .gba file inside that zip.");
}
async function df(e, t) {
	let n = new Blob([e]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), r = new Uint8Array(t), i = 0;
	for (let e = await n.read(); !e.done; e = await n.read()) {
		if (i + e.value.length > t) throw await n.cancel(), Error("That zip file is damaged.");
		r.set(e.value, i), i += e.value.length;
	}
	if (i !== t) throw Error("That zip file is damaged.");
	return r;
}
async function ep(e) {
	let t = (t, n) => new TextDecoder("latin1").decode(e.subarray(t, n)).replace(/[^\x20-\x7e]/g, "").trim(), n = 0;
	for (let t = 160; t < 189; t++) n = n - (e[t] ?? 0) & 255;
	let r = [...new Uint8Array(await crypto.subtle.digest("SHA-1", e))].map((e) => e.toString(16).padStart(2, "0")).join(""), i = t(160, 172), a = t(172, 176), o = r === cf ? "Emerald (US), unmodified" : a === "BPEE" ? "Emerald (US), modified or a different dump" : i || "Unknown game";
	return {
		title: i,
		code: a,
		revision: e[188] ?? 0,
		headerOk: (n - 25 & 255) === e[189],
		sha1: r,
		label: o
	};
}
// src/shelf.ts
function tp(e, t) {
	return new Promise((n, r) => {
		let i = indexedDB.open("rom-lab-shelf", 1);
		i.onupgradeneeded = () => i.result.createObjectStore("games"), i.onerror = () => r(i.error), i.onsuccess = () => {
			let a = i.result, o = a.transaction("games", e), s = t(o.objectStore("games"));
			o.oncomplete = () => {
				a.close(), n(s.result);
			}, o.onerror = o.onabort = () => {
				a.close(), r(o.error);
			};
		};
	});
}
async function np(e) {
	await tp("readwrite", (t) => t.put(e, "last"));
}
async function rp() {
	let e = await tp("readonly", (e) => e.get("last"));
	return e instanceof File ? e : null;
}
// src/play.ts
var X = (e) => document.getElementById(e), ip = function() {
	try {
		let e = JSON.parse(localStorage.getItem("hero-4") ?? "null"), t = D();
		if (e && [
			"game",
			"recolour",
			"black"
		].includes(e.art) && e.slot in T && Object.keys(t.colours).every((t) => /^#[0-9a-f]{6}$/i.test(e.colours[t]))) return e;
	} catch {}
	return D();
}();
ip.art = "game";
var ap = X("view"), op = X("screen"), sp = new of(ap, new d(), ip), Z = null, cp = !1, lp = 0, up = Promise.resolve(), dp = (e) => up = up.then(() => e.FSSync()).catch(() => em("The phone couldn’t keep your save. Free some space."));
function em(e) {
	X("note").textContent = e, X("note").hidden = !e;
}
async function tm() {
	if (Z) return Z;
	let { default: e } = await import(
		/* @vite-ignore */
		`${location.origin}/emerald/mgba.wrapper.js`
), t = await e({
		canvas: op,
		instantiateWasm: (e, t) => {
			let n = Object.values(e).flatMap((e) => Object.values(e)).find((e) => e instanceof WebAssembly.Memory);
			return WebAssembly.instantiateStreaming(fetch("/emerald/mgba.wasm"), e).then((e) => {
				n instanceof WebAssembly.Memory && sp.attach(n), t(e.instance, e.module);
			}).catch(nm), {};
		}
	});
	return await t.FSInit(), t.toggleInput(!1), t.setCoreSettings({ autoSaveStateTimerIntervalSeconds: 10 }), t.addCoreCallbacks({
		saveDataUpdatedCallback: () => {
			dp(t);
		},
		autoSaveStateCapturedCallback: () => {
			let e = t.getAutoSaveState(), n = e?.autoSaveStateName.split("/").pop();
			e && n && (t.FS.writeFile(`${t.filePaths().autosave}/${n}`, e.data), dp(t));
		},
		coreCrashedCallback: () => nm(/* @__PURE__ */ Error("The game stopped."))
	}), Z = t;
}
function nm(e) {
	console.error(e), cp = !1, rm("The game stopped", "Your saves are kept.", "Open it again", () => location.reload());
}
function rm(e, t, n, r, i = !1) {
	X("front").hidden = !1, X("play").hidden = !0, X("title").textContent = e, X("text").textContent = t, X("go").textContent = n, X("go").onclick = r, X("other").hidden = !i;
}
var im = () => X("file").click(), am = (e = "Choose your Pokémon Emerald file", t = "You only do this once. The file stays on this phone.") => rm(e, t, "Choose file", im);
async function om(e) {
	let t = await lf(e), n = await ep(t);
	if (n.code !== "BPEE") throw Error("That is a different game. This needs the US version of Pokémon Emerald.");
	if (!ee(t)) throw Error("That Emerald file has been changed. The 3D view needs an unchanged US copy.");
	await sm(t, n.code, n.sha1), await np(e).catch(() => em("The phone couldn’t keep the game file, so you’ll choose it again next time.")), await navigator.storage?.persist?.();
}
async function sm(e, t, n) {
	let r = await tm(), i = `${t}-${n.slice(0, 8)}.gba`;
	await new Promise((t) => {
		r.uploadRom(new File([e], i), t);
	});
	let { gamePath: a, autosave: o } = r.filePaths();
	if (r.setCoreSettings({ restoreAutoSaveStateOnLoad: r.FS.analyzePath(`${o}/${i.replace(".gba", "_auto.ss")}`).exists }), !r.loadGame(`${a}/${i}`)) throw Error("The game couldn’t start.");
	cp = !0, lp = performance.now(), sp.reset(), setTimeout(() => sp.reset(), 1500), X("front").hidden = !0, X("play").hidden = !1, em("");
}
var Q = /* @__PURE__ */ new Map(), cm = /* @__PURE__ */ new Set();
function lm() {
	let e = new Set([...Q.values()].flat());
	for (let t of cm) e.has(t) || (cm.delete(t), Z?.buttonUnpress(t));
	for (let t of e) !cm.has(t) && cp && (cm.add(t), Z?.buttonPress(t));
	for (let e of document.querySelectorAll("[data-b]")) e.classList.toggle("on", cm.has(e.dataset.b));
}
function um(e) {
	let t = (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-b]"))?.dataset.b;
	t ? Q.set(e.pointerId, [t]) : e.type !== "pointermove" && Q.delete(e.pointerId), lm();
}
X("pad").addEventListener("pointerdown", (e) => {
	e.preventDefault(), e.target instanceof Element && e.target.hasPointerCapture(e.pointerId) && e.target.releasePointerCapture(e.pointerId), um(e);
}), X("pad").addEventListener("pointermove", (e) => {
	Q.has(e.pointerId) && um(e);
});
for (let e of ["pointerup", "pointercancel"]) addEventListener(e, (e) => {
	Q.delete(e.pointerId), lm();
});
addEventListener("contextmenu", (e) => e.preventDefault());
var dm = {
	ArrowUp: "Up",
	ArrowDown: "Down",
	ArrowLeft: "Left",
	ArrowRight: "Right",
	KeyX: "A",
	KeyZ: "B",
	KeyA: "L",
	KeyS: "R",
	Enter: "Start",
	Backspace: "Select"
};
addEventListener("keydown", (e) => {
	let t = dm[e.code];
	t && cp && !(e.target instanceof HTMLButtonElement) && (e.preventDefault(), Q.set(e.code, [t]), lm());
}), addEventListener("keyup", (e) => {
	Q.delete(e.code) && lm();
}), Object.assign(window, { everplay: { press: (e, t) => {
	t ? Q.set(`v-${e}`, [e]) : Q.delete(`v-${e}`), lm();
} } });
var $ = {
	work: [],
	gaps: [],
	away: 0
}, eh = 250, th = 0, nh = 0, rh = 0;
function ih(e) {
	if (requestAnimationFrame(ih), !cp || document.hidden) {
		th = 0;
		return;
	}
	let t = performance.now(), n = sp.draw(), r = performance.now() - t;
	ap.hidden = !n, op.style.visibility = sp.searching && e - lp < 8e3 ? "hidden" : "", n && th && !X("sheet").open && ($.work.push(r), $.gaps.push(e - th), $.work.length > 7200 && ($.work.shift(), $.gaps.shift())), th = n ? e : 0, nh++, e - rh >= 1e3 && (X("rate").textContent = n ? `3D ${Math.round(nh * 1e3 / (e - rh))}` : "Original", nh = 0, rh = e);
}
requestAnimationFrame(ih);
function ah() {
	let e = $.work.length;
	if (e < 120) return "Walk around in the game for a few seconds first.";
	let t = (e) => [...e].sort((e, t) => e - t), n = t($.work), r = t($.gaps), i = (t, n) => t[Math.min(e - 1, Math.floor(e * n))] ?? 0, a = 1e3 * e / $.gaps.reduce((e, t) => e + t, 0);
	return `Emerald 3D: ${Math.round(a)} frames a second, ${i(n, .5).toFixed(1)} ms to draw one, slowest 1 in 100: ${Math.round(i(n, .99))} ms, longest pause ${Math.round(r[e - 1] ?? 0)} ms, ${r.filter((e) => e > eh).length} freezes, left the app ${$.away} times (${e} frames)
${navigator.hardwareConcurrency} cores, ${screen.width}x${screen.height}, ${navigator.userAgent}`;
}
X("menu").onclick = () => {
	Q.clear(), lm(), Z?.pauseGame(), X("results").textContent = ah().split("\n")[0] ?? "", X("sheet").showModal();
}, X("sheet").addEventListener("close", () => {
	cp && Z?.resumeGame(), th = 0;
}), X("back").onclick = () => X("sheet").close(), X("look").onclick = () => {
	sp.on = !sp.on, X("look").textContent = sp.on ? "Show the original picture" : "Show it in 3D", X("sheet").close();
}, X("share").onclick = async () => {
	try {
		navigator.share ? await navigator.share({ text: ah() }) : (await navigator.clipboard.writeText(ah()), X("share").textContent = "Copied");
	} catch {}
}, X("leave").onclick = X("home").onclick = async () => {
	Z && await dp(Z), location.href = "/";
}, document.addEventListener("visibilitychange", () => {
	th = 0, Z && cp && (document.hidden ? ($.away++, Q.clear(), lm(), Z.pauseGame(), dp(Z)) : X("sheet").open || Z.resumeGame());
});
var oh = (e) => {
	rm("Opening Emerald", "", "Opening…", () => {}), om(e).catch((e) => {
		console.error(e), am("That file didn’t work", e instanceof Error ? e.message : "Try another copy.");
	});
};
X("other").onclick = im, X("file").onchange = (e) => {
	let t = e.target.files?.[0];
	t && oh(t);
}, (async () => {
	if (!await new Promise((e) => {
		navigator.locks.request("rom-lab-playing", { ifAvailable: !0 }, (t) => (e(t !== null), t ? new Promise(() => {}) : void 0));
	})) {
		rm("Emerald is already open", "Close the other one first.", "Try again", () => location.reload());
		return;
	}
	let e = await rp().catch(() => null);
	e ? rm("Pokémon Emerald", "Carry on from where you left off.", "Play", () => oh(e), !0) : am();
})();
