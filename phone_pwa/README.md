# Everplay as an installed app, without an APK

Two apps that install from a link (PWAs), both put online by `deploy.sh`:
- **Everplay** (`PROJECT-app.web.app`): the real one. The Android app's own pages, unchanged (`voice_helper/web`, built by
  `scripts/build_preview.py --phone`), on top of `everplay/`.
- **Everplay Test** (`PROJECT-test.web.app`): times each part on a phone. Described further down.

## Everplay: what is where

- `everplay/boot.js`: Install in a browser tab; from the icon, updates and then opens the pages.
- `everplay/play/native.js`: what `HomeActivity.java` and `Store.java` do in the Android app (`window.Native`): files, camera, voice, log.
- `everplay/play/core.js`: the rules for words, face and pad, the same as `android/core`. `node test/core.test.mjs` holds both to the
  same recorded examples, so change a rule in both.
- `everplay/play/layer.js`: Everplay on top of any game (`PlayLayer`): voice, face, touch, gamepad, the menu, the button swap, with
  `ear.js`, `eye.js`, `looker.js`. A new kind of game gives it a few functions, listed at the top of the file.
- `everplay/play/game.js`: Game Boy Advance games (`GbaActivity`), with `touch.js` and `sound.js`.
- `everplay/play/zelda.js`, `touch64.js` and `everplay/zelda/`: Ocarina of Time (`ZeldaActivity`), described below.
- `everplay/play/pack.js`: zip files and engine packs the player adds by hand.
- `everplay/mgba/`: mGBA b01b445 with `engine/avc_core.c`; `engine/build_wasm.sh` rebuilds it (needs Emscripten).
- Games and saves are kept in the installed app (IndexedDB `everplay-files`) and never leave the phone.
- `node test/everplay.test.cjs` (after `build.sh`) plays a stand-in cartridge. See its first lines for the voice and face run.

Not in it yet: sign-in, AI Assist, the Switch dongle, moving saves over from the Android app.

## Ocarina of Time

The engine (cel-shaded Ship of Harkinian, built for browsers) has no licence that lets us publish it, so **it is never in this
repository or online**. It is a file, made with `make_pack.py`, that the player adds once; then they add their own game file,
which the engine turns into its own format on the phone. `sw.js` answers `/engine/oot/...` from that pack.
- The engine runs in an iframe (`zelda/frame.js`) and sees Everplay's pad as an ordinary gamepad. Leaving the game removes the page.
- The engine's own changes and how to build it are kept with the private files, not here.
- `PACK=<pack> FILES=<folder> node test/zelda.test.cjs` checks all but the game itself, which needs a real game file.

# Everplay Test

A small app that installs from a link (a PWA) and times each part of Everplay on a real phone. It is also the pattern for
the real one: opened in a browser tab it shows only **Install**; from its icon it is full screen, works offline, and takes
new versions from Google Cloud by itself, fetching only the files that changed.

## Put it online

In the Google Cloud console, open the project, then Cloud Shell (`>_`), and paste:

```
git clone -b claude/project-thread-2cln1b https://github.com/danielblaiseburke-dev/accessible-controller everplay-test
PROJECT=accessible-controller bash everplay-test/phone_pwa/deploy.sh
```

It prints both links to open on the phone. That is the first time only.

**After that, updates publish themselves.** `bash everplay-test/phone_pwa/setup_publishing.sh`, run once in Cloud Shell, lets the GitHub
workflow `.github/workflows/everplay-web.yml` put both apps online, without any key or password. From then on, every push to
`claude/project-thread-2cln1b` that changes `phone_pwa/` is checked and published. Push there only what is finished.
- `[skip ci]` in the newest commit's message stops publishing. Use it when the push also changes files that start a full Android build
  (`android/`, `voice_helper/web/`, `webapp/js/`, `scripts/build_preview.py`), then publish with a second push that changes only `phone_pwa/`.
- It doesn't put up the crash report server. Once a billing account is linked, run `deploy.sh` by hand once and add `REPORTS` and
  `REGION` to the workflow's publishing step, or the next update drops the reports' address.

With a billing account on the project it also adds crash reports and usage (Cloud Run `everplay-reports`, read in Error
Reporting and Cloud Logging) and an email at the first cent spent. Without one, the app works and those are left out.

## What is where

- `web/`: the app. `update.js` and `sw.js` keep it up to date, `checks.js` does the timing, `report.js` sends crashes.
- `web/models/`: the shape of AI Assist's two busiest models, filled with random numbers. The real ones stay private.
- `build.sh` puts `dist/` together, `deploy.py` sends it to Firebase Hosting, `reports/` is the crash report server.
- Tests, after `build.sh`: `node test/app.test.cjs`, `python3 test/deploy.test.py`, `cd reports && python -m pytest -q`.

"Good" means 57 frames a second, words within half a second, 20 looks at the face a second, and AI Assist within 200 ms.
These limits are our first guesses.

## Pokémon Emerald in 3D (trial)
`web/emerald.html` plays your own US Emerald file, unchanged, with the 3D view from [Emerald Lab](https://github.com/NathanMabasa/emerald-lab) (MIT) on mGBA (MPL-2.0). No game file is in here or ever uploaded.
- `emerald/play.ts` is our screen around it; `emerald/build.sh <emerald-lab folder>` rebuilds `web/emerald/emerald.js`, which is kept in the repository.
- `test/emerald.test.cjs` checks the picker, buttons, saving and offline use with a stand-in cartridge. The 3D view itself needs the real game, so it is only tried on the phone.
