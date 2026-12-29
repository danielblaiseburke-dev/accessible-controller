// Everplay's first screens on the phone. Everything on them can be chosen by voice: the word on a
// button is the word to say. The camera, microphone and files come from HomeActivity.java ("Native").
import { applyHeadItem, calibrateSignal, CalibrationError, calibrationPlan, headItem, headNeutral } from './js/calibrate.js';
import { CHECKS, FaceScan } from './js/scan.js';

const N = window.Native;
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The small face movements the player shows us once. What each one does is up to the game.
const MOVES = {
  smile_left: ['mouthSmileLeft', 'Pull the LEFT corner of your mouth up', 'Left half smile'],
  smile_right: ['mouthSmileRight', 'Pull the RIGHT corner of your mouth up', 'Right half smile'],
  brows_up: ['browInnerUp', 'Raise your eyebrows and hold', 'Eyebrows up'],
  pucker: ['mouthPucker', 'Pucker your lips, like a kiss, and hold', 'Pucker'],
};
const FACE = {
  head: { mode: 'stick', roll: 'off', deadzoneDeg: 5, rangeDeg: 14 },
  gestures: Object.fromEntries(Object.entries(MOVES).map(([id, [signal, prompt]]) => [id, { signal, prompt }])),
};
const VOICE = ['up', 'down', 'left', 'right', 'a', 'b', 'start', 'stop'];
const NUMBER = ['one', 'two', 'three', 'four', 'five'];

let st = JSON.parse(N.state());
let screen = '';           // changes with every page, so something still running knows it was left
let onFrame = null, onSay = null, onBack = null;

// ---------- pages ----------
/** words: true = listen for the words on the buttons. */
function page(name, html, { words = true, back = null } = {}) {
  screen = `${name}-${Date.now()}-${Math.random()}`;
  onFrame = onSay = null;
  onBack = back;
  N.log('screen', name);
  if (!html.includes('class="cam"')) N.camera(0, 0, 0, 0);
  $('page').innerHTML = html;
  $('page').dataset.page = name;
  scrollTo(0, 0);
  listen(words);
  return screen;
}
function listen(on = true) {
  if (!st.mic) return;
  const w = on ? [...document.querySelectorAll('#page [data-say]')].filter((b) => !b.disabled && !b.hidden).map((b) => b.dataset.say) : [];
  if (on && document.documentElement.scrollHeight > innerHeight + 4) w.push('up', 'down');
  N.listen(JSON.stringify([...new Set(w)]));
  if (!on) mic('');
}
function mic(s) { $('mic').textContent = s; $('mic').classList.toggle('on', s === 'Listening'); }
const say = (word, text = word, cls = '') => `<button data-say="${word.toLowerCase()}" class="${cls}">${esc(text)}</button>`;
const on = (word, fn) => { const b = document.querySelector(`#page [data-say="${word}"]`); if (b) b.onclick = fn; };
const steps = (n) => `<div class="steps" role="img" aria-label="Step ${n} of 4">${[1, 2, 3, 4].map((k) => `<i class="${k <= n ? 'on' : ''}"></i>`).join('')}</div>`;

function showCamera() {
  const r = document.querySelector('#page .cam').getBoundingClientRect();
  N.camera(r.left, r.top, r.width, r.height);
}
addEventListener('resize', () => { if (document.querySelector('#page .cam')) showCamera(); });

let audio;
function beep(hz) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = hz; g.gain.value = 0.12;
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + 0.25);
  } catch { /* the words on the screen say the same */ }
}

function saveProfile() { N.save(JSON.stringify(st.profile)); }
function reload() { st = JSON.parse(N.state()); }

// ---------- 1. welcome and permission ----------
function welcome() {
  page('welcome', `${steps(1)}
    <h1>Play with your face and your voice</h1>
    <p>Everplay learns your face first, then your voice. Small movements are fine.</p>
    <div class="card"><b>Set up the phone</b><p class="muted">Stand it at eye level, about an arm’s length away. A half-folded Flip stands by itself. Put a light in front of you.</p></div>
    <p class="muted">Your picture and your voice stay on this phone.</p>
    <div class="end">${say('Start', 'Start', 'main')}</div>`);
  on('start', () => { if (st.camera && st.mic) scan(); else N.allow(); });
}
function allowed({ camera, mic: m }) {
  st.camera = camera; st.mic = m;
  if (camera) scan();
  else if (m) voiceIntro();
  else page('refused', `${steps(1)}<h1>Everplay needs the camera or the microphone</h1><p>Turn on Camera and Microphone under Permissions.</p>
    <div class="end"><button class="main" id="set">Open settings</button><button id="again">Try again</button></div>`), $('set').onclick = () => N.settings(), $('again').onclick = () => N.allow();
}

// ---------- 2. face scan ----------
function scan() {
  const me = page('scan', `${steps(2)}<h1>Face scan</h1>
    <div class="ring" id="ring"><div class="cam"></div></div>
    <p class="big" id="tip" role="status">Look at the phone.</p>
    <ul class="checks">${CHECKS.map(([id, label]) => `<li id="c-${id}">${label}</li>`).join('')}</ul>
    <div class="end">${say('Skip', 'Skip the face')}</div>`);
  on('skip', () => { st.profile.useFace = false; saveProfile(); afterFace(); });
  showCamera();
  const s = new FaceScan();
  let done = false;
  onFrame = (f) => {
    if (done) return;
    const r = s.feed(f);
    $('ring').style.setProperty('--p', r.progress);
    let tip = '';
    for (const [id] of CHECKS) { $(`c-${id}`).classList.toggle('ok', r.checks[id].ok); if (!r.checks[id].ok) tip ||= r.checks[id].tip; }
    $('tip').textContent = r.done ? 'Got it.' : tip || 'Hold still…';
    if (!r.done) return;
    done = true;
    beep(880);
    st.profile.head_neutral = headNeutral(s.result.rest);
    st.profile.scan = { at: new Date().toISOString(), faceWidth: s.result.faceWidth, light: s.result.light };
    saveProfile();
    N.log('scan', JSON.stringify(st.profile.scan));
    sleep(900).then(() => { if (screen === me) moves(); });
  };
}

// ---------- 3. face movements ----------
async function moves(only = null) {
  const me = page('moves', `${steps(2)}<h1>Your movements</h1>
    <div class="ring" id="ring"><div class="cam"></div></div>
    <p class="big" id="tip" role="status">Get comfortable.</p>
    <ul class="checks" id="list"></ul><div class="end" id="end"></div>`, { words: false });
  showCamera();
  let rec = null;
  onFrame = (f) => { if (rec && f) rec.push(f); };
  const left = () => screen !== me;
  const capture = async (text, ms) => {
    $('tip').textContent = text;
    beep(520);
    await sleep(600);              // time to read it and begin
    if (left()) return [];
    rec = [];
    for (let t = 0; t < ms && !left(); t += 100) { $('ring').style.setProperty('--p', t / ms); await sleep(100); }
    const got = rec;
    rec = null;
    beep(780);
    if (!left()) $('ring').style.setProperty('--p', 0);
    return got;
  };
  const mark = (text, ok) => $('list').insertAdjacentHTML('beforeend', `<li class="${ok ? 'ok' : 'bad'}">${esc(text)}</li>`);
  const p = st.profile;
  p.gestures ??= {};
  const plan = calibrationPlan(FACE, only);
  const bad = [];
  let head = { ...FACE.head }, signs = p.head_signs || { x: 1, y: 1, r: 1 };
  await sleep(1200);
  const rest = await capture('Relax your face and keep still', 3000);
  if (left()) return;
  if (rest.length >= 5) p.head_neutral = headNeutral(rest);
  for (let i = 0; i < plan.length; i++) {
    const s = plan[i];
    await sleep(900);
    if (left()) return;
    const a = await capture(s.prompt, s.ms);
    let b = null;
    if (s.kind !== 'gesture') { await sleep(500); if (left()) return; b = await capture(plan[++i].prompt, s.ms); }
    if (left()) return;
    const name = s.kind === 'gesture' ? MOVES[s.id][2] : s.id === 'turn' ? 'Turn' : 'Nod';
    try {
      if (b) {
        const item = headItem(rest, a, b, s.signal);
        ({ head, signs } = applyHeadItem(head, signs, s.id, item));
        p.head = { deadzoneDeg: head.deadzoneDeg, rangeDeg: head.rangeDeg };
        p.head_signs = signs;
        N.log('cal', `${s.id} ${JSON.stringify(item)}`);
      } else {
        p.gestures[s.id] = calibrateSignal(s.signal, rest, a);
        N.log('cal', `${s.id} ${JSON.stringify(p.gestures[s.id])}`);
      }
      mark(name, true);
    } catch (e) {
      if (!(e instanceof CalibrationError)) throw e;
      N.log('cal', `${s.id} failed: ${e.message}`);
      if (s.kind === 'gesture') delete p.gestures[s.id];      // a movement that isn't clear never presses a button
      bad.push(name);
      mark(name, false);
    }
  }
  p.useFace = true;
  p.faceDone = true;
  saveProfile();
  $('tip').textContent = bad.length ? `Not clear enough: ${bad.join(', ')}. The others work without them.` : 'All your movements work.';
  $('end').innerHTML = `${say('Next', 'Next', 'main')}${say('Again', 'Again')}`;
  on('next', afterFace);
  on('again', () => moves());
  listen();
}

function afterFace() { reload(); if (st.profile.voice || st.profile.useVoice === false) home(); else voiceIntro(); }

// ---------- 4. voice ----------
function voiceIntro() {
  if (!st.mic) { st.profile.useVoice = false; saveProfile(); home(); return; }
  page('voice', `${steps(3)}<h1>Now your voice</h1>
    <p>Say each word when it appears, two times, the way you would while playing.</p>
    <p class="muted">If a word is hard to hear, Everplay tries an easier one for the same button.</p>
    <div class="end">${say('Start', 'Start', 'main')}${say('Skip', 'Skip the voice')}</div>`);
  on('start', voice);
  on('skip', () => { st.profile.useVoice = false; saveProfile(); home(); });
}
function voice() {
  page('voicecheck', `${steps(3)}<h1>Say the word</h1>
    <div class="word wait" id="word"><span id="for" class="muted"></span><b id="w">…</b><span id="n" class="muted"></span></div>
    <p class="big" id="tip" role="status"></p><div class="steps" id="bar"></div>
    <div class="end"><button id="stop">Stop</button></div>`, { words: false, back: voiceIntro });
  $('stop').onclick = voiceIntro;
  onSay = (what, d) => {
    if (what === 'say') {
      $('word').classList.toggle('wait', !d.ready);
      $('w').textContent = d.word.length === 1 ? d.word.toUpperCase() : d.word;
      $('for').textContent = d.for ? `instead of “${d.for}”` : d.ready ? 'Say' : 'Next';
      $('n').textContent = `${d.take} of ${d.of}`;
      if (!d.ready) $('tip').textContent = '';
      $('bar').innerHTML = Array.from({ length: d.size }, (_, i) => `<i class="${i < d.at ? 'on' : ''}"></i>`).join('');
    }
    if (what === 'take') { $('tip').textContent = d.ok ? 'Heard.' : d.heard ? `Heard “${d.heard}”.` : 'Didn’t hear a word.'; $('word').classList.add('wait'); }
    if (what === 'level') $('word').style.setProperty('--loud', d.v);
    if (what === 'voiceDone') voiceResult(d);
  };
  N.voiceCheck(JSON.stringify(VOICE));
}
function voiceResult(r) {
  reload();
  st.profile.useVoice = true;
  saveProfile();
  const extra = Object.entries(r.aliases).map(([w, f]) => `<dt>${esc(w)}</dt><dd>also works for “${esc(f)}”</dd>`).join('');
  page('voicedone', `${steps(4)}<h1>${r.hard.length ? 'Some words are hard to hear' : 'Your voice works'}</h1>
    ${r.hard.length ? `<p>These weren’t clear: <b>${r.hard.map(esc).join(', ')}</b>. Try again somewhere quieter or closer to the phone.</p>` : ''}
    ${extra ? `<div class="card"><dl>${extra}</dl></div>` : ''}
    <div class="end">${say('Next', 'Next', 'main')}${say('Again', 'Again')}</div>`);
  on('next', home);
  on('again', voice);
}

// ---------- the games ----------
function home() {
  reload();
  st.profile.onboarded = true;
  saveProfile();
  const ids = Object.keys(st.games);
  page('home', `<div class="games">${ids.map((id, i) => {
    const g = st.games[id];
    return `<button class="game ${st.have[id] ? '' : 'missing'}" data-say="${NUMBER[i]}" data-id="${id}"><img src="covers/${g.cover}" alt=""><span><span class="n">${i + 1}</span><br>${esc(g.name)}<small>${st.have[id] ? `Say “${NUMBER[i]}” to play` : 'Add your game file'}</small></span></button>`;
  }).join('')}</div>
    <div class="end row">${say('Face')}${say('Voice')}${say('Controls')}${say('More')}</div>`, { back: () => N.close() });
  for (const b of document.querySelectorAll('.game')) b.onclick = () => (st.have[b.dataset.id] ? play(b.dataset.id) : addGame(b.dataset.id));
  on('face', facePage); on('voice', voicePage); on('controls', () => controls()); on('more', more);
}
function play(id) { N.listen('[]'); N.play(id); }

function addGame(id) {
  const g = st.games[id];
  page('add', `<h1>${esc(g.name)}</h1><p>Everplay comes without games. Choose your own file, copied from your own game.</p>
    <p class="muted">${esc(g.file)}</p>${g.engine === 'zelda64' ? '<p class="muted">The first start then takes a few minutes, once.</p>' : ''}
    <p class="big" id="tip" role="status"></p>
    <div class="end">${say('Choose', 'Choose the file', 'main')}${say('Back')}</div>`, { back: home });
  on('choose', () => N.pick(id));
  on('back', home);
}
function facePage() {
  const p = st.profile, n = Object.keys(p.gestures || {}).length;
  page('face', `<h1>Face</h1><p>${p.faceDone ? `${n} of ${Object.keys(MOVES).length} movements learned.` : 'Not learned yet.'}</p>
    <div class="end">${say('Scan', 'Scan again', 'main')}${say('Switch', p.useFace === false ? 'Switch the face on' : 'Switch the face off')}${say('Back')}</div>`, { back: home });
  on('scan', () => (st.camera ? scan() : N.allow()));
  on('switch', () => { p.useFace = p.useFace === false; saveProfile(); facePage(); });
  on('back', home);
}
function voicePage() {
  const p = st.profile, v = p.voice;
  page('voiceset', `<h1>Voice</h1><p>${v ? `Everplay waits ${(v.confirmMs / 1000).toFixed(2)} seconds to be sure of a word, and half that or less for directions.` : 'Not learned yet.'}</p>
    <div class="end">${say('Learn', 'Learn my voice', 'main')}${say('Switch', p.useVoice === false ? 'Switch the voice on' : 'Switch the voice off')}${say('Back')}</div>`, { back: home });
  on('learn', () => (st.mic ? voice() : N.allow()));
  on('switch', () => { p.useVoice = p.useVoice === false; saveProfile(); voicePage(); });
  on('back', home);
}
function controls(at = 0) {
  const ids = Object.keys(st.games), g = st.games[ids[at]];
  const same = (w) => Object.keys(g.words).filter((k) => k !== w && g.words[k] === g.words[w]);
  page('controls', `<h1>${esc(g.name)}</h1>
    <div class="card"><h2>Say</h2><dl>${Object.entries(g.does).map(([w, d]) => `<dt>${esc(w === 'up' ? 'up, down, left, right' : w)}</dt><dd>${esc(d)}${w !== 'up' && same(w).length ? `. Also “${same(w).map(esc).join('”, “')}”` : ''}</dd>`).join('')}
      <dt>stop</dt><dd>Let go of everything</dd><dt>go …</dt><dd>Hold a button until “stop”</dd><dt>step …</dt><dd>One step</dd><dt>skip</dt><dd>Press A again and again</dd>
      <dt>sleep, wake</dt><dd>Stop and start listening</dd><dt>controller</dt><dd>Everplay’s menu</dd></dl></div>
    <div class="card"><h2>Move</h2><dl><dt>Head</dt><dd>Walk</dd>${Object.entries(g.face.gestures).map(([m, x]) => `<dt>${esc(MOVES[m][2])}</dt><dd>${esc(x.does)}</dd>`).join('')}</dl></div>
    <p class="muted">Say “down” to read on.</p><div class="end row">${say('Next', 'Next game')}${say('Back')}</div>`, { back: home });
  on('next', () => controls((at + 1) % ids.length));
  on('back', home);
}
function more() {
  const gba = Object.entries(st.games).filter(([id, g]) => g.engine === 'gba' && st.have[id]);
  page('more', `<h1>More</h1>
    ${gba.length ? `<div class="card"><h2>Bring a save</h2><p class="muted">A .sav file from another player. The one here is kept beside it.</p><div class="row">${gba.map(([id, g]) => `<button data-say="${NUMBER[Object.keys(st.games).indexOf(id)]}" data-save="${id}">${Object.keys(st.games).indexOf(id) + 1}. ${esc(g.name)}</button>`).join('')}</div></div>` : ''}
    <div class="card"><h2>Something didn’t work?</h2><p class="muted">The log says what was heard, seen and pressed. It has no pictures and no sound.</p><div class="row">${say('Log', 'Log: send it')}</div></div>
    <p class="big" id="tip" role="status"></p><p class="muted">Everplay ${esc(st.version)}</p>
    <div class="end">${say('Back')}</div>`, { back: home });
  on('log', () => N.sendLog());
  for (const b of document.querySelectorAll('[data-save]')) b.onclick = () => N.pick(`${b.dataset.save}:save`);
  on('back', home);
}

// ---------- from the phone ----------
window.everplay = {
  on(what, d) {
    if (what === 'frame') onFrame?.(d.none ? null : d);
    else if (what === 'insets') { document.documentElement.style.setProperty('--top', `${d.top}px`); document.documentElement.style.setProperty('--bottom', `${d.bottom}px`); if (document.querySelector('#page .cam')) showCamera(); }
    else if (what === 'allowed') allowed(d);
    else if (what === 'heard') {
      const words = d.text.split(' ');
      if (words.includes('[talk]')) return;
      const last = words[words.length - 1];
      if (last === 'up' || last === 'down') { scrollBy({ top: (last === 'up' ? -0.7 : 0.7) * innerHeight, behavior: 'smooth' }); return; }
      const b = document.querySelector(`#page [data-say="${CSS.escape(last)}"]`);
      if (b && !b.disabled) { b.classList.add('said'); setTimeout(() => b.click(), 180); }
    } else if (what === 'mic') mic(d.status === 'listening' ? 'Listening' : d.status.startsWith('error') ? 'No microphone' : '');
    else if (what === 'camera') { if (d.status.startsWith('error') && $('tip')) $('tip').textContent = `The camera didn’t start: ${d.status.slice(7)}`; }
    else if (what === 'busy') { $('busy').hidden = !d.text; $('busy').textContent = d.text; }
    else if (what === 'added') { if (d.id.endsWith(':save')) { if ($('tip')) $('tip').textContent = 'Your save is in.'; } else home(); }
    else if (what === 'problem') { if ($('tip')) $('tip').textContent = d.text; else alertLine(d.text); }
    else if (what === 'resume') { if ($('page').dataset.page === 'home') home(); }
    else if (what === 'back') (onBack || (() => N.close()))();
    else onSay?.(what, d);
  },
};
function alertLine(t) { $('busy').hidden = false; $('busy').textContent = t; setTimeout(() => { $('busy').hidden = true; }, 6000); }

if (st.profile.onboarded) home(); else welcome();
