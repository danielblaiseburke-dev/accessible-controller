# Phone app with mGBA built in (plan, 29 Dec 2026)

Direction (Daniel, 29 Dec): no Surface at all. The phone is the whole platform: game, controls and
AI Assist all run on it.

Goal: one app on the phone that plays the player's own FireRed and Minish Cap with the AI Assist
working, first as a web app installed from the browser (PWA) built with Flutter, later as App Store
and Play Store apps from the same Flutter code.

## What the assist really needs

The Stage 1 assist does not read the game's memory. It works from the game's 240 x 160 picture only
(`voice_helper/assist/__init__.py`, `capture.py`), with small vision models (`brain.py`: screen.onnx,
people.onnx, and ground.onnx / things.onnx for Minish Cap) and presses buttons on the virtual pad.
On the Surface it copies the picture out of the mGBA window; that part goes away.

With mGBA inside our own app the picture comes straight from the emulator, every frame, with no
window capture. Reading memory also becomes possible, but nothing uses it today.

## Layers

| Layer | PWA (now) | Store apps (later) |
| --- | --- | --- |
| Screens, buttons, settings | Flutter (Dart) | same Flutter code |
| Emulator | mGBA built to WebAssembly with Emscripten, in a canvas (HtmlElementView) | mGBA as a native library through dart:ffi |
| Bridge | `mgba_bridge.js`, called through dart:js_interop | same Dart interface, ffi underneath |
| Picture for the assist | frame buffer copied out of mGBA after each frame | same call |
| Memory (optional) | small exported read8/16/32 functions | same call |
| Vision models | onnxruntime-web | onnxruntime mobile |
| Games and saves | player picks own file; kept in the browser's storage | app's own folder |

One Dart interface (`Emulator`: load, press, release, frame, read) keeps the switch to native
small: only the bridge underneath changes.

## mGBA and its licence (MPL 2.0)

- mGBA's own files stay unchanged where possible. The few exported functions live in a file of
  ours that is compiled with mGBA. Any change to an mGBA file is kept in a patch in this repo, so it
  can be shared as the licence asks.
- No game files are bundled, downloaded or committed. The player loads their own copy.

## What moves off the Surface

| Today on the Surface | On the phone |
| --- | --- |
| mGBA and the window capture | mGBA inside the app, frame read directly |
| Vision models (onnxruntime, Python) | the same .onnx files in onnxruntime-web, later onnxruntime mobile |
| Route finding, runner, battle logic (Python) | rewritten in Dart, one file at a time, with the Python tests as the check |
| Voice commands | webapp/js/voice.js already does this in the browser |
| Face and head controls | webapp/ already does this in the browser |
| Training the models | not on the phone; on a cloud computer or the Mac, files then copied to the phone |

## Ship of Harkinian on iPhone

- Ship of Harkinian itself only ships for Windows, Linux and macOS. The iPhone build in Daniel's
  video is HarkinianPad, a separate open-source project on the Ship of Harkinian engine.
- It is built on a Mac with Xcode, or on GitHub's free Mac runner through PadMint, then installed
  over a cable or with AltStore, SideStore or Sideloadly. Not from the App Store.
- With a free Apple account the install has to be signed again every 7 days; the $99 account makes
  that a year.
- The player brings their own game file; nothing is bundled.
- Our cel-shaded fork's changes would have to be carried onto HarkinianPad.
- Controls: iOS does not let one app press buttons in another app. So voice, face and assist
  either go inside the Ship of Harkinian app itself (its code is open), or arrive as a game
  controller that iOS accepts. Not checked yet which of these is practical.

## Built so far (29 Dec, branch claude/flutter-pwa-mgba)

- `phone_app/native/avc_core.c` + `build_wasm.sh`: mGBA (commit b01b445, files unchanged) built to
  WebAssembly with our bridge: load, frame, picture, buttons, memory reads, sound, saves.
- `phone_app/web/js/`: `emulator.mjs` (the bridge in JS), `player.mjs` (canvas, sound, saves in the
  browser's storage, voice; `window.avc` for Flutter and the assist), `gba_voice.mjs` (GBA words,
  same parser as webapp/js/voice.js), `voicecal.mjs` (voice calibration).
- `phone_app/lib/`: Flutter app. First run: welcome, face scan and calibration (the Stage 2 phone app
  from webapp/, copied in by `tool/sync_face.sh`, unchanged), voice calibration, then games.
  Games: FireRed, The Minish Cap (player picks own file), Ship of Harkinian (native app only).
  `GameHost` is the interface the native builds will implement with dart:ffi.
- `phone_app/test/test_rom/`: our own tiny GBA program used in place of a game.
- Tests: `cd phone_app && npm test` (10 pass: engine in Node on the test program, voice words,
  voice calibration). In headless Chrome 160: the built app starts with no errors, the face step
  loads, a file picked on the games page plays, the on-screen A reaches the game, memory and picture
  reads are right, 59 frames a second.
- Build: `source emsdk_env.sh; phone_app/native/build_wasm.sh; phone_app/tool/sync_face.sh;
  flutter build web --no-web-resources-cdn --base-href /accessible-controller/`.

## Ship of Harkinian inside the app

It can't run in a web page: no browser build of it exists. It needs the native app:
- Android: an open-source Android port exists (Waterdish/Shipwright-Android, last updated Aug 2024).
  Our app and that port would be one Android app, with voice, face and assist feeding a virtual
  controller in the same app. Installing the app's file directly needs no developer account.
- iPhone: HarkinianPad (above), with the controls built into it.
- Either way the player brings their own Ocarina of Time file.

## Steps

1. Done: mGBA to WebAssembly with the exported frame and memory functions.
2. Done: Flutter web shell: journey, load a game file, picture, on-screen GBA buttons, manifest.
3. Done here: with our own test program, picture, memory and button presses all check out.
4. Run the assist's models in the browser on a frame (needs the model files, which stay on the
   Surface today).
5. Test on the phone, once a test page is online (needs Daniel's yes, its own step).

## What can't be proven here

Real phone Chrome or Safari speed, a real game, the real model files, touch layout.
