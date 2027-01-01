// Installs Everplay from a link, keeps it up to date, then opens it (everplay/index.html, the same pages as the Android app).
import { update, version } from '/update.js';
import * as report from '/report.js';

const page = document.getElementById('page'), LOGO = '<img class="logo" src="/logo.svg" alt="">';
const show = (html) => { page.innerHTML = html; return (s) => page.querySelector(s); };
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const installed = () => ['fullscreen', 'standalone', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches);

let offer;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; if (!installed()) install(); });
addEventListener('appinstalled', () => { if (!installed()) show(`<div class="mid">${LOGO}<h1>Everplay is on your phone</h1><p>Open it from its icon.</p></div>`); });

// In a browser tab there is nothing but the Install button: Everplay is an app, never a web page.
function install() {
  const $ = show(`<div class="mid">${LOGO}<h1>Everplay</h1>${offer ? '<p>Play with your voice and your face.</p>' : '<p>If Install doesn’t appear, open this link in Chrome, then choose the menu ⋮ and “Add to home screen”.</p>'}</div>
    ${offer ? '<div class="end"><button class="main" id="go">Install</button></div>' : ''}`);
  $('#go')?.addEventListener('click', async () => { offer.prompt(); await offer.userChoice; });
}

async function open() {
  const v = await version();
  localStorage.setItem('everplay.version', JSON.stringify(v));
  location.replace('/everplay/index.html');
}

async function ready() {
  let bar;
  const newest = () => update((p) => {
    bar ??= show(`<div class="mid">${LOGO}<h1>Getting Everplay ready</h1><div class="bar"><i></i></div></div>`)('.bar i');
    bar.style.width = `${Math.round(p * 100)}%`;
  });
  for (;;) {
    try { await newest(); return open(); } catch (e) {
      // Offline, or the new version didn't arrive whole: the kept version is fine.
      if (await version()) { if (navigator.onLine) report.failure(e, 'update'); return open(); }
      bar = null;
      const $ = show(`<div class="mid">${LOGO}<h1>Everplay couldn’t finish loading</h1><p>Check the internet, then try again.</p><p class="muted">${safe(e.message)}</p></div><div class="end"><button class="main" id="go">Try again</button></div>`);
      await new Promise((ok) => $('#go').addEventListener('click', ok, { once: true }));
    }
  }
}

const sw = await navigator.serviceWorker?.register('/sw.js');
if (installed()) {
  if (sw) await navigator.serviceWorker.ready;
  navigator.storage?.persist?.();
  ready();
} else install();
