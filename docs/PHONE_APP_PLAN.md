# Phone app with mGBA built in (plan, 29 Dec 2026)

Goal: one app on the phone that plays the player's own FireRed and Minish Cap with the AI Assist
working, first as a web app installed from the browser (PWA) built with Flutter, later as App Store
and Play Store apps from the same Flutter code.

## What the assist really needs

The Stage 1 assist does not read the game's memory. It works from the game's 240 x 160 picture only
(`voice_helper/assist/__init__.py`, `capture.py`), with small vision models (`brain.py`: screen.onnx,
people.onnx, and ground.onnx / things.onnx for Minish Cap) and presses buttons on the virtual pad.
On the Surface it copies the picture out of the mGBA window.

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
