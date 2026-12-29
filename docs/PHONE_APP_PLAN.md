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

## Steps

1. Build mGBA to WebAssembly with the exported frame and memory functions.
2. Flutter web shell: load a game file, show the picture, on-screen GBA buttons, PWA manifest.
3. Prove here, with a tiny test program of our own in place of a game: picture read matches what
   was drawn, memory read matches what was written, button presses reach the game.
4. Run the assist's models in the browser on a frame (needs the model files, which stay on the
   Surface today).
5. Test on the phone, once a test page is online (needs Daniel's yes, its own step).

## What can't be proven here

Real phone Chrome or Safari speed, a real game, the real model files, touch layout.
