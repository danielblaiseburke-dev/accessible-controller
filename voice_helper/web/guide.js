// Step-by-step help on every page, and a "Show me" demo that plays the steps on the real page.
// The demo works on a copy of the profile: nothing it does is saved, and the profile is put
// back exactly as it was when it ends. Everything here is reachable by voice ("controller",
// then move and "select"; "help" opens the steps for the page you are on).

(() => {
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const q = (s) => document.querySelector(s);

  const GUIDES = {
    play: {
      title: "How it all fits together",
      steps: [
        ["Profiles", "Pick the game.", "profiles"],
        ["Controls", "Give buttons words.", "controls"],
        ["Combos", "One word, several buttons.", "combos"],
        ["Calibrate", "Tune the mic and camera.", "calibrate"],
        ["Play", "Start listening and speak.", "play"],
      ],
    },
    controls: {
      title: "How to give a button a word",
      steps: [
        ["Pick a button", "Tap it on the picture."],
        ["Add a word", "Say this word to press it."],
        ["Choose how it presses", "Press, hold, toggle or repeat."],
        ["Name what it does", "Shown on the Play page."],
      ],
    },
    combos: {
      title: "How to make a combo",
      steps: [
        ["New combo", "Opens the combo builder."],
        ["Word to say", "The word that triggers it."],
        ["Type", "Together, held, or a sequence."],
        ["Buttons", "Pick the buttons."],
        ["Add command", "Saved, then previewed."],
      ],
    },
    profiles: {
      title: "How to set up a game",
      steps: [
        ["New profile", "One profile per game."],
        ["Pick the game", "Search by name."],
        ["Pick the platform", "Only real platforms show."],
        ["Pick the controller", "Only matching controllers."],
      ],
    },
    calibrate: {
      title: "How to tune the controller to the player",
      steps: [
        ["Microphone", "Bars should reach the middle."],
        ["Timing", "Wait and press length."],
        ["Voice training", "Two minutes of saying words."],
        ["Face and head", "Optional camera set-up."],
      ],
    },
    settings: {
      title: "How to use the whole app by voice",
      steps: [
        ["Say “controller”", "A highlight appears here."],
        ["Move", "Up, down, left, right, next."],
        ["Select", "Text boxes: speak, then “done”."],
        ["Say “game”", "Back to playing."],
      ],
    },
  };

  // ---- the "Walk me through" button, top right of every page ------------------------------
  function placeButtons() {
    for (const view of Object.keys(GUIDES)) {
      const sec = q(`#view-${view}`);
      if (!sec || sec.querySelector(".walk-btn")) continue;
      const btn = document.createElement("button");
      btn.className = "ghost-btn small walk-btn";
      btn.dataset.guidedemo = view;
      btn.setAttribute("aria-label", `Walk me through ${GUIDES[view].title.toLowerCase()}`);
      btn.innerHTML = `<span class="walk-play">▶</span> Walk me through`;
      const head = sec.querySelector(":scope > .page-head") || sec.querySelector(".stage-head");
      if (!head) { sec.prepend(btn); continue; }
      const kids = [...head.children];
      if (kids.length > 1) {
        const last = kids[kids.length - 1];
        if (last.classList.contains("row")) last.prepend(btn);
        else { const row = document.createElement("div"); row.className = "row gap head-actions"; last.replaceWith(row); row.append(btn, last); }
      } else head.append(btn);
    }
  }

  // ---- the demo ------------------------------------------------------------------------
  let tour = null;
  function bubble(n, total, title, text) {
    let b = q("#tourBubble");
    if (!b) {
      b = document.createElement("div");
      b.id = "tourBubble";
      b.className = "tour-bubble";
      b.setAttribute("role", "status");
      b.setAttribute("aria-live", "polite");
      document.body.append(b);
    }
    b.innerHTML = `<div class="tour-count">Demo · step ${n} of ${total} · nothing is saved</div><b>${title}</b><span>${text}</span>
      <div class="row gap"><button class="ghost-btn small" id="tourStop">Stop demo</button></div>`;
  }
  function spot(el) {
    document.querySelectorAll(".tour-spot").forEach((x) => x.classList.remove("tour-spot"));
    if (!el) return;
    el.classList.add("tour-spot");
    el.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  async function typeInto(el, text) {
    el.focus({ preventScroll: true });
    el.value = "";
    for (const ch of text) {
      if (!tour) return;
      el.value += ch;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(110);
    }
  }
  const click = (el) => el && el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const freeWord = (list) => list.find((w) => !allWords().has(w)) || "demo";

  // Each step: [title, text, async action returning the element to highlight].
  function script(view) {
    const steps = GUIDES[view].steps;
    const say = (i) => [steps[i][0], steps[i][1]];
    if (view === "combos") {
      const word = freeWord(["dash", "lunge", "zoom", "demo"]);
      return [
        [...say(0), async () => { show("combos"); await sleep(300); const b = q("#newComboBtn"); spot(b); await sleep(900); click(b); await sleep(400); return q("#tab-custom .builder"); }],
        [...say(1), async () => { const i = q("#comboWord"); spot(i); await typeInto(i, word); return i; }],
        [...say(2), async () => { const b = q('[data-combomode="tap"]'); click(b); await sleep(300); return q('[data-combomode="tap"]'); }],
        [...say(3), async () => {
          for (const btn of ["B", "LSTICK_RIGHT"]) {
            const el = q(`[data-combobtn="${btn}"]`); spot(el); await sleep(700); click(el); await sleep(500);
          }
          return q(`[data-combobtn="LSTICK_RIGHT"]`);
        }],
        [...say(4), async () => {
          const b = q("#addCombo"); spot(b); await sleep(900); click(b); await sleep(500);
          show("combos"); await sleep(400);
          const card = q(`#comboLib .lib-card[data-word="${word}"]`); spot(card); await sleep(600);
          previewCombo(word);
          return card;
        }],
      ];
    }
    if (view === "controls") {
      const word = freeWord(["leap", "hop", "bounce", "demo"]);
      return [
        [...say(0), async () => { show("controls"); switchTab("button"); await sleep(300); const el = q('#editPad .btn[data-btn="A"]') || q('[data-pick="A"]'); spot(el); await sleep(700); click(el); await sleep(400); return el; }],
        [...say(1), async () => { const i = q("#addWord"); spot(i); await typeInto(i, word); i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await sleep(400); return q("#addWord"); }],
        [...say(2), async () => { const b = q('[data-mode="hold"]'); spot(b); await sleep(700); click(b); await sleep(400); return q('[data-mode="hold"]'); }],
        [...say(3), async () => { const i = q("#labelInput"); spot(i); await typeInto(i, "Jump"); i.dispatchEvent(new Event("change", { bubbles: true })); return i; }],
      ];
    }
    if (view === "profiles") {
      return [
        [...say(0), async () => { show("profiles"); await sleep(300); const b = q("#newProfileBtn"); spot(b); await sleep(900); click(b); await sleep(500); return q("#dialogBody"); }],
        [...say(1), async () => { const i = q("#gpSearch"); spot(i); if (i) await typeInto(i, "zelda"); await sleep(1200); return i; }],
        [...say(2), async () => { const r = q("#dialogBody [data-pickgameid], #dialogBody .pick-row button, #dialogBody .game-row"); spot(r); await sleep(600); click(r); await sleep(700); return q("#dialogBody"); }],
        [...say(3), async () => { const r = q("#dialogBody [data-pickplat], #dialogBody .plat-tile"); spot(r); await sleep(600); click(r); await sleep(700); spot(q("#dialogBody")); return q("#dialogBody"); }],
      ];
    }
    if (view === "play") {
      return GUIDES.play.steps.map(([t, d, go]) => [t, d, async () => {
        const nav = q(`.nav-item[data-view="${go}"]`); spot(nav); await sleep(300);
        if (go === "play") { lastPad = { down: ["A"], held: [], repeating: null }; paintPad(); await sleep(700); lastPad = { down: [], held: [], repeating: null }; paintPad(); }
        return nav;
      }]);
    }
    // Pages without changes to show: highlight each part in turn.
    const targets = {
      calibrate: ["#micSelect", "#timing", "#trainBody", "#faceCard"],
      settings: ['[data-action="appmode"]', "#hfWord", '[data-action="appmode"]', "#hfWord"],
    }[view] || [];
    return steps.map(([t, d], i) => [t, d, async () => { show(view); await sleep(200); const el = q(targets[i]); spot(el?.closest(".card") || el); return el; }]);
  }

  async function startDemo(view) {
    if (tour) return;
    if (dirty) await saveNow();
    tour = { view, saved: clone(draft), newCombo: clone(newCombo), selected };
    window.TOUR_ACTIVE = true;
    document.body.classList.add("touring");
    const steps = script(view);
    try {
      for (let i = 0; i < steps.length && tour; i++) {
        const [title, text, run] = steps[i];
        bubble(i + 1, steps.length, title, text);
        const el = await run();
        if (!tour) break;
        spot(el);
        await sleep(2300);
      }
      if (tour) { bubble(steps.length, steps.length, "That's it", "Your profile is unchanged."); await sleep(2600); }
    } catch (e) {
      console.warn("demo stopped", e);
    }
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
    selected = t.selected;
    dirty = false;
    clearTimeout(saveTimer);
    previewToken++;
    renderAll();
    show(t.view);
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.guidedemo) { e.stopPropagation(); return startDemo(t.dataset.guidedemo); }
    if (t.id === "tourStop") { e.stopPropagation(); return endDemo(); }
  }, true);
  document.addEventListener("keydown", (e) => { if (tour && e.key === "Escape") endDemo(); });

  window.Guide = { demo: startDemo, stop: endDemo, active: () => !!tour, has: (v) => !!GUIDES[v] };
  placeButtons();
})();
