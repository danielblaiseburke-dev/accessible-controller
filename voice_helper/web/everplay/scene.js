// Everplay: the introduction story, and the living background of the All games home page.
// Every picture is a pure function of time, so it can be skipped, stepped or shown as stills.
// skins.js loads this only when it is needed. If it can't run, the home page keeps a plain backdrop.
// The story's words and the rules for its pictures: intro-script.md in the project's lore folder.
import * as THREE from "./three.module.min.js";
import { OUTLINES } from "./pads.js";
import { NAME, MOTTO, CAPTIONS, STILLS, DOOR, door, group, spots as places, eye, lift, picks, PICK_Z, pickSpots } from "./story.js";
export { NAME, MOTTO, door, group };
export const spots = () => places(innerWidth, innerHeight);
import { ROOMS, KIND, peopleSheet, lockSheet } from "./art.js";

// from, to, words, and what the picture shows (for people who listen to the page)
const CUTS = [4.4, 8.4, 12.4], FLY = 27.3, HOME = 28.9;      // seconds: fades between scenes, going through the gate, All games
const PACE = globalThis.EVERPLAY_PHONE ? HOME / 20 : 1;      // the phone app tells the story in 20 seconds
const SHORT = { fly: 3.3, home: 4.9, words: [.9, 3.3, "Welcome back.", "The gate opens."] };
// Story time for the pictures: the plain (from the fourth scene on) is one unbroken shot, so its speed changes smoothly.
const KEYS = [[12.4, 43.2], [16, 48.8], [19.7, 56.4], [23.4, 63.9], [27.3, 70.9], [40, 74]];
const SLOPE = KEYS.map((k, i) => { const d = (a, b) => (KEYS[b][1] - KEYS[a][1]) / (KEYS[b][0] - KEYS[a][0]); if (!i) return d(0, 1); if (i === KEYS.length - 1) return 0; const a = d(i - 1, i), b = d(i, i + 1); return 2 * a * b / (a + b) });
function moment(r) {
  if (r < CUTS[0]) return r < 1 ? .3 + r * 4.5 : 4.8 + (r - 1) * 2.38; if (r < CUTS[1]) return 13.2 + (r - CUTS[0]) * 1.4; if (r < CUTS[2]) return 19.7 + (r - CUTS[1]) * .6;
  const i = Math.max(0, KEYS.findLastIndex((k) => r >= k[0])), a = KEYS[i], b = KEYS[i + 1]; if (!b) return a[1];
  const w = b[0] - a[0], x = (r - a[0]) / w; return (1 + 2 * x) * (1 - x) ** 2 * a[1] + x * (1 - x) ** 2 * w * SLOPE[i] + x * x * (3 - 2 * x) * b[1] + x * x * (x - 1) * w * SLOPE[i + 1];
}
// Each console's shape in the gate, and the colours its own opening starts with: going in ends on exactly those.

const $ = (s) => document.querySelector(s);
const clamp = (x) => Math.min(1, Math.max(0, x)), seg = (t, a, b) => clamp((t - a) / (b - a)), io = (x) => x * x * x * (x * (6 * x - 15) + 10), out = (x) => 1 - (1 - x) ** 3, lerp = (a, b, x) => a + (b - a) * x;
const rnd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }, TAU = Math.PI * 2, R = 2.15, F = -3.3, K = Math.tan(20 * Math.PI / 180);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

THREE.ColorManagement.enabled = false;
const renderer = new THREE.WebGLRenderer({ canvas: $("#everCanvas"), powerPreference: "high-performance" });
if (!renderer.extensions.has("EXT_color_buffer_float") && !renderer.extensions.has("EXT_color_buffer_half_float")) throw new Error("this screen chip can't draw soft light");
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false;
const scene = new THREE.Scene(), world = new THREE.Group(), cam = new THREE.PerspectiveCamera(40, 1, .1, 400); scene.add(world);
const uni = (v) => ({ value: v });
const U = { uT: uni(0), uDay: uni(0), uB: uni(0), uFan: uni(0), uFlip: uni(1), uC: uni(new THREE.Vector2()), uAsp: uni(1), uUnit: uni(1), uCore: uni(0), uRes: uni(new THREE.Vector2()), uPx: uni(1), uHaze: uni(0) };
const HEAD = `uniform float uT,uDay,uB,uFan,uFlip,uAsp,uUnit,uCore,uPx,uHaze;uniform vec2 uC,uRes;
float sst(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}   // works in both directions on every graphics chip
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return ns(p)*.5+ns(p*2.1+3.)*.26+ns(p*4.3+7.)*.14+ns(p*8.7)*.07;}
vec3 spec(float t){return .5+.5*cos(6.28318*(t+vec3(0.,.33,.67)));}
`;
const VUV = `varying vec2 v;varying vec3 w;void main(){v=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const mat = (vs, fs, u = {}, o = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o, uniforms: { ...U, ...u }, vertexShader: HEAD + vs, fragmentShader: HEAD + fs });
const add = (geo, m, order = 0, parent = world) => { const x = new THREE.Mesh(geo, m); x.renderOrder = order; x.frustumCulled = false; parent.add(x); return x };
const ADD = { blending: THREE.AdditiveBlending };

// ---------------------------------------------------------------- sky and ground
const sky = add(new THREE.PlaneGeometry(2, 2), mat(`varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,.9999,1.);}`, `varying vec2 v;
void main(){vec2 p=(v-uC)*vec2(uAsp,1.)/uUnit;p.y*=uFlip;float y=p.y,r=length(p),a=atan(p.y,p.x);
 vec3 n=vec3(.006,.009,.016)+vec3(.045,.065,.095)*uHaze*exp(-abs(y+2.4)*.55)*(.7+.6*fbm(vec2(p.x*.12+uT*.01,y*.3)));
 vec2 sp=(v-uC)*vec2(uAsp,1.);sp.y*=uFlip;for(int i=0;i<2;i++){float k=i==0?13.:27.;vec2 g=sp*k+float(i)*7.3,id=floor(g);float h=h1(id+3.7);vec2 o=fract(g)-.5-(vec2(h1(id+9.),h1(id+21.))-.5)*.7;float pw=step(i==0?.66:.52,h);n+=mix(vec3(.75,.85,1.),vec3(1.,.90,.76),h1(id+5.))*pw*sst(i==0?.12:.13,.0,length(o))*(i==0?1.5:.8)*(.8+.2*sin(uT*.7+h*50.))*uHaze*(1.-uDay)*sst(-.02,.22,sp.y);}
 vec3 d=mix(vec3(1.,.87,.79),vec3(.74,.84,1.),sst(-3.2,1.4,y));d=mix(d,vec3(.26,.47,.90),sst(.6,7.,y));
 float q=fbm(vec2(p.x*.16+fbm(p*.21+uT*.015)*1.8,y*.34-uT*.012));
 d=mix(d,mix(vec3(1.),spec(q*1.3+y*.05+.1),.20),sst(.38,.75,q)*.7);
 float g=exp(-pow((r-4.1)*1.9,2.));d=mix(d,spec((r-3.55)*.85),g*.17);g=exp(-pow((r-6.6)*1.1,2.));d=mix(d,spec(-(r-6.)*.5),g*.08);
 vec3 c=mix(n,d,uDay);
 float ray=ns(vec2(a*6.+uT*.04,2.))*.55+ns(vec2(a*17.-uT*.05,5.))*.45;ray=sst(.28,.85,ray);
 c+=mix(vec3(1.),spec(a*.32+.25),mix(.92,.55,uDay))*ray*exp(-r*mix(.20,.26,uDay))*uFan*mix(.95,.22,uDay);
 c=mix(c,vec3(1.,.995,.985),sst(2.6,.5,r)*uCore);
 gl_FragColor=vec4(c,1.);}`, {}, { transparent: false, depthTest: false }), -20, scene); 
const tR = uni(null), uLines = uni(0), uRip = uni(new THREE.Vector3()), uFloor = uni(0);
const floor = add(new THREE.PlaneGeometry(500, 500), mat(VUV, `varying vec2 v;varying vec3 w;uniform sampler2D tR;uniform vec3 uRip;uniform float uFloor;
void main(){float far=length(w-cameraPosition),r=length(w.xz);vec3 E=normalize(cameraPosition-w);float fr=pow(1.-max(E.y,0.),3.);
 float wob=(ns(w.xz*2.2+uT*.12)-.5)*.010*(1.+uDay);vec2 s=gl_FragCoord.xy/uRes+vec2(wob,wob*1.6);vec3 rf=texture2D(tR,s).rgb*.6+texture2D(tR,s+vec2(0.,.008)).rgb*.25+texture2D(tR,s-vec2(.004,.012)).rgb*.15;
 vec3 n=vec3(.008,.011,.018)+vec3(.012,.016,.022)*fbm(w.xz*.5)+rf*mix(.30,.72,fr);
 float d=length(w.xz-uRip.xy);n+=vec3(.55,.7,.85)*uRip.z*exp(-abs(d-uRip.z*0.-length(vec2(0.))-0.)*1.6)*.35;
 float m=fbm(w.xz*.21+2.),b=ns(w.xz*3.);float mead=sst(.50,.62,m)*sst(3.,7.,r)*.85;
 vec3 glass=mix(vec3(.80,.90,1.),vec3(1.,.93,.95),fbm(w.xz*.13+uT*.01));glass=mix(glass,spec(fbm(w.xz*.18+uT*.02)*1.4),.09);glass=mix(glass*.94,rf,mix(.38,.7,fr));
 vec3 green=mix(vec3(.36,.70,.60),vec3(.74,.90,.74),b*.35+m*.6);vec3 g=mix(glass,mix(green,rf,.14),mead);
 g+=vec3(1.,.98,.9)*exp(-abs(m-.462)*90.)*.35;
 vec2 hx=w.xz*.42;hx.x*=1.1547;hx.y+=mod(floor(hx.x),2.)*.5;vec2 hf=abs(fract(hx)-.5);float he=abs(max(hf.x*1.5+hf.y,hf.y*2.)-1.);g=mix(g,vec3(1.),sst(.05,.0,he)*.5*(1.-mead)*sst(30.,8.,far));
 g=mix(g,mix(vec3(1.,.88,.83),vec3(.9,.9,1.),.35),sst(12.,80.,far)*.9);
 float in1=sst(uB+.2,uB-2.5,r+2.*ns(w.xz*.7));float edge=exp(-abs(r-uB)*.55)*step(.05,uB)*(1.-uDay*uDay);
 vec3 c=mix(n,g,in1)+spec(r*.12-uB*.1)*edge*.9;
 gl_FragColor=vec4(c,uFloor*mix(sst(150.,60.,far),sst(100.,34.,far),uDay));}`, { tR, uRip, uFloor }), -19, scene);
floor.rotation.x = -Math.PI / 2; floor.position.y = F;

// ---------------------------------------------------------------- the one light, and light in general
const flare = (s, hex) => { const m = add(new THREE.PlaneGeometry(s, s), mat(VUV, `varying vec2 v;varying vec3 w;uniform vec3 uCol;uniform float uA;void main(){vec2 p=(v-.5)*2.;float r=length(p);float c=exp(-r*r*90.)*2.4+exp(-r*7.)*.8+exp(-r*2.6)*.16;c+=exp(-abs(p.y)*70.)*exp(-abs(p.x)*4.)*.35;c*=sst(1.,.7,r);gl_FragColor=vec4(uCol*c,uA);}`, { uCol: uni(new THREE.Color(hex)), uA: uni(1) }, ADD), 9); m.a = m.material.uniforms.uA; return m };
const play = flare(6, "#fff6ea"), seeds = Array.from({ length: 6 }, () => flare(2.2, "#fff6ea"));

// ---------------------------------------------------------------- the six worlds, in glass
const glass = (hex, base = .5) => mat(`varying vec3 n,e,o;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=-p.xyz;o=position;gl_Position=projectionMatrix*p;}`,
  `varying vec3 n,e,o;uniform vec3 uCol;uniform float uA,uBase,uSat;void main(){vec3 N=normalize(n),E=normalize(e);if(!gl_FrontFacing)N=-N;float f=pow(1.-max(dot(N,E),0.),2.1);vec3 r=reflect(-E,N);
  vec3 env=mix(vec3(.10,.30,.45),vec3(.95,.98,1.),sst(-.6,.9,r.y));float box=sst(.74,.82,dot(r,normalize(vec3(-.5,.75,.5))))*.4+.35*sst(.9,.94,dot(r,normalize(vec3(.8,.1,.5))));
  vec3 iri=spec(f*1.2+o.y*.5+o.x*.3+uT*.06);vec3 c=uCol*(.6+.55*max(dot(N,normalize(vec3(-.4,.7,.6))),0.));c=mix(vec3(dot(c,vec3(.3,.5,.2)))*.35,c,uSat)+env*f*.7*(.4+.6*uSat)+iri*f*.42*uSat+box*.5;
  c=mix(c,c*c*.35+uCol*.72+iri*f*.3,uDay*.42);gl_FragColor=vec4(c,clamp(uBase+f*.5+box*.4+uDay*.2,0.,1.)*uA);}`, { uCol: uni(new THREE.Color(hex)), uA: uni(1), uBase: uni(base), uSat: uni(1) }, { forceSinglePass: false });      // far side first, then the near side
const lineMat = (hex) => new THREE.LineBasicMaterial({ color: hex, transparent: true, depthWrite: false });
const rbox = (w, h, r) => { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s };
const poly = (pts) => { const s = new THREE.Shape(); pts.forEach((p, i) => s[i ? "lineTo" : "moveTo"](...p)); s.closePath(); return s };
const slab = (shape, d = .16, b = .035) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 12 }); g.translate(0, 0, -d / 2); return g };
const cube = (s, y = s, z = s) => new THREE.BoxGeometry(s, y, z);
function shape(parts) {
  const g = new THREE.Group(); g.mats = []; g.lines = []; world.add(g);
  for (const [geo, hex, at = [0, 0, 0], a] of parts) { const m = add(geo, glass(hex, a), 4, g), l = new THREE.LineSegments(geo.rim || new THREE.EdgesGeometry(geo, 25), lineMat("#fffdf8")); m.position.set(...at); l.position.set(...at); l.renderOrder = 5; g.add(l); g.mats.push(m.material.uniforms); g.lines.push(l.material) }
  return g;
}
const half = (() => { const s = new THREE.Shape(), w = .36, h = 1.02, r = .3; s.moveTo(0, -h / 2); s.lineTo(0, h / 2); s.lineTo(-w + r, h / 2); s.absarc(-w + r, h / 2 - r, r, Math.PI / 2, Math.PI); s.lineTo(-w, -h / 2 + r); s.absarc(-w + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5); return s })();
const plus = (() => { const a = .085, b = .24; return poly([[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) })();
const frame = (() => { const s = rbox(.46, .46, .04); s.holes.push(rbox(.24, .24, .02)); return s })();
const tri = (() => { const s = poly([[-.28, -.2], [.28, -.2], [0, .28]]); s.holes.push(poly([[-.12, -.105], [0, .09], [.12, -.105]])); return s })();
const up = (x, z, c) => [cube(.24, .92, .24), c, [x, 0, z], .72];
const bars = [[.0, .33, .42, .2], [.0, -.33, .42, .2], [.33, 0, .2, .42], [-.33, 0, .2, .42]].flatMap(([x, z, w, d]) => [.37, -.37].map((y) => [cube(w, .18, d), "#fff3d6", [x, y, z], .5]));
const WORLDS = [
  { id: "gamecube", g: shape([[cube(.86), "#6a5cf0", [0, 0, 0], .42], [cube(.4), "#ffcf6b", [0, 0, 0], .5]]) },
  { id: "xbox", g: shape([[new THREE.SphereGeometry(.52, 40, 28), "#35bf62", [0, 0, 0], .42], [new THREE.IcosahedronGeometry(.3, 0), "#eaffd6", [0, 0, 0], .5]]) },
  { id: "playstation", g: shape([[slab(tri, .12), "#2b8fe6", [0, .43, 0], .62], [slab(plus, .12), "#2b8fe6", [0, -.43, 0], .62], [slab(frame, .12), "#2b8fe6", [-.45, 0, 0], .62], [new THREE.TorusGeometry(.19, .07, 12, 36), "#2b8fe6", [.45, 0, 0], .62]]) },
  { id: "switch", g: shape([[slab(half, .16), "#25bfe0", [-.06, 0, 0], .62], [slab(half, .16).rotateZ(Math.PI), "#ff6f5e", [.06, 0, 0], .62]]) },
  { id: "n64", g: shape([up(-.33, .33, "#2fa866"), up(.33, .33, "#2e7de0"), up(.33, -.33, "#ea4b43"), up(-.33, -.33, "#f5bd2e"), ...bars]) },
  { id: "gameboy", g: shape([[slab(rbox(.68, 1.06, .1), .14), "#14a89a", [0, 0, 0], .5], [slab(rbox(.48, .4, .04), .03, .01), "#f4ffd8", [0, .22, .12], .9]]) },
];
// What stands in the middle when a shape is opened, made of the same glass: its consoles, or the controller of its only one
const pads = (g, s = .5) => g.clone().scale(s, s, 1), dot = (r, x, y, hex, z = .1) => [new THREE.SphereGeometry(r, 16, 12), hex, [x, y, z], .85], joy = pads(slab(half, .12), .72), joyR = joy.clone().rotateZ(Math.PI);
// A controller from its drawing: the same outline and places (x and y as in controllers.js), a rounded body, round and flat parts on it.
const S1 = 613, px = (x) => (x - 500) / S1, py = (y) => (370 - y) / S1;
const outline = (k) => poly(Array.from({ length: OUTLINES[k].length / 2 }, (_, i) => [px(OUTLINES[k][i * 2]), py(OUTLINES[k][i * 2 + 1])]));
// Round to the eye: corners that meet at a small angle share one direction. The outline is drawn once along its widest part.
const smooth = (g) => {
  const p = g.attributes.position, n = g.attributes.normal, at = new Map(), key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(), v = new THREE.Vector3(), w = new THREE.Vector3(), sum = new THREE.Vector3(), out = [];
  for (let i = 0; i < p.count; i++) { const k = key(i); at.has(k) ? at.get(k).push(i) : at.set(k, [i]) }
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(n, i); sum.set(0, 0, 0); for (const j of at.get(key(i))) if (w.fromBufferAttribute(n, j).dot(v) > .6) sum.add(w); sum.normalize(); out.push(sum.x, sum.y, sum.z) }
  g.setAttribute("normal", new THREE.Float32BufferAttribute(out, 3)); return g;
};
const body = (k, d, b, grow = 0) => {
  const g = new THREE.ExtrudeGeometry(outline(k), { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b * .8, bevelOffset: grow - b * .8, bevelSegments: 5 }), o = OUTLINES[k], rim = [];
  g.translate(0, 0, -d / 2); for (let i = 0; i < o.length; i += 2) for (const z of [d / 2, -d / 2]) for (const j of [i, (i + 2) % o.length]) rim.push(px(o[j]), py(o[j + 1]), z);
  g.rim = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(rim, 3)); return smooth(g);
};
const disc = (x, y, r, hex, z, h = .04) => [new THREE.CylinderGeometry(r / S1, r / S1 * 1.06, h, 28).rotateX(Math.PI / 2), hex, [px(x), py(y), z], .92];
const stick = (x, y, r, ring, cap, z) => [disc(x, y, r * 1.35, ring, z, .03), disc(x, y, r * .5, ring, z + .05, .08), disc(x, y, r, cap, z + .1, .035)];
const cross = (x, y, r, hex, z) => [pads(slab(plus, .04, .012), r / S1 / .24), hex, [px(x), py(y), z], .92];
const bar = (x, y, w, h, hex, z, d = .04, r = .4, turn = 0) => [slab(rbox(w / S1, h / S1, Math.min(w, h) / S1 * r), d, .01).rotateZ(turn), hex, [px(x), py(y), z], .9];
const lit = "#f4ffd8", OPTS = {
  playstation: shape([[body("ps", .1, .08), "#f3f7ff", [0, 0, 0], .8], [body("psCore", .012, .014, .006), "#27304f", [0, 0, .118], .9], bar(500, 158, 268, 118, "#ffffff", .1, .03, .12), bar(356, 158, 9, 126, "#3f8cff", .105, .03), bar(644, 158, 9, 126, "#3f8cff", .105, .03),
    bar(262, 112, 160, 62, "#27304f", -.04, .1, .45, .2), bar(738, 112, 160, 62, "#27304f", -.04, .1, .45, -.2), cross(256, 200, 58, "#b9c8ee", .11), ...stick(366, 303, 36, "#10152a", "#7b8ab5", .145), ...stick(634, 303, 36, "#10152a", "#7b8ab5", .145),
    disc(746, 145, 24, "#35c79a", .11), disc(692, 200, 24, "#e58ad0", .11), disc(800, 200, 24, "#ff6b6b", .11), disc(746, 255, 24, "#6d9bff", .11)]),
  xbox: shape([[body("xb", .12, .085), "#4a5568", [0, 0, 0], .82], bar(298, 122, 170, 60, "#232a38", -.04, .1, .45, .22), bar(702, 122, 170, 60, "#232a38", -.04, .1, .45, -.22), bar(500, 130, 190, 46, "#1b2130", .1, .02), disc(500, 128, 24, "#7dff9a", .125),
    ...stick(321, 173, 36, "#181d2a", "#7b88a6", .115), ...stick(605, 265, 36, "#181d2a", "#7b88a6", .115), disc(410, 290, 58, "#232a38", .105, .03), cross(410, 290, 46, "#a7b3cc", .125),
    disc(683, 140, 25, "#ffc93d", .115), disc(636, 187, 25, "#3f9bff", .115), disc(730, 187, 25, "#ff5148", .115), disc(683, 234, 25, "#4ade5c", .115)]),
  gamecube: shape([[body("gc", .12, .085), "#6a5cf0", [0, 0, 0], .72], bar(240, 134, 100, 62, "#dfe3f2", -.03, .1, .45, .4), bar(760, 134, 100, 62, "#dfe3f2", -.03, .1, .45, -.4), ...stick(280, 245, 46, "#30277f", "#eef0fa", .115), ...stick(620, 415, 34, "#30277f", "#ffc233", .115), cross(374, 415, 50, "#dfe3f2", .115),
    disc(497, 264, 19, "#eef0fa", .115), disc(724, 256, 45, "#17c9a4", .12), disc(641, 298, 29, "#ff4a5e", .115), bar(702, 189, 100, 36, "#dfe3f2", .115, .04, .45, .2), bar(797, 245, 36, 100, "#dfe3f2", .115, .04, .45, .2)]),
  n64: shape([[body("n64", .12, .085), "#aab4c8", [0, 0, 0], .78], bar(286, 134, 180, 56, "#5d6880", -.03, .1, .45, .2), bar(718, 134, 180, 56, "#5d6880", -.03, .1, .45, -.2), cross(304, 248, 58, "#4a546b", .115), disc(504, 268, 27, "#ea3b3b", .115), ...stick(504, 393, 32, "#4a546b", "#f1f4fb", .115),
    disc(624, 265, 28, "#22a45a", .115), disc(669, 312, 28, "#2563eb", .115), disc(716, 192, 22, "#ffc91f", .115), disc(678, 229, 22, "#ffc91f", .115), disc(754, 229, 22, "#ffc91f", .115), disc(716, 266, 22, "#ffc91f", .115)]),
  gbc: shape([[slab(rbox(.68, 1.06, .1), .14), "#14a89a", [0, 0, 0], .5], [slab(rbox(.48, .4, .04), .03, .01), lit, [0, .22, .12], .9], [pads(slab(plus, .05, .01), .5), "#e9fffb", [-.16, -.26, .1], .85], dot(.06, .1, -.3, "#ff6f9f"), dot(.06, .24, -.22, "#ff6f9f")]),
  gba: shape([[slab(rbox(1.24, .7, .3), .14), "#6757f0", [0, 0, 0], .5], [slab(rbox(.58, .42, .04), .03, .01), lit, [0, .03, .12], .9], [pads(slab(plus, .05, .01), .45), "#efeaff", [-.46, .04, .1], .85], dot(.055, .4, .02, "#ff6f9f"), dot(.055, .52, .1, "#ff6f9f")]),
  gbasp: shape([[slab(rbox(.8, .54, .08), .07).rotateX(-.3), "#2f6bff", [0, .32, -.06], .55], [slab(rbox(.54, .36, .03), .02, .01).rotateX(-.3), lit, [0, .33, .03], .9], [slab(rbox(.8, .54, .08), .1), "#2f6bff", [0, -.3, 0], .55], [pads(slab(plus, .05, .01), .45), "#e4ecff", [-.22, -.27, .08], .85], dot(.055, .16, -.31, "#ff6f9f", .08), dot(.055, .28, -.23, "#ff6f9f", .08)]),
  switch: shape([[slab(rbox(.78, .66, .02), .1), "#41506e", [0, 0, 0], .6], [slab(rbox(.66, .46, .02), .03, .01), "#eaf6ff", [0, 0, .09], .9], [joy, "#25bfe0", [-.42, 0, 0], .62], [joyR, "#ff6f5e", [.42, 0, 0], .62]]),
  switch2: shape([[slab(rbox(.9, .7, .02), .1), "#2c3350", [0, 0, 0], .7], [slab(rbox(.8, .54, .02), .03, .01), "#eaf6ff", [0, 0, .09], .9], [joy, "#3a4262", [-.5, 0, 0], .72], [joyR, "#3a4262", [.5, 0, 0], .72], [cube(.05, .62, .14), "#1fb6ff", [-.485, 0, .03], .9], [cube(.05, .62, .14), "#ff5a45", [.485, 0, .03], .9]]),
};
for (const id in OPTS) { OPTS[id].visible = false; OPTS[id].on = OPTS[id].turn = 0; }
let kept = false;      // the sign-in screen is up (keep, below)
let picking = null, pickK = 0, pointed = null;      // {shape, list}: what is being chosen from; how far it is there; the one pointed at
WORLDS.forEach((s, i) => { s.a = TAU * (i / 6) + Math.PI / 6; s.held = 0; s.turn = 0 });

// ---------------------------------------------------------------- gates with the same two-hand lock
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t };
const tLock = uni(tex(lockSheet()));
const gateGeo = new THREE.PlaneGeometry(2.5, 4).translate(0, 2, 0);
const gate = () => { const m = add(gateGeo, mat(VUV, `varying vec2 v;varying vec3 w;uniform sampler2D tLock;uniform float uA,uOpen,uHands,uMelt;
 float body(vec2 p){vec2 q=abs(p)-vec2(1.12,1.9);float c=max(max(q.x,q.y),(abs(p.x)*.9+p.y-2.45)*.75);return c;}
 void main(){vec2 p=(v-.5)*vec2(2.5,4.);float d=body(p);if(d>.06)discard;float o=uOpen*.62,ax=abs(p.x);vec2 q=vec2(sign(p.x)*(ax-o),p.y);float in0=sst(.02,-.02,d);
 vec3 c=vec3(.030,.040,.058)+vec3(.03,.04,.055)*(p.y*.25+.5)+.02*ns(q*vec2(40.,2.));float rim=sst(.035,.0,abs(d+.02));float inner=sst(.02,.0,abs(d+.17))*.35;
 float seam=sst(.016,.0,abs(ax-o))*.6;vec2 l=vec2(q.x/2.1+.5,(q.y+.15)/2.1+.5);l.y+=uMelt*.35*ns(vec2(q.x*9.,1.));float inl=step(0.,l.x)*step(l.x,1.)*step(0.,l.y)*step(l.y,1.);
 float lock=texture2D(tLock,vec2(l.x*.5,l.y)).r*inl*(1.-uMelt),fill=texture2D(tLock,vec2(l.x*.5+.5,l.y)).r*inl;
 c+=vec3(.62,.72,.84)*(rim*.55+inner+seam*.5+lock*.95)+vec3(1.,.95,.86)*fill*uHands*.30;
 if(ax<o)c=mix(vec3(.75,.88,1.),vec3(1.,.97,.9),p.y*.25+.5)*(1.1-ax*.5);
 float gone=sst(uMelt*1.5-.25,uMelt*1.5,v.y*.7+ns(p*3.)*.5);gl_FragColor=vec4(c,in0*uA*mix(1.,gone,step(.001,uMelt)));}`, { tLock, uA: uni(1), uOpen: uni(0), uHands: uni(0), uMelt: uni(0) }), 1); m.u = m.material.uniforms; return m };
const gates = [gate()]; for (let z = 1; z <= 7; z++) for (const x of z % 2 ? [-1.5, -.5, .5, 1.5] : [-2, -1, 0, 1, 2]) { const m = gate(); m.position.set(x * 3.7, F, -z * 3.4); m.renderOrder = 1 - z * .1; gates.push(m) }
gates[0].position.set(0, F, 0); const far = WORLDS.map(() => { const m = gate(); m.renderOrder = -1; return m });

// ---------------------------------------------------------------- a lit window
const rooms = ROOMS.map((draw, i) => { const m = add(new THREE.PlaneGeometry(3.6, 2.592), mat(VUV, `varying vec2 v;varying vec3 w;uniform sampler2D tM;uniform float uA,uOn,uKind;void main(){vec2 q=abs(v-.5)*vec2(3.6,2.592)-vec2(1.72,1.216);float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.05;
 vec3 c=texture2D(tM,v).rgb;float fl=.86+.2*ns(vec2(uT*1.3,uKind*7.))+(uKind<.5?.16*sin(v.x*7.+uT*1.1)*sst(.2,.9,v.y):0.);c*=mix(.28,1.0*fl,uOn);float in0=sst(.01,-.01,d);c+=vec3(1.,.80,.55)*sst(.02,.0,abs(d+.01))*.55*uOn;gl_FragColor=vec4(c,in0*uA);}`, { tM: uni(null), uA: uni(0), uOn: uni(0), uKind: uni(i) }), 1); m.position.set(i * 4.5, 40, 0); m.u = m.material.uniforms; return m });

// ---------------------------------------------------------------- the people, as figures of soft light
const COL = ["#ff6f9f", "#ffad33", "#35c8f2", "#8f78ff", "#3ecf86", "#ff6b4a", "#4d7dff", "#ff6f9f"], tP = uni(tex(peopleSheet()));
const START = [[-1.9, 13, 1], [3.5, 8.5, -1], [-5, 6.2, 1], [6.8, 3, -1], [-7.6, -.5, 1], [2.3, -4, -1], [-9, 5, 1], [-1.9, 13, 1]], PH = 2.15;
// The last figure is the woman again, turned to wave her brother in
const people = KIND.map((k, i) => { const m = add(new THREE.PlaneGeometry(PH * 256 / 420, PH).translate(0, PH * .5 - PH * 12 / 420, 0), mat(VUV, `varying vec2 v;varying vec3 w;uniform sampler2D tP;uniform float uI,uA,uHue;uniform vec3 uCol;float s(vec2 o){return texture2D(tP,vec2((clamp(v.x+o.x,0.,1.)+uI)/8.,v.y+o.y)).r;}
 void main(){float m=s(vec2(0.)),b=0.;vec2 e=vec2(.028,.017);b=(s(vec2(e.x,0.))+s(vec2(-e.x,0.))+s(vec2(0.,e.y))+s(vec2(0.,-e.y)))*.25;float hal=(s(e*2.4)+s(-e*2.4)+s(vec2(e.x,-e.y)*2.4)+s(vec2(-e.x,e.y)*2.4))*.25;
 float rim=m*(1.-b);vec3 base=mix(vec3(.80,.88,1.),uCol,uHue);vec3 c=base*(.42+.38*v.y)+rim*mix(vec3(1.),base,.25)*1.1;c=mix(c,uCol*(.62+.35*v.y)+rim*.6,uDay);
 float a=m*mix(.86,.97,uDay)+(1.-m)*hal*.22*(1.-uDay);gl_FragColor=vec4(mix(base*.8,c,m),a*uA);}`, { tP, uI: uni(i), uA: uni(0), uHue: uni(0), uCol: uni(new THREE.Color(COL[i])) }), 6); m.u = m.material.uniforms; return m });

// Thousands more, each a small light on the plain
const CN = 3600, cp = new Float32Array(CN * 3), cs = new Float32Array(CN * 3); for (let i = 0; i < CN; i++) { const a = rnd(i) * TAU, r = 9 + 150 * rnd(i + .5) ** .75; cp.set([Math.cos(a) * r, F + .12, Math.sin(a) * r - 12], i * 3); new THREE.Color(COL[i % 6]).toArray(cs, i * 3) }
const pts = (pos, extra, vs, fs, u, order) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); for (const k in extra) g.setAttribute(k, new THREE.BufferAttribute(extra[k], 3)); const m = new THREE.Points(g, mat(vs, fs, u, ADD)); m.frustumCulled = false; m.renderOrder = order; world.add(m); m.u = m.material.uniforms; return m };
const crowd = pts(cp, { tint: cs }, `attribute vec3 tint;varying vec3 c;varying float a;uniform float uA,uHue;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;float h=h1(position.xz);gl_PointSize=clamp(uPx*.34/-p.z,2.2*uPx/900.+1.,46.);c=mix(vec3(.86,.92,1.),tint*1.3,uHue);a=sst(h*.7,h*.7+.3,uA)*(.7+.3*sin(uT*.8+h*40.));}`,
  `varying vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*(exp(-d*d*9.)+.5*exp(-d*d*50.)),a*sst(1.,.7,d)*(1.-uDay));}`, { uA: uni(0), uHue: uni(0) }, 3);

// ---------------------------------------------------------------- paths of light, drawn by people
const seg4 = [], CROSS = [[.5, 7], [-3, 2.8], [3.4, 1.6]];
function trail(pts, t0, speed, hex, wide = 1, life = 0) { let l = 0; const c = new THREE.Color(hex); for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], n = Math.hypot(b[0] - a[0], b[1] - a[1]); if (n < .01) continue; seg4.push({ a, b, l, n, t0, speed, c, wide, life }); l += n } return l }
const jog = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], k = Math.min(Math.abs(dx), Math.abs(dz)), s = Math.abs(dz) > Math.abs(dx); const m = s ? [a[0], a[1] + (dz - Math.sign(dz) * k) * .45] : [a[0] + (dx - Math.sign(dx) * k) * .45, a[1]]; return [a, m, [m[0] + Math.sign(dx) * k, m[1] + Math.sign(dz) * k], b] };
let linesMesh, xs = 1;
const lineU = { uL: uni(0), uA: uni(0), uE: uni(0) };
const lineMatl = mat(`attribute vec4 info;attribute vec3 tint;varying vec4 k;varying vec3 c;varying float x;void main(){k=info;c=tint;x=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `varying vec4 k;varying vec3 c;varying float x;uniform float uL,uA,uE;void main(){float tt=k.w>0.?uE:uL,age=tt-k.y;float head=age*k.z,l=k.x;if(l>head)discard;float ax=abs(x-.5)*2.;float core=sst(.16,.05,ax),gl=exp(-ax*ax*7.)*.34;float h=exp(-(head-l)*.7);float run=pow(.5+.5*sin(l*.55-uT*1.5),14.)*.6;
  vec3 q=mix(c,vec3(1.),core*(.35+.5*h));gl_FragColor=vec4(q*(core*(1.1+h*1.6+run)+gl*(1.+h*2.))*mix(1.,.8,uDay),uA*mix(1.,core+gl*.6,uDay)*sst(1.,.8,ax)*(k.w>0.?sst(k.w,k.w*.45,age):1.));}`, lineU, ADD);
function buildLines() {
  seg4.length = 0; xs = clamp(Math.max(.47, Math.min(1, cam.aspect * .95)));
  const P = START.map(([x, z]) => [x * xs, z]), X = CROSS.map(([x, z]) => [x * xs, z]), sp = Math.min(5.2, 5.4 * cam.aspect);
  WORLDS.forEach((s, i) => { s.far = V((i - 2.5) * sp, F + 2.6 + (i % 2) * 1.1, -27 - (i % 2) * 2.5) });
  trail([...jog(P[0], X[0]), ...jog(X[0], [0, 1.6]).slice(1), [0, 0], ...jog([0, 0], [WORLDS[2].far.x, -26]).slice(1)], 44.6, 3.5, COL[0], 1.35);
  trail([...jog(P[1], X[0]), [X[0][0] - 2.2 * xs, X[0][1] - 2.2], [X[0][0] - 2.2 * xs, 0], [0, 0]], 49.4, 3, COL[1]); trail([...jog(P[2], X[1]), ...jog(X[1], [0, .6]).slice(1)], 50.2, 3, COL[2]);
  trail([...jog(P[3], X[2]), ...jog(X[2], [0, .2]).slice(1)], 50.9, 3, COL[3]); trail([...jog(P[4], X[1]), [X[1][0] + 1.6 * xs, X[1][1] + 1.6], X[0]], 51.4, 3, COL[4]); trail([...jog(P[5], X[2]), ...jog(X[2], X[0]).slice(1)], 51.9, 3.4, COL[5]);
  WORLDS.forEach((s, i) => i !== 2 && trail(jog([0, 0], [s.far.x, s.far.z]), 54.6 + i * .25, 9, COL[i]));
  for (let i = 0; i < 74; i++) { const a = rnd(i + 7) * TAU, r = 11 + rnd(i + 70) * 48; trail(jog([Math.cos(a) * r, Math.sin(a) * r], [0, 0]), 52.4 + rnd(i + 200) * 5, 6 + r * .12, COL[i % 6], .8) }
  const n = seg4.length, pos = new Float32Array(n * 18), info = new Float32Array(n * 24), tint = new Float32Array(n * 18), uv = new Float32Array(n * 12);
  seg4.forEach((s, i) => { const w = .26 * s.wide, ux = (s.b[0] - s.a[0]) / s.n, uz = (s.b[1] - s.a[1]) / s.n, nx = -uz * w, nz = ux * w; [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]].forEach(([e, d], j) => { const p = e ? s.b : s.a, k = i * 6 + j; pos.set([p[0] + nx * d, F + .02, p[1] + nz * d], k * 3); info.set([s.l + e * s.n, s.t0, s.speed, s.life], k * 4); s.c.toArray(tint, k * 3); uv.set([(d + 1) / 2, e], k * 2) }) });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("info", new THREE.BufferAttribute(info, 4)); g.setAttribute("tint", new THREE.BufferAttribute(tint, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  if (linesMesh) { linesMesh.geometry.dispose(); linesMesh.geometry = g } else linesMesh = add(g, lineMatl, 2);
}
// Your own path: dark until you give a sign
const mine = add(new THREE.PlaneGeometry(.6, 34).rotateX(-Math.PI / 2).translate(0, F + .03, 18), mat(VUV, `varying vec2 v;varying vec3 w;uniform float uA,uGo;void main(){float ax=abs(v.x-.5)*2.,l=v.y;float core=sst(.2,.08,ax);float lit=sst(0.,.03,uGo*1.1-(1.-w.z/34.)*0.-(1.-clamp(w.z/22.,0.,1.)));
 vec3 dark=vec3(.12,.20,.34);float dash=step(.42,fract(w.z*1.1));vec3 on=mix(spec(w.z*.09-uT*.4),vec3(1.),core*.55);gl_FragColor=vec4(mix(dark,on*1.25,lit),uA*clamp(mix(core*dash*.72,core+exp(-ax*ax*6.)*.55,lit),0.,1.)*sst(1.,.8,ax));}`, { uA: uni(0), uGo: uni(0) }), 3); mine.u = mine.material.uniforms;

// ---------------------------------------------------------------- the Evers: threads of light, slow motes, a geometric heart
const evers = Array.from({ length: 6 }, (_, i) => { const m = add(new THREE.PlaneGeometry(2.4, 3.6).translate(0, 1.72, 0), mat(VUV, `varying vec2 v;varying vec3 w;uniform float uA,uRise,uS;uniform vec3 uCol;
 void main(){float y=v.y,x=(v.x-.5)*2.4;float t=uT*.5+uS*9.;x+=sin(y*4.+t)*.035*(1.2-y);
 float robe=.10+.42*pow(1.-clamp(y/.80,0.,1.),1.25)+.055*sst(.60,.72,y)*sst(.82,.74,y);float neck=sst(.80,.765,y);float s=x/robe;
 float th=0.;for(int i=0;i<4;i++){float f=float(i);float g=sin(s*(4.+f*2.3)+sin(y*(5.+f*1.7)-t*(1.+f*.3)+f*2.)*1.5+f*1.3);th+=sst(.17,.0,abs(g)*(.16+.05*f)*robe*4.)*(.5-.07*f);}
 float in0=sst(1.,.86,abs(s))*neck;float edge=sst(.72,1.,abs(s))*in0;
 vec2 hp=vec2(x,(y-.862)*3.6);float hd=length(hp*vec2(1.2,.92));float head=sst(.17,.14,hd)*(.85+.35*sst(.05,.16,hd));float crown=sst(.018,.0,abs(length((hp-vec2(0.,.02))*vec2(1.,1.))-.30))*(.45+.4*sin(atan(hp.y,hp.x)*3.+t));
 vec2 q=vec2(x,(y-.64)*3.6);float dia=abs(q.x)*1.5+abs(q.y);float heart=sst(.17,.15,dia)*(.75+.5*step(0.,q.x*q.y))+exp(-dia*7.)*.7;
 vec2 cell=floor(vec2(x*16.,y*3.6*16.-uT*1.2));float mote=step(.90,h1(cell+uS))*sst(.42,.0,y)*sst(.65,.2,abs(x))*step(max(abs(fract(x*16.)-.5),abs(fract(y*57.6-uT*1.2)-.5)),.22);
 float low=sst(.02,.34,y);vec3 pr=spec(y*.9+s*.18+uS*.17+uT*.03);vec3 base=mix(uCol,pr,.35);
 vec3 c=base*(th*1.05+edge*.75+.26)*in0*low+mix(base,vec3(1.),.6)*(head+crown*.55)+mix(vec3(1.),uCol,.25)*heart*1.25+base*mote*1.1;c*=1.25;float a=clamp((th*.9+edge*.7+.25)*in0*low+head*.9+crown*.45+heart+mote,0.,1.);
 float show=sst(uRise*1.25-.25,uRise*1.25,y);show=1.-show;vec3 dayc=mix(vec3(1.),mix(pr,uCol,.6),.16+.42*clamp(th+edge,0.,1.)*in0)+heart*.4;a=mix(a,max(a,in0*low*.72),uDay);a*=uA*show;gl_FragColor=vec4(mix(c*uA*show,dayc*a*.92,uDay),mix(a*.55,a*.92,uDay));}`, { uA: uni(1), uRise: uni(0), uS: uni(i * .37), uCol: uni(new THREE.Color(COL[i])) }, { premultipliedAlpha: true }), 5); m.u = m.material.uniforms; return m });

// ---------------------------------------------------------------- the Prism
const prism = new THREE.Group(); world.add(prism);
const hexG = new THREE.TorusGeometry(R, .13, 6, 6).rotateZ(Math.PI / 6), hex = add(hexG, glass("#9fd6ff", .5), 2, prism), hexL = new THREE.LineSegments(new THREE.EdgesGeometry(hexG, 20), lineMat("#ffffff")); hexL.renderOrder = 3; prism.add(hexL);
const arcs = add(new THREE.RingGeometry(R * .78, R * 1.28, 160, 1), mat(`varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, `varying vec2 q;uniform float uP,uA;void main(){float r=length(q)/${R.toFixed(2)},a=fract(atan(q.x,q.y)/6.28318+1.);float on=step(a,uP);float l=sst(.009,.003,abs(r-.82))+sst(.006,.002,abs(r-1.16))*.8;float k=fract(a*90.);l+=sst(.2,.1,abs(k-.5))*step(1.17,r)*step(r,1.19+.05*step(.6,h1(vec2(floor(a*90.),3.))))*.8;
 vec3 c=mix(spec(a*2.+uT*.03),vec3(1.),mix(.35,.05,uDay));gl_FragColor=vec4(mix(c,c*.86,uDay),l*on*uA);}`, { uP: uni(0), uA: uni(1) }), 1, prism); arcs.u = arcs.material.uniforms;
const beam = add(new THREE.PlaneGeometry(1.6, 3.3).translate(0, -1.65, .02), mat(VUV, `varying vec2 v;varying vec3 w;uniform float uA;void main(){float x=abs(v.x-.5)*2.;float f=exp(-x*x*120.)*1.5+exp(-x*x*8.)*.35;gl_FragColor=vec4(vec3(1.,.98,.94)*f,uA*sst(1.,.75,x));}`, { uA: uni(0) }, ADD), 6); beam.u = beam.material.uniforms;

// ---------------------------------------------------------------- silk and fine dust, the ethereal air of the utopia
const silkU = { uA: uni(0) };
for (let i = 0; i < 3; i++) { const m = add(new THREE.PlaneGeometry(46, 2.6, 110, 5), mat(`uniform float uS;varying vec2 v;varying float f;void main(){v=uv;vec3 p=position;float x=p.x*.16+uS*2.1;float tw=sin(x*1.1+uT*.13+uS)*1.3;p.y=position.y*cos(tw)+sin(x+uT*.16)*1.7+uS*1.5;p.z=position.y*sin(tw)+cos(x*.8+uT*.1)*1.6;f=cos(tw);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  `uniform float uS,uA;varying vec2 v;varying float f;void main(){float e=sst(0.,.35,v.y)*sst(1.,.65,v.y);float ln=.6+.4*sin(v.y*46.+sin(v.x*20.)*2.);vec3 c=mix(vec3(1.),spec(v.x*1.6+v.y*.5+uS*.3+uT*.02),.5);gl_FragColor=vec4(c,e*uA*(.16+.34*pow(1.-abs(f),2.))*ln*sst(0.,.2,v.x)*sst(1.,.8,v.x));}`, { uS: uni(i - .6), ...silkU }), -6); m.position.set(0, 1, -7 - i * 2.4) }
const DN = 2400, dp = new Float32Array(DN * 3); for (let i = 0; i < DN * 3; i++) dp[i] = rnd(i * 1.37 + 3);
const stream = pts(dp, {}, `uniform float uA;varying float a;varying vec3 c;void main(){vec3 r=position;float s=step(.5,r.y)*2.-1.;float t=fract(r.x+uT*.012*(.6+r.z));float x=(t-.5)*30.;float sp=(r.z-.5);vec3 p=vec3(x,sin(x*.28+uT*.12+s*1.4)*1.7+s*.9+sp*abs(sp)*7.,-2.5+cos(x*.3+s)*3.+fract(r.y*7.)*2.);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float h=fract(r.y*91.7);gl_PointSize=uPx*(.018+.05*h*h)/-m.z+1.;a=uA*(.35+.65*pow(.5+.5*sin(uT*(1.+h*2.)+h*60.),3.))*sst(0.,.1,t)*sst(1.,.9,t);c=mix(vec3(1.),spec(h+x*.04),mix(.55,.3,uDay));}`,
  `varying float a;varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c,a*sst(1.,.2,d)*mix(1.,.28,uDay));}`, { uA: uni(0) }, 7);

// ---------------------------------------------------------------- Everplay: terraces, crystal and gardens growing on the same plain
const D = new THREE.Object3D(), INST = `varying vec3 n,l;varying float z,s;void main(){vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);l=position;s=instanceMatrix[1][1];n=normalize(normal/vec3(instanceMatrix[0][0]*instanceMatrix[0][0],1.,1.));n=normalize(normal);z=length(p.xyz-cameraPosition);gl_Position=projectionMatrix*viewMatrix*p;}`;
const inst = (geo, fs, list, order) => { const m = new THREE.InstancedMesh(geo.toNonIndexed(), mat(INST, `varying vec3 n,l;varying float z,s;` + fs, {}, { transparent: false, depthWrite: true }), list.length); m.geometry.computeVertexNormals(); m.frustumCulled = false; m.renderOrder = order; m.list = list; world.add(m); return m };
const HAZE = `c=mix(c,mix(vec3(1.,.90,.86),vec3(.88,.90,1.),clamp(l.y*s*.12,0.,1.)),sst(8.,52.,z)*.88);gl_FragColor=vec4(c,1.);`;
const side = (i) => (i % 2 ? 1 : -1);
const terr = inst(new THREE.CylinderGeometry(1, 1.06, 1, 6).translate(0, .5, 0), `void main(){float t=sst(.6,.9,n.y),lit=.5+.5*dot(n,normalize(vec3(-.5,.4,.7)));vec3 c=mix(vec3(.55,.74,.95),vec3(1.,.97,.98),lit);c=mix(c,spec(l.y*.8+n.x*.3+.1),.10);c=mix(c,vec3(1.),sst(.06,.0,abs(fract(l.y*s*2.)-.5))*.5);float b=ns(l.xz*9.);vec3 g=mix(vec3(.34,.68,.57),vec3(.72,.89,.70),b);g=mix(g,mix(vec3(1.),spec(b*3.),.5),step(.86,ns(l.xz*23.)));c=mix(c,g,max(t*step(length(l.xz),.9),sst(.12,.0,1.-l.y)*.8*step(.3,ns(vec2(atan(l.x,l.z)*7.,1.)))));${HAZE}}`,
  Array.from({ length: 54 }, (_, i) => { const z = -5 - rnd(i) * 34; return { x: side(i) * (3.4 + rnd(i + 60) * (7 - z * .55)), z, w: 1 + rnd(i + 99) * 1.9, h: .25 + rnd(i + 140) ** 2 * 2.1 + -z * .02, r: rnd(i + 5) } }), -10);
const spire = inst(new THREE.CylinderGeometry(.36, .7, 1, 6, 1).translate(0, .5, 0), `void main(){float lit=.5+.5*dot(n,normalize(vec3(-.5,.35,.7)));vec3 c=mix(vec3(.58,.72,.97),vec3(1.,.98,1.),lit);c=mix(c,spec(l.y*.9+n.x*.35+n.z*.2),.13);c+=sst(.03,.0,abs(fract(l.y*5.+n.x*.7)-.5))*.18;c=mix(c,vec3(.36,.70,.52),sst(.2,.0,l.y)*.7);${HAZE}}`,
  Array.from({ length: 20 }, (_, i) => { const z = -9 - rnd(i + 300) * 44; return { x: side(i) * (4.6 + rnd(i + 360) * (6 - z * .5)), z, w: .5 + rnd(i + 420) * .8, h: 3 + rnd(i + 480) * 6.5 + -z * .06, r: rnd(i + 15) } }), -10);
const tip = inst(new THREE.ConeGeometry(.36, 1, 6).translate(0, .5, 0), `void main(){float lit=.5+.5*dot(n,normalize(vec3(-.5,.35,.7)));vec3 c=mix(vec3(.55,.7,1.),vec3(1.),lit);c=mix(c,spec(.4+n.x*.4+l.y),.4);${HAZE}}`, spire.list.map((s) => ({ ...s, tip: 1 })), -10);
const FN = 210, flow = new THREE.InstancedMesh(new THREE.PlaneGeometry(.5, 1).translate(0, .5, 0), mat(`varying vec2 v;varying float h;void main(){v=uv;h=h1(vec2(instanceMatrix[3][0],instanceMatrix[3][2]));vec3 p=position;p.x+=sin(uT*.8+h*30.)*.05*p.y*p.y;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}`,
  `varying vec2 v;varying float h;void main(){vec2 p=vec2((v.x-.5)*.5,v.y);float stem=sst(.014,.006,abs(p.x-.02*sin(p.y*5.)))*step(p.y,.78);float lf=sst(.0,-.012,abs(abs(p.x)-.05-.0)-.045*sin(clamp((p.y-.18)/.3,0.,1.)*3.14));vec2 q=(p-vec2(.0,.80));float a=atan(q.y,q.x),r=length(q*vec2(1.,1.15));float pet=sst(.0,-.02,r-(.11+.055*cos(a*(h>.5?6.:5.)+h*6.)));vec3 pc=mix(spec(h*3.+r*1.2),vec3(1.),.62);vec3 c=mix(vec3(.30,.62,.50),vec3(.52,.80,.62),v.y);c=mix(c,pc,pet);c=mix(c,vec3(1.,.93,.7),sst(.04,.03,r));float al=max(max(stem,lf*.9),pet);if(al<.3)discard;gl_FragColor=vec4(c,1.);}`, {}, { transparent: false, depthWrite: true }), FN);
flow.frustumCulled = false; flow.renderOrder = -5; world.add(flow); const FL = Array.from({ length: FN }, (_, i) => { const a = rnd(i + 31) * TAU, r = 5 + rnd(i + 77) * 13; return { x: Math.cos(a) * r * (Math.abs(Math.cos(a)) < .3 ? 2 : 1) + side(i) * .8, z: Math.sin(a) * r, r, h: .3 + rnd(i + 900) * .5 } });

// ---------------------------------------------------------------- drawing: a mirror for the glass ground, then soft light over the whole picture
const rt = (o) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), small = Math.min(screen.width, screen.height) < 600, full = rt({ depthBuffer: true, samples: small ? 2 : 4 }), mirror = rt({ depthBuffer: true }), b1 = rt(), b2 = rt(), b3 = rt(), b4 = rt();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
const qm = (fs, u) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: `varying vec2 v;uniform sampler2D a,b,c;uniform vec2 d;uniform float k,uDim,uDay,uWhite,t,uIn,uAsp;uniform vec3 uIn1,uIn2;float sst(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}\n` + fs });
const bright = qm(`void main(){vec3 x=texture2D(a,v).rgb;float l=max(x.r,max(x.g,x.b));gl_FragColor=vec4(min(x,vec3(3.))*sst(k,k+.55,l),1.);}`, { a: uni(null), k: uni(.3) });
const blur = qm(`void main(){vec3 x=texture2D(a,v).rgb*.227;x+=(texture2D(a,v+d*1.385).rgb+texture2D(a,v-d*1.385).rgb)*.316;x+=(texture2D(a,v+d*3.231).rgb+texture2D(a,v-d*3.231).rgb)*.0703;gl_FragColor=vec4(x,1.);}`, { a: uni(null), d: uni(new THREE.Vector2()) });
const final = qm(`void main(){vec2 q=v-.5;float r2=dot(q,q);vec2 s=q*r2*mix(.012,.008,uDay);vec3 x=vec3(texture2D(a,v+s).r,texture2D(a,v).g,texture2D(a,v-s).b);x+=texture2D(b,v).rgb*k+texture2D(c,v).rgb*k*1.1;x*=1.-r2*mix(.9,.12,uDay);x=mix(x*uDim,vec3(1.,.985,.97),uWhite);if(uIn>0.){vec2 e=q*vec2(uAsp,1.);float l=length(e),R=.5*length(vec2(uAsp,1.)),r=uIn*(R+.3);x+=vec3(1.)*exp(-abs(l-r)*14.)*.3*(1.-uIn)*step(uDay,2.);x=mix(x,mix(uIn1,uIn2,clamp(l/R,0.,1.)),sst(r,r-.28*min(1.,r*4.),l));}float g=fract(sin(dot(gl_FragCoord.xy+t,vec2(12.9898,78.233)))*43758.5453);gl_FragColor=vec4(x+(g-.5)*.014,1.);}`, { a: uni(null), b: uni(null), c: uni(null), k: uni(1), uDim: uni(1), uDay: U.uDay, uWhite: uni(0), uIn: uni(0), uAsp: U.uAsp, uIn1: uni(new THREE.Color()), uIn2: uni(new THREE.Color()), t: uni(0) });
const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(qs, qc) };

let quality = 1, slow = 0; let W = 1, H = 1, asp = 1, tall = false, nameW = 1; const nameEl = $("#everName"), capEl = $("#everCap");
function resize() {
  W = innerWidth; H = innerHeight; asp = W / H; tall = asp < 1; const pr = Math.min(small ? 1.5 : tall ? 1.75 : 1.25, devicePixelRatio || 1) * quality; renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
  const w = Math.round(W * pr), h = Math.round(H * pr); full.setSize(w, h); mirror.setSize(w >> 1, h >> 1); for (const [t, k] of [[b1, 4], [b2, 4], [b3, 12], [b4, 12]]) t.setSize(Math.ceil(w / k), Math.ceil(h / k));
  U.uRes.value.set(w, h); U.uPx.value = h; U.uAsp.value = cam.aspect = asp; buildLines();
  nameEl.textContent = NAME; nameEl.style.cssText = "font-size:100px;transform:none"; nameW = nameEl.offsetWidth;
}
const fit = (hw, hh) => Math.max(hh / K, hw / (K * asp)), P = V(0, 0, 0), L = V(0, 0, 0), a3 = V(0, 0, 0), b3v = V(0, 0, 0);

let said = "";
// how: "story", "short" or "home". r: seconds since it began (for home: since arriving). trip: { id, k }, k from 0 (home) to 1 (inside that console's world).
function draw(how, r, clock, trip) {
  const s = how === "short", home = how === "home", T = how === "story" ? moment(r) : 74, flyAt = s ? SHORT.fly : FLY, homeAt = s ? SHORT.home : HOME;
  const q = (a, b) => io(seg(T, a, b)), plain = T >= 31, go = home ? 1 : s ? io(seg(r, .4, 1.9)) : io(seg(r, 25.4, 27)), fly = home ? 1 : seg(r, flyAt, homeAt);
  const day = s ? io(seg(r, 1.4, 3)) : q(64.2, 68.4), B = (s ? io(seg(r, 1.3, 3.6)) : q(63.7, 70.9)) * 110, locked = (i) => (s ? 1 : q(58 + i * .22, 61 + i * .22));
  const k = trip ? trip.k : 0, into = trip ? DOOR[trip.id] : null, pull = io(seg(k, 0, .45)), others = 1 - io(seg(k, .02, .34));
  U.uT.value = clock; U.uDay.value = day; U.uB.value = B; U.uHaze.value = plain ? 1 : 0; U.uFan.value = (s ? go : q(61.6, 64.4)) * (home ? .8 : 1); U.uCore.value = (s ? 0 : q(65.6, 67.4)) * (home ? .75 : .95) * others;
  // --- camera
  const near = fit(3.05, 4.7), row = xs;
  if (T < 13) { P.set(Math.sin(T * .2) * .3, 0, fit(3.5, 3.8) * lerp(1.05, .96, T / 13)); L.set(0, -.2, 0) }
  else if (T < 19.5) { const k = q(15.2, 18.6); P.set(0, F + lerp(2.1, 3, k), lerp(fit(1.35, 1.5), fit(5.4, 3.6), k)); L.set(0, F + lerp(1.95, 1.7, k), 0) }
  else if (T < 31) { P.set(0, 40 - .18, fit(1.95, 1.95) * lerp(1.06, .94, seg(T, 19.7, 22.2))); L.set(0, 40 - .25, 0) }
  else {
    const w = V(START[0][0] * row, F + 1.05, START[0][1]), k = q(45, 50), m = q(55.6, 60.5), n = s || home ? 1 : q(63.5, 69), c = s || home ? 1 : q(51.4, 55);
    P.set(w.x + .5, F + 1.15, w.z + fit(1.45, 1.55)).lerp(a3.set(0, F + 2.5, 19.5), k).lerp(a3.set(.4 * row, F + 2.4, 7 + fit(2.3, 3.4)), c).lerp(b3v.set(0, -.6, fit(3.6, 5.6)), m).lerp(a3.set(0, -.75, near), n);
    L.copy(w).lerp(a3.set(0, F + 1.5, 4), k).lerp(a3.set(.3 * row, F + 2.2, 4), c).lerp(b3v.set(0, -.3, 0), m).lerp(a3.set(0, -.75, 0), n);
  }
  let off = H * lerp(tall ? .10 : .085, .095, day);
  if (home) {
    P.set(0, 0, eye(W, H) * (1 + .1 * (1 - out(seg(r, 0, 2))))); L.set(0, 0, 0); off = lift(W, H) * (1 - io(seg(k, 0, .5)));
    if (k) { const z = seg(k, .1, .86); P.z = lerp(P.z, 2.75, z * z * (3 - 2 * z)); P.y = 0 }
  } else if (fly) { const e = io(clamp(fly * 1.25)); off *= 1 - e; P.z = lerp(P.z, -.6, fly ** 2.6); P.y = lerp(P.y, 0, e); L.set(0, lerp(-.75, 0, e), P.z < 1 ? -10 : 0) }
  cam.position.copy(P); cam.lookAt(L); off ? cam.setViewOffset(W, H, 0, off, W, H) : cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const dist = Math.max(.5, P.z), behind = P.z < .5; U.uUnit.value = Math.min(6, 1 / (K * dist));
  // --- the one light and its seeds
  const br = .5 + .5 * Math.sin(clock * 1.5); play.visible = T < 9.5; play.a.value = io(seg(r, .05, 1)) * (1 - q(6.6, 8.6)); play.scale.setScalar((1 + br * .16) * lerp(1, 1.7, q(5.2, 7)));
  uFloor.value = plain ? 1 : T < 13 ? q(8, 11) : T < 19.5 ? 1 : 0; floor.visible = uFloor.value > 0;
  // --- worlds
  const pk = home ? io(pickK) : 0, via = pk && into && picking?.list.includes(trip.id);      // opened from the consoles in the middle
  WORLDS.forEach((o, i) => {
    const g = o.g, k1 = locked(i), born = q(7.6 + i * .22, 9.4 + i * .22), an = o.a + (1 - k1) * 1.7 * q(56.5, 58), rx = Math.cos(o.a), ry = Math.sin(o.a); let a = 1, sat = s || home || T < 13 ? 1 : lerp(.22, 1, q(56.5, 60)), sc = .84;
    if (T < 13) { const e = q(6 + i * .1, 8.4 + i * .22); a3.set(rx * R * 1.12 * e, ry * R * 1.12 * e + Math.sin(clock + i * 2) * .05, 0); g.position.copy(a3); seeds[i].position.copy(a3); seeds[i].a.value = q(6 + i * .1, 6.8 + i * .1) * (1 - q(9 + i * .2, 11)) * .9; a = born; sc = .78 * lerp(.3, 1, born) }
    else { a3.set(Math.cos(an) * R, Math.sin(an) * R + (1 - fly) * Math.sin(clock * 1.2 + i * 2) * .05, 0); g.position.copy(o.far); g.position.y += Math.sin(clock * .5 + i) * .15; b3v.copy(o.far).lerp(a3, .5).add(b3v.clone().set(0, 3.2, 0).multiplyScalar(2 * k1 * (1 - k1))); g.position.lerp(b3v, 2 * k1 * (1 - k1)).lerp(a3, k1 * k1); sc = lerp(2.1, .84, k1); seeds[i].a.value = 0 }
    seeds[i].visible = T < 13; g.visible = (T < 13 && a > .01) || plain; let mine = 0;
    if (into) { if (into[0] === o.id && !via) { mine = pull; g.position.lerp(b3v.set(0, 0, 1.1), pull); sc *= 1 + pull * 1.4 } else a = others; g.visible = a > .01 }
    if (home && o.held) { const e = io(o.held); g.position.lerp(b3v.set(0, 0, 1.1), e * (1 - pull)); sc = Math.max(sc, .84 * (1 + .95 * e)) }      // pointed at: to the middle, larger
    g.scale.setScalar(sc); const flat = i === 2 || i === 3 || i === 5, tn = clock * .5 + i + (1 - k1) * 2, calm = 1 - .8 * mine; g.rotation.set((flat ? Math.sin(clock * .7 + i) * .2 : .5) * calm, flat ? Math.sin(tn) * .6 * calm : tn + mine * 1.6, 0); if (home) g.rotation.y += o.turn; if (kept && home && !o.held) g.rotation.set(.35 * !flat + Math.sin(clock * 1.1 + i * 1.7) * .3, Math.sin(clock * 1.3 + i) * .9, Math.sin(clock * .9 + i * 2.3) * .18);      // signing in: every shape tilts back and forth
    if (pk) { a *= o.id === picking.shape ? 1 - pk : 1 - .55 * pk; g.visible = a > .01 }
    if (plain && !home) a = lerp(s ? 1 : .85, 1, k1);
    g.mats.forEach((u) => { u.uA.value = a; u.uSat.value = sat }); g.lines.forEach((m) => m.opacity = a * lerp(.8, .5, day));
  });
  for (const id in OPTS) {
    const g = OPTS[id], n = pk ? picking.list.indexOf(id) : -1; g.visible = n >= 0; if (n < 0) continue;
    const [x, y] = picks(picking.list.length)[n], e = io(clamp(pickK * 1.5 - n * .2)), mine = via && trip.id === id ? pull : 0; let a = e * (into && !mine ? others : 1);
    g.position.set(x * e, y * e + Math.sin(clock * 1.2 + n * 2) * .02, PICK_Z).lerp(b3v.set(0, 0, 1.1), mine); g.scale.setScalar(lerp(.3, picking.list.length < 2 ? 1.35 : .92, e) * (1 + .16 * io(g.on)) * (1 + mine * 1.4)); g.rotation.set(.12 * (1 - mine), ((g.turn + n * .45 + Math.PI) % TAU - Math.PI) * (1 - mine), 0);
    g.visible = a > .01; g.mats.forEach((u) => { u.uA.value = a; u.uSat.value = 1 }); g.lines.forEach((m) => m.opacity = a * .55);
  }
  // --- gates
  const g3 = T >= 13 && T < 19.5; gates.forEach((m, i) => { m.visible = g3; m.u.uA.value = i ? q(14.8, 16.8) : 1 }); gates[0].u.uHands.value = q(13.9, 15) * (1 - q(16.6, 17.6)); gates[0].u.uOpen.value = q(14.8, 16.6);
  far.forEach((m, i) => { m.visible = plain && T < 61 && !s; m.position.set(WORLDS[i].far.x, F, WORLDS[i].far.z + 1.5); m.u.uA.value = 1; m.u.uMelt.value = q(56.8 + i * .15, 59.4 + i * .15) });
  // --- her room
  rooms.forEach((m) => { m.visible = T >= 19.5 && T < 31; m.u.uA.value = 1; m.u.uOn.value = .55 + .45 * io(seg(r, CUTS[1], CUTS[1] + 1.1)) });
  // --- people, crowd, paths
  const done = s || home, join = done ? 1 : q(56, 60.6), back = done ? 1 : q(57, 61), wave = done ? 0 : q(65.2, 66.4) * (1 - q(70, 71.4)), hue0 = [44.4, 49.2, 50, 50.8, 51.3, 51.8, 60, 44.4];
  people.forEach((m, i) => { const [x, z] = START[i], tx = [-1.85, 2.3, -.8, 1.2, -3.9, 3.4, -2.75, -1.85][i] * (tall ? .74 : 1.2), tz = [3.5, 3.2, 4.1, 3.9, 1.9, 2.4, 3.2, 3.5][i]; const j = i % 7 /* she (0 and 7) goes first */ ? join : done ? 1 : q(49.6, 57); m.position.set(lerp(x * row, tx, j), F, lerp(z, tz, j)); m.scale.set(x < 0 ? 1 : -1, 1, 1); m.visible = plain && !home;
    if (i === 6) { const e = done ? 1 : seg(T, 65, 69.2), g = e < 1 ? Math.abs(Math.sin(e * 13)) * .09 * (1 - e) : 0; m.position.set(tx - (1 - out(e)) * 6 * row, F + g, tz + (1 - e) * 1.5); m.visible = m.visible && e > 0 }
    m.u.uA.value = 1 - seg(fly, .15, .7); if (i === 7) { m.scale.x = -1; m.u.uA.value *= wave; m.visible = m.visible && wave > 0 } else if (!i) m.u.uA.value *= 1 - wave; m.u.uHue.value = done ? 1 : io(seg(T, hue0[i], hue0[i] + 1.8)) });
  crowd.visible = plain && day < 1; crowd.u.uA.value = 1; crowd.u.uHue.value = s ? 1 : q(51, 57);
  linesMesh.visible = plain && !home; lineU.uL.value = s ? 999 : T; lineU.uA.value = (s ? go : 1) * lerp(1, .45, day) * (1 - fly) * lerp(1, .55, q(59, 63));
  mine.visible = plain && !home && (s || T > 66); mine.u.uA.value = (s ? 1 : q(66, 68)) * (1 - seg(fly, .4, .8)); mine.u.uGo.value = go; uRip.value.set(START[0][0] * row, START[0][1], 0);
  // --- Evers
  evers.forEach((m, i) => { const c = CROSS[i % 3], st = i < 3 ? [c[0] * row + .02, c[1]] : [[-5.4, -3], [5.6, -4], [-1.6, -7]][i - 3].map((v, k) => (k ? v : v * row)), tx = [-1.75, .02, 1.8, -3.1, 3.05, 4.6][i] * (tall ? .8 : 1.35), tz = [1.2, -1.6, 1, -.4, -.6, -1.8][i], t0 = [51.4, 52.2, 53, 53.8, 54.2, 54.6][i];
    m.position.set(lerp(st[0], tx, back), F + .05 + Math.sin(clock * .8 + i * 1.7) * .06, lerp(st[1], tz, back)); m.scale.setScalar(lerp([1.15, 1.2, 1.2, 1.2, 1.2, 1.3][i], .98, back)); m.u.uRise.value = done ? 1 : io(seg(T, t0, t0 + 3)); m.visible = plain && !home && m.u.uRise.value > 0 && others > .01; m.u.uA.value = (i === 1 ? 1 - .75 * back : 1) * (done ? 1 : 1 - .4 * q(58, 60.5) * (1 - day)) * others * (home && (i === 1 || i === 5) ? 1 - io(seg(r, 0, 1)) : 1) });
  // --- Prism
  const pr = done ? 1 : q(60.2, 62.4); prism.visible = plain && pr > .01 && others > .01; hex.material.uniforms.uA.value = pr * others; hexL.material.opacity = pr * lerp(.9, .6, day) * others; arcs.u.uP.value = pr * 1.001; arcs.u.uA.value = others; arcs.rotation.z = clock * .02; prism.scale.setScalar(lerp(.7, 1, out(pr)));
  beam.visible = plain && !home && T > 60; beam.u.uA.value = s ? go * (1 - day) : q(60.8, 62.2) * (1 - q(65, 67.5));
  // --- utopia
  const air = s ? day : q(65.5, 69.5); silkU.uA.value = air; stream.u.uA.value = Math.max(air, s ? 0 : q(61.6, 64) * .6); stream.visible = stream.u.uA.value > 0;
  grown(B);
  // --- light and picture
  const dim = s ? io(seg(r, 0, 1)) : home ? 1 : Math.min(...CUTS.map((c) => io(clamp(Math.abs(r - c) / .55))));
  final.uniforms.uDim.value = dim; final.uniforms.uWhite.value = home ? 1 - io(seg(r, 0, 1.2)) : io(seg(fly, .5, .97));
  const inRoom = T >= 19.5 && T < 31; bright.uniforms.k.value = inRoom ? .72 : lerp(.26, .97, clamp(day * 2.2)); final.uniforms.k.value = lerp(T < 13 ? .75 : inRoom ? .22 : .55, .16, clamp(day * 1.6)); final.uniforms.t.value = clock % 10;
  final.uniforms.uIn.value = into ? seg(k, .56, 1) ** 1.2 : 0; if (into) { final.uniforms.uIn1.value.set(into[1]); final.uniforms.uIn2.value.set(into[2] || into[1]) }
  const cen = (f) => { a3.set(0, f > 0 ? 0 : 2 * F, 0).project(cam); if (!behind) U.uC.value.set(a3.x, a3.y); U.uFlip.value = f };
  if (floor.visible) { world.scale.y = -1; world.position.y = 2 * F; world.updateMatrixWorld(); cen(-1); floor.visible = false; renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(scene, cam); floor.visible = true; world.scale.y = 1; world.position.y = 0; world.updateMatrixWorld(); tR.value = mirror.texture }
  cen(1); const cy = U.uC.value.y; renderer.setRenderTarget(full); renderer.clear(); renderer.render(scene, cam);
  bright.uniforms.a.value = full.texture; pass(bright, b1); const bl = (a, b, n) => { for (let i = 0; i < n; i++) { blur.uniforms.a.value = a.texture; blur.uniforms.d.value.set((1 + i) / a.width, 0); pass(blur, b); blur.uniforms.a.value = b.texture; blur.uniforms.d.value.set(0, (1 + i) / a.height); pass(blur, a) } };
  bl(b1, b2, 2); blur.uniforms.a.value = b1.texture; blur.uniforms.d.value.set(0, 0); pass(blur, b3); bl(b3, b4, 3);
  final.uniforms.a.value = full.texture; final.uniforms.b.value = b1.texture; final.uniforms.c.value = b3.texture; pass(final, null);
  // --- words
  const c = home ? null : s ? SHORT.words : CAPTIONS.find((c) => r >= c[0] && r < c[1] + .01); if (c && capEl.textContent !== c[2]) capEl.textContent = c[2]; if (c && said !== c[2]) { said = c[2]; $("#everSay").textContent = `${c[3]} ${c[2]}` }
  capEl.style.opacity = c ? io(seg(r, c[0], c[0] + .7)) * (1 - io(seg(r, c[1] - .7, c[1]))) : 0; capEl.classList.toggle("ink", day > .5); capEl.classList.toggle("motto", !!c && c[2] === MOTTO); capEl.parentNode.classList.toggle("day", day > .5); capEl.parentNode.style.setProperty("--scrim", c && r > CUTS[0] || s ? 1 : 0);
  const na = home || behind || s ? 0 : io(seg(r, 24.6, 25.8)) * (1 - seg(fly, .1, .5)); nameEl.style.opacity = na; if (na) nameEl.style.transform = `translate(${W / 2}px,${H / 2 - cy * H / 2}px) translate(-50%,-50%) scale(${H / 2 * U.uUnit.value * R * 1.28 / nameW})`;
}
// The gardens and towers only move while they grow
let grew = -1;
function grown(B) {
  for (const m of [terr, spire, tip]) m.visible = B > 5; flow.visible = B > 3; if (B === grew || !flow.visible) return; grew = B;
  const grow = (r) => { const g = clamp((B - r) / 16); return g <= 0 ? .001 : Math.max(.001, 1 + 1.9 * (g - 1) ** 3 + .9 * (g - 1) ** 2) };
  for (const m of [terr, spire, tip]) { m.list.forEach((o, i) => { const g = grow(Math.hypot(o.x, o.z)), w = o.w * Math.min(1, g * 1.5); D.position.set(o.x, F - .02 + (o.tip ? o.h * g : 0), o.z); D.rotation.set(0, o.r * 1.05, 0); D.scale.set(w, (o.tip ? o.h * .32 : o.h) * g, w); D.updateMatrix(); m.setMatrixAt(i, D.matrix) }); m.instanceMatrix.needsUpdate = true }
  FL.forEach((o, i) => { const g = grow(o.r) * o.h; D.position.set(o.x, F, o.z); D.rotation.set(0, 0, 0); D.scale.set(g, g, g); D.updateMatrix(); flow.setMatrixAt(i, D.matrix) }); flow.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- playing it
const veil = $("#everVeil"), reduce = matchMedia("(prefers-reduced-motion: reduce)");
let sharp = 1, mode = "off", r = 0, clock = 40, last = 0, raf = 0, still = false, film = null, trip = null, frozen = false, behindTime = 0, heavy = 0, beat = 0, lost = 0;
const kick = () => { if (!raf && !frozen && mode !== "off") { last = 0; raf = requestAnimationFrame(loop) } };
function loop(now) { try { turn(now) } catch (e) { fail(e.message) } }
function turn(now) {
  raf = 0; beat = 0; if (mode === "off" || frozen) return;
  const film1 = mode === "story" || mode === "short", moving = film1 || trip || mode === "calm" || r < 2.2 || grab || picking || WORLDS.some((o) => o.held || o.turn);
  if (!moving && last && now - last < 32) { raf = requestAnimationFrame(loop); return }      // the home page breathes slowly: 30 pictures a second is plenty
  const real = last ? (now - last) / 1000 : 0, dt = Math.min(.1, real); last = now;
  if (moving && mode !== "calm" && real) { slow = clamp(slow + (real > .026 ? Math.min(.25, real * 1.2) : -.01)); heavy = real > .15 ? heavy + real : Math.max(0, heavy - real); if (heavy > 3 && quality < .7) return fail("too slow"); if (slow === 1 && quality > .5) { sharp = quality *= .8; slow = 0; resize() } }
  else if (real) behindTime = real > .07 ? behindTime + 1 : Math.max(0, behindTime - 1);
  const want = moving || small ? sharp : 1; if (quality !== want) { quality = want; resize() }      // softer while things fly past on a slow computer, always sharp at rest
  clock += dt; r += mode === "story" ? dt * PACE : dt;
  // The shape you point at comes to the middle and twirls; let go, it goes back to its place and finishes its turn
  WORLDS.forEach((o) => { const on = grab === o.id || (trip && !trip.out && DOOR[trip.id][0] === o.id && o.held > 0); if (reduce.matches) { o.held = +on; return }
    o.held = clamp(o.held + dt * (on ? 3 : -3)); if (on) o.turn += dt * 3; else if (o.turn) { const end = Math.ceil(o.turn / TAU - .02) * TAU; o.turn += (end - o.turn) * Math.min(1, dt * 5); if (end - o.turn < .01) o.turn = 0 } });
  if (picking) { const on = !picking.gone; pickK = reduce.matches ? +on : clamp(pickK + dt * (on ? 2.2 : -4)); if (!on && !pickK) picking = null }
  // The consoles to choose from all turn slowly, at one speed; the one pointed at only grows. A chosen one turns to face you
  for (const id in OPTS) { const o = OPTS[id], calm = reduce.matches; o.on = clamp(o.on + dt * (pointed === id && !calm ? 5 : -5)); if (picking && !trip && !calm) o.turn += dt * .8 }
  if (mode === "calm") return calm(dt);
  if (film1 && r >= (mode === "short" ? SHORT.home : HOME)) { r -= mode === "short" ? SHORT.home : HOME; mode = "home"; arrived() }
  if (trip) { trip.t += dt / trip.len; const x = clamp(trip.t), e = x; trip.k = trip.out ? 1 - e * e * (3 - 2 * e) : e; if (x >= 1) { const t = trip; if (t.out) trip = null; draw(mode, r, clock, t); t.ok(); if (!t.out) return; kick(); return } }
  draw(mode, r, clock, trip);
  if (mode === "home" && r > 3 && !trip && !grab && !WORLDS.some((o) => o.held || o.turn) && (still || (behindTime > 20 && !kept))) return;      // nothing moves behind a game, or when this computer can't keep up
  raf = requestAnimationFrame(loop);
}
function calm(dt) {
  const [at, len] = STILLS[film.i]; if (film.drawn !== film.i) { film.drawn = film.i; draw("story", at, at + 9) }
  film.t += dt; veil.style.background = film.i === STILLS.length - 1 && film.t > 2 ? "" : "#04060b";      // between dark pictures it stays dark
  veil.style.opacity = 1 - Math.min(io(seg(film.t, 0, .8)), 1 - io(seg(film.t, len - .8, len)));
  if (film.t >= len) { film.t = 0; if (++film.i >= STILLS.length) return skip(true) }
  raf = requestAnimationFrame(loop);
}
function arrived() { const f = film; film = null; f?.ok() }

// When the 3D gives up (its memory taken away after switching apps, a broken driver, far too slow), the page is told where
// things were, and flat.js takes over with a still picture. A home page that only lost its memory comes back.
let tell = null;
export function onFail(f) { tell = f }
function fail(why) {
  if (mode === "off" && !film && !trip) return; const at = { why, film, trip, mode };
  film = trip = null; stop(); frozen = false; capEl.style.opacity = nameEl.style.opacity = veil.style.opacity = 0; tell?.(at);
}
const el3 = renderer.domElement;
el3.addEventListener("webglcontextlost", () => { lost++; if (mode === "off") mode = "home"; fail("lost") });
el3.addEventListener("webglcontextrestored", () => { if (lost > 2) return; try { grew = -1; resize(); draw("home", 9, clock); if (seen()) tell?.({ back: true }) } catch { /* stays with the still pictures */ } });
setInterval(() => { if (document.hidden || frozen || !raf || !(film || trip)) beat = 0; else if (++beat > 4) fail("stalled") }, 1000);
// Is there really a picture? (Read straight after drawing.)
function seen() { const g = renderer.getContext(), px = new Uint8Array(4 * 16); g.readPixels(g.drawingBufferWidth >> 1, g.drawingBufferHeight >> 1, 4, 4, g.RGBA, g.UNSIGNED_BYTE, px); return px.some((v, i) => i % 4 < 3 && v > 8) }

// Everything ready before the first picture moves, so nothing stutters halfway.
export const ready = (async () => {
  resize(); rooms.forEach((m, i) => { m.u.tM.value = tex(ROOMS[i]()) });
  await Promise.race([document.fonts?.load('400 40px "Lexend AC"').catch(() => 0), new Promise((ok) => setTimeout(ok, 800))]); resize();
  scene.traverse((m) => { if (m.material) { m.userData.v = m.visible; m.visible = true } }); await renderer.compileAsync(scene, cam);
  const a = quality; quality = .2; resize(); for (const t of [2.5, 6.5, 10, 14, 19, 22, 25.5]) draw("story", t, 40); if (!seen()) throw new Error("nothing was drawn"); quality = a; resize(); capEl.style.opacity = nameEl.style.opacity = 0; said = ""; $("#everSay").textContent = "";
})();
// Plays the introduction ("story", "short" or "calm"); the promise is kept when the home page may appear.
export function start(how) { trip = null; mode = how; r = 0; clock = 0; behindTime = heavy = 0; said = ""; veil.style.transition = "none"; veil.style.background = how === "calm" ? "#04060b" : ""; veil.style.opacity = how === "calm" ? 1 : 0; return new Promise((ok) => { film = { i: 0, t: 0, ok }; kick() }) }
// Ends it softly: through a short pearl fade, never a sudden change from dark to light.
export function skip(faded) {
  if (!film) return; const f = film; film = null; cancelAnimationFrame(raf); raf = 0; frozen = true;
  veil.style.transition = "opacity .3s, background .3s"; veil.style.background = ""; veil.style.opacity = 1; $("#everSay").textContent = "";
  setTimeout(() => { frozen = false; mode = "home"; r = reduce.matches ? 9 : 1.2; capEl.style.opacity = nameEl.style.opacity = 0; draw("home", r, clock); f.ok(); veil.style.transition = "opacity .7s"; veil.style.opacity = 0; kick() }, faded ? 0 : 310);
}
export function home() { if (mode === "home") return kick(); if (film) return; trip = null; mode = "home"; r = 9; behindTime = 0; kick() }
export function stop() { mode = "off"; picking = pointed = null; pickK = 0; trip = null; cancelAnimationFrame(raf); raf = 0 }
// The sign-in screen keeps the shapes turning and tilting behind it, also on a phone that is behind (Daniel, 31 Dec).
export function keep(on) { kept = !!on; if (on) { behindTime = 0; kick() } }
export function quiet(on) { still = on; if (!on) { behindTime = 0; kick() } }
// A finger, the mouse or the highlight on one of the shapes: null when it is let go or moved off.
let grab = null;
export function hold(id) { if (id !== grab) { grab = id; kick() } }
// Open a shape: its consoles come out of it, in the middle, to choose from; a single one is larger. No list = put them away.
export function pick(shape, list) { if (list) { picking = { shape, list }; pickK = 0; for (const id of list) OPTS[id].turn = 0 } else if (picking) picking.gone = true; pointed = null; behindTime = 0; kick() }
export function point(id) { pointed = id; kick() }
export const optionSpots = (n) => pickSpots(n, innerWidth, innerHeight);
// Into a console's world, and back out of it.
export function enter(id) { mode = "home"; r = Math.max(r, 3); return new Promise((ok) => { heavy = 0; trip = { id, k: 0, t: 0, len: 2, ok }; kick() }) }
// Coming back, that console stands in the middle, as when it was chosen.
export function leave(id) { mode = "home"; r = 9; picking = { shape: DOOR[id][0], list: [id] }; pickK = 1; pointed = null; OPTS[id].turn = 0; WORLDS.forEach((o) => { o.held = o.turn = 0 }); return new Promise((ok) => { trip = { id, k: 1, t: 0, len: 1.8, out: true, ok }; draw("home", r, clock, trip); kick() }) }
export const lengths = { story: HOME, short: SHORT.home, calm: STILLS.reduce((a, s) => a + s[1], 0) };
export const words = CAPTIONS;
// For checks: one moment, frozen.
export function at(how, t, clk = t + 2, id = "", k = 0) { frozen = true; cancelAnimationFrame(raf); raf = 0; draw(how, t, clk, id ? { id, k } : null) }
document.addEventListener("visibilitychange", () => { if (!document.hidden) kick() });
addEventListener("resize", () => { resize(); if (mode !== "off") { if (mode === "home") draw("home", r, clock, trip); if (film) film.drawn = -1; kick() } });
