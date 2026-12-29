// Phone app: voice + face + head -> one controller -> Bluetooth -> Pico dongle -> Switch.
// First run: welcome -> camera -> face scan -> calibration -> try it -> dongle (the intro).
import {
  applyHeadItem, calibrateSignal, CalibrationError, calibrationPlan, headItem, headNeutral, rankSignals,
} from './calibrate.js';
import { clone, DEFAULT_CONFIG } from './config.js';
import { Controller } from './controller.js';
import { Dongle } from './dongle.js';
import { FaceTracker } from './face.js';
import {
  FACE_BUTTONS, GestureDetector, HEAD_LOOK, HeadStick, movesWhenTalking, routeHead, stickToDpad,
} from './gestures.js';
import { DiagLog, pressReport } from './log.js';
import { ALL_BUTTONS, encode } from './report.js';
import { CHECKS, FaceScan } from './scan.js';
import { CommandParser, Listener, UtteranceTracker } from './voice.js';

const VERSION = 'phone-2026-12-29';
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- logs ----------
const log = new DiagLog();
log.write('app', { version: VERSION, ua: navigator.userAgent, screen: `${screen.width}x${screen.height}`, dpr: devicePixelRatio });
setInterval(() => log.flush(), 5000);
addEventListener('visibilitychange', () => { if (document.hidden) log.flush(); });
addEventListener('error', (e) => log.write('error', { where: 'page', message: String(e.message) }));
addEventListener('unhandledrejection', (e) => log.write('error', { where: 'promise', message: String(e.reason?.message || e.reason) }));

// ---------- player profile ----------
let player = localStorage.getItem('avc.player') || 'player1';
let profile = loadProfile(player);
let config = withDefaults(profile.settings.config);

function withDefaults(c) {
  // Older profiles (before 29 Dec) lack the 3D head settings: fill them in, keep her own values.
  const d = clone(DEFAULT_CONFIG);
  if (!c) return d;
  return { ...d, ...c, face: { ...d.face, ...c.face, head: { ...d.face.head, ...c.face?.head } } };
}
function emptyProfile(name) {
  return { player: name, gestures: {}, head_neutral: null, version: 1, settings: { head_signs: { x: 1, y: 1, r: 1 } } };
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
let lastButtons = '';
const dongle = new Dongle(
  (s) => { $('dongleStatus').textContent = s; $('introDongleMsg').textContent = s; log.write('dongle', { status: s }); },
  ({ median, max, last, seq: s }) => {
    $('rtt').textContent = `${median.toFixed(0)} ms (worst ${max.toFixed(0)})`;
    if (last !== undefined) log.write('echo', { seq: s, rtt: Math.round(last) });
  },
);
let sendQueued = false;
const ctrl = new Controller(() => {
  if (sendQueued) return;
  sendQueued = true;
  queueMicrotask(() => { sendQueued = false; push(); });
});
function push() {
  const st = ctrl.state();
  const s = seq++ & 0xff;
  dongle.send(encode(st, s));
  const buttons = [...st.buttons].sort();
  if (buttons.join() !== lastButtons) {
    lastButtons = buttons.join();
    log.write('report', { seq: s, buttons, lx: +st.lx.toFixed(2), ly: +st.ly.toFixed(2), rx: +st.rx.toFixed(2), ry: +st.ry.toFixed(2), sent: dongle.connected });
  }
  log.sticks(st);
  drawState(st);
}
setInterval(push, 100); // keep-alive: the dongle lets go after 500 ms of silence

// ---------- face ----------
let detectors = {};
let head = null;
let faceOn = false;
let paused = false;
let looking = false;
let talkUntil = 0;
let lostSince = null;
let lostLogged = false;
let recording = null;
let headDpad = null;
let frameSink = null;            // the face scan listens here while it runs
const second = { frames: 0, empty: 0, ms: 0, t0: performance.now() };

function buildFace() {
  detectors = {};
  for (const [name, b] of Object.entries(config.face.gestures)) {
    const cal = profile.gestures[name];
    if (cal) detectors[name] = new GestureDetector(b, cal);
  }
  const h = config.face.head;
  head = h.mode !== 'off' && profile.head_neutral ? new HeadStick(h, profile.head_neutral, profile.settings.head_signs) : null;
  renderCalibration();
}

function releaseFace() {
  for (const d of Object.values(detectors)) d.reset();
  head?.center();
  headDpad = null;
  setLooking(false, 'released');
  ctrl.releaseSource('face');
  ctrl.releaseSource('head');
}

function setLooking(on, why) {
  if (looking === on) return;
  looking = on;
  $('looking').hidden = !on;
  log.write('head', { look: on, why });
}

function recenter(why) {
  if (head?.recenter()) {
    log.write('head', { recentred: true, why, yaw: +head.neutralYaw.toFixed(1), pitch: +head.neutralPitch.toFixed(1), roll: +head.neutralRoll.toFixed(1) });
    return true;
  }
  return false;
}

function logSecond(now) {
  if (now - second.t0 < 1000) return;
  const secs = (now - second.t0) / 1000;
  log.write('face', { fps: +(second.frames / secs).toFixed(1), ms: +(second.frames ? second.ms / second.frames : 0).toFixed(1), noFace: second.empty, on: faceOn, paused });
  Object.assign(second, { frames: 0, empty: 0, ms: 0, t0: now });
}

function onFrame(f) {
  const now = performance.now();
  second.frames++;
  logSecond(now);
  frameSink?.(f);
  if (!f) {
    second.empty++;
    lostSince ??= now;
    if (now - lostSince > config.face.lostFaceMs) {
      if (!lostLogged) { log.write('lost', { afterMs: Math.round(now - lostSince) }); lostLogged = true; }
      releaseFace();
    }
    $('faceStatus').textContent = 'no face in view';
    return;
  }
  second.ms += f.ms;
  if (lostLogged) { log.write('found', { afterMs: Math.round(now - lostSince) }); lostLogged = false; }
  lostSince = null;
  $('faceStatus').textContent = `tracking ${tracker.fps.toFixed(0)} fps, ${f.ms.toFixed(0)} ms/frame`;
  if (recording) recording.push(f);
  drawMeters(f);
  if (!faceOn || paused) return;
  const talking = now < talkUntil;
  for (const [name, d] of Object.entries(detectors)) {
    const b = config.face.gestures[name];
    if (talking && movesWhenTalking(d.cal.signal)) {
      if (d.reset()) {
        if (b.button === HEAD_LOOK) setLooking(false, 'talking');
        else if (b.mode === 'hold') ctrl.release(b.button, `face:${name}`);
      }
      continue;
    }
    const ch = d.update(f);
    if (ch === null) continue;
    const lv = +((f.values[d.cal.signal] - d.cal.neutral) / ((d.cal.peak - d.cal.neutral) || 1)).toFixed(2);
    log.write('gesture', { name, on: ch, button: b.button, level: lv, signal: d.cal.signal });
    if (FACE_BUTTONS.includes(b.button)) {
      if (b.button === HEAD_LOOK) setLooking(ch, name);
      else if (ch) recenter(name);
      continue;
    }
    if (ch === true) {
      if (b.mode === 'hold') ctrl.press(b.button, `face:${name}`);
      else ctrl.tap(b.button, 'face', config.voice.tapMs);
    } else if (b.mode === 'hold') {
      ctrl.release(b.button, `face:${name}`);
    }
  }
  if (head) {
    const [x, y] = head.update(f);
    const r = routeHead(config.face.head.mode, looking, x, y, head.turn);
    if (r.dpad) {
      const d = stickToDpad(r.dpad[0], r.dpad[1], config.face.head.dpadLevel);
      if (d !== headDpad) {
        if (headDpad) ctrl.release(headDpad, 'head');
        if (d) ctrl.press(d, 'head');
        headDpad = d;
      }
    } else if (headDpad) { ctrl.release(headDpad, 'head'); headDpad = null; }
    if (r.left) ctrl.setStick('L', 'head', +r.left[0].toFixed(2), +r.left[1].toFixed(2));
    ctrl.setStick('R', 'head', +r.right[0].toFixed(2), +r.right[1].toFixed(2));
  }
}

const tracker = new FaceTracker($('video'), onFrame, (s) => { $('faceStatus').textContent = s; });

async function startCamera() {
  if (tracker.running) return;
  try {
    await tracker.start();
    log.write('camera', { started: true, ...tracker.cameraInfo });
  } catch (e) {
    $('faceStatus').textContent = `camera: ${e.message}`;
    log.write('camera', { started: false, error: String(e.message) });
    throw e;
  }
}

/** The one video element moves into whichever screen shows the camera. */
function placeVideo(id) {
  const box = $(id);
  if (box && $('video').parentElement !== box) box.prepend($('video'));
}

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
  const actions = final ? utter.final(text) : utter.partial(text);
  if (actions.length || final) log.write('heard', { text, final, actions });
  act(actions);
}

// ---------- face scan (intro, and "Scan face again") ----------
function scanFace() {
  return new Promise((resolve) => {
    const scan = new FaceScan();
    const list = $('scanChecks');
    list.innerHTML = CHECKS.map(([id, label]) => `<li id="chk-${id}">${esc(label)}</li>`).join('');
    let lastState = '';
    const t0 = performance.now();
    log.write('scan', { started: true });
    frameSink = (f) => {
      const { checks, done, progress } = scan.feed(f);
      tracker.drawPoints($('scanCanvas'), done ? '#3ccf7a' : '#4aa3ff');
      $('scanRing').style.setProperty('--p', progress);
      let tip = '';
      for (const [id] of CHECKS) {
        $(`chk-${id}`).classList.toggle('ok', checks[id].ok);
        if (!checks[id].ok && !tip) tip = checks[id].tip;
      }
      $('scanTip').textContent = done ? 'Face scan done.' : (tip || 'Hold still…');
      const state = CHECKS.map(([id]) => (checks[id].ok ? '1' : '0')).join('');
      if (state !== lastState) {   // log only when a check changes, with the numbers behind it
        lastState = state;
        log.write('scan', { checks: Object.fromEntries(CHECKS.map(([id]) => [id, checks[id].ok])),
          box: f?.box && Object.fromEntries(Object.entries(f.box).map(([k, v]) => [k, +v.toFixed(3)])),
          light: f ? Math.round(f.light) : null, yaw: f ? +f.yaw.toFixed(1) : null, pitch: f ? +f.pitch.toFixed(1) : null });
      }
      if (done) {
        frameSink = null;
        const res = scan.result;
        profile.head_neutral = headNeutral(res.rest);
        profile.settings.scan = { at: new Date().toISOString(), faceWidth: +res.faceWidth.toFixed(3), light: Math.round(res.light) };
        log.write('scan', { done: true, seconds: +((performance.now() - t0) / 1000).toFixed(1), ...profile.settings.scan, head_neutral: profile.head_neutral });
        saveProfile();
        resolve(res);
      }
    };
  });
}

// ---------- calibration (intro and Calibrate tab share it) ----------
let calUi = { prompt: 'calPrompt', count: 'calCount', list: null };
let calibrating = false;

async function capture(text, ms) {
  $(calUi.prompt).textContent = text;
  recording = [];
  for (let left = ms; left > 0; left -= 100) {
    $(calUi.count).textContent = (left / 1000).toFixed(1);
    await sleep(100);
  }
  const frames = recording;
  recording = null;
  $(calUi.count).textContent = '';
  return frames;
}

function markItem(id, text, ok) {
  if (!calUi.list) return;
  let li = $(`cal-${id}`);
  if (!li) { li = document.createElement('li'); li.id = `cal-${id}`; $(calUi.list).append(li); }
  li.textContent = text;
  li.classList.toggle('ok', ok === true);
  li.classList.toggle('bad', ok === false);
}

/** Runs the guided calibration. only = one item ('turn', 'nod', 'tilt' or a gesture name), or all. */
async function runCalibration(only = null) {
  if (calibrating) return [];
  calibrating = true;
  const wasOn = faceOn;
  const results = [];
  try {
    await startCamera();
    faceOn = false;
    releaseFace();
    const plan = calibrationPlan(config.face, only);
    log.write('cal', { started: true, only, steps: plan.map((s) => `${s.id}${s.side ? `:${s.side}` : ''}`) });
    $(calUi.prompt).textContent = 'Get comfortable and look at the phone.';
    await sleep(1500);
    const rest = await capture('Relax your face and keep still', only ? 2000 : 3000);
    if (!only) profile.head_neutral = headNeutral(rest);
    log.write('cal', { step: 'rest', frames: rest.length, head_neutral: headNeutral(rest) });
    for (let i = 0; i < plan.length; i++) {
      const s = plan[i];
      await sleep(700);
      if (s.kind === 'gesture') {
        const active = await capture(s.prompt, s.ms);
        try {
          profile.gestures[s.id] = calibrateSignal(s.signal, rest, active);
          log.write('cal', { step: s.id, ok: true, frames: active.length, ...profile.gestures[s.id] });
          results.push([s.id, true, '']);
          markItem(s.id, `✓ ${label(s.id)}`, true);
        } catch (e) {
          if (!(e instanceof CalibrationError)) throw e;
          log.write('cal', { step: s.id, ok: false, frames: active.length, signal: s.signal, why: e.message });
          results.push([s.id, false, e.message]);
          markItem(s.id, `✗ ${label(s.id)}: ${e.message}`, false);
        }
      } else {
        const a = await capture(s.prompt, s.ms);
        await sleep(500);
        const b = await capture(plan[++i].prompt, s.ms);
        try {
          const item = headItem(rest, a, b, s.signal);
          const next = applyHeadItem(config.face.head, profile.settings.head_signs || { x: 1, y: 1, r: 1 }, s.id, item);
          config.face.head = next.head;
          profile.settings.head_signs = next.signs;
          log.write('cal', { step: s.id, ok: true, frames: [a.length, b.length], sign: item.sign, reachDeg: [item.reachA, item.reachB],
            deadzoneDeg: s.id === 'tilt' ? next.head.rollDeadzoneDeg : next.head.deadzoneDeg,
            rangeDeg: s.id === 'tilt' ? next.head.rollRangeDeg : next.head.rangeDeg });
          results.push([s.id, true, '']);
          markItem(s.id, `✓ ${label(s.id)}: ${Math.min(item.reachA, item.reachB).toFixed(0)}° each way`, true);
        } catch (e) {
          if (!(e instanceof CalibrationError)) throw e;
          log.write('cal', { step: s.id, ok: false, frames: [a.length, b.length], why: e.message });
          results.push([s.id, false, e.message]);
          markItem(s.id, `✗ ${label(s.id)}: ${e.message}`, false);
        }
      }
    }
    saveProfile();
    const bad = results.filter((r) => !r[1]).length;
    $(calUi.prompt).textContent = bad ? `Done, but ${bad} need another try.` : 'Done. Everything is calibrated.';
    log.write('cal', { done: true, ok: results.length - bad, failed: bad });
  } catch (e) {
    $(calUi.prompt).textContent = `Stopped: ${e.message}`;
    log.write('error', { where: 'calibration', message: String(e.message) });
  }
  faceOn = wasOn;
  calibrating = false;
  return results;
}

const LABELS = { turn: 'Turn left and right', nod: 'Nod up and down', tilt: 'Tilt to each shoulder' };
function label(id) {
  if (LABELS[id]) return LABELS[id];
  const g = config.face.gestures[id];
  const what = { HEAD_LOOK: 'look around', HEAD_CENTER: 're-centre' }[g?.button] || g?.button;
  return `${id.replace(/_/g, ' ')} → ${what}`;
}

async function discover() {
  await startCamera();
  calUi = { prompt: 'calPrompt', count: 'calCount', list: null };
  $('calPrompt').textContent = 'Relax first…';
  await sleep(1500);
  const rest = await capture('Relax your face and keep still', 3000);
  await sleep(600);
  const active = await capture('Now make ANY movement you can do comfortably, again and again', 4000);
  const signals = Object.keys(active[0]?.values || {}).filter((s) => s !== '_neutral').concat(['head_yaw', 'head_pitch', 'head_roll']);
  const top = rankSignals(rest, active, signals);
  log.write('cal', { step: 'discover', top });
  $('calPrompt').textContent = top.length
    ? 'Best matches (signal, strength): ' + top.map(([s, v]) => `${s} ${v}`).join(', ') + '. Add one as a gesture in Settings.'
    : 'Nothing changed clearly. Try a bigger movement or better light.';
}

// ---------- intro ----------
const STEPS = ['welcome', 'camera', 'scan', 'calibrate', 'try', 'dongle'];
let step = 0;

function showStep(i) {
  step = i;
  const name = STEPS[i];
  for (const s of document.querySelectorAll('#intro > section')) s.hidden = s.dataset.step !== name;
  $('introDots').innerHTML = STEPS.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
  log.write('intro', { step: name });
  if (name === 'scan') {
    placeVideo('scanStage');
    startCamera().then(scanFace).then(() => setTimeout(() => showStep(STEPS.indexOf('calibrate')), 800))
      .catch(() => showStep(STEPS.indexOf('camera')));
  }
  if (name === 'calibrate') {
    placeVideo('calStageIntro');
    calUi = { prompt: 'introCalPrompt', count: 'introCalCount', list: 'introCalList' };
    $('introCalList').innerHTML = '';
    $('introCalStart').hidden = false;
    $('introCalStart').textContent = 'Begin';
    $('introCalNext').hidden = true;
  }
  if (name === 'try') { placeVideo('tryStage'); faceOn = true; $('faceToggle').checked = true; }
}

function openIntro(at = 0) {
  $('intro').hidden = false;
  document.body.classList.add('in-intro');
  showStep(at);
}

function closeIntro() {
  profile.settings.onboarded = new Date().toISOString();
  saveProfile();
  $('intro').hidden = true;
  document.body.classList.remove('in-intro');
  placeVideo('playStage');
  calUi = { prompt: 'calPrompt', count: 'calCount', list: null };
  log.write('intro', { done: true });
}

// ---------- UI ----------
function drawState(st) {
  for (const b of ALL_BUTTONS) $(`st-${b}`)?.classList.toggle('on', st.buttons.has(b));
  const dot = (id, x, y) => { const d = $(id); if (d) { d.style.left = `${50 + x * 45}%`; d.style.top = `${50 - y * 45}%`; } };
  dot('lstick', st.lx, st.ly);
  dot('rstick', st.rx, st.ry);
  dot('tryL', st.lx, st.ly);
  dot('tryR', st.rx, st.ry);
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
    return `<div class="meter ${on ? 'on' : ''}"><span>${esc(label(name))}</span><i style="width:${Math.max(0, Math.min(1, lv)) * 100}%"></i>${cal ? `<b style="left:${cal.on_level * 100}%"></b>` : ''}</div>`;
  });
  rows.push(`<div class="small">head turn ${f.yaw.toFixed(1)}°, nod ${f.pitch.toFixed(1)}°, tilt ${f.roll.toFixed(1)}°</div>`);
  const html = rows.join('');
  $('meters').innerHTML = html;
  if (!$('intro').hidden) $('tryMeters').innerHTML = html;
}

function renderCalibration() {
  const names = Object.keys(config.face.gestures);
  const done = names.filter((n) => profile.gestures[n]);
  const scan = profile.settings.scan;
  $('calSummary').textContent = `${player}: ${done.length} of ${names.length} movements calibrated` +
    (scan ? `, face scanned ${new Date(scan.at).toLocaleDateString()}` : ', face not scanned yet');
  $('playerName').value = player;
  const h = config.face.head;
  const rows = [['turn', h.reachYaw], ['nod', h.reachPitch]];
  if (h.roll === 'camera') rows.push(['tilt', h.rollDeadzoneDeg + h.rollRangeDeg]);
  $('calHead').innerHTML = rows.map(([id, deg]) => `<div class="calrow"><span>${esc(LABELS[id])}<small>${deg ? ` · full speed at ${Math.round(deg)}°` : ''}</small></span><button data-cal="${id}">Calibrate</button></div>`).join('');
  $('calGestures').innerHTML = names.map((n) => {
    const c = profile.gestures[n];
    return `<div class="calrow ${c ? '' : 'todo'}"><span>${esc(label(n))}<small>${c ? '' : ' · not calibrated'}</small></span>` +
      (c ? `<label class="sens">Easier <input type="range" min="0.3" max="0.9" step="0.05" value="${c.on_level}" data-sens="${esc(n)}"> Harder</label>` : '') +
      `<button data-cal="${esc(n)}">Calibrate</button></div>`;
  }).join('');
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

function showLogs() {
  $('logView').textContent = log.lines.slice(-200).join('\n');
}

async function shareLog() {
  log.flush();
  const name = `${log.session}.log`;
  const file = new File([log.text()], name, { type: 'text/plain' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
}

function calHere() {
  calUi = { prompt: 'calPrompt', count: 'calCount', list: null };
  placeVideo('calStage');
}

function bind() {
  $('connect').onclick = async () => {
    try { await dongle.connect(); } catch (e) { $('dongleStatus').textContent = e.message; log.write('dongle', { error: String(e.message) }); }
  };
  $('introConnect').onclick = () => $('connect').onclick();
  $('faceToggle').onchange = async (e) => {
    faceOn = e.target.checked;
    log.write('face', { switched: faceOn ? 'on' : 'off' });
    if (faceOn) await startCamera().catch(() => { faceOn = false; e.target.checked = false; });
    if (!faceOn) releaseFace();
  };
  $('voiceToggle').onchange = (e) => {
    listener ??= new Listener(config.voice.lang, (t) => heard(t, false), (t) => heard(t, true), (s) => { $('voiceStatus').textContent = s; });
    if (!listener.supported) { $('voiceStatus').textContent = 'speech not supported in this browser'; e.target.checked = false; return; }
    if (e.target.checked) listener.start(); else { listener.stop(); ctrl.releaseSource('voice'); }
  };
  $('stopAll').onclick = () => { ctrl.releaseAll(); releaseFace(); log.write('released', { why: 'button' }); };
  $('recenter').onclick = () => { if (!recenter('button')) $('faceStatus').textContent = 'turn on face and head first'; };

  // Intro
  for (const b of document.querySelectorAll('#intro [data-next]')) {
    b.onclick = () => (step + 1 < STEPS.length ? showStep(step + 1) : closeIntro());
  }
  $('introCamera').onclick = async () => {
    try { placeVideo('scanStage'); await startCamera(); showStep(STEPS.indexOf('scan')); } catch (e) {
      $('introCameraMsg').textContent = `The camera didn't start: ${e.message}. Allow the camera for this page in Chrome's settings, then try again.`;
    }
  };
  $('introCalStart').onclick = async () => {
    $('introCalStart').hidden = true;
    $('introCalList').innerHTML = '';
    const res = await runCalibration();
    const bad = res.filter((r) => !r[1]).length;
    $('introCalNext').hidden = false;
    $('introCalNext').textContent = bad ? 'Carry on anyway' : 'Next';
    $('introCalStart').hidden = !bad;
    $('introCalStart').textContent = 'Try again';
  };
  $('tryAgain').onclick = () => showStep(STEPS.indexOf('calibrate'));

  // Calibrate tab
  $('calibrate').onclick = () => { calHere(); runCalibration(); };
  $('rescan').onclick = () => openIntro(STEPS.indexOf('scan'));
  $('replayIntro').onclick = () => openIntro(0);
  $('discover').onclick = () => { calHere(); discover(); };
  $('setup').addEventListener('click', (e) => {
    const id = e.target?.dataset?.cal;
    if (!id) return;
    calHere();
    runCalibration(id);
  });
  $('setup').addEventListener('change', (e) => {
    const n = e.target?.dataset?.sens;
    if (!n || !profile.gestures[n]) return;
    const c = profile.gestures[n];
    c.on_level = +e.target.value;
    c.off_level = Math.max(0.05, +(c.on_level - 0.2).toFixed(2));
    log.write('cal', { step: n, sensitivity: c.on_level });
    saveProfile();
  });
  $('switchPlayer').onclick = () => {
    player = $('playerName').value.trim() || 'player1';
    profile = loadProfile(player);
    config = withDefaults(profile.settings.config);
    resetParsers();
    saveProfile();
    $('configText').value = JSON.stringify(config, null, 2);
    log.write('player', { player });
    if (!profile.settings.onboarded) openIntro(0);

// For the automated page test (tests/journey.test.mjs) and for looking around in Chrome's console.
window.avcDebug = { onFrame, log, ctrl, tracker, get profile() { return profile; }, get config() { return config; }, get step() { return STEPS[step]; } };
  };
  $('saveConfig').onclick = () => {
    try {
      config = withDefaults(JSON.parse($('configText').value));
      resetParsers();
      saveProfile();
      $('configMsg').textContent = 'Saved.';
      log.write('settings', { saved: true });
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
      profile.settings.head_signs ??= { x: 1, y: 1, r: 1 };
      config = withDefaults(profile.settings.config || config);
      resetParsers();
      saveProfile();
      $('configText').value = JSON.stringify(config, null, 2);
    } catch (err) { $('configMsg').textContent = `Import failed: ${err.message}`; }
  };

  // Logs tab
  $('shareLog').onclick = shareLog;
  $('pressReport').onclick = () => { $('logView').textContent = pressReport(log.text()); };
  $('clearLog').onclick = () => {
    log.flush();
    log.lines = [];
    log.session = `app-${Date.now()}`;
    log.write('app', { version: VERSION, newLog: true });
    showLogs();
  };

  for (const t of document.querySelectorAll('nav button')) {
    t.onclick = () => {
      for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== t.dataset.tab;
      for (const o of document.querySelectorAll('nav button')) o.classList.toggle('active', o === t);
      if (t.dataset.tab === 'logs') showLogs();
      if (t.dataset.tab === 'play') placeVideo('playStage');
      if (t.dataset.tab === 'setup') placeVideo('calStage');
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
if (!profile.settings.onboarded) openIntro(0);

// For the automated page test (tests/journey.test.mjs) and for looking around in Chrome's console.
window.avcDebug = { onFrame, log, ctrl, tracker, get profile() { return profile; }, get config() { return config; }, get step() { return STEPS[step]; } };
