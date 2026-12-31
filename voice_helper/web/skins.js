// Console looks: choosing a console on Play gives the whole app that console's look (skins.css),
// with a short start-up scene, a moving background, and the cartridge or disc going in when a game
// is played. Everything here is decoration. It never holds up the player: spoken words, clicks and
// keys go straight through and end a scene, and nothing moves while a game is in front.
// All pictures are original drawings: no logos, wordmarks or system sounds.
"use strict";

window.Skins = (() => {
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* preview */ } } };
  const root = document.documentElement;
  const base = document.currentScript.src;
  const known = (c) => !!C.CONSOLES[c];
  let choice = store.get("skin") || "";      // the console picked on the shelf ("" = all consoles)
  if (!known(choice)) choice = "";
  let launched = "";                          // the console of the game opened last, while the shelf says All
  let skin = "", started = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const moving = () => !reduced.matches && store.get("skinMotion") !== "off";

  // A game keeps the chosen look when it belongs to that console (Game Boy Advance games: also the SP).
  const fits = (look, p) => !!p && p.consoles.includes(look);
  const inUse = () => S.profiles.find((p) => p.id === S.profile.id);

  // Pages about the game being played look like its console; the others like the console picked.
  function wanted() {
    const v = $(".view.active")?.id.replace("view-", "");
    if (v === "profiles" && !choice && S && profGame) { const g = gameGroups().find((x) => x.key === profGame); if (g) return g.profiles[0].consoles[0] || cons(); }      // the game whose profiles these are
    if (v === "controls" && S && !fits(choice, inUse())) return cons();
    return choice || "everplay";      // no console chosen: Everplay's own look, on every page
  }
  if (!choice && moving()) root.classList.add("hello");      // the corner stays empty from the first moment, until the logo has flown there (welcome)
  function sync() {
    root.classList.toggle("in-console", !!choice); paintWhere();
    if (!S || playing?.hold) return;      // on the way into a console's world: its look comes with its opening
    if (!started) {
      started = true;
      if (choice) { root.classList.remove("hello"); pickConsole(choice); apply(wanted()); return boot(choice); }
      apply(wanted());
      // Set-up that was cut off last time (the app closed in the middle): straight back to it, without the introduction.
      if (INTRO && store.get("everSeen") && window.Phone?.unfinished?.()) { load(); return window.Phone.firstRun(() => { show(); return welcome(); }); }
      if (!INTRO || store.get("everSeen")) welcome();
      return INTRO && !store.get("everSeen") ? open("story") : void load().then(show);
    }
    apply(wanted());
    if (skin === "gamecube") turnCube();
    feature(); atHome();
  }
  // The moving picture belongs to the home page only: Settings and the other pages stand on its plain sky.
  const homePage = () => skin === "everplay" && root.dataset.page === "play";
  function atHome() {
    if (skin !== "everplay" || playing || !scene) return;
    if (homePage()) { if (!root.classList.contains("ever-on")) show(); }
    else if (root.classList.contains("ever-on")) { closeHex(); root.classList.remove("ever-on"); scene.stop(); }
  }
  function apply(id) {
    if (!playing) root.classList.remove("waiting");
    root.classList.toggle("in-console", !!choice); paintWhere();
    root.dataset.page = $(".view.active")?.id.replace("view-", "") || "play";
    if (id === skin) return;
    const drew = picks(), plain = !skin;
    skin = id;
    if (id !== "everplay") scene?.stop();
    if (S && (drew !== picks() || picks() || plain !== !id)) { paintMyGames(); paintFind(); }   // their tiles are drawn differently
    if (id) root.dataset.skin = id; else delete root.dataset.skin;
    root.classList.remove("arrive"); void root.offsetWidth; root.classList.add("arrive");
    clearTimeout(apply.t); apply.t = setTimeout(() => root.classList.remove("arrive"), 1200);   // only once: lists are redrawn often
    ambient();
  }
  // The shelf: a new look for the whole app, and only that console's games.
  // Steering by voice: once the new page is there, the highlight waits on its first game, or on the first shape at home.
  function settle() {
    if (!S?.app_mode) return;
    setTimeout(function wait() {
      if (playing) return setTimeout(wait, 100);
      const first = choice ? $("#myGames [data-mygame]") : $(".hex-option") || $(".hex-spot"); if (first && !dialogOpen()) setVF(first);
    }, 100);
  }
  // Inside a console the only way is back to the home page; another console is chosen there.
  function choose(c) {
    if (choice && c && c !== choice) return;
    if (!entering) settle(); backFrom = c ? null : choice || backFrom;
    if (!$("#dialog").classList.contains("hidden")) closeDialog();
    if (!c && $(".view.active")?.id !== "view-play") { const hold = playing?.hold; if (!hold) { choice = c; launched = ""; store.set("skin", ""); pickConsole(""); return window.show("play"); } }
    playing?.end();
    closeHex(false, true);
    if (c === choice && skin === (c || "everplay")) return;
    const from = skin;
    choice = c; launched = "";
    store.set("skin", c);
    if (moving() && scene && c && from === "everplay") return travel(c);
    if (moving() && scene && !c && scene.door(from)) return comeHome(from);
    scrollTo(0, 0); $("#view-play").scrollTop = 0;
    pickConsole(c); arrive();
    if (c && moving()) boot(c); else apply(wanted());
  }
  // Into a console with something to open there (a game chosen on the home page): the page is ready when the door opens.
  let entering = null;
  const arrive = () => { const f = entering; entering = null; f?.(); };
  function enter(c, then) { if (choice) return then(); entering = then; choose(c); if (choice !== c) arrive(); }
  // Once nothing is playing any more: what has the highlight has to be on screen.
  const after = (f) => setTimeout(function wait() { if (playing) setTimeout(wait, 100); else f(); }, 60);

  // ---------------------------------------------------------------- Everplay: the home of all consoles together
  // Its pictures (everplay/scene.js) are only loaded when first needed. Without them the page still works, on a plain sky.
  // Where 3D can't start or gives up, a still picture (everplay/flat.js) takes over.
  // The introduction is parked on Windows (Daniel, 27 Dec): the app opens on its home page. The phone app
  // plays it once, on first launch, then sets up face and voice (Daniel, 30 Dec).
  const INTRO = !!window.EVERPLAY_PHONE;
  let scene = null, loading = null, flat = null;
  const use = (m) => { scene = m; root.classList.toggle("ever-flat", !!m?.flat); placeHex(); return m; };
  const plain = () => flat ||= import(new URL("everplay/flat.js", base)).catch(() => null);
  // "#still" in the address: still pictures only, for the simulated phone, whose 3D is too slow to test with.
  const STILL = location.hash.includes("still");
  const load = () => loading ||= (STILL ? plain().then((m) => use(m)) : null) || (plain(), import(new URL("everplay/scene.js", base))).then(async (m) => { await m.ready; m.onFail((at) => gaveUp(m, at)); return use(m); })
    .catch(async (e) => { console.warn("Everplay's 3D can't be shown here:", e); const m = await plain(); return scene || use(m); });
  let spare = null;      // 3D that came back while something was playing
  async function gaveUp(m, at) {
    if (at.back) { if (!playing) { use(m); show(); } else spare = m; return; }
    console.warn("Everplay's 3D stopped:", at.why); spare = null; if (scene !== m) return;
    const f = await plain(); if (!f) { scene = null; at.film?.ok(); at.trip?.ok(); return; }
    use(f).home(); at.film?.ok(); at.trip?.ok();
  }
  const still = () => !moving() || document.hidden || (!document.hasFocus() && !window.PREVIEW);      // behind a game nothing moves; the preview has no game
  const away = (on, how = "travel", now) => { root.classList.toggle("now", !!now); root.classList.toggle(how, on); $(".app").inert = on; root.classList.remove("waiting"); };
  // A plain colour over everything, faded in: what is behind it can change without a jump.
  function curtain(background) {
    const el = document.createElement("div");
    el.id = "skinFx"; el.style.cssText = `background:${background};opacity:0;transition:opacity .28s`;
    document.body.append(el); void el.offsetWidth; el.style.opacity = 1;
    return el;
  }
  // Opening the app: the logo waits in the middle of the hexagon while the picture gets ready, then goes to its place at
  // the top left. It never holds anything up: a tap, a key, a spoken word or a new page sends it on its way.
  async function welcome() {
    if (!moving() || reduced.matches || skin !== "everplay") return root.classList.remove("hello");
    const home = () => [...$$(".brand .ever-logo, #where .ever-logo")].find((x) => x.checkVisibility());
    const el = document.createElement("div");
    el.id = "everHello"; el.setAttribute("aria-hidden", "true"); el.innerHTML = `${$(".brand .logo").innerHTML}<b>${esc($("#everBrand").textContent)}</b>`;
    root.classList.add("hello"); document.body.append(el);
    let go; const ready = new Promise((ok) => { go = ok; }), quick = ["pointerdown", "keydown"], started = performance.now();
    quick.forEach((e) => addEventListener(e, go, { once: true, capture: true }));
    const watch = setInterval(() => { if (skin !== "everplay" || playing || (S?.app_mode && !INTRO) || $(".hex-spot.held")) go(); }, 100), latest = setTimeout(go, 4500);
    try {
      const { spots } = await import(new URL("everplay/story.js", base)), m = spots(innerWidth, innerHeight).mid;
      el.style.left = `${m.x}px`; el.style.top = `${m.y}px`; el.style.setProperty("--r", `${m.r}px`);
      el.classList.add("on");
      load().then(() => setTimeout(go, Math.max(500, 1700 - (performance.now() - started))));
      await ready;
      const to = home(), mark = $(".ever-logo", el);
      if (to && skin === "everplay") {
        // The mark and the name go together, each to its own place in the corner. Only then does the corner show its own.
        const fly = (from, to) => {
          const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
          return from.animate([{ transform: "none" }, { transform: `translate(${b.x + b.width / 2 - a.x - a.width / 2}px, ${b.y + b.height / 2 - a.y - a.height / 2}px) scale(${b.width / a.width})` }],
            { duration: 850, easing: "cubic-bezier(.6,0,.2,1)", fill: "forwards" }).finished;
        };
        const word = $("b", el), name = to.closest("#where") ? $("#where span") : $("#everBrand");
        if (name?.checkVisibility()) fly(word, name); else word.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" });
        await fly(mark, to);
      }
    } catch { /* the logo is already in its place */ } finally {
      clearInterval(watch); clearTimeout(latest); quick.forEach((e) => removeEventListener(e, go, { capture: true }));
      el.remove(); root.classList.remove("hello");
    }
  }
  // The introduction: the whole story the first time, a short one after that. It can always be ended at once.
  async function open(how) {
    // The phone app sets up face and voice after the first introduction, also when motion is off or reduced.
    const first = how === "story" && !store.get("everSeen");
    const after = () => { if (first && window.Phone?.firstRun) { store.set("everSeen", "1"); window.Phone.firstRun(() => { show(); return welcome(); }); } else show(); };
    if (store.get("skinMotion") === "off") return load().then(after);
    if (reduced.matches) { if (how === "short") return load().then(show); how = "calm"; }
    playing?.end();
    let over = false, film = false;
    const me = playing = { intro: true, end: () => { if (over) return; over = true; if (film) scene.skip(); else finish(); } };
    if (scene) { const el = curtain("#04060b"); await new Promise((ok) => setTimeout(ok, 300)); setTimeout(() => el.remove(), 60); if (over) return; }      // played again from Settings
    away(true, "intro", true);
    const finish = () => { over = true; away(false, "intro"); if (playing === me) playing = null; store.set("everSeen", "1"); after(); };
    const m = await Promise.race([load(), new Promise((ok) => setTimeout(ok, 8000))]);      // a computer that can't get it ready goes straight to the games
    if (over) return;
    if (!m) return finish();
    film = true; await m.start(how); finish();
  }
  // The six shapes are real buttons over the picture. Point at one with the mouse, hold it with a finger or bring the highlight
  // to it, and it comes to the middle and twirls. Click it or let go on it and it opens; slide off and it goes back.
  const NAMES = { gamecube: "GameCube", xbox: "Xbox", playstation: "PlayStation", switch: "Switch", n64: "Nintendo 64", gameboy: "Game Boy" };      // short, under each shape
  const HEX = { gamecube: "Nintendo GameCube", xbox: "Xbox One", playstation: "PlayStation 5", switch: "Nintendo Switch", n64: "Nintendo 64", gameboy: "Game Boy" };
  const hexBox = document.createElement("div"); hexBox.className = "hex-spots"; hexBox.setAttribute("role", "group"); hexBox.setAttribute("aria-label", "Consoles");
  // The middle, where the shape you point at goes: the mouse can follow it there and click it.
  const mid = document.createElement("div"); mid.className = "hex-mid"; let leaving = 0, byMouse = null;
  const point = (b) => { clearTimeout(leaving); if (choosing || dialogOpen() || playing) return; byMouse = b; held(b); };
  const unpoint = () => { clearTimeout(leaving); leaving = setTimeout(() => { byMouse = null; if (!choosing && !dialogOpen()) held((S?.app_mode && $(".hex-spot.voice-focus")) || null); }, 220); };      // time to reach the middle
  mid.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && byMouse) clearTimeout(leaving); });
  mid.addEventListener("pointerleave", unpoint);
  mid.addEventListener("click", () => { if (byMouse) hex(byMouse.dataset.hex); });
  $("#view-play").prepend(hexBox); hexBox.after(mid);
  function placeHex() {
    if (!scene) return;
    const list = scene.spots(), low = Math.max(...list.map((p) => p.y + p.r));
    root.style.setProperty("--hex-low", `${Math.round(low)}px`);
    if (!hexBox.children.length) for (const p of list) {
      const n = scene.group(p.id).length, b = document.createElement("button");
      b.className = "hex-spot"; b.dataset.hex = p.id; b.setAttribute("aria-label", n > 1 ? `${HEX[p.id]}: ${n} consoles to choose from` : HEX[p.id]); b.innerHTML = `<span class="hex-name" aria-hidden="true">${NAMES[p.id]}</span>`; hexBox.append(b); grip(b);
    }
    [...hexBox.children].forEach((b, i) => { const p = list[i], r = Math.max(30, p.r); b.style.cssText = `left:${p.x - r}px;top:${p.y - r}px;width:${r * 2}px;height:${r * 2}px;--out:${p.x > innerWidth / 2 ? 1 : -1}`; });
    if (list.mid) { const m = list.mid; mid.style.cssText = `left:${m.x - m.r}px;top:${m.y - m.r}px;width:${m.r * 2}px;height:${m.r * 2}px`; }
  }
  const held = (b) => { if (choosing) return; mid.classList.toggle("on", !!b && b === byMouse); [...hexBox.children].forEach((x) => x.classList.toggle("held", x === b)); scene?.hold(b?.dataset.hex || null); };
  function grip(b) {
    let down = null, on = false, touched = 0;
    const over = (e) => { const q = b.getBoundingClientRect(); return Math.hypot(e.clientX - q.x - q.width / 2, e.clientY - q.y - q.height / 2) < q.width / 2 * 1.2; };
    const end = () => { down = null; touched = performance.now(); };
    b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && down === null) point(b); });
    b.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && down === null) unpoint(); });
    b.addEventListener("focus", () => { if (b.matches(":focus-visible") && !S?.app_mode) held(b); });
    b.addEventListener("blur", () => { if (b.classList.contains("held") && down === null && b !== byMouse && !dialogOpen()) held(null); });
    b.addEventListener("pointerdown", (e) => { if (down !== null || e.button) return; down = e.pointerId; on = true; b.setPointerCapture(down); held(b); });
    b.addEventListener("pointermove", (e) => { if (e.pointerId === down && over(e) !== on) held((on = !on) ? b : null); });
    b.addEventListener("pointerup", (e) => { if (e.pointerId !== down) return; end(); if (on) setTimeout(() => hex(b.dataset.hex), 20); else held(null); });
    b.addEventListener("touchend", (e) => e.preventDefault(), { passive: false });      // or the finger's own click would land on what just opened
    b.addEventListener("pointercancel", (e) => { if (e.pointerId === down) { end(); held(null); } });
    b.addEventListener("click", (e) => { if (e.detail && performance.now() - touched < 700) e.stopPropagation(); }, true);      // already answered above; a key or a spoken "select" goes on to hex()
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  // Open a shape: its consoles, or its only one, stand in the middle of the hexagon with their names, to choose from; the
  // shape's own place shows a cross to put them back.
  const optBox = document.createElement("div"); optBox.className = "hex-opts"; optBox.setAttribute("role", "group"); mid.after(optBox);
  let choosing = null, backFrom = null;
  function placeOpts() {
    if (!choosing) return;
    const at = scene.optionSpots(choosing.list.length);
    const wide = at.length < 2 ? 1 : 1.3;
    [...optBox.children].forEach((b, i) => { const { x, y, r } = at[i]; b.style.cssText = `left:${x - r * wide}px;top:${y - r}px;width:${r * wide * 2}px;--pic:${r * 1.7}px`; });
  }
  function hex(id, only, there) {
    if (!only && choosing?.id === id) return closeHex(true);
    closeHex();
    const list = only ? [only] : C.CONSOLE_ORDER.filter((c) => scene?.group(id).includes(c)), b = $(`.hex-spot[data-hex="${id}"]`);
    if (!list.length) return;
    held(b); byMouse = null; mid.classList.remove("on");
    choosing = { at: performance.now(), id, list, name: b.getAttribute("aria-label") };
    optBox.setAttribute("aria-label", `${HEX[id]}: choose a console`);
    optBox.innerHTML = list.map((c) => `<button class="hex-option" data-shelf="${c}">${mark(c)}<b>${esc(consoleName(c))}</b></button>`).join("");
    for (const o of optBox.children) {
      const on = () => scene?.point(o.dataset.shelf), off = () => scene?.point(null);
      o.addEventListener("pointerenter", on); o.addEventListener("pointerleave", off); o.addEventListener("focus", on); o.addEventListener("blur", off);
    }
    root.classList.add("hex-open"); b.classList.add("shut"); b.setAttribute("aria-label", "Back to all consoles");
    if (!there) scene.pick(id, list); placeOpts();
    if (S?.app_mode) setVF(optBox.firstChild); else optBox.firstChild.focus({ preventScroll: true, focusVisible: false });
  }
  // Its name said out loud opens a shape too, once the picture is there.
  function say(id) { if (choosing?.id === id) return; if (scene && hexBox.children.length && !playing) hex(id); else if (!say.wait) say.wait = setTimeout(() => { say.wait = 0; if (homePage()) say(id); }, 300); }
  // True when there was something to put back.
  function closeHex(again, gone) {
    if (!choosing) return false;
    const b = $(`.hex-spot[data-hex="${choosing.id}"]`);
    b.classList.remove("shut"); b.setAttribute("aria-label", choosing.name); choosing = null;
    optBox.innerHTML = ""; root.classList.remove("hex-open"); if (gone) return true; scene?.pick(null); held(null);
    if (again && S?.app_mode) setVF(b);
    return true;
  }
  // A tap beside them puts them back too.
  document.addEventListener("click", (e) => { if (choosing && e.timeStamp > choosing.at && !e.target.closest(".hex-option, .hex-spot")) closeHex(); });
  addEventListener("resize", () => { placeHex(); placeOpts(); });
  function show() { placeHex(); if (spare && !playing) { use(spare); spare = null; } if (scene && homePage()) { scene.quiet(still()); scene.home(); root.classList.add("ever-on"); backInMiddle(); } }
  // Into a console's world: through its shape in the gate, and straight on into its own opening.
  function travel(c) {
    let over = false;
    const land = (scenes) => { if (over) return; over = true; playing = null; pickConsole(c); arrive(); if (scenes) return boot(c); away(false); apply(wanted()); };
    away(true); playing = { hold: true, end: () => land(false) };
    scene.enter(c).then(() => land(true));
  }
  // Back at the home page, the console you left stands in the middle, on its own.
  function backInMiddle(there) {
    const c = backFrom, shape = c && scene && Object.keys(HEX).find((h) => scene.group(h).includes(c));
    if (!shape || skin !== "everplay" || !hexBox.children.length) return;
    backFrom = null; hex(shape, c, there);
  }
  // And back out: the console's page dims to its own colour, which opens onto the gate again.
  function comeHome(from) {
    let over = false;
    const [a, b] = scene.door(from), cover = curtain(`radial-gradient(farthest-corner, ${a}, ${b})`);
    const swap = () => { pickConsole(""); away(true, "travel", true); apply(wanted()); $("#view-play").scrollTop = 0; scrollTo(0, 0); };
    const me = playing = { hold: true, end: () => { if (over) return; over = true; clearTimeout(timer); cover.remove(); if (playing === me) playing = null; if (skin !== "everplay") swap(); away(false); show(); } };
    const timer = setTimeout(() => { me.hold = false; swap(); const out = scene.leave(from); placeHex(); backInMiddle(true); root.classList.add("ever-on"); requestAnimationFrame(() => cover.remove()); setTimeout(() => { if (!over) away(false); }, 850); out.then(me.end); }, 300);
  }
  // The consoles as small pictures: a handheld itself, for the others their controller.
  const MARKS = {
    "": `<path d="M22 6l14 8v16l-14 8-14-8V14z" fill="none" stroke="#7f9cff" stroke-width="3"/><circle cx="22" cy="6" r="4.4" fill="#35bf62"/><circle cx="36" cy="14" r="4.4" fill="#6a5cf0"/><circle cx="36" cy="30" r="4.4" fill="#14a89a"/><circle cx="22" cy="38" r="4.4" fill="#f2b632"/><circle cx="8" cy="30" r="4.4" fill="#ff6f5e"/><circle cx="8" cy="14" r="4.4" fill="#2b8fe6"/>`,
    playstation: `<path d="M22.0 7.4L13.6 7.4L8.9 7.6L7.9 7.8L7.4 8.2L6.8 8.6L5.7 9.9L4.9 11.4L4.5 12.3L3.6 15.5L2.8 18.5L2.3 21.4L2.1 23.8L1.9 26.5L2.1 28.8L2.3 30.8L2.6 32.5L3.1 33.7L3.5 34.2L4.4 34.7L5.4 34.9L6.4 34.9L7.1 34.7L7.4 34.6L7.8 34.1L8.2 33.5L9.0 32.1L10.3 28.6L11.1 26.7L12.0 25.3L12.7 24.6L13.3 24.3L15.6 24.0L17.9 23.9L22.0 24.0L26.1 23.9L28.4 24.0L30.7 24.3L31.3 24.6L32.0 25.3L32.9 26.7L33.7 28.6L35.0 32.1L35.8 33.5L36.2 34.1L36.6 34.6L36.9 34.7L37.6 34.9L38.6 34.9L39.6 34.7L40.5 34.2L40.9 33.7L41.4 32.5L41.7 30.8L41.9 28.8L42.1 26.5L41.9 23.8L41.7 21.4L41.2 18.5L40.4 15.5L39.5 12.3L39.1 11.4L38.3 9.9L37.2 8.6L36.6 8.2L36.1 7.8L35.1 7.6L30.4 7.4z" fill="#fff" stroke="#aab6d6"/><path d="M16.8 14.4L14.2 14.6L13.4 15.2L12.2 16.4L11.3 17.6L10.5 19.1L8.9 22.2L7.9 24.5L6.2 30.6L5.1 34.8L5.4 34.9L6.4 34.9L7.1 34.7L7.4 34.6L7.8 34.1L9.0 32.1L10.3 28.6L11.1 26.7L12.0 25.3L12.7 24.6L13.3 24.3L15.6 24.0L17.9 23.9L28.4 24.0L30.7 24.3L31.3 24.6L32.0 25.3L32.9 26.7L33.7 28.6L35.0 32.1L36.2 34.1L36.6 34.6L36.9 34.7L37.6 34.9L38.6 34.9L38.9 34.8L37.8 30.6L36.1 24.5L35.1 22.2L33.5 19.1L32.7 17.6L31.8 16.4L30.6 15.2L29.8 14.6L29.6 14.5L27.2 14.4z" fill="#27304f"/><path d="M14.6 7.6l.6 6M29.4 7.6l-.6 6" stroke="#3f8cff" stroke-width="1.2"/><path d="M6.6 13.1h5.2M9.2 10.5v5.2" stroke-width="1.9" stroke="#8fa0cc"/><circle cx="14.9" cy="18.5" r="2.2" fill="#7b8ab5"/><circle cx="29.1" cy="18.5" r="2.2" fill="#7b8ab5"/><circle cx="34.9" cy="10.2" r="1.4" fill="#35c79a"/><circle cx="32.1" cy="13.1" r="1.4" fill="#e58ad0"/><circle cx="37.8" cy="13.1" r="1.4" fill="#ff6b6b"/><circle cx="34.9" cy="15.9" r="1.4" fill="#6d9bff"/>`,
    xbox: `<path d="M22.0 8.0L15.8 8.0L13.1 8.2L12.2 8.4L11.3 8.7L10.5 9.2L9.8 9.8L8.8 10.9L7.9 12.5L5.2 18.1L3.9 20.8L3.1 22.8L2.5 24.9L2.1 26.7L2.0 28.5L2.1 29.8L2.3 30.7L2.6 31.5L3.1 32.3L3.7 32.9L4.3 33.2L4.9 33.3L5.5 33.2L6.1 32.9L6.7 32.2L8.0 29.1L9.1 27.3L11.1 24.9L12.3 23.9L13.1 23.5L15.3 23.3L18.0 23.2L22.0 23.2L26.0 23.2L28.7 23.3L30.9 23.5L31.7 23.9L32.9 24.9L34.9 27.3L36.0 29.1L37.3 32.2L37.9 32.9L38.5 33.2L39.1 33.3L39.7 33.2L40.3 32.9L40.9 32.3L41.4 31.5L41.7 30.7L41.9 29.8L42.0 28.5L41.9 26.7L41.5 24.9L40.9 22.8L40.1 20.8L38.8 18.1L36.1 12.5L35.2 10.9L34.2 9.8L33.5 9.2L32.7 8.7L31.8 8.4L30.9 8.2L28.2 8.0z" fill="#4a5568"/><circle cx="22.0" cy="9.3" r="1.7" fill="#7dff9a"/><circle cx="12.6" cy="11.6" r="2.5" fill="#a7b3cc"/><circle cx="27.5" cy="16.5" r="2.5" fill="#a7b3cc"/><path d="M14.7 17.8h5.2M17.3 15.2v5.2" stroke-width="1.9" stroke="#a7b3cc"/><circle cx="31.6" cy="9.9" r="1.4" fill="#ffc93d"/><circle cx="29.2" cy="12.4" r="1.4" fill="#3f9bff"/><circle cx="34.1" cy="12.4" r="1.4" fill="#ff5148"/><circle cx="31.6" cy="14.8" r="1.4" fill="#4ade5c"/>`,
    switch: `<path d="M20 4v36h-4A11 11 0 0 1 5 29V15A11 11 0 0 1 16 4z" fill="#25bfe0"/><path d="M24 4v36h4a11 11 0 0 0 11-11V15A11 11 0 0 0 28 4z" fill="#ff6f5e"/>`,
    switch2: `<rect x="3" y="9" width="38" height="26" rx="6" fill="#2b2c31"/><rect x="13" y="12" width="18" height="20" rx="1.5" fill="#dfe6f2"/><path d="M11 9v26M33 9v26" stroke-width="2.6" stroke="#1295dc"/><path d="M33 9v26" stroke-width="2.6" stroke="#f0543a"/>`,
    gamecube: `<path d="M4.4 12.5L3.4 14.7L3.2 16.9L2.4 25.8L2.4 30.9L3.2 35.1L4.2 36.4L5.4 36.7L6.9 36.1L7.6 35.0L8.2 32.9L9.2 27.6L9.4 26.4L9.8 25.3L10.5 25.6L11.5 28.0L12.5 29.3L14.1 30.1L15.3 30.4L17.0 30.2L18.5 29.5L20.1 27.5L20.6 25.0L19.7 22.2L17.9 20.3L18.1 19.6L21.9 19.8L25.7 19.6L26.2 20.1L24.2 22.4L23.4 24.8L23.8 27.3L25.0 29.1L26.0 29.8L28.9 30.4L30.2 30.0L32.2 28.5L33.6 25.5L34.4 25.4L34.8 27.0L35.4 31.9L35.7 32.7L36.9 35.9L37.9 36.6L39.2 36.7L39.9 36.3L41.2 34.1L41.6 30.7L41.7 26.9L41.5 24.4L40.8 17.2L40.7 15.0L39.9 13.1L38.9 11.7L37.2 10.4L34.8 9.5L33.4 8.8L29.3 7.6L24.3 6.8L18.3 6.9L13.3 7.9L9.3 9.4L7.8 9.9L5.6 11.2z" fill="#6a5cf0"/><circle cx="10.4" cy="15.4" r="3" fill="#eef0fa"/><circle cx="28.3" cy="24.4" r="2.2" fill="#ffc233"/><path d="M12.8 24.4h5.2M15.4 21.8v5.2" stroke-width="1.9" stroke="#dfe3f2"/><circle cx="33.8" cy="16.0" r="2.6" fill="#17c9a4"/><circle cx="29.4" cy="18.2" r="1.6" fill="#ff4a5e"/>`,
    n64: `<path d="M21.8 5.7L20.5 5.8L16.0 6.8L15.0 8.6L10.5 9.3L8.3 10.4L6.8 12.3L6.2 14.0L6.0 16.4L5.3 19.9L5.3 25.2L6.2 30.1L6.7 30.9L8.0 31.5L9.0 31.2L10.9 26.7L11.8 22.9L12.2 22.3L12.8 22.1L15.6 22.4L16.5 22.9L17.2 24.1L18.7 32.4L20.1 36.8L20.9 37.9L22.2 38.3L23.4 37.6L24.5 35.4L25.4 32.0L26.7 24.3L27.3 23.1L28.2 22.4L31.3 22.1L32.1 22.7L33.1 26.8L35.1 31.3L36.1 31.5L37.3 30.9L37.9 29.6L38.8 22.3L38.1 16.7L37.8 13.9L37.2 12.2L35.0 9.9L33.1 9.2L28.3 7.1L26.7 6.4L23.3 5.7z" fill="#98a3ba"/><path d="M9.1 15.6h5.2M11.7 13.0v5.2" stroke-width="1.9" stroke="#4a546b"/><circle cx="22.2" cy="16.6" r="1.5" fill="#ea3b3b"/><circle cx="22.2" cy="23.2" r="2.4" fill="#f1f4fb"/><circle cx="28.5" cy="16.5" r="1.5" fill="#22a45a"/><circle cx="30.9" cy="18.9" r="1.5" fill="#2563eb"/><circle cx="33.4" cy="12.6" r="1.2" fill="#ffc91f"/><circle cx="31.4" cy="14.6" r="1.2" fill="#ffc91f"/><circle cx="35.4" cy="14.6" r="1.2" fill="#ffc91f"/><circle cx="33.4" cy="16.5" r="1.2" fill="#ffc91f"/>`,
    gba: `<path d="M8 11h28c5 0 7 4 7 11s-2 11-7 11H8c-5 0-7-4-7-11s2-11 7-11z" fill="#6757c9"/><rect x="12" y="14" width="20" height="14" rx="2" fill="#e8ecff"/><circle cx="38" cy="20" r="2.4" fill="#d9d2ff"/><path d="M4 20h6M7 17v6" stroke="#d9d2ff" stroke-width="2.4"/>`,
    gbasp: `<rect x="9" y="2" width="26" height="19" rx="3" fill="#4d6ce8"/><rect x="13" y="5" width="18" height="12.5" rx="1.5" fill="#e8f0ff"/><rect x="9" y="23" width="26" height="19" rx="3" fill="#3450c4"/><circle cx="30" cy="30" r="2.6" fill="#cfd8f5"/><path d="M13 31h8M17 27v8" stroke="#cfd8f5" stroke-width="2.6"/>`,
    gbc: `<rect x="9" y="3" width="26" height="38" rx="5" fill="#14a89a"/><rect x="13" y="7" width="18" height="14" rx="2" fill="#f0ffd0"/><circle cx="29" cy="30" r="3" fill="#0a6b62"/><path d="M14 28h3v-3h3v3h3v3h-3v3h-3v-3h-3z" fill="#0a6b62"/>`,
  };
  // A console's shape from the home page, turning: a film of it (scripts/turning_icons.js), so it costs nothing beside a game.
  const icon = (c, name) => `<span class="turn-icon" aria-hidden="true" data-of="${c}" style="background-image:url('${new URL(`everplay/turn/${c}.webp`, base)}')"></span><span class="turn-name">${esc(name)}</span>`;
  const mark = (c) => (MARKS[c] ? `<svg class="shelf-mark" viewBox="0 0 44 44" aria-hidden="true">${MARKS[c]}</svg>` : "");

  // ---------------------------------------------------------------- small drawing helpers
  const TAU = Math.PI * 2;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const out = (x) => 1 - (1 - x) ** 3;
  const inn = (x) => x ** 3;
  const io = (x) => (x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  const back = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
  const lerp = (a, b, x) => a + (b - a) * x;
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const CUBE = [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]],
    [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]];
  const NORMAL = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 1, 0]];
  function spin([x, y, z], ax, ay) {
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const x1 = x * cy + z * sy, z1 = z * cy - x * sy;
    return [x1, y * cx - z1 * sx, y * sx + z1 * cx];
  }
  // One or more boxes, turned together: boxes = [{ at: [x,y,z], s: half size, paint(faceIndex, light) }]
  function solids(g, cx, cy, size, ax, ay, boxes, edge) {
    const faces = [];
    for (const b of boxes) CUBE.forEach((f, i) => {
      const n = spin(NORMAL[i], ax, ay);
      if (n[2] <= 0.02 && !b.glass) return;
      const p = f.map((v) => spin(v.map((q, k) => q * b.s + b.at[k]), ax, ay));
      faces.push({ z: p.reduce((a, q) => a + q[2], 0), n, p, fill: b.paint(i, .45 + .55 * clamp(n[2] * .7 - n[1] * .5 + .2)) });
    });
    faces.sort((a, b) => a.z - b.z);
    for (const f of faces) {
      g.beginPath();
      f.p.forEach(([x, y, z], k) => { const m = size * 4.5 / (4.5 - z); g[k ? "lineTo" : "moveTo"](cx + x * m, cy + y * m); });
      g.closePath(); g.fillStyle = f.fill; g.fill();
      if (edge) { g.strokeStyle = edge; g.stroke(); }
    }
  }
  const shade = (r, gg, b, l, a = 1) => `rgba(${r * l | 0},${gg * l | 0},${b * l | 0},${a})`;
  const N64 = [[226, 58, 46], [31, 127, 224], [21, 150, 74], [255, 198, 26]];

  // ---------------------------------------------------------------- moving backgrounds
  const bg = $("#skinCanvas"), bgx = bg.getContext("2d");
  let frame = 0, clock = 0, lastTick = 0;
  const cube = { x: -.35, y: .5, tx: -.35, ty: .5 };
  function turnCube() {    // GameCube: the cube turns to a new side for every page
    const i = $$(".nav-item").findIndex((n) => n.classList.contains("active"));
    cube.ty = .5 + i * Math.PI / 2; cube.tx = i % 2 ? .4 : -.35;
  }
  // PlayStation: gold and white dust carried along two slow streams.
  function dust(g, w, h, t, n, a) {
    for (let i = 0; i < n; i++) {
      const up = i % 2, x = (rnd(i) + t * (.35 + rnd(i + 50) * .5)) % 1, spread = (rnd(i + 130) - .5) * (.1 + .32 * Math.sin(x * Math.PI));
      const y = (up ? .34 : .72) + Math.sin(x * 4.2 + (up ? .4 : 2.6) + t * 3) * .11 + spread, z = .35 + rnd(i + 210) * .65;
      g.globalAlpha = a * z * Math.sin(x * Math.PI) * (.55 + .45 * Math.sin(t * 90 * z + i * 2));
      g.fillStyle = i % 5 ? "#ffdfae" : "#fff"; g.beginPath(); g.arc(x * w, y * h, z * h * .0021, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }
  const AMBIENT = {
    playstation(g, w, h, t) {
      dust(g, w, h, t * .012, 90, root.dataset.page === "play" ? .55 : .8);
    },
    xbox(g, w, h, t) {
      // Behind the pages: very faint rings turning, as when the console wakes. The home screen shows the game.
      if (root.dataset.page === "play") return;
      g.lineWidth = h * .05;
      for (let i = 0; i < 5; i++) { const a = t * .05 * (i % 2 ? 1 : -1) + i * 1.3; g.strokeStyle = `rgba(120,210,110,${.022 + .008 * i})`; g.beginPath(); g.arc(w * .92, h * .98, h * (.28 + i * .17), a, a + TAU * .62); g.stroke(); }
    },
    gamecube(g, w, h, t) {
      for (let i = 0; i < 7; i++) {
        const x = (rnd(i + 5) * 1.1 - .05) * w, y = ((rnd(i + 40) - t * .008 * (.4 + rnd(i)) + 20) % 1.2 - .1) * h, s = 8 + rnd(i + 2) * 20;
        solids(g, x, y, s, t * .2 + i, t * .27 + i * 2, [{ at: [0, 0, 0], s: 1, glass: 1, paint: (_, l) => shade(150, 140, 255, l, .13) }], "rgba(200,195,255,.16)");
      }
      cube.x += (cube.tx - cube.x) * .12; cube.y += (cube.ty - cube.y) * .12;
      const wide = w > 760, cx = wide ? w - 84 : w * .84, cy = wide ? h - 52 : h * .62, size = wide ? 22 : 46;      // beside the pages
      if (!wide) g.globalAlpha = .4;   // behind the page when the menu is narrow
      const f = g.createRadialGradient(cx, cy, 0, cx, cy, size * 2.6); f.addColorStop(0, "rgba(160,150,255,.35)"); f.addColorStop(1, "rgba(160,150,255,0)"); g.fillStyle = f; g.fillRect(cx - size * 3, cy - size * 3, size * 6, size * 6);
      solids(g, cx, cy, size, cube.x + Math.sin(t * .7) * .07, cube.y + Math.sin(t * .5) * .1,
        [{ at: [0, 0, 0], s: 1, glass: 1, paint: (i, l) => shade(...[[120, 105, 235], [90, 80, 210], [80, 160, 220], [190, 90, 170], [150, 140, 255], [60, 50, 160]][i], l, .62) }], "rgba(230,225,255,.75)");
      g.globalAlpha = 1;
    },
    n64(g, w, h, t) {
      const wide = w > 760, cx = wide ? w - 84 : w * .85, cy = wide ? h - 52 : h * .6;
      if (!wide) g.globalAlpha = .3;
      n64Block(g, cx, cy, wide ? 22 : 40, .42, t * .6, 1);
      g.globalAlpha = 1;
    },
  };
  // Nintendo 64: four thick uprights tied together top and bottom, each side of the block its own colour.
  // Every part is cut into cubes, so nearer parts always cover farther ones.
  const FRAME = (() => {
    const out = [];
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
      const edges = (Math.abs(x) === 2) + (Math.abs(y) === 2) + (Math.abs(z) === 2);
      if (edges >= 2) out.push([x, y, z]);
    }
    const at = new Set(out.map(String));
    return out.map((p) => ({ p, open: NORMAL.map((n) => !at.has(String(p.map((v, k) => v + n[k])))) }));
  })();
  const SIDE = [2, 0, 1, 3, 3, 2].map((i) => N64[i]);   // front green, back red, right blue, left yellow, top yellow, underneath green
  function n64Block(g, cx, cy, size, ax, ay, join) {    // the four uprights fly in and lock
    const gap = (1 - join) * 2.4, u = .4, faces = [];
    for (const { p, open } of FRAME) {
      const c = p.map((v, k) => v * u + (k === 1 ? 0 : Math.sign(v || (k ? 1 : -1)) * gap));
      CUBE.forEach((f, i) => {
        const n = spin(NORMAL[i], ax, ay); if (!open[i]) return;
        const q = f.map((v) => spin(v.map((a, k) => a * u * .505 + c[k]), ax, ay)), m = q.reduce((a, b) => [a[0] + b[0] / 4, a[1] + b[1] / 4, a[2] + b[2] / 4], [0, 0, 0]);
        if (n[0] * -m[0] + n[1] * -m[1] + n[2] * (7 - m[2]) <= 0) return;   // facing away from the eye
        faces.push({ z: m[2], q, fill: shade(...SIDE[i], .5 + .5 * clamp(n[2] * .65 - n[1] * .55 + n[0] * .15 + .15)) });
      });
    }
    faces.sort((a, b) => a.z - b.z); g.lineJoin = "round"; g.lineWidth = .8;
    for (const f of faces) { g.beginPath(); f.q.forEach(([x, y, z], k) => { const m = size * 7 / (7 - z); g[k ? "lineTo" : "moveTo"](cx + x * m, cy + y * m); }); g.closePath(); g.fillStyle = g.strokeStyle = f.fill; g.fill(); g.stroke(); }
  }
  const small = () => (matchMedia("(min-resolution: 1.5dppx)").matches ? 1.25 : 1);
  function drawAmbient() {
    const k = small(), w = innerWidth, h = innerHeight;
    if (bg.width !== Math.round(w * k) || bg.height !== Math.round(h * k)) { bg.width = Math.round(w * k); bg.height = Math.round(h * k); }
    bgx.setTransform(k, 0, 0, k, 0, 0); bgx.clearRect(0, 0, w, h);
    AMBIENT[skin]?.(bgx, w, h, clock);
  }
  function tick(now) {
    frame = 0;
    if (!AMBIENT[skin] || root.classList.contains("quiet")) return;
    if (now - lastTick > 40) { clock += Math.min(.1, (now - lastTick) / 1000); lastTick = now; drawAmbient(); }   // about 25 pictures a second is plenty
    frame = requestAnimationFrame(tick);
  }
  function ambient() {
    root.classList.toggle("quiet", still());
    if (homePage() && !playing) show(); else scene?.quiet(false);
    if (root.classList.contains("quiet")) { cube.x = cube.tx; cube.y = cube.ty; }
    drawAmbient();
    if (!frame) frame = requestAnimationFrame(tick);
  }
  for (const e of ["focus", "blur"]) addEventListener(e, ambient);
  document.addEventListener("visibilitychange", ambient);
  addEventListener("resize", drawAmbient);

  // ---------------------------------------------------------------- the chosen game (PlayStation, Xbox)
  // As on the real ones, moving to a game shows it: its picture fills the screen, with its name and a
  // Play button. Choosing a game never starts it; Play does.
  const picks = () => ["playstation", "xbox"].includes(skin);
  // A picture for a game without box art: a landscape of its own, always the same one for that name.
  const PALETTES = [["#1b2550", "#b4567a", "#ffcf8a"], ["#07222e", "#1f7f86", "#d9f2c4"], ["#1a1030", "#5b3fa8", "#f0a3d8"], ["#2a0f12", "#b4432c", "#ffc46b"],
    ["#0b1c3a", "#3d78c2", "#e8f2ff"], ["#10241a", "#4f8a4a", "#f3e6a0"], ["#22160e", "#a06a34", "#ffe3b0"], ["#0c0f24", "#34508f", "#9fd8ff"]];
  const mix = (a, b, x) => { const v = (c, k) => parseInt(c.slice(1 + k * 2, 3 + k * 2), 16); return `rgb(${[0, 1, 2].map((k) => Math.round(lerp(v(a, k), v(b, k), x))).join()})`; };
  function landscape(g, w, h, name) {
    const seed = [...name].reduce((n, ch) => Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261), r = (i) => rnd(seed % 977 + i * 3.7), [dark, mid, light] = PALETTES[(seed >>> 9) % PALETTES.length];
    const sky = g.createLinearGradient(0, 0, 0, h * .8); sky.addColorStop(0, dark); sky.addColorStop(.62, mid); sky.addColorStop(1, light); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff"; for (let i = 0; i < 90; i++) { g.globalAlpha = r(i + 400) * .6; const q = h * .0022 * (.5 + r(i + 500)); g.fillRect(r(i + 200) * w, r(i + 300) * h * .4, q, q); }
    g.globalAlpha = 1;
    const sx = w * (.5 + r(1) * .34), sy = h * (.26 + r(2) * .18), sr = h * (.035 + r(3) * .045);
    const halo = g.createRadialGradient(sx, sy, 0, sx, sy, h * .5); halo.addColorStop(0, "rgba(255,255,255,.75)"); halo.addColorStop(.2, "rgba(255,255,255,.28)"); halo.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = halo; g.fillRect(0, 0, w, h); g.fillStyle = light; g.beginPath(); g.arc(sx, sy, sr, 0, TAU); g.fill();
    const ridge = (k, x) => { let y = 0; for (let o = 0; o < 6; o++) y += Math.sin(x * (2.1 + k * .7) * 1.9 ** o + r(k * 10 + o) * 40) / 1.85 ** o; return h * (.5 + k * .115) - y * h * (.105 - k * .012); };
    for (let k = 0; k < 4; k++) {     // hills, each nearer and darker, with haze between them
      g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += Math.max(2, w / 500)) g.lineTo(x, ridge(k, x / w)); g.lineTo(w, h); g.closePath();
      const f = g.createLinearGradient(0, h * (.35 + k * .12), 0, h); f.addColorStop(0, mix(mid, dark, .2 + k * .25)); f.addColorStop(1, mix(k < 3 ? mid : dark, dark, .45 + k * .18)); g.fillStyle = f; g.fill();
      if (k === 1 && r(5) > .35) {    // a far tower
        const x = .56 + r(6) * .3, y = ridge(1, x), u = h * .016; g.fillStyle = mix(mid, dark, .62);
        for (const [dx, tall, wide] of [[-3.4, 5, 1.6], [0, 11, 2.2], [3, 7, 1.7]]) { g.fillRect(w * x + dx * u, y - tall * u, wide * u, (tall + 4) * u); g.beginPath(); g.moveTo(w * x + (dx - .5) * u, y - tall * u); g.lineTo(w * x + (dx + wide / 2) * u, y - (tall + 3.6) * u); g.lineTo(w * x + (dx + wide + .5) * u, y - tall * u); g.fill(); }
      }
    }
    const x = .66 + r(8) * .16, y = ridge(3, x) + h * .004, u = h * .0105, X = w * x; g.fillStyle = "#07080c";    // the hero, looking out over it
    g.beginPath(); g.arc(X, y - u * 7.4, u, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(X - u * .9, y - u * 6.3); g.lineTo(X + u * .9, y - u * 6.3); g.lineTo(X + u * .8, y); g.lineTo(X + u * .15, y); g.lineTo(X, y - u * 2.6); g.lineTo(X - u * .3, y); g.lineTo(X - u * .9, y); g.fill();
    g.beginPath(); g.moveTo(X - u * .7, y - u * 6.3); g.quadraticCurveTo(X - u * 3.4, y - u * 4, X - u * 4.2, y - u * 1.4); g.lineTo(X - u * .4, y - u * 2.2); g.fill();
    g.lineWidth = u * .28; g.strokeStyle = "#07080c"; g.beginPath(); g.moveTo(X + u * 1.7, y - u * 9); g.lineTo(X + u * 1.7, y); g.stroke();
  }
  const drawn = new Map();
  function picture(name, w, h) {
    const k = `${w}|${name}`;
    if (!drawn.has(k)) { const c = document.createElement("canvas"); c.width = w; c.height = h; landscape(c.getContext("2d"), w, h, name); drawn.set(k, c.toDataURL("image/jpeg", .86)); }
    return drawn.get(k);
  }
  const madeArt = (name) => (picks() && name ? picture(name, 256, 256) : "");
  const bigger = (src, size) => src.replace("/t_cover_small/", `/${size}/`);   // IGDB serves the same box art larger

  let feat = "";
  function feature(key) {
    if (!picks() || !S) return root.classList.remove("has-art");
    const tiles = $$("#myGames .my-game[data-mgid]"), games = gameGroups().map(forShelf).filter(Boolean), has = (k) => tiles.some((t) => t.dataset.mgid === k);
    if (!key && openKey && openKey !== feature.open && has(openKey)) key = openKey;      // the game opened last is the one shown
    if (openKey) feature.open = openKey;
    if (key) feat = key; else if (!has(feat)) feat = games.find((g) => g.playing && has(g.key))?.key || tiles[0]?.dataset.mgid || "";
    tiles.forEach((t) => t.classList.toggle("feat", t.dataset.mgid === feat));
    const g = games.find((x) => x.key === feat), hit = !g && findHits[0], game = g || hit;
    $("#hero").classList.toggle("empty", !game);
    if (game) {
      $("#heroName").textContent = g ? game.name : noGames(choice);
    }
    const src = game ? game.cover || "" : "", box = $("#skinBg .skin-art"), sharp = $("#skinBg .skin-sharp");
    const back = game ? `url("${src ? new URL(bigger(src, "t_720p"), location.href).href : picture(game.name, 1280, 720)}")` : "";
    if (box.dataset.src !== back) { box.dataset.src = back; box.style.backgroundImage = sharp.style.backgroundImage = back; box.parentElement.classList.remove("swap"); void box.offsetWidth; box.parentElement.classList.add("swap"); }
    root.classList.toggle("has-art", !!game); root.classList.toggle("box-art", !!src);
  }
  // Moving the highlight or the mouse over a game shows it.
  function look(el) {
    const shape = el?.matches?.(".hex-spot") && el;
    if (shape) { scrollTo(0, 0); $("#view-play").scrollTop = 0; }
    if (choosing) scene?.point(el?.dataset.shelf || null);
    else if (S.app_mode && !dialogOpen() && (shape || $(".hex-spot.held"))) held(shape || null);      // the highlight holds a shape like a finger does
    const t = picks() && el?.closest?.("#myGames .my-game[data-mgid]"); if (t && t.dataset.mgid !== feat) feature(t.dataset.mgid); }
  // Points at a game: it fills the screen, and the highlight waits on its tile. False = this look has no big picture.
  function select(key) {
    if (!picks()) return false;
    feature(key);
    const tile = $$("#myGames [data-mygame]").find((el) => el.dataset.mygame === key);
    if (S.app_mode) setVF(tile); else tile?.focus({ preventScroll: true });
    return true;
  }
  $("#myGames").addEventListener("pointerover", (e) => look(e.target));
  $("#myGames").addEventListener("focusin", (e) => look(e.target));
  const tellTime = () => { $("#skinClock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
  tellTime(); setInterval(tellTime, 15000);

  // ---------------------------------------------------------------- start-up scenes
  const font = (px, f = "Pixel AC", w = 600) => `${w} ${px}px "${f}", sans-serif`;
  // ---- GameCube: a unit cube rolling over the sides of a 3x3x3 block, seen from its near corner
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  function turnBy(v, axis, a) {     // about a unit axis
    const c = Math.cos(a), s = Math.sin(a), k = cross(axis, v), d = (axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2]) * (1 - c);
    return v.map((x, i) => x * c + k[i] * s + axis[i] * d);
  }
  const iso = ([x, y, z], u) => [(x - y) * .866 * u, ((x + y) / 2 - z) * u];
  const isoShade = (n, l) => { const k = l * (.42 + .5 * clamp(n[2]) + .3 * clamp(n[1]) + .08 * clamp(n[0])); return `rgb(${[122, 104, 236].map((c) => Math.min(255, c * k) | 0)})`; };
  function isoFace(g, pts, u, fill) { g.beginPath(); pts.forEach((p, k) => g[k ? "lineTo" : "moveTo"](...iso(p, u))); g.closePath(); g.fillStyle = fill; g.fill(); }
  function isoCube(g, at, half, turn, u, light) {
    CUBE.forEach((f, i) => { const n = turn(NORMAL[i]); if (n[0] + n[1] + n[2] <= .01) return;
      const pts = f.map((v) => turn(v).map((x, k) => at[k] + x * half)); isoFace(g, pts, u, isoShade(n, light)); g.strokeStyle = "rgba(226,221,255,.75)"; g.lineWidth = 1.5; g.stroke(); });
  }
  // The way round: along the far edges of the top, down and along the left side, then the right side and up.
  // Each step: the square's middle, the way it faces, the way the cube rolls next, and if that is over an edge.
  const CUBE_STEPS = (() => {
    const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], neg = (v) => v.map((x) => -x);
    let at = [2.5, .5, 3], n = Z, list = [];
    for (const [d, count, over] of [[neg(X), 2], [Y, 2], [Y, 1, true], [neg(Z), 2], [X, 2], [X, 1, true], [neg(Y), 2], [Z, 2], [Z, 1, true]]) for (let k = 0; k < count; k++) {
      list.push({ at, n, d, over });
      at = at.map((v, q) => v + (over ? (d[q] - n[q]) / 2 : d[q]));
      if (over) n = d;
    }
    return list;
  })();

  // Game Boy Advance and SP (the real SP starts the same way): the letters swoop in from the bottom right
  // in every colour, settle, and a glint runs along them. "tag" drops in after them.
  function flyIn(g, w, h, t, word, tag) {
    const px = Math.min(w / 10.5, h / 5), o = seg(t, .84, 1);
    g.globalAlpha = 1 - o; g.fillStyle = "#fbfcff"; g.fillRect(0, 0, w, h);
    g.font = font(px); g.textBaseline = "middle"; g.textAlign = "center";
    const wd = [...word].map((c) => g.measureText(c).width), all = wd.reduce((a, b) => a + b, 0); let x = w / 2 - all / 2;
    [...word].forEach((c, i) => {
      const p = seg(t, .03 + i * .02, .32 + i * .02), e = out(p), hx = x + wd[i] / 2; x += wd[i];
      const lx = lerp(w * 1.15, hx, e) - Math.sin(p * Math.PI) * w * .22, ly = lerp(h * 1.2, h / 2, e) - Math.sin(p * Math.PI) * h * .28, s = 1 + (1 - e) * 2.6, set = seg(t, .55 + i * .006, .68 + i * .006);
      g.save(); g.translate(lx, ly); g.scale(s, s); g.rotate((1 - e) * 1.6);
      g.fillStyle = `hsl(${(i * 24 + t * 700) % 360} 90% 52%)`; g.fillText(c, 0, 0); g.globalAlpha *= set; g.fillStyle = "#4a4fb5"; g.fillText(c, 0, 0); g.restore();
    });
    const s = seg(t, .6, .8); if (s > 0 && s < 1) { const sx = w / 2 + (s - .5) * all, r = px * .5 * Math.sin(s * Math.PI); g.fillStyle = "#fff"; g.strokeStyle = "#7d85d2"; g.lineWidth = 2; g.beginPath(); for (let n = 0; n < 8; n++) { const q = n % 2 ? r * .18 : r, a = n * TAU / 8; g[n ? "lineTo" : "moveTo"](sx + Math.cos(a) * q, h / 2 - px * .3 + Math.sin(a) * q); } g.closePath(); g.fill(); g.stroke(); }
    if (tag) { const p = seg(t, .6, .72); if (p) { g.save(); g.globalAlpha *= p; g.translate(w / 2 + all / 2 - px * .55, h / 2 + px * 1.02); const k = 1 + (1 - back(p)) * 1.5; g.scale(k, k); g.font = font(px * .8, "Pixel AC", 700); g.fillStyle = "#2f52d8"; g.fillText(tag, 0, 0); g.restore(); } }
  }

  // Each scene: [length in ms, when the app behind changes (0-1), draw(g, w, h, t)]
  const BOOT = {
    playstation: [2700, .6, (g, w, h, t) => {
      // Black; a soft blue light breathes in; dust streams in from both sides, meets, and opens onto the home screen.
      const cx = w / 2, cy = h * .5, R = Math.hypot(cx, cy), inA = io(seg(t, .02, .42)), open = seg(t, .56, 1);
      g.globalAlpha = 1 - io(seg(t, .6, .92)); g.fillStyle = "#000208"; g.fillRect(0, 0, w, h);
      const f = g.createRadialGradient(cx, cy, 0, cx, cy, R * (.35 + .75 * inA + open));
      f.addColorStop(0, `rgba(96,170,255,${.75 * inA})`); f.addColorStop(.3, `rgba(20,92,214,${.6 * inA})`); f.addColorStop(.7, `rgba(5,30,100,${.42 * inA})`); f.addColorStop(1, "rgba(0,2,10,0)");
      g.fillStyle = f; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 4; k++) {   // folds of light, like slow smoke
        g.beginPath(); for (let x = 0; x <= w; x += 14) g[x ? "lineTo" : "moveTo"](x, cy + Math.sin(x / w * (3 + k) + t * 5 + k * 1.7) * h * (.09 + k * .035) * (1 + open * 2) + (k - 1.5) * h * .06);
        g.lineTo(w, h); g.lineTo(0, h); g.closePath(); const q = g.createLinearGradient(0, cy - h * .2, 0, cy + h * .4); q.addColorStop(0, `rgba(150,205,255,${.13 * inA})`); q.addColorStop(1, "rgba(30,100,255,0)"); g.fillStyle = q; g.fill();
      }
      g.globalAlpha = 1 - seg(t, .86, 1);
      const fade = g.globalAlpha;
      for (let i = 0; i < 620; i++) {
        const side = i % 2 ? 1 : -1, z = .3 + rnd(i) * .7, p = clamp((t * 1.75 - rnd(i + 900) * .42) / .72), e = io(p);
        const wave = Math.sin(e * 5 + rnd(i + 40) * 1.6 + (side > 0 ? 0 : 2)) * h * .17 * (1 - e * .75);
        let x = cx + side * w * (.56 - .56 * e) + (rnd(i + 70) - .5) * w * .09, y = cy + wave + (rnd(i + 170) - .5) * h * .2 * (1 - .7 * e);
        const an = rnd(i + 333) * TAU, d = R * 1.35 * out(open) * z; x += Math.cos(an) * d; y += Math.sin(an) * d * .75;
        g.globalAlpha = fade * z * Math.min(1, p * 5) * (.6 + .4 * Math.sin(t * 60 + i)); g.fillStyle = i % 4 ? "#ffd99a" : "#fff";
        g.beginPath(); g.arc(x, y, z * h * .0032 * (1 + open * 1.4), 0, TAU); g.fill();
      }
      const fl = Math.sin(seg(t, .47, .68) * Math.PI); if (fl > 0) { g.globalAlpha = fl * .7; const q = g.createRadialGradient(cx, cy, 0, cx, cy, h * .5); q.addColorStop(0, "#fff"); q.addColorStop(.25, "rgba(255,226,170,.55)"); q.addColorStop(1, "rgba(120,180,255,0)"); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    }],
    xbox: [2100, .6, (g, w, h, t) => {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * .2, o = seg(t, .62, 1);
      const cut = Math.hypot(w, h) * .55 * inn(o);
      g.beginPath(); g.rect(0, 0, w, h); if (cut > 1) g.arc(cx, cy, cut, 0, TAU, true);
      const f = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(cx, cy)); const k = out(seg(t, 0, .5));
      f.addColorStop(0, `rgb(${lerp(6, 30, k)},${lerp(12, 158, k)},${lerp(7, 30, k)})`); f.addColorStop(1, `rgb(4,${lerp(8, 74, k)},5)`); g.fillStyle = f; g.fill();
      const z = lerp(2.6, 1, out(seg(t, .02, .5))) * (1 + inn(o) * 5), sweep = out(seg(t, .05, .55));
      g.globalAlpha = seg(t, .02, .2) * (1 - o); g.strokeStyle = "#fff"; g.lineCap = "round"; g.lineWidth = R * .09;
      for (let i = 0; i < 3; i++) { const s = i * TAU / 3 - 2.6 * (1 - sweep) * (i + 1) - Math.PI / 2; g.beginPath(); g.arc(cx, cy, R * z * (1 - i * .24), s, s + TAU * (.18 + .8 * sweep)); g.stroke(); }
      const s = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R); s.addColorStop(0, "rgba(255,255,255,.55)"); s.addColorStop(.6, "rgba(255,255,255,.05)");
      g.fillStyle = s; g.beginPath(); g.arc(cx, cy, R * z * .43, 0, TAU); g.fill();
      for (let i = 0; i < 3; i++) { g.globalAlpha = (1 - o) * seg(t, .3, .4) * (.35 + .65 * Math.max(0, Math.sin(t * 26 - i * 1.1))); g.fillStyle = "#fff"; g.beginPath(); g.arc(cx + (i - 1) * 26, cy + R * 1.75, 5, 0, TAU); g.fill(); }
    }],
    switch: [1700, .52, (g, w, h, t) => {
      // Two halves slide in, click together, and open again onto the home screen.
      const come = inn(seg(t, .04, .36)), kick = Math.sin(seg(t, .36, .5) * Math.PI) * 14, leave = io(seg(t, .58, 1));
      if (!leave) { g.fillStyle = "#2d2d2d"; g.fillRect(0, 0, w, h); }
      const y = kick;
      for (const side of [-1, 1]) {
        g.save(); g.translate(w / 2 + side * (w * .52 * (1 - come) + w * .53 * leave), y);
        g.fillStyle = side < 0 ? "#0ab9e6" : "#ff4b3a"; g.fillRect(side < 0 ? -w / 2 - 30 : 0, -40, w / 2 + 30, h + 80);
        g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(side < 0 ? -7 : 0, -40, 7, h + 80);
        const q = Math.min(w / 2, h) * .13, x = side * w / 4;
        g.fillStyle = "#26282c"; const sy = side < 0 ? h * .33 : h * .62; g.beginPath(); g.arc(x, sy, q, 0, TAU); g.fill(); g.fillStyle = "#3b3e44"; g.beginPath(); g.arc(x, sy - 3, q * .74, 0, TAU); g.fill();
        g.fillStyle = "#26282c"; const by = side < 0 ? h * .62 : h * .33; for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { g.beginPath(); g.arc(x + a * q * .82, by + b * q * .82, q * .34, 0, TAU); g.fill(); }
        g.fillRect(x + side * -q * 1.1 - q * .3, h * .16, q * .6, q * .16); if (side > 0) g.fillRect(x - q * 1.1 - q * .08, h * .16 - q * .22, q * .16, q * .6);
        g.restore();
      }
      const c = seg(t, .36, .56);
      if (c > 0 && c < 1) { g.strokeStyle = `rgba(255,255,255,${1 - c})`; g.lineWidth = 6; g.lineCap = "round"; for (const s of [-1, 1]) for (const a of [-.5, 0, .5]) { const r0 = 30 + 60 * out(c), r1 = r0 + 34; for (const [yy, d] of [[h * .5, s]]) { g.beginPath(); g.moveTo(w / 2 + d * Math.cos(a) * r0, yy + Math.sin(a) * r0); g.lineTo(w / 2 + d * Math.cos(a) * r1, yy + Math.sin(a) * r1); g.stroke(); } } }
    }],
    switch2: [2000, .62, (g, w, h, t) => {
      const come = seg(t, .05, .36), pull = come < .7 ? come * .55 : .385 + .615 * inn((come - .7) / .3), snap = seg(t, .36, .6), grow = io(seg(t, .6, .92));
      g.globalAlpha = 1 - seg(t, .84, 1); g.fillStyle = "#101013"; g.fillRect(0, 0, w, h);
      const u = Math.min(w / 6.2, h / 3.2), sw = u * 3.4, sh = u * 2, cx = w / 2, cy = h / 2, z = 1 + grow * (Math.max(w / sw, h / sh) - 1) * 1.15;
      g.save(); g.translate(cx, cy + Math.sin(snap * Math.PI) * 6); g.scale(z, z);
      for (const [s, col] of [[-1, "18,149,220"], [1, "240,84,58"]]) {
        const x = s * (sw / 2 + u * .36 + (1 - pull) * u * 1.4), gl = Math.sin(snap * Math.PI);
        g.shadowColor = `rgba(${col},.95)`; g.shadowBlur = 20 + 60 * gl; g.fillStyle = `rgb(${col})`; rr(g, x - u * .36, -sh / 2, u * .72, sh, u * .3); g.fill(); g.shadowBlur = 0;
        g.fillStyle = "#26272c"; rr(g, x - u * .36 + (s > 0 ? u * .09 : 0), -sh / 2, u * .63, sh, s < 0 ? [u * .3, u * .05, u * .05, u * .3] : [u * .05, u * .3, u * .3, u * .05]); g.fill();
        g.fillStyle = "#3d3f46"; g.beginPath(); g.arc(x, s * u * -.4 * -1 * -1, u * .19, 0, TAU); g.fill();
        g.fillStyle = "#4a4c54"; for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { g.beginPath(); g.arc(x + a * u * .16, s * u * .38 + b * u * .16, u * .065, 0, TAU); g.fill(); }
      }
      g.fillStyle = "#1b1c20"; rr(g, -sw / 2, -sh / 2, sw, sh, u * .1); g.fill();
      const l = out(seg(t, .4, .6)); g.fillStyle = `rgba(243,242,240,${l})`; rr(g, -sw / 2 + u * .1, -sh / 2 + u * .1, sw - u * .2, sh - u * .2, u * .05); g.fill();
      if (snap > 0 && !grow) for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, a = (rnd(i) - .5) * 2.4, d = out(snap) * u * (.5 + rnd(i + 9)); g.globalAlpha = 1 - snap; g.fillStyle = s < 0 ? "#1295dc" : "#f0543a"; g.beginPath(); g.arc(s * sw / 2 + s * Math.cos(a) * d * -.7, Math.sin(a) * d * 1.3, u * .04, 0, TAU); g.fill(); }
      g.restore();
    }],
    gamecube: [3300, .8, (g, w, h, t) => {
      // On black, a small cube drops in and rolls, edge over edge, round the three sides of an unseen block.
      // Every square it touches stays lit, so the block's outline appears; then a big cube drops into the middle.
      const u = Math.min(w, h) * .098, go = seg(t, .09, .62) * CUBE_STEPS.length, i = Math.min(CUBE_STEPS.length - 1, Math.floor(go)), done = go >= CUBE_STEPS.length;
      const join = io(seg(t, .62, .7)), land = seg(t, .64, .77), o = seg(t, .86, 1), knock = land >= 1 ? Math.sin(seg(t, .77, .84) * Math.PI * 4) * (1 - seg(t, .77, .84)) * u * .1 : 0;
      g.globalAlpha = 1 - o; g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
      const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, u * 6); glow.addColorStop(0, `rgba(96,78,220,${.45 * join})`); glow.addColorStop(1, "rgba(96,78,220,0)"); g.fillStyle = glow; g.fillRect(0, 0, w, h);
      g.translate(w / 2, h / 2 + knock); const z = 1 + inn(o) * 2.2; g.scale(z, z);
      const lit = t < .09 ? 0 : done ? CUBE_STEPS.length : i + 1;
      for (let n = 0; n < lit; n++) {
        const s = CUBE_STEPS[n], age = done ? 1 : clamp((go - n) / 1.6), half = lerp(.44, .505, join), a = s.d, b = cross(s.n, s.d);
        isoFace(g, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => s.at.map((v, k) => v + (a[k] * p + b[k] * q) * half)), u, isoShade(s.n, 1 + (1 - age) * .7));
      }
      if (!done) {
        const s = CUBE_STEPS[i], f = t < .09 ? 0 : go - i, turn = io(f) * (s.over ? Math.PI : Math.PI / 2), axis = cross(s.n, s.d), pivot = s.at.map((v, k) => v + s.d[k] * .5);
        const rel = turnBy(s.at.map((v, k) => v + s.n[k] * .5 - pivot[k]), axis, turn), fall = (1 - seg(t, 0, .075) ** 2) * 7;
        isoCube(g, pivot.map((v, k) => v + rel[k] + (k === 2 ? fall : 0)), .5, (v) => turnBy(v, axis, turn), u, 1.25);
      } else {
        // The last roll carries on as a leap to the middle, growing and turning as it drops in.
        const p = io(land), up = Math.sin(land * Math.PI) * 2.6, from = CUBE_STEPS[0].at, half = lerp(.5, .98, p);
        isoCube(g, [0, 1, 2].map((k) => lerp(from[k] + (k === 2 ? .5 : 0), 1.5, p) + (k === 2 ? up : 0)), half, (v) => turnBy(v, [0, 0, 1], p * Math.PI * 1.5), u, 1.2);
        const c = seg(t, .77, .88); if (c > 0 && c < 1) { g.strokeStyle = `rgba(214,208,255,${1 - c})`; g.lineWidth = 4; g.beginPath(); for (let n = 0; n < 6; n++) g[n ? "lineTo" : "moveTo"](Math.sin(n * TAU / 6) * u * (3 + 2.4 * out(c)), Math.cos(n * TAU / 6) * u * (3 + 2.4 * out(c))); g.closePath(); g.stroke(); }
      }
    }],
    n64: [2300, .74, (g, w, h, t) => {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h) * .15, join = back(seg(t, .08, .46)), fall = seg(t, .48, .6), o = seg(t, .8, 1);
      g.globalAlpha = 1 - o; const f = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(cx, cy)); f.addColorStop(0, "#4b4e5a"); f.addColorStop(1, "#0d0e11"); g.fillStyle = f; g.fillRect(0, 0, w, h);
      const lift = fall < 1 ? -Math.sin(seg(t, .3, .6) * Math.PI) * u * 1.2 : -Math.abs(Math.sin(seg(t, .6, .78) * Math.PI)) * u * .25;
      g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(cx, cy + u * 2.1, u * (1.7 + lift / u * .4), u * .28, 0, 0, TAU); g.fill();
      n64Block(g, cx, cy + lift, u * (1 + inn(o) * 1.5), .5 + (1 - join) * 1.6, .78 + (1 - out(seg(t, 0, .76))) * 11, join);
    }],
    gba: [2300, .72, (g, w, h, t) => flyIn(g, w, h, t, "GAME BOY ADVANCE")],
    gbasp: [3300, .84, (g, w, h, t) => {
      // The lid swings open, the lit screen comes up to fill the view, and the same letters fly in on it.
      const near = io(seg(t, .2, .36));
      if (near < 1) {
        const W = Math.min(w * .8, h * .5), H = W * .94, cx = w / 2, hinge = h * .5, a = io(seg(t, .03, .24)) * Math.PI, on = seg(t, .17, .27);
        const sw = W * .74, sh = sw / 1.5, sy = hinge - H * .5, z = lerp(1, Math.max(w / sw, h / sh) * 1.04, inn(near));
        g.fillStyle = "#070b1c"; g.fillRect(0, 0, w, h);
        g.save(); g.translate(w / 2, lerp(hinge, h / 2, near)); g.scale(z, z); g.translate(-cx, -lerp(hinge, sy, near));
        const lift = 1 - seg(t, 0, .06); g.translate(0, out(lift) * h * .1 - (1 - a / Math.PI) * H * .5);
        // base: shell, cross, two buttons, start and select, speaker
        const b = g.createLinearGradient(0, hinge, 0, hinge + H); b.addColorStop(0, "#5b7cf2"); b.addColorStop(1, "#1d339f"); g.fillStyle = b; rr(g, cx - W / 2, hinge, W, H, W * .07); g.fill();
        g.fillStyle = "rgba(9,18,70,.35)"; rr(g, cx - W * .46, hinge + H * .1, W * .92, H * .62, W * .06); g.fill();
        const q = W * .062, kx = cx - W * .29, ky = hinge + H * .36; g.fillStyle = "#c9cfdd"; rr(g, kx - q * 1.7, ky - q * .56, q * 3.4, q * 1.12, 4); g.fill(); rr(g, kx - q * .56, ky - q * 1.7, q * 1.12, q * 3.4, 4); g.fill();
        for (const [dx, dy] of [[.36, .29], [.2, .4]]) { g.beginPath(); g.arc(cx + W * dx, hinge + H * dy, q * .92, 0, TAU); g.fill(); }
        for (const dx of [-.07, .07]) { g.beginPath(); g.arc(cx + W * dx, hinge + H * .62, q * .4, 0, TAU); g.fill(); }
        g.fillStyle = "rgba(6,12,48,.7)"; for (let n = 0; n < 5; n++) { rr(g, cx - W * .012, hinge + H * (.2 + n * .06), W * .024, H * .03, 3); g.fill(); }
        // lid: turns about the hinge, wider while it points at us
        const at = (x, y) => { const p = 1 / (1 - Math.sin(a) * y * .3); return [cx + x * W * p, hinge + Math.cos(a) * y * H * p]; };
        const quad = (x0, y0, x1, y1, fill, r) => { g.fillStyle = g.strokeStyle = fill; g.lineJoin = "round"; g.lineWidth = r; g.beginPath(); const k = r / 2 / W; [[x0 + k, y0 + k], [x1 - k, y0 + k], [x1 - k, y1 - k], [x0 + k, y1 - k]].forEach((c, n) => g[n ? "lineTo" : "moveTo"](...at(...c))); g.closePath(); g.fill(); g.stroke(); };
        const inside = a > Math.PI / 2, l = .55 + .45 * Math.abs(Math.cos(a));
        quad(-.5, 0, .5, 1, inside ? shade(76, 106, 232, l) : shade(98, 130, 246, l), W * .1);
        if (inside) {
          quad(-.44, .1, .44, .93, "#14161c", W * .05);
          g.save(); g.shadowColor = "#dfeaff"; g.shadowBlur = 70 * on; const v = [lerp(38, 251, on), lerp(43, 252, on), lerp(54, 255, on)]; const k = sh / H / 2; quad(-.37, .5 - k, .37, .5 + k, `rgb(${v})`, 2); g.restore();
        } else { quad(-.42, .07, .42, .93, `rgba(255,255,255,${.1 * l})`, W * .06); }
        const hg = g.createLinearGradient(0, hinge - W * .05, 0, hinge + W * .05); hg.addColorStop(0, "#8ba4ff"); hg.addColorStop(1, "#1a2f94"); g.fillStyle = hg; rr(g, cx - W * .47, hinge - W * .045, W * .94, W * .09, W * .045); g.fill();
        g.fillStyle = "rgba(8,16,64,.45)"; for (const dx of [-.3, .3]) g.fillRect(cx + W * dx - 1, hinge - W * .045, 2, W * .09);
        g.restore();
      }
      if (t > .33) { g.globalAlpha = near < 1 ? seg(t, .33, .36) : 1; flyIn(g, w, h, seg(t, .33, 1), "GAME BOY ADVANCE", "SP"); }
    }],
    gbc: [2300, .74, (g, w, h, t) => {
      // Letters drop in one by one, in steps, while the colours run through them.
      const st = Math.floor(t * 34) / 34, word = "GAME BOY COLOR", px = Math.min(w / 9.5, h / 5), o = Math.floor(seg(t, .82, 1) * 8) / 8;
      g.save(); if (o) { g.beginPath(); for (let i = 0; i < 9; i++) g.rect(0, i * h / 8 + h / 8 * o, w, h / 8 * (1 - o) + 1); g.clip(); }
      g.fillStyle = "#f6f3e2"; g.fillRect(0, 0, w, h); g.font = font(px, "Pixel AC", 700); g.textBaseline = "middle"; g.textAlign = "center";
      const wd = [...word].map((c) => g.measureText(c).width), all = wd.reduce((a, b) => a + b, 0); let x = w / 2 - all / 2; const col = ["#d81e6a", "#7b3fa0", "#6fae1c", "#e0a800", "#0e93ad"];
      [...word].forEach((c, i) => { const hx = x + wd[i] / 2; x += wd[i]; const p = seg(st, .05 + i * .033, .15 + i * .033); if (!p) return; const y = h / 2 - (1 - p) * h * .5 - (p >= 1 ? 0 : 6);
        g.fillStyle = "rgba(23,32,43,.2)"; g.fillText(c, hx + 6, y + 6); g.fillStyle = i > 8 ? col[(i - 9 + (st < .7 ? Math.floor(st * 34) : 0)) % 5] : st < .66 ? col[(i + Math.floor(st * 34)) % 5] : "#17202b"; g.fillText(c, hx, y); });
      const s = seg(st, .6, .74); col.forEach((c, i) => { g.fillStyle = c; g.fillRect(w / 2 - all / 2 + all / 5 * i, h / 2 + px * .7, all / 5 * clamp(s * 5 - i), px * .12); });
      g.restore();
    }],
  };

  let playing = null;
  function boot(id) {
    playing?.end();
    if (!moving() || !BOOT[id] || document.hidden) { away(false); return apply(wanted()); }
    const [ms, swap, draw] = BOOT[id];
    const cv = document.createElement("canvas"); cv.id = "skinFx"; cv.setAttribute("aria-hidden", "true");
    const k = Math.min(1.5, devicePixelRatio || 1), w = innerWidth, h = innerHeight; cv.width = w * k; cv.height = h * k;
    const g = cv.getContext("2d");
    document.body.append(cv);
    let t0 = 0, done = false, swapped = false, raf = 0, guard = 0;
    const end = () => { if (done) return; done = true; away(false); cancelAnimationFrame(raf); clearTimeout(guard); cv.remove(); if (playing === me) playing = null; apply(wanted()); };
    const step = (now) => {
      t0 = t0 || now; const t = me.at ?? (now - t0) / ms;
      if (t >= 1) return end();
      g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, w, h); g.save(); draw(g, w, h, t); g.restore();
      if (t >= swap && !swapped) { swapped = true; me.hold = false; away(false); apply(wanted()); }
      raf = requestAnimationFrame(step);
    };
    const me = playing = { hold: root.classList.contains("travel"), end, at: undefined };
    guard = setTimeout(end, ms + 1500);   // a slow or covered window never stays behind the picture
    cv.addEventListener("click", end);
    document.fonts?.load(font(40)).catch(() => {});
    raf = requestAnimationFrame(step);
  }
  addEventListener("keydown", () => skip(), true);

  // ---------------------------------------------------------------- the game goes into the console
  // Each: the way it moves, the media (front layer order matters: it slides behind the console), the console.
  const pad = (id, x, y, w) => C.renderController(id).replace("<svg ", `<svg x="${x}" y="${y}" width="${w}" height="${w * 650 / 920}" `);
  const label = (cov, name, x, y, w, h, r = 4) => cov
    ? `<clipPath id="insClip"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath><image href="${esc(cov)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#insClip)"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#5560c8"/><foreignObject x="${x}" y="${y}" width="${w}" height="${h}"><div style="height:100%;display:grid;place-items:center;text-align:center;font:700 ${Math.max(10, Math.round(h / 6))}px/1.15 var(--head,var(--font));color:#fff;padding:4px;overflow:hidden">${esc(name)}</div></foreignObject>`;
  const screen = (x, y, w, h, cov, name) => `<g class="lit"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#eaf0ff"/>${cov ? `<image href="${esc(cov)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>` : `<foreignObject x="${x}" y="${y}" width="${w}" height="${h}"><div style="height:100%;display:grid;place-items:center;text-align:center;font:700 ${Math.round(Math.min(w, h) / 8)}px/1.2 var(--head,var(--font));color:#22254a;padding:6px;box-sizing:border-box">${esc(name)}</div></foreignObject>`}</g>`;
  function disc(cov, name, cx, cy, r) {
    return `<g class="media"><clipPath id="insDisc"><path d="M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0M${cx - r * .17} ${cy}a${r * .17} ${r * .17} 0 1 1 ${r * .34} 0a${r * .17} ${r * .17} 0 1 1 ${-r * .34} 0" clip-rule="evenodd"/></clipPath>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#insSheen)"/><g clip-path="url(#insDisc)">${cov ? `<image href="${esc(cov)}" x="${cx - r * .94}" y="${cy - r * .94}" width="${r * 1.88}" height="${r * 1.88}" preserveAspectRatio="xMidYMid slice"/>` : `<circle cx="${cx}" cy="${cy}" r="${r * .94}" fill="#33408f"/><text x="${cx}" y="${cy - r * .45}" text-anchor="middle" font-size="${r * .15}" font-weight="700" fill="#fff" ${`font-family="Open Sans AC, Segoe UI, sans-serif"`}>${esc(name.length > 20 ? `${name.slice(0, 19)}…` : name)}</text>`}
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#insSheen)" opacity=".28"/></g><circle cx="${cx}" cy="${cy}" r="${r * .22}" fill="#e6e9f2" stroke="#9aa0b4"/><circle cx="${cx}" cy="${cy}" r="${r * .1}" fill="#10131c"/></g>`;
  }
  const DEFS = `<defs><linearGradient id="insSheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6ff"/><stop offset=".3" stop-color="#a9b8ff"/><stop offset=".5" stop-color="#ffd7f1"/><stop offset=".7" stop-color="#b8fff0"/><stop offset="1" stop-color="#d7dcf0"/></linearGradient>
    <linearGradient id="insWhite" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfd5e2"/></linearGradient>
    <linearGradient id="insDark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4d57"/><stop offset="1" stop-color="#202227"/></linearGradient>
    <linearGradient id="insIndigo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d70dc"/><stop offset="1" stop-color="#3f348f"/></linearGradient>
    <clipPath id="insSlot"><rect x="0" y="262" width="780" height="500"/></clipPath></defs>`;
  const tablet = (dark) => `<g class="hw" style="--knock:6px"><rect x="180" y="210" width="420" height="250" rx="14" fill="#1d1e22"/><rect x="180" y="210" width="420" height="7" rx="3" fill="#3a3c43"/>
      <path d="M176 210v250h-46a52 52 0 0 1-52-52V262a52 52 0 0 1 52-52z" fill="${dark ? "#2b2c31" : "#0ab9e6"}"/><path d="M604 210v250h46a52 52 0 0 0 52-52V262a52 52 0 0 0-52-52z" fill="${dark ? "#2b2c31" : "#ff4b3a"}"/>
      ${dark ? `<rect x="170" y="210" width="8" height="250" fill="#1295dc"/><rect x="602" y="210" width="8" height="250" fill="#f0543a"/>` : ""}
      <g fill="#24262b"><circle cx="127" cy="280" r="26"/><circle cx="653" cy="372" r="26"/>${[[127, 365], [653, 285]].map(([x, y]) => [[0, -21], [21, 0], [0, 21], [-21, 0]].map(([a, b]) => `<circle cx="${x + a}" cy="${y + b}" r="9.5"/>`).join("")).join("")}</g>
      <g fill="${dark ? "#5b5d66" : "#3b3e44"}"><circle cx="127" cy="278" r="18"/><circle cx="653" cy="370" r="18"/></g><rect x="204" y="234" width="372" height="202" rx="3" fill="#08090b"/>`;
  const SCENES = {
    gba: (c, n) => ["goDown", `<g class="media"><path d="M300 78h180a8 8 0 0 1 8 8v110H292V86a8 8 0 0 1 8-8z" fill="#8b8f9b"/><path d="M300 78h180a8 8 0 0 1 8 8v8H292v-8a8 8 0 0 1 8-8z" fill="#aeb2bd"/>${label(c, n, 308, 98, 164, 74)}</g>
      <g class="hw">${pad("gba", 40, 90, 700)}${screen(40 + 147 / 490 * 700 + 3, 90 + 96 / 490 * 700 + 3, 276, 183, c, n)}</g>`],
    gbasp: (c, n) => ["goUp", `<g class="media"><path d="M314 520h152v96a8 8 0 0 1-8 8H322a8 8 0 0 1-8-8z" fill="#8b8f9b"/>${label(c, n, 326, 550, 128, 60)}</g>
      <g class="hw" style="--knock:-7px">${pad("gbasp", 20, 24, 740)}${screen(20 + 181 / 490 * 740 + 2, 24 + 29 / 490 * 740 + 2, 194, 132, c, n)}</g>`],
    gbc: (c, n) => ["goDown", `<g class="media"><path d="M326 40h128a7 7 0 0 1 7 7v150H319V47a7 7 0 0 1 7-7z" fill="#6b4aa0" opacity=".96"/><path d="M335 46h110M335 52h110" stroke="#8f6fc4" stroke-width="3"/>${label(c, n, 333, 62, 114, 92)}</g>
      <g class="hw">${pad("gbc", 40, 110, 700)}${screen(40 + 192 / 490 * 700 + 2, 110 + 41 / 490 * 700 + 2, 148, 136, c, n)}</g>`],
    n64: (c, n) => ["goDown", `<path d="M250 282h280v44H250z" fill="#0b0c0e"/>
      <g class="media"><path d="M272 150c0-26 236-26 236 0v170H272z" fill="#9a9da6"/><path d="M272 150c0-26 236-26 236 0v9c0-24-236-24-236 0z" fill="#c2c5cd"/>${label(c, n, 304, 164, 172, 106)}</g>
      <g class="hw"><path d="M120 330c40-34 100-44 132-34v26c60 16 216 16 276 0v-26c32-10 92 0 132 34l34 96c4 16-6 26-22 26H108c-16 0-26-10-22-26z" fill="url(#insDark)"/>
      <path d="M252 296v26c60 16 216 16 276 0v-26c-60 14-216 14-276 0z" fill="#17181b"/><path d="M100 414h580l6 16c2 14-6 22-20 22H114c-14 0-22-8-20-22z" fill="#2b2d33"/>
      ${[230, 336, 444, 550].map((x) => `<g><circle cx="${x}" cy="426" r="16" fill="#101114"/><circle cx="${x}" cy="426" r="7" fill="#4a4d57"/></g>`).join("")}
      <rect x="196" y="350" width="62" height="22" rx="8" fill="#5a5d68"/><rect x="522" y="350" width="62" height="22" rx="8" fill="#5a5d68"/><path d="M140 452h64l-8 16h-50zM576 452h64l-6 16h-50z" fill="#1a1b1f"/>
      <circle cx="390" cy="386" r="6" fill="#401010"/><circle class="lit" cx="390" cy="386" r="6" fill="#ff4a3a" style="filter:drop-shadow(0 0 10px #ff4a3a)"/></g>`],
    gamecube: (c, n) => ["goSpindle", `<g class="hw"><rect x="336" y="70" width="108" height="46" rx="14" fill="none" stroke="#5a4fb8" stroke-width="16"/><rect x="200" y="100" width="380" height="370" rx="30" fill="url(#insIndigo)"/><rect x="200" y="100" width="380" height="370" rx="30" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="3"/>
      <circle cx="390" cy="262" r="136" fill="#2b2370"/><circle cx="390" cy="262" r="124" fill="#17123f"/><circle cx="390" cy="262" r="20" fill="#8d87b8"/></g>
      ${disc(c, n, 390, 262, 100)}
      <g class="lid"><circle cx="390" cy="262" r="134" fill="url(#insIndigo)" fill-opacity=".9" stroke="rgba(255,255,255,.4)" stroke-width="3"/><circle cx="390" cy="262" r="62" fill="#15161c"/><circle cx="390" cy="262" r="62" fill="none" stroke="#a49bf0" stroke-width="3"/>
        <path d="M390 226l32 18v36l-32 18-32-18v-36z" fill="none" stroke="#a49bf0" stroke-width="5"/><path d="M358 244l32 18 32-18M390 262v36" fill="none" stroke="#a49bf0" stroke-width="5"/></g>
      <g><circle cx="256" cy="434" r="15" fill="#9d94e6"/><circle cx="524" cy="434" r="15" fill="#9d94e6"/><rect x="368" y="428" width="44" height="12" rx="6" fill="#35200a"/><rect class="lit" x="368" y="428" width="44" height="12" rx="6" fill="#ffab2e" style="filter:drop-shadow(0 0 12px #ffab2e)"/></g>`],
    playstation: (c, n) => ["goSlot", `<g class="hw"><path d="M98 212C200 190 580 190 684 206V322C580 342 200 342 98 318z" fill="#0b0d12"/><path d="M98 212C200 190 580 190 684 206v26C580 218 200 218 98 236z" fill="#20242e"/>
      <path class="lit" d="M96 214C200 192 580 192 686 208M96 316C200 340 580 340 686 320" fill="none" stroke="#6fc0ff" stroke-width="7" style="filter:drop-shadow(0 0 14px #2f8dff)"/>
      <path d="M46 214C150 146 620 142 738 196c-8 8-22 12-52 12C580 190 200 190 98 214c-24 6-44 6-52 0z" fill="url(#insWhite)"/><path d="M46 320C150 388 620 392 738 336c-8-8-22-12-52-14C580 342 200 342 98 318c-24-6-44-4-52 2z" fill="url(#insWhite)"/>
      <path d="M46 214C150 146 620 142 738 196" fill="none" stroke="#fff" stroke-width="2"/><rect x="238" y="259" width="304" height="7" rx="3.5" fill="#000" stroke="#4a5162"/><rect x="592" y="254" width="30" height="7" rx="3" fill="#343a48"/><rect x="592" y="272" width="16" height="7" rx="3.5" fill="#343a48"/></g>
      <g clip-path="url(#insSlot)">${disc(c, n, 390, 400, 138)}</g>`],
    xbox: (c, n) => ["goSlot", `<g class="hw"><path d="M90 196h600l22 28H68z" fill="#33373a"/><rect x="68" y="224" width="644" height="116" rx="4" fill="#0f1112"/><path d="M390 224h322v116H390z" fill="#1c1f21"/><path d="M68 224h644" stroke="#565c60" stroke-width="2"/>
      <rect x="200" y="258" width="380" height="7" rx="3" fill="#000" stroke="#444a4e"/><circle cx="660" cy="302" r="13" fill="#24282a"/><circle class="lit" cx="660" cy="302" r="13" fill="#fff" style="filter:drop-shadow(0 0 14px #7dff70)"/><rect x="92" y="340" width="90" height="8" fill="#08090a"/><rect x="598" y="340" width="90" height="8" fill="#08090a"/></g>
      <g clip-path="url(#insSlot)">${disc(c, n, 390, 400, 138)}</g>`],
    switch: (c, n) => ["goCard", `<g class="media"><path d="M462 128h64a8 8 0 0 1 8 8v98h-80V136a8 8 0 0 1 8-8z" fill="#33353b"/>${label(c, n, 461, 137, 66, 62)}</g>${tablet(false)}${screen(204, 234, 372, 202, c, n)}</g>`],
    switch2: (c, n) => ["goCard", `<g class="media"><path d="M462 128h64a8 8 0 0 1 8 8v98h-80V136a8 8 0 0 1 8-8z" fill="#c22b22"/>${label(c, n, 461, 137, 66, 62)}</g>${tablet(true)}${screen(204, 234, 372, 202, c, n)}</g>`],
  };

  // Shows the game going in, then opens it just as it clicks home. "launch" does the real work;
  // its answer comes back from here. With animations off, or if the scene is skipped, it opens at once.
  async function insert(game, launch) {
    const p = game.chosen || game.profiles[0], id = fits(choice, p) ? choice : p.consoles[0] || game.console, scene = SCENES[id];
    if (!scene || !moving()) { const r = await launch(); opened(r, id); return r; }
    playing?.end();
    apply(id);
    const [go, svg] = scene(game.cover || "", game.name);
    const el = document.createElement("div");
    el.className = `insert ${["gba", "gbasp", "gbc"].includes(id) ? "shell-page" : ""}`;
    el.innerHTML = `<svg class="scene" viewBox="0 ${go === "goUp" ? 10 : -100} 780 740" style="--go:${go}" aria-hidden="true">${DEFS}${svg}</svg><p role="status">Starting ${esc(game.name)}</p>`;
    document.body.append(el);
    let go1;
    const clicked = new Promise((ok) => { go1 = ok; });
    const timer = setTimeout(go1, 1450);
    const me = playing = { end: () => { clearTimeout(timer); go1(); el.remove(); if (playing === me) playing = null; } };
    el.addEventListener("click", me.end);
    try {
      await clicked;
      const seen = new Promise((ok) => setTimeout(ok, el.isConnected ? 900 : 0));
      const r = await launch();
      opened(r, id);
      if (r.ok) await seen;
      return r;
    } finally {
      el.classList.add("out");
      setTimeout(me.end, 300);
      apply(wanted());
    }
  }
  function opened(r, id) { if (r?.ok) { launched = id; if (choice && choice !== id) { choice = id; store.set("skin", id); pickConsole(id); } } }
  function skip(intro) { if (!intro || playing?.intro) playing?.end(); }
  $("#ever").addEventListener("click", () => skip());
  $("#playIntro").addEventListener("click", () => { choice = ""; launched = ""; store.set("skin", ""); pickConsole(""); window.show("play"); open("story"); });
  if (!INTRO) $("#playIntro").closest(".toggle-row").remove();

  // ---------------------------------------------------------------- Settings > Console animations
  $("#setMotion").checked = store.get("skinMotion") !== "off";
  root.classList.toggle("still", !moving());
  $("#setMotion").addEventListener("change", (e) => { store.set("skinMotion", e.target.checked ? "on" : "off"); root.classList.toggle("still", !moving()); ambient(); });
  reduced.addEventListener?.("change", ambient);

  const keep = (on) => { try { scene?.keep?.(on); } catch { /* still pictures have nothing to keep moving */ } };
  return { keep, icon, enter, after, say, featured: () => (picks() && root.dataset.page === "play" && choice ? feat : ""), hex, closeHex, settle, get choice() { return choice; }, sync, picks, madeArt, feature, look, select, choose, insert, skip, boot, open, mark, load, SCENES, BOOT, get skin() { return skin; }, get playing() { return playing; }, get scene() { return scene; } };
})();
