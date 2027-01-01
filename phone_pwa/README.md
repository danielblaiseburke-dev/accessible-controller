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

## Wii games (the part underneath; no page uses it yet)

[Dolphin](https://dolphin-emu.org) compiled for browsers plays the player's own Wii file (.rvz, .wbfs, .iso, .ciso, .wia, or a .dol program), unchanged.
It is GPL software and may be served: `everplay/wii/engine-source.txt` says where it and its source are, `engine.patch` is what we changed.
- From a page: `Native.wii.add(file, progress)`, `.games()`, `.play(id, 'nunchuk' | 'sideways')`, `.remove(id)`. `everplay/wii/controls.js` has the starting
  words, face moves and button names; changes for one game are kept under its id like any other game's.
- The engine (15 MB) isn't in `files.json`: a phone fetches it with its first Wii game and keeps it (`wii/keep.js`), so others never download it.
- With a Nunchuk the head points the Remote straight at a spot and pucker walks; a finger on the picture points and presses A. No keys are drawn yet.
- Saving keeps the whole machine, in-game saves too, so **a save inside the game lasts only once Everplay has saved as well**. A saved place may not open with
  another engine version: before changing the version in `build.sh`, check that an old place still opens.
- `node test/wii.test.cjs` plays `test/testwii.dol`, our own small program (`engine/wii-test/`). Its first lines tell how to run it with spoken words and with WebGPU,
  the way phones draw. Without a graphics card that needs Mesa's lavapipe and
  `BROWSER_ARGS="--enable-unsafe-webgpu --ignore-gpu-blocklist --enable-features=Vulkan --use-vulkan=native --use-angle=vulkan --disable-vulkan-surface"`;
  Chrome's own SwiftShader loses the graphics device.
- **Texture packs**: `Native.wii.textures.add(id, source, progress)` takes a .zip or a folder's files, `.remove(id)` drops them. `wii/picture.js` turns each picture into
  a .png of at most 512 a side (the game's picture is 640 by 480), since the engine can't show compressed .dds here. They are read from storage when the game
  needs them, never all at once: the engine has 1.5 GB in all, a picture in use takes twice its size, and running out stops the game, so past 200 MB
  of pictures (`TEXTURE_ROOM` in `engine.patch`) the game shows its own. Only with WebGPU, and only for games from a disc.
  `engine_memory.py` changes the compiled engine, which otherwise gives packs no memory. Tests: `test/pictures.test.py`, `test/wii-packs.test.cjs`.
- **Everplay Test** has “Wii game speed” (`web/wii.html`, `web/wii-check.js`): choose a game file, play with touch buttons, and Menu tells how fast it ran, by the
  Wii's own clock. It uses this same engine and page, and reads the file where it is, without copying it. `node test/wii-check.test.cjs` checks it.
- Not tried: a real Wii game, and any phone.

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
- It also publishes when the pages themselves change (`voice_helper/web/`, `webapp/js/`, `scripts/build_preview.py`, the games' `controls.json`).
- `[skip ci]` in the newest commit's message stops publishing. No push builds an APK any more.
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
