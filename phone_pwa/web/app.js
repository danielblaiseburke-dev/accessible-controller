// Everplay Test: installs from a link like the real app will, then times each part on this phone.
import { update, version } from '/update.js';
import * as report from '/report.js';
import { gba, assist, Ear, Face } from '/checks.js';

const page = document.getElementById('page');
const show = (html) => { page.innerHTML = html; return (s) => page.querySelector(s); };
const tap = (el) => new Promise((ok) => el.addEventListener('click', ok, { once: true }));
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const installed = () => ['fullscreen', 'standalone', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
const LOGO = '<img class="logo" src="/logo.svg" alt="">';

let offer, started = false;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; if (!installed()) install(); });
addEventListener('appinstalled', () => { if (!installed()) show(`<div class="mid">${LOGO}<h1>Everplay Test is on your phone</h1><p>Open it from its icon.</p></div>`); });

// In a browser tab there is nothing but the Install button: Everplay is an app, never a web page.
function install() {
  const $ = show(`<div class="mid">${LOGO}<h1>Everplay Test</h1>${offer ? '' : '<p>If Install doesn’t appear, open this link in Chrome, then choose the menu ⋮ and “Add to home screen”.</p>'}</div>
    ${offer ? '<div class="end"><button class="main" id="go">Install</button></div>' : ''}`);
  $('#go')?.addEventListener('click', async () => { offer.prompt(); await offer.userChoice; });
}

async function ready() {
  if (await version()) {
    // Use what is on the phone at once if there is no internet; otherwise take the newest version first.
    try { if (await newest()) return location.reload(); } catch (e) { if (navigator.onLine) report.failure(e, 'update'); /* offline or not whole: the kept version is fine */ }
    return home();
  }
  for (;;) {
    try { await newest(); return location.reload(); } catch (e) {
      const $ = show(`<div class="mid">${LOGO}<h1>Everplay couldn’t finish loading</h1><p>Check the internet, then try again.</p><p class="muted">${safe(e.message)}</p></div><div class="end"><button class="main" id="go">Try again</button></div>`);
      await tap($('#go'));
    }
  }
}

function newest() {
  let bar;
  return update((p) => {
    bar ??= show(`<div class="mid">${LOGO}<h1>Getting Everplay ready</h1><div class="bar"><i></i></div></div>`)('.bar i');
    bar.style.width = `${Math.round(p * 100)}%`;
  });
}

async function home() {
  const v = await version();
  if (!started) { started = true; report.start(v); }
  const $ = show(`<div class="mid">${LOGO}<h1>Test this phone</h1><p>It takes about two minutes. Say five words and look at the camera. Your voice and picture stay on the phone. Timings and crash reports go to Everplay’s own Google Cloud.</p><p class="muted">Version ${safe(v)}</p></div>
    <div class="end"><button class="main" id="go">Start</button><button id="wii">Wii game speed</button><button id="emerald">Pokémon Emerald in 3D</button></div>`);
  $('#wii').onclick = () => { location.href = '/wii.html'; };
  $('#emerald').onclick = () => { location.href = '/emerald.html'; };
  await tap($('#go'));
  await run();
}

const results = [];
async function check(name, fn) {
  report.doing(name);
  try { results.push({ name, ...await fn() }); } catch (e) { results.push({ name, value: 'Didn’t run', good: false, note: e.message }); report.failure(e, name); }
  report.doing('');
  const { value, good, note } = results.at(-1);
  report.event('phone test', { name, value, good, note });
}

async function run() {
  results.length = 0;
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  const rom = await (await fetch('/testgame.gba')).arrayBuffer();
  let ear, face;
  await check('Game Boy Advance', () => { return gba(show('<h1>Game Boy Advance</h1><canvas class="stage"></canvas>')('canvas'), rom, 5000); });
  await check('AI Assist', () => { show(`<div class="mid">${LOGO}<h1>AI Assist</h1><p>Hold on for a few seconds.</p></div>`); return assist(); });
  await check('Voice', async () => {
    show(`<div class="mid">${LOGO}<h1>Voice</h1><p>Allow the microphone if asked.</p></div>`);
    ear = new Ear(); await ear.open();
    const times = [];
    for (const w of Ear.WORDS) { show(`<h1>Say the word</h1><div class="word"><b>${w}</b></div>`); times.push(await ear.word(w)); await new Promise((r) => setTimeout(r, 900)); }
    return ear.result(times);
  });
  await check('Face', async () => {
    face = new Face(show('<h1>Look at the phone</h1><video class="stage" playsinline muted></video>')('video'));
    await face.open();
    return face.run(6000);
  });
  await check('All at once', async () => {
    if (!face?.how || !ear?.rec) throw new Error('Needs voice and face.');
    face.again();
    const stage = show('<h1>Keep looking, and talk if you like</h1><canvas class="stage"></canvas>')('canvas');
    page.append(face.video); face.video.className = 'unseen'; await face.video.play();      // off the page, Chrome stops the camera's picture
    const g = await gba(stage, rom, 6000, () => face.look());
    const f = face.result();
    return { value: `${Math.round(g.fps)} frames a second`, good: g.fps >= 57 && f.fps >= 20, note: `game, voice and face together: face ${Math.round(f.fps)} looks a second, longest pause ${Math.round(g.slowest)} ms` };
  });
  ear?.close(); face?.close(); lock?.release();
  done();
}

async function done() {
  const v = await version();
  const $ = show(`<h1>Results</h1><ul>${results.map((r) => `<li><b>${r.name}</b><span class="${r.good ? 'good' : 'slow'}">${r.good ? 'Good' : 'Not yet'}</span><small>${safe(r.value)}. ${safe(r.note)}.</small></li>`).join('')}</ul>
    <div class="end"><button class="main" id="share">Share the results</button><button id="own">Try my own GBA game</button><button id="again">Test again</button></div><input type="file" id="file" hidden>`);
  $('#share').onclick = async () => {
    const text = `Everplay Test ${v}\n${results.map((r) => `${r.name}: ${r.good ? 'good' : 'not yet'}, ${r.value} (${r.note})`).join('\n')}\n${navigator.hardwareConcurrency} cores, ${screen.width}x${screen.height}, ${navigator.userAgent}`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('#share').textContent = 'Copied'; } } catch { /* closed without sharing */ }
  };
  $('#again').onclick = run;
  $('#own').onclick = () => $('#file').click();
  $('#file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const at = results.findIndex((r) => r.name === 'Your GBA game');
    if (at >= 0) results.splice(at, 1);
    await check('Your GBA game', async () => { const bytes = await f.arrayBuffer(); return gba(show('<h1>Your GBA game</h1><canvas class="stage"></canvas>')('canvas'), bytes, 20000); });
    done();
  };
}

const sw = await navigator.serviceWorker?.register('/sw.js');
if (installed()) {
  if (sw) await navigator.serviceWorker.ready;
  navigator.storage?.persist?.();
  ready();
} else install();
