// "Walk me through", top right of every page: a short menu of demos for that page, each one
// playing the real steps on the real page with a line or two on what is happening and why.
// Demos work on a copy of the profile: nothing is saved, and everything is put back when they
// end. Steps that would cost money or use the camera (research, reading the controls screen,
// calibrating) are shown and explained, never started. All of it works by voice
// ("controller", then move and "select"; "help" opens the menu for the page you are on).

(() => {
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const q = (s) => document.querySelector(s);
  const click = (el) => el && el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const freeWord = (list) => list.find((w) => !allWords().has(w)) || "demo";
  const waitFor = async (sel, ms = 2500) => { for (let t = 0; t < ms; t += 100) { const el = q(sel); if (el) return el; await sleep(100); } return null; };

  // A step: { t: title, d: what and why, go: page, tab: Controls tab, el: what to highlight,
  //           click, type: text to type into el, enter, change, run: custom async action, hold: ms }
  const DEMOS = {
    play: [
      { id: "tour", title: "How it all fits together", steps: () => [
        { t: "Find a game", d: "Search any game. The app offers only the platforms it came out on, and the real controller for each.", go: "play", el: "#findGame",
          run: async () => { const i = q("#findGame"); await spot(i); await typeInto(i, "zelda"); i.dispatchEvent(new Event("input", { bubbles: true })); await sleep(1100); return q("#findResults") || i; } },
        { t: "My Games", d: "The games whose file is on this computer. Its Play button starts it in mGBA; its Profiles button opens its profiles.", go: "play", el: "#myGames",
          run: async () => { const i = q("#findGame"); if (i) { await glide(0, 400); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); await sleep(200); } const m = q("#myGames"); await spot(m); return m; } },
        { t: "Profiles", d: "Tapping a game opens its profiles: one per player or set-up. The one in use is green.", el: "#profileGrid",
          run: async () => { const g = q("#myGames [data-mgprof]");
            if (!g) { await goPage("profiles"); return q("#profileGrid"); }   // no games yet: the Profiles page itself
            await spot(g); await sleep(700); await fadeSwap(() => click(g)); return q("#profileGrid"); } },
        { t: "Controls", d: "Click a button on the picture, then give it the word the player says. Its settings open right underneath.", go: "controls", tab: "button",
          run: async () => { const el = q('#editPad .btn[data-btn="A"]') || q("#editPad .btn"); if (!(picked && selected === el?.dataset.btn)) click(el); await sleep(700); return q("#view-controls .inspector") || el; } },
        { t: "Combos", d: "One word for moves that need several buttons, together or in order. Preview plays it on the picture.", go: "combos",
          run: async () => { const b = q("#comboLib [data-preview]"); if (b) { click(b); await sleep(1400); } return q("#comboStage.floating") || q("#comboLib"); } },
        { t: "Calibrate", d: "Fit the app to the player: pick the microphone, train the voice for two minutes, and set up face and head if wanted.", go: "calibrate", el: "#trainBody",
          run: async () => { q("#comboStop") && click(q("#comboStop")); return q("#trainBody"); } },
        { t: "Play", d: "Back on Play, Now playing shows the game in use. Its controller lights up each button as the player speaks.", go: "play", el: "#nowPlaying",
          run: async () => { lastPad = { down: ["A"], held: [], repeating: null }; paintPad(); await sleep(900); lastPad = { down: [], held: [], repeating: null }; paintPad(); return q("#nowPlaying"); } },
      ] },
      { id: "play", title: "Play by voice", steps: () => [
        { t: "Start listening", d: "This big button turns the microphone on and off. Green means it is listening.", go: "play", el: "#listenBtn" },
        { t: "Say a word", d: "When the player says a word, its button lights up on the Now playing controller.", el: "#nowPlaying",
          // Shown on the picture only: a real word would press the game's button, and while steering
          // the app by voice it would move the highlight instead of lighting anything.
          run: async () => { const btn = Object.values(draft.buttons || {})[0] || "A"; lastPad = { down: [btn], held: [], repeating: null }; paintPad(); await sleep(900);
            lastPad = { down: [], held: [btn], repeating: null }; paintPad(); return q("#playPad"); } },
        { t: "Stop everything", d: "Saying “stop” lets go of every held button at once.", el: "#playPad",
          run: async () => { await sleep(700); lastPad = { down: [], held: [], repeating: null }; paintPad(); return q("#playPad"); } },
        { t: "Other consoles", d: "Choose a console here: the app takes on its look, shows only its games, and finds new games for it.", el: "#shelfCard" },
      ] },
    ],
    controls: [
      { id: "learn", title: "Read the game's own controls", steps: () => [
        { t: "The picture section", d: "At the bottom of Controls. It reads the game's controls screen so you don't have to type every button.", go: "controls", el: "#learnCard", run: async () => { window.setLearnOpen?.(true, true); return document.querySelector("#learnCard"); } },
        { t: "Pick the game window or a photo", d: "Open the controls screen in the game, then pick its window here, or take a photo of the screen.", el: "#lwin, #lphoto, #tab-learn" },
        { t: "Read it", d: "Read controls sends the picture to the AI reader (the admin chooses which). It is not started in this demo.", el: "#lgrab, #tab-learn" },
        { t: "Check, then save", d: "You see each button with its action, words and combo ideas. Untick anything wrong, then save. Nothing changes until you do.", el: "#tab-learn" },
      ] },
      { id: "word", title: "Give a button a word", steps: () => {
        const word = freeWord(["leap", "hop", "bounce", "demo"]);
        const hold = freeWord(["charge", "grab", "brace", "clutch"]);
        return [
          { t: "Click a button", d: "Click it on the controller picture (or pick it from the row below). Only the buttons this controller really has are shown.", go: "controls", tab: "button",
            run: async () => { const el = q('#editPad .btn[data-btn="A"]') || q('[data-pick="A"]'); if (!(picked && selected === "A")) click(el); await sleep(300); return el; } },
          { t: "Add the word", d: `Type or say the word, then Enter. Short, distinct words work best: here “${word}”.`, el: "#addWord", type: word, enter: true },
          { t: "Ways to press it", d: "Swipe between Press, Hold, Repeat and Toggle. Each has its own words, timing and, for Hold and Repeat, words that end it. “hold a”, “repeat a” and “toggle a” work from the start (Special).", el: ".way-tabs",
            run: async () => { await spot(q(".way-tabs")); await sleep(700); click(q('[data-waytab="hold"]')); await sleep(700); return q('[data-way="hold"]'); } },
          { t: "A word that holds it", d: `Type “${hold}” under Hold: now “${word}” presses the button and “${hold}” holds it. Words for every button, like “hold a”, show here too.`, el: '[data-wayword="hold"]', type: hold, enter: true, run: async () => q('[data-way="hold"]') },
          { t: "Say what it does", d: "A short name like “Jump”. It shows on the Play page and helps the combo ideas.", el: "#labelInput", type: "Jump", change: true },
        ];
      } },
      { id: "face", title: "Map face movements", steps: () => [
        { t: "Face tab", d: "What the player's face and head press in this game. Changes save by themselves.", go: "controls", tab: "face", el: "#tab-face" },
        { t: "Head moves the stick", d: "Turning the head steers the left stick. You can switch it to the D-pad or turn it off.", el: "#tab-face" },
        { t: "Each movement, one button", d: "Pick a movement (a half smile, raised eyebrows…) and the button it presses. After a change, calibrate that movement on the Calibrate page.", el: "#tab-face" },
      ] },
    ],
    combos: [
      { id: "combo", title: "Make a combo", steps: () => {
        const word = freeWord(["dash", "lunge", "zoom", "demo"]);
        return [
          { t: "New combo", d: "Opens the combo builder at the top of this page.", go: "combos", el: "#newComboBtn", click: true, after: "#comboWord" },
          { t: "The word to say", d: `The player says this one word to fire the whole combo: “${word}”.`, el: "#comboWord", type: word },
          { t: "Together, held or in order", d: "Together = pressed at the same moment. Held = kept down until “stop”. Sequence = one after another, with timing.", el: '[data-combomode="tap"]', click: true },
          { t: "Pick the buttons", d: "Tap each button that belongs in the combo. They light up when picked.",
            run: async () => { for (const b of ["B", "DPAD_RIGHT"]) { const el = q(`[data-combobtn="${b}"]`); if (!el) continue; await spot(el); await sleep(700); click(el); await sleep(400); } return q('[data-combobtn="B"]'); } },
          { t: "Add it", d: "Adds it to the library, then plays the preview so you can see the buttons.",
            run: async () => { click(q("#addCombo")); await sleep(600); return q(`#comboLib .lib-card[data-word="${word}"]`); }, hold: 3600 },
        ];
      } },
      { id: "sequence", title: "Make a timed sequence", steps: () => {
        const word = freeWord(["spin", "flurry", "triple", "demo"]);
        return [
          { t: "New combo", d: "Sequences are for moves like a spin attack: directions then a button, quickly.", go: "combos", el: "#newComboBtn", click: true, after: "#comboWord" },
          { t: "Name it", d: `The word: “${word}”.`, el: "#comboWord", type: word },
          { t: "Choose Sequence", d: "Each step is pressed in order, with a short gap.", el: '[data-combomode="sequence"]', click: true },
          { t: "Build the steps", d: "Pick the buttons for a step, choose how long to hold them and how many presses, then Add step. Waits leave a gap. Every step can be made longer or shorter, moved, copied or removed.",
            run: async () => { for (const b of ["DPAD_LEFT", "DPAD_DOWN", "DPAD_RIGHT", "B"]) { const el = q(`[data-combobtn="${b}"]`); if (!el) continue; await spot(el); await sleep(450); click(el); await sleep(250); const add = q("#addStep"); await spot(add); await sleep(350); click(add); await sleep(350); } return q("#addStep"); } },
          { t: "Add and preview", d: "The preview plays each step on the controller, slowed down so it's easy to follow.",
            run: async () => { click(q("#addCombo")); await sleep(600); return q(`#comboLib .lib-card[data-word="${word}"]`); }, hold: 5200 },
        ];
      } },
      { id: "preview", title: "Preview and try a combo", steps: () => {
        const w = Object.keys(draft.combos || {})[0];
        if (!w) return [{ t: "No combos yet", d: "Make one first with “Make a combo”.", go: "combos", el: "#newComboBtn" }];
        return [
          { t: "Preview", d: "Plays the combo on the picture: which buttons, in what order, how long. Nothing is sent to the game.", go: "combos", el: `.lib-card[data-word="${w}"] [data-preview]`,
            run: async () => { previewCombo(w); return q(`.lib-card[data-word="${w}"]`); }, hold: 3600 },
        ];
      } },
      { id: "recs", title: "Explore new combos", steps: () => [
        { t: "Explore New Combos", d: "At the bottom of Combos. For each game, the app researches its tricky controls and suggests combos that fit how this player plays (voice, face, words already set).", go: "combos", el: "#comboLib .recs, #recsRefresh" },
        { t: "Research", d: "Runs once when a game is picked, and again when you press this. Not started in the demo.", el: "#recsRefresh" },
        { t: "Add the ones you like", d: "Each idea says why it helps. Add puts it in the library; you can change or remove it later.", el: "[data-addrec], #comboLib .recs" },
      ] },
    ],
    profiles: [
      { id: "new", title: "Set up a new game", steps: () => [
        { t: "Find a game", d: "Search every game by name. The arrows beside the controller show one console's games.", go: "play", el: "#findGame",
          run: async () => { const i = q("#findGame"); await spot(i); await typeInto(i, "minish"); i.dispatchEvent(new Event("input", { bubbles: true })); await sleep(1100); return i; } },
        { t: "Pick it", d: "Choosing the game asks only for the platforms it is really on.",
          run: async () => { const r = await waitFor("[data-findgame]"); await spot(r); await sleep(700); click(r); return waitFor("#dialogBody [data-pplat], #gpDone"); } },
        { t: "The real controller", d: "Only controllers made for that platform. For mGBA games it shows the console's own buttons; the app maps them in mGBA for you.", el: "#dialogBody .console-tiles, #dialogBody" },
        { t: "Add", d: "Adds it to My Games and opens its profile. The demo stops here, so nothing is added.", el: "#gpDone, #dialogBody" },
      ] },
      { id: "switch", title: "Switch to another game", steps: () => [
        { t: "My Games", d: "The games whose file is on this computer, with their controller.", go: "play", el: "#myGames" },
        { t: "Play a game", d: "Choose Play: its cartridge goes in, its profile is used and mGBA opens it. Profiles shows every profile for it.", el: "#myGames [data-mygame]" },
        { t: "Pick a profile", d: "Use switches to it. Add profile copies the one in use; Delete removes one.", go: "profiles", el: "#profileGrid" },
        { t: "From any page", d: "The profile button at the top opens this game's profiles.", el: "#profileBtn" },
      ] },
    ],
    calibrate: [
      { id: "mic", title: "Tune the microphone", steps: () => [
        { t: "Pick the microphone", d: "Use the headset if there is one. The bars should reach the middle when the player talks normally.", go: "calibrate", el: "#micSelect" },
        { t: "Timing", d: "How long a word must be heard before it presses, and how long a press lasts. Raise the wait if buttons fire by mistake.", el: "#timing" },
      ] },
      { id: "train", title: "Train the voice", steps: () => [
        { t: "Voice training", d: "About two minutes: the app shows each word and the player says it. It learns their timing and flags words it mishears.", go: "calibrate", el: "#trainBody" },
        { t: "Start", d: "Start training begins. Not started in the demo.", el: "#tStart, #trainBody" },
        { t: "Results", d: "Words it often gets wrong are marked; swap them for clearer words on the Controls page.", el: "#trainBody" },
      ] },
      { id: "face", title: "Set up face and head", steps: () => [
        { t: "Camera", d: "A phone works: plug it in by USB as a webcam, or use DroidCam over Wi-Fi. Eye level, an arm's length away.", go: "calibrate", el: "#faceCamera, #faceCard" },
        { t: "Calibrate", d: "About two minutes, once per player: relax, turn the head each way, then make each face movement. Not started in the demo.", el: "#faceCalBtn, #faceCard" },
        { t: "Turn on", d: "Then the head steers and face movements press buttons. Voice keeps working alongside.", el: "#faceOn, #faceCard" },
      ] },
    ],
    settings: [
      { id: "voice", title: "Use the whole app by voice", steps: () => [
        { t: "Say “controller”", d: "A blue highlight appears and the voice now steers the app instead of the game.", go: "settings", el: '[data-action="appmode"]' },
        { t: "Move and select", d: "Up, down, left, right or next to move; select to press; back to close. Page names jump straight there.", el: "#hfWord" },
        { t: "Text boxes", d: "Select a text box, speak, then say “done”. “Delete” removes the last word.", el: "#hfWord" },
        { t: "Say “game”", d: "Back to playing: words press buttons again.", el: '[data-action="appmode"]' },
      ] },
    ],
    admin: [
      { id: "admin", title: "Admin set-up", steps: () => [
        { t: "Admin only", d: "Keys, updates and the driver live here, out of the player's way. The app always opens in the player's view.", go: "admin", el: "#adminKeys" },
        { t: "AI keys", d: "Choose Groq (free) or Claude and paste the key. It is kept on this computer only.", el: "#adminKeys" },
        { t: "PIN", d: "Optional: a PIN stops the player opening Admin by accident.", el: "#newPin" },
        { t: "Lock", d: "Back to the player's view.", el: "#adminLock" },
      ] },
    ],
  };

  // ---- the "Walk me through" button and its menu ------------------------------------------
  function placeButtons() {
    for (const view of Object.keys(DEMOS)) {
      const sec = q(`#view-${view}`);
      if (!sec || sec.querySelector(".walk-btn")) continue;
      const btn = document.createElement("button");
      btn.className = "ghost-btn small walk-btn";
      btn.dataset.guidemenu = view;
      btn.setAttribute("aria-label", "Walk me through: pick a demo");
      btn.innerHTML = `<span class="walk-play">▶</span> Walk me through`;
      const findH = sec.querySelector(".find-title > h2");   // Play: under the "Find a game" header
      if (findH) { findH.after(btn); continue; }
      const head = sec.querySelector(":scope > .page-head") || sec.querySelector(".stage-head");
      if (!head) { sec.prepend(btn); continue; }
      // Always the top right corner of the page header; the page's other buttons go on the row below.
      if (head.classList.contains("page-head")) { head.classList.add("has-walk"); head.insertBefore(btn, head.children[1] || null); continue; }
      const kids = [...head.children];
      if (kids.length > 1) {
        const last = kids[kids.length - 1];
        if (last.classList.contains("row")) last.prepend(btn);
        else { const row = document.createElement("div"); row.className = "row gap head-actions"; last.replaceWith(row); row.append(btn, last); }
      } else head.append(btn);
    }
  }
  function closeMenu() { const m = q("#walkMenu"); if (!m) return; m.remove(); afterOverlay(); }
  function openMenu(view, anchor) {
    closeMenu();
    const list = DEMOS[view] || [];
    if (list.length === 1) return startDemo(view, list[0].id);
    const m = document.createElement("div");
    m.id = "walkMenu";
    m.className = "walk-menu";
    m.setAttribute("role", "menu");
    m.innerHTML = `<div class="eyebrow">Show me how to…</div>${list.map((d) => `<button class="walk-item" role="menuitem" data-demo="${view}:${d.id}">▶ ${esc(d.title)}</button>`).join("")}
      <button class="walk-item muted" data-walkclose>Close</button>`;
    document.body.append(m);
    const r = (anchor || q(`#view-${view} .walk-btn`))?.getBoundingClientRect();
    if (r && innerWidth > 760) { m.style.top = `${r.bottom + 8}px`; m.style.right = `${Math.max(12, innerWidth - r.right)}px`; }
    if (S?.app_mode) setVF(m.querySelector(".walk-item"));
  }
  function afterOverlay() { if (S?.app_mode) { setVF(null); ensureVF(); } }

  // ---- the demo ------------------------------------------------------------------------
  let tour = null;
  function bubble(n, total, title, text, name) {
    let b = q("#tourBubble");
    if (!b) {
      b = document.createElement("div");
      b.id = "tourBubble";
      b.className = "tour-bubble";
      b.setAttribute("role", "status");
      b.setAttribute("aria-live", "polite");
      document.body.append(b);
    }
    b.innerHTML = `<div class="tour-count">${esc(name)} · step ${n} of ${total} · nothing is saved</div><b>${esc(title)} <small class="muted">${n}/${total}</small></b><span>${esc(text)}</span>
      <div class="row gap"><button class="ghost-btn small" id="tourStop">Stop</button></div>`;
    // Steering by voice: the highlight sits on Stop, so "select" (or "back") ends the demo.
    if (S?.app_mode) setVF(b.querySelector("#tourStop"));
  }
  // Smooth movement: the page glides (eased) to what is shown, and only when it is not already in
  // view; page changes fade; the help box moves only when it would really cover something.
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function glide(y, ms = 650) {
    const from = scrollY, to = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
    if (calm || Math.abs(to - from) < 4) { scrollTo(0, to); return Promise.resolve(); }
    ms = Math.min(900, Math.max(320, ms * Math.min(1, Math.abs(to - from) / 700 + 0.4)));
    return new Promise((done) => {
      const t0 = performance.now();
      const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        scrollTo(0, from + (to - from) * ease(t));
        if (t < 1 && tour) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
  }
  async function focusOn(el) {
    if (!el || !el.isConnected) return;
    const r = el.getBoundingClientRect(), H = innerHeight, phone = innerWidth <= 760;
    const topSafe = phone ? 90 : 100, bottomSafe = H - (phone ? 200 : 160);
    // Already comfortably in view: stay put, so the page doesn't twitch between steps.
    const fits = r.top >= topSafe - 10 && (r.bottom <= bottomSafe || r.top <= H * 0.35);
    if (!fits) {
      const y = phone || r.height > H * 0.6 ? scrollY + r.top - topSafe : scrollY + r.top - (H - r.height) / 2;
      await glide(y);
    }
    place();
  }
  function spot(el) {
    document.querySelectorAll(".tour-spot").forEach((x) => x !== el && x.classList.remove("tour-spot"));
    if (!el) return Promise.resolve();
    el.classList.add("tour-spot");
    return focusOn(el);
  }
  // A click that changes the page (like tapping a game): fade out, change, start at the top, fade in.
  async function fadeSwap(fn) {
    document.body.classList.add("tour-leaving");
    await sleep(calm ? 0 : 180);
    fn();
    scrollTo(0, 0);
    document.body.classList.remove("tour-leaving");
    await sleep(calm ? 0 : 260);
  }
  async function goPage(view) {
    if (document.querySelector(".view.active")?.id === `view-${view}`) return;
    if (!q("#dialog").classList.contains("hidden")) closeDialog();
    document.querySelectorAll(".tour-spot").forEach((x) => x.classList.remove("tour-spot"));
    if (scrollY > 40) await glide(0, 450);
    document.body.classList.add("tour-leaving");
    await sleep(calm ? 0 : 180);
    show(view);
    scrollTo(0, 0);
    document.body.classList.remove("tour-leaving");
    await sleep(calm ? 0 : 260);
  }
  // The demo box never sits on what is being shown: it goes to the top or the bottom of the
  // screen, whichever covers less of the highlighted part. It only moves when it really must.
  function place() {
    const b = q("#tourBubble"), el = q(".tour-spot");
    if (!b || !el || !el.isConnected) return;
    const r = el.getBoundingClientRect(), H = innerHeight, h = b.offsetHeight;
    const phone = innerWidth <= 760, top = phone ? 8 : 84, bottom = phone ? 84 : 24;
    const cover = (y0, y1) => Math.max(0, Math.min(r.bottom, y1, H) - Math.max(r.top, y0, 0));
    const cTop = cover(top, top + h), cBottom = cover(H - bottom - h, H - bottom);
    const now = b.classList.contains("at-top");
    // When the part is taller than the free space, its top matters most: cover its end instead.
    const want = cTop === 0 && cBottom > 0 ? true : cBottom === 0 ? false : now;
    if (want !== now && (now ? cTop : cBottom) > 24 && !place.moving) {
      // Fade out, move, fade in: no jump across the screen.
      place.moving = true; b.style.opacity = "0";
      setTimeout(() => { b.classList.toggle("at-top", want); b.style.opacity = ""; place.moving = false; }, calm ? 0 : 160);
    }
  }
  // Typing in a demo is shown, never real focus: on a phone, focus opens the keyboard and
  // pushes the page up.
  async function typeInto(el, text) {
    if (!el) return;
    el.classList.add("tour-typing");
    el.value = "";
    for (const ch of text) {
      if (!tour) return;
      el.value += ch;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(90);
    }
    el.classList.remove("tour-typing");
  }
  const realFocus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (opts) {
    if (window.TOUR_ACTIVE && this.matches("input, textarea, select, [contenteditable]")) return;
    return realFocus.call(this, opts);
  };
  const pick = (sel) => { for (const s of String(sel || "").split(",")) { const el = q(s.trim()); if (el && el.getClientRects().length) return el; } return null; };

  async function runStep(st) {
    if (st.go) await goPage(st.go);
    if (st.tab) { switchTab(st.tab); await sleep(250); }
    let el = st.el ? pick(st.el) : null;
    if (el) { await spot(el); await sleep(450); }
    if (st.type != null && el) {
      const text = typeof st.type === "function" ? st.type({ firstWord: [...allWords()][0] || "a" }) : st.type;
      await typeInto(el, text);
      if (st.change) el.dispatchEvent(new Event("change", { bubbles: true }));
      if (st.enter) { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await sleep(300); el = pick(st.el) || el; }
    }
    if (st.click && el) { click(el); await sleep(400); el = pick(st.el) || el; }
    if (st.after) await waitFor(st.after);
    if (st.run) el = (await st.run()) || el;
    return el;
  }

  async function startDemo(view, id) {
    closeMenu();
    if (tour) return;
    const demo = (DEMOS[view] || []).find((d) => d.id === id) || (DEMOS[view] || [])[0];
    if (!demo) return;
    if (dirty) await saveNow();
    tour = { view, saved: clone(draft), newCombo: clone(newCombo), selected, picked, tabsShown, onlyBtn };
    window.TOUR_ACTIVE = true;
    document.activeElement?.blur?.();
    document.body.classList.add("touring");
    const keepClear = setInterval(place, 400);
    const steps = demo.steps();
    try {
      for (let i = 0; i < steps.length && tour; i++) {
        bubble(i + 1, steps.length, steps[i].t, steps[i].d, demo.title);
        let el = await runStep(steps[i]);
        if (!tour) break;
        if (el && !el.isConnected) el = pick(steps[i].el);
        await spot(el);
        await sleep(steps[i].hold || Math.max(2600, 1400 + steps[i].d.length * 28));
      }
      if (tour) { bubble(steps.length, steps.length, "That's it", "Your profile is unchanged. Pick another demo from Walk me through any time.", demo.title); await sleep(2600); }
    } catch (e) {
      console.warn("demo stopped", e);
    }
    clearInterval(keepClear);
    endDemo();
  }
  function endDemo() {
    if (!tour) return;
    const t = tour;
    tour = null;
    window.TOUR_ACTIVE = false;
    document.body.classList.remove("touring");
    spot(null);
    q("#tourBubble")?.remove();
    if (!q("#dialog").classList.contains("hidden")) closeDialog();
    // Put everything back: the profile copy, the half-made combo, the selected button.
    draft = t.saved;
    newCombo = t.newCombo;
    if (typeof builderOpen !== "undefined") builderOpen = false;
    selected = t.selected; picked = t.picked; tabsShown = t.tabsShown; onlyBtn = t.onlyBtn;
    dirty = false;
    clearTimeout(saveTimer);
    if (typeof stopPreview === "function") stopPreview(); else previewToken++;
    renderAll();
    show(t.view);
    afterOverlay();
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) { if (!e.target.closest("#walkMenu")) closeMenu(); return; }
    if (t.dataset.guidemenu) { e.stopPropagation(); return openMenu(t.dataset.guidemenu, t); }
    if (t.dataset.demo) { e.stopPropagation(); const [v, id] = t.dataset.demo.split(":"); return startDemo(v, id); }
    if (t.dataset.walkclose != null) { e.stopPropagation(); return closeMenu(); }
    if (t.id === "tourStop") { e.stopPropagation(); return endDemo(); }
    if (!t.closest("#walkMenu")) closeMenu();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenu(); if (tour) endDemo(); } });

  window.Guide = {
    demo: (view, id) => (id ? startDemo(view, id) : openMenu(view)), menu: openMenu, closeMenu, stop: endDemo, active: () => !!tour,
    has: (v) => !!DEMOS[v], list: (v) => (DEMOS[v] || []).map((d) => d.id),
  };
  placeButtons();
})();
