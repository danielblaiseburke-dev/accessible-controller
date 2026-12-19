// Phone app: voice + face + head -> one controller -> Bluetooth -> Pico dongle -> Switch.
import { calibrateSignal, CalibrationError, headNeutral, headSign, rankSignals } from './calibrate.js';
import { clone, DEFAULT_CONFIG } from './config.js';
import { Controller } from './controller.js';
import { Dongle } from './dongle.js';
import { FaceTracker } from './face.js';
import { GestureDetector, HeadStick, movesWhenTalking, stickToDpad } from './gestures.js';
import { ALL_BUTTONS, encode } from './report.js';
import { CommandParser, Listener, UtteranceTracker } from './voice.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- player profile ----------
let player = localStorage.getItem('avc.player') || 'player1';
let profile = loadProfile(player);
let config = profile.settings.config || clone(DEFAULT_CONFIG);

function emptyProfile(name) {
  return { player: name, gestures: {}, head_neutral: [0, 0, 0], version: 1, settings: { head_signs: { x: 1, y: 1 } } };
}
function loadProfile(name) {
  try { return JSON.parse(localStorage.getItem(`avc.profile.${name}`)) || emptyProfile(name); } catch { return emptyProfile(name); }
}
function saveProfile() {
  profile.settings.config = config;
  localStorage.setItem(`avc.profile.${player}`, JSON.stringify(profile));
  localStorage.setItem('avc.player', player);
  buildFace();
}

// ---------- controller + dongle ----------
let seq = 0;
const dongle = new Dongle(
  (s) => { $('dongleStatus').textContent = s; },
  ({ median, max }) => { $('rtt').textContent = `${median.toFixed(0)} ms (worst ${max.toFixed(0)})`; },
);
let sendQueued = false;
const ctrl = new Controller(() => {
  if (sendQueued) return;
  sendQueued = true;
  queueMicrotask(() => { sendQueued = false; push(); });
});
function push() {
  const st = ctrl.state();
  dongle.send(encode(st, seq++));
  drawState(st);
}
setInterval(push, 100); // keep-alive: the dongle lets go after 500 ms of silence

// ---------- face ----------
let detectors = {};
let head = null;
let faceOn = false;
let paused = false;
let talkUntil = 0;
let lostSince = null;
let recording = null;
let headDpad = null;

function buildFace() {
  detectors = {};
  for (const [name, b] of Object.entries(config.face.gestures)) {
    const cal = profile.gestures[name];
    if (cal) detectors[name] = new GestureDetector(b, cal);
  }
  const h = config.face.head;
  head = h.mode !== 'off' && profile.head_neutral ? new HeadStick(h, profile.head_neutral, profile.settings.head_signs) : null;
  renderCalibrationList();
}

function releaseFace() {
  for (const d of Object.values(detectors)) d.reset();
  head?.center();
  headDpad = null;
  ctrl.releaseSource('face');
  ctrl.releaseSource('head');
}

function onFrame(f) {
  const now = performance.now();
  if (!f) {
    lostSince ??= now;
    if (now - lostSince > config.face.lostFaceMs) releaseFace();
    $('faceStatus').textContent = 'no face in view';
    return;
  }
  lostSince = null;
  $('faceStatus').textContent = `tracking ${tracker.fps.toFixed(0)} fps, ${f.ms.toFixed(0)} ms/frame`;
  if (recording) recording.push(f);
  drawMeters(f);
  if (!faceOn || paused) return;
  const talking = now < talkUntil;
  for (const [name, d] of Object.entries(detectors)) {
    const b = config.face.gestures[name];
    if (talking && movesWhenTalking(d.cal.signal)) {
      if (d.reset() && b.mode === 'hold') ctrl.release(b.button, `face:${name}`);
      continue;
    }
    const ch = d.update(f);
    if (ch === true) {
      if (b.mode === 'hold') ctrl.press(b.button, `face:${name}`);
      else ctrl.tap(b.button, 'face', config.voice.tapMs);
    } else if (ch === false && b.mode === 'hold') {
      ctrl.release(b.button, `face:${name}`);
    }
  }
  if (head) {
    const [x, y] = head.update(f);
    if (config.face.head.mode === 'dpad') {
      const d = stickToDpad(x, y, config.face.head.dpadLevel);
      if (d !== headDpad) {
        if (headDpad) ctrl.release(headDpad, 'head');
        if (d) ctrl.press(d, 'head');
        headDpad = d;
      }
    } else {
      ctrl.setStick(config.face.head.stick, 'head', +x.toFixed(2), +y.toFixed(2));
    }
  }
}

const tracker = new FaceTracker($('video'), onFrame, (s) => { $('faceStatus').textContent = s; });

// ---------- voice ----------
let parser = new CommandParser(config.voice);
let utter = new UtteranceTracker(parser);
let listener = null;

function act(actions) {
  for (const a of actions) {
    if (a.type === 'pause') { paused = true; releaseFace(); }
    else if (a.type === 'resume') paused = false;
    else if (a.type === 'releaseAll') ctrl.releaseSource('voice');
    else if (a.type === 'tap') ctrl.tap(a.button, 'voice', config.voice.tapMs);
    else if (a.type === 'hold') {
      const dir = { DPAD_UP: [0, 1], DPAD_DOWN: [0, -1], DPAD_LEFT: [-1, 0], DPAD_RIGHT: [1, 0] }[a.button];
      if (dir) ctrl.setStick(config.voice.hold.stick, 'voice', dir[0], dir[1]);
      else ctrl.press(a.button, 'voice');
    }
  }
  $('paused').hidden = !paused;
}

function heard(text, final) {
  talkUntil = performance.now() + config.face.talkMuteMs;
  $('heard').textContent = text;
  act(final ? utter.final(text) : utter.partial(text));
}

// ---------- calibration ----------
async function capture(label, ms) {
  $('calPrompt').textContent = label;
  recording = [];
  for (let left = ms; left > 0; left -= 100) {
    $('calCount').textContent = (left / 1000).toFixed(1);
    await sleep(100);
  }
  const frames = recording;
  recording = null;
  $('calCount').textContent = '';
  return frames;
}

async function calibrateAll() {
  if (!tracker.running) await startCamera();
  const wasOn = faceOn;
  faceOn = false;
  releaseFace();
  const log = [];
  try {
    $('calPrompt').textContent = 'Get comfortable and look at the screen.';
    await sleep(2000);
    const rest = await capture('Relax your face and keep still', 3000);
    profile.head_neutral = headNeutral(rest);
    for (const [name, b] of Object.entries(config.face.gestures)) {
      await sleep(800);
      const active = await capture(b.prompt, 3000);
      try {
        profile.gestures[name] = calibrateSignal(b.signal, rest, active);
        log.push(`✓ ${name}`);
      } catch (e) {
        if (!(e instanceof CalibrationError)) throw e;
        log.push(`✗ ${name}: ${e.message}`);
      }
    }
    if (config.face.head.mode !== 'off') {
      await sleep(800);
      const right = await capture('Turn your head a little to the RIGHT and hold', 2000);
      await sleep(800);
      const up = await capture('Tilt your head a little UP and hold', 2000);
      try {
        profile.settings.head_signs = { x: headSign(rest, right, 'head_yaw'), y: headSign(rest, up, 'head_pitch') };
        log.push('✓ head');
      } catch (e) { log.push(`✗ head: ${e.message}`); }
    }
    saveProfile();
    $('calPrompt').textContent = 'Done. ' + log.join(' · ');
  } catch (e) {
    $('calPrompt').textContent = `Stopped: ${e.message}`;
  }
  faceOn = wasOn;
}

async function discover() {
  if (!tracker.running) await startCamera();
  $('calPrompt').textContent = 'Relax first…';
  await sleep(1500);
  const rest = await capture('Relax your face and keep still', 3000);
  await sleep(600);
  const active = await capture('Now make ANY movement you can do comfortably, again and again', 4000);
  const signals = Object.keys(active[0]?.values || {}).filter((s) => s !== '_neutral').concat(['head_yaw', 'head_pitch', 'head_roll']);
  const top = rankSignals(rest, active, signals);
  $('calPrompt').textContent = top.length
    ? 'Best matches (signal, strength): ' + top.map(([s, v]) => `${s} ${v}`).join(', ') + '. Add one as a gesture in Settings.'
    : 'Nothing changed clearly. Try a bigger movement or better light.';
}

// ---------- UI ----------
function drawState(st) {
  for (const b of ALL_BUTTONS) $(`st-${b}`)?.classList.toggle('on', st.buttons.has(b));
  const dot = (id, x, y) => { const d = $(id); if (d) { d.style.left = `${50 + x * 45}%`; d.style.top = `${50 - y * 45}%`; } };
  dot('lstick', st.lx, st.ly);
  dot('rstick', st.rx, st.ry);
}

let lastMeter = 0;
function drawMeters(f) {
  const now = performance.now();
  if (now - lastMeter < 100) return;
  lastMeter = now;
  const rows = Object.entries(config.face.gestures).map(([name, b]) => {
    const cal = profile.gestures[name];
    const v = f.values[cal?.signal || b.signal] ?? 0;
    const lv = cal ? (v - cal.neutral) / (cal.peak - cal.neutral || 1) : v;
    const on = detectors[name]?.active;
    return `<div class="meter ${on ? 'on' : ''}"><span>${name} → ${b.button}</span><i style="width:${Math.max(0, Math.min(1, lv)) * 100}%"></i>${cal ? `<b style="left:${cal.on_level * 100}%"></b>` : ''}</div>`;
  });
  rows.push(`<div class="small">head yaw ${f.yaw.toFixed(1)}°, pitch ${f.pitch.toFixed(1)}°</div>`);
  $('meters').innerHTML = rows.join('');
}

function renderCalibrationList() {
  const names = Object.keys(config.face.gestures);
  const done = names.filter((n) => profile.gestures[n]);
  $('calSummary').textContent = `${player}: ${done.length} of ${names.length} gestures calibrated` +
    (profile.head_neutral ? '' : ', head not calibrated');
  $('playerName').value = player;
}

function buildPad() {
  const pad = $('pad');
  for (const b of ['DPAD_UP', 'DPAD_LEFT', 'DPAD_RIGHT', 'DPAD_DOWN', 'A', 'B', 'X', 'Y', 'L', 'R', 'ZL', 'ZR', 'MINUS', 'PLUS', 'HOME', 'CAPTURE', 'LSTICK', 'RSTICK']) {
    const el = document.createElement('button');
    el.id = `st-${b}`;
    el.textContent = b.replace('DPAD_', '').replace('LSTICK', 'L-click').replace('RSTICK', 'R-click');
    el.className = 'padbtn';
    const down = (e) => { e.preventDefault(); ctrl.press(b, 'pad'); };
    const up = (e) => { e.preventDefault(); ctrl.release(b, 'pad'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
    pad.appendChild(el);
  }
}

async function startCamera() {
  try { await tracker.start(); } catch (e) { $('faceStatus').textContent = `camera: ${e.message}`; throw e; }
}

function bind() {
  $('connect').onclick = async () => {
    try { await dongle.connect(); } catch (e) { $('dongleStatus').textContent = e.message; }
  };
  $('faceToggle').onchange = async (e) => {
    faceOn = e.target.checked;
    if (faceOn && !tracker.running) await startCamera().catch(() => { faceOn = false; e.target.checked = false; });
    if (!faceOn) releaseFace();
  };
  $('voiceToggle').onchange = (e) => {
    listener ??= new Listener(config.voice.lang, (t) => heard(t, false), (t) => heard(t, true), (s) => { $('voiceStatus').textContent = s; });
    if (!listener.supported) { $('voiceStatus').textContent = 'speech not supported in this browser'; e.target.checked = false; return; }
    if (e.target.checked) listener.start(); else { listener.stop(); ctrl.releaseSource('voice'); }
  };
  $('stopAll').onclick = () => { ctrl.releaseAll(); releaseFace(); };
  $('calibrate').onclick = calibrateAll;
  $('discover').onclick = discover;
  $('switchPlayer').onclick = () => {
    player = $('playerName').value.trim() || 'player1';
    profile = loadProfile(player);
    config = profile.settings.config || clone(DEFAULT_CONFIG);
    resetParsers();
    saveProfile();
    $('configText').value = JSON.stringify(config, null, 2);
  };
  $('saveConfig').onclick = () => {
    try {
      config = JSON.parse($('configText').value);
      resetParsers();
      saveProfile();
      $('configMsg').textContent = 'Saved.';
    } catch (e) { $('configMsg').textContent = `Not saved: ${e.message}`; }
  };
  $('resetConfig').onclick = () => { $('configText').value = JSON.stringify(DEFAULT_CONFIG, null, 2); };
  $('exportProfile').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' }));
    a.download = `${player}.json`;
    a.click();
  };
  $('importProfile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      profile = JSON.parse(await f.text());
      player = profile.player || player;
      profile.settings ??= {};
      profile.settings.head_signs ??= { x: 1, y: 1 };
      config = profile.settings.config || config;
      resetParsers();
      saveProfile();
      $('configText').value = JSON.stringify(config, null, 2);
    } catch (err) { $('configMsg').textContent = `Import failed: ${err.message}`; }
  };
  for (const t of document.querySelectorAll('nav button')) {
    t.onclick = () => {
      for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== t.dataset.tab;
      for (const o of document.querySelectorAll('nav button')) o.classList.toggle('active', o === t);
    };
  }
}

function resetParsers() {
  parser = new CommandParser(config.voice);
  utter = new UtteranceTracker(parser);
}

buildPad();
bind();
buildFace();
$('configText').value = JSON.stringify(config, null, 2);
if (!navigator.bluetooth) $('dongleStatus').textContent = 'no Web Bluetooth here: open in Chrome on Android';
navigator.wakeLock?.request('screen').catch(() => {});
