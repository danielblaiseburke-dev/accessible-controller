# Accessible Virtual Controller

Play PC and Switch games hands-free, with voice first and face and body movements later.
Spoken words are recognised offline and turned into controller input that the game sees as a normal controller.

**Status:** Stage 1 voice helper ready to test; Stage 2 face and head helper built, not yet tested with a real camera and player.

## Stage 1 voice helper

- Offline speech recognition with [Vosk](https://alphacephei.com/vosk/), limited to a short word list for speed and accuracy.
- A plain mapping file, [config/default.toml](config/default.toml): spoken word -> controller button.
- Output as a virtual Xbox 360 controller through ViGEmBus ([vgamepad](https://github.com/yannbouteiller/vgamepad)).
- "go up" keeps walking until "stop"; "stop" always lets go of everything.

Setup: [Windows (Surface Pro)](docs/STAGE1_SETUP.md) or [macOS (keyboard mode)](docs/STAGE1_MAC.md).

## Stage 2 face helper

- Webcam face tracking with [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) (52 face movements and head angles, on the CPU).
- Per-player calibration, so small movements work; `discover` finds which movement a player can make reliably.
- Head turn and nod move the left stick (or d-pad); face gestures press buttons, mapped in [config/face.toml](config/face.toml).
- `--voice` runs the Stage 1 words on the same controller; mouth gestures pause while the player talks.

- Training add-on: record labelled clips, optional GPT-6.3 Astra review, and a personal movement model trained on the computer ([docs/STAGE2_TRAINING.md](docs/STAGE2_TRAINING.md)).

- **Studio**: a local web app with live meters, tuning, calibration, recording and training, plus a big-letter overlay for the player.
- Stage 2 test game: Ship of Harkinian cel-shaded fork ([docs/STAGE2_GAME.md](docs/STAGE2_GAME.md)).

Setup: [docs/STAGE2_SETUP.md](docs/STAGE2_SETUP.md). Plan: [docs/STAGE2_PLAN.md](docs/STAGE2_PLAN.md).

### Developing

```
pip install -r requirements-dev.txt
python -m pytest -q
python -m voice_helper --type        # try the mapping by typing words
python -m voice_helper --dry-run     # speak, see presses printed
python -m face_helper preview --show # see what the camera measures
```

The Windows `.exe` files (VoiceHelper, FaceHelper) are built by GitHub Actions (`.github/workflows/build.yml`) or locally with `scripts/build_windows.ps1`.

## Roadmap

1. Stage 1: voice-only helper, FireRed Remaster on Windows.
2. Stage 2: hardware and movement proof of concept (head and face tracking, Pico dongle on the Switch).
3. Stages 3-4: own phone app (voice + face and body tracking) and Pico 2 W Bluetooth dongle for the Switch.

Scope: [docs/SCOPE.md](docs/SCOPE.md).
