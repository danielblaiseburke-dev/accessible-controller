# Accessible Virtual Controller

Play PC and Switch games hands-free, with voice first and face and body movements later.
Spoken words are recognised offline and turned into controller input that the game sees as a normal controller.

**Status:** Stage 1, voice-only proof of concept on Windows (FireRed in mGBA; FireRed Remaster later).

## Stage 1 voice helper

- Offline speech recognition with [Vosk](https://alphacephei.com/vosk/), limited to a short word list for speed and accuracy.
- A plain mapping file, [config/default.toml](config/default.toml): spoken word -> controller button.
- Output as a virtual Xbox 360 controller through ViGEmBus ([vgamepad](https://github.com/yannbouteiller/vgamepad)).
- "go up" keeps walking until "stop"; "stop" always lets go of everything.

Setup: [Windows (Surface Pro)](docs/STAGE1_SETUP.md) or [macOS (keyboard mode)](docs/STAGE1_MAC.md).

### Developing

```
pip install -r requirements-dev.txt
python -m pytest -q
python -m voice_helper --type        # try the mapping by typing words
python -m voice_helper --dry-run     # speak, see presses printed
```

The Windows `.exe` is built by GitHub Actions (`.github/workflows/build.yml`) or locally with `scripts/build_windows.ps1`.

## Roadmap

1. Stage 1: voice-only helper, FireRed Remaster on Windows.
2. Stage 2: hardware and movement proof of concept (head and face tracking, Pico dongle on the Switch).
3. Stages 3-4: own phone app (voice + face and body tracking) and Pico 2 W Bluetooth dongle for the Switch.

Scope: [docs/SCOPE.md](docs/SCOPE.md).
