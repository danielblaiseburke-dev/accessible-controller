# Stage 2 plan: hardware and movement proof of concept

Goal: the first player controls a game with small face and head movements plus voice, on the
Surface Pro, with no hand use. Stage 2 also proves the Pico bridge into the Switch, which
Stages 3-4 depend on. Roadmap dates: 15 Feb to 7 May 2027.

## Approach (decided earlier)

Compose existing tools rather than build frameworks. Our own work is the movement layer:
per-player calibration, gesture definitions, and mapping to controller input.

| Piece | Tool | Status |
| --- | --- | --- |
| Face and head tracking | MediaPipe Face Landmarker 1.5 (blendshapes + head pose), the model Project Gameface uses | Built: `face_helper/` |
| Calibration and movement discovery | Our code (`calibrate`, `discover`) | Built, needs real-player testing |
| Voice | Stage 1 helper (Vosk), shared controller via `--voice` | Built |
| PC output | ViGEmBus virtual Xbox pad (vgamepad) | Built (Stage 1) |
| Head tracking alternative | OpenTrack (reference only, if MediaPipe head pose is not stable enough) | Not needed yet |
| Training add-on | Labelled clips (`record`), GPT-6.3 Astra coach review (`coach`, optional, cloud, recorded clips only), personal model (`train`, local) | Built, see STAGE2_TRAINING.md |
| Face and head inside Accessible Controller | Calibrate page, Controls > Face, Play | Built |
| Stage 2 game profile | Ship of Harkinian cel-shaded fork (roborich/Shipwright), `config/games/soh_*.toml` | Built, see STAGE2_GAME.md |
| Switch output | Pico W / Pico 2 W with Pokemon Automation's PABotBase firmware (pairs as a wireless Pro Controller, takes live commands from the PC over USB serial) | To test |

Measured: the face model runs in about 14 ms per frame at 640x480 on a cloud CPU, so 30 fps
is realistic on a mid-range laptop. Joystick Gremlin is not needed: the helper already mixes
voice and face into one controller.

## Steps

1. **Face helper on the Surface (week 1-2).** Run `preview`, `calibrate`, `run --dry-run`, then
   `run --voice` in FireRed with `[head] mode = "dpad"`. Note what each movement costs the
   player in effort and how often it misfires.
2. **Movement session with the first player (week 2-3).** Use `discover` to find the 4-6
   movements the player can repeat comfortably; set them in `config/face.toml`. Record 5 clips
   of each (`record`), have the coach review them, and `train` the player's own model. Record a 10-minute
   play log of misfires.
3. **Stage 2 game (week 3-6).** Decided: RoboRich's cel-shaded Ship of Harkinian fork
   (docs/STAGE2_GAME.md). Head stick for movement, face gestures for A/B/Z-target/shield, voice
   for items and menus.
4. **Pico bridge to the Switch (week 4-8).** Flash PABotBase on a Pico 2 W, pair to the Switch,
   add a `SwitchPad` output beside `XboxPad` that sends the same button and stick state over
   serial. Test latency and lost connections.
5. **Hardening (week 8-12).** Profiles per game, per-gesture sensitivity editing, overlay
   showing which gesture fired, longer play sessions.

## Shopping list

| Item | Why | Approx. cost |
| --- | --- | --- |
| Camera: an Android phone in webcam mode (USB, Android 14+, or DroidCam/Iriun) + phone holder, or a 1080p USB webcam | Steady, well-lit face view | $0-15 with the phone; $40-70 for a webcam |
| Raspberry Pi Pico 2 W (x2, one spare) + USB cable | Switch bridge | $15 |
| Clip-on lamp or LED panel | Even face light, fewer misfires | $15-25 |

## Risks

- **Surface Pro model unknown.** If it's a Snapdragon (ARM) model: MediaPipe has Windows ARM64
  wheels, but our .exe is built for x64 (runs under emulation) and the bundled ViGEmBus
  installer is x64 only; ViGEmBus 1.17+ has an ARM64 build. Check the model before Stage 2.
- **ViGEmBus is retired** (still works on Windows 11). Fallback: the Pico bridge as a USB gamepad.
- **Talking moves the mouth.** Mitigated: mouth gestures mute while voice hears speech. Face
  gestures that don't use the mouth (eyebrows, head) work best together with voice.
- **PABotBase lists only Switch 1 controller modes.** Switch 2 needs a check.
- **Fatigue.** Small movements repeated for an hour can tire; calibration should be redone if
  the player's range changes during a session.

## Open decisions

1. Surface Pro model (Intel or Snapdragon).
2. Switch 1 or Switch 2 for the bridge test.

## Not in Stage 2

The phone app (voice + face tracking on the phone, Bluetooth to a Pico 2 W dongle) starts in
Stage 3, as decided on 2026-12-16. The app's pages are web pages on purpose, so its screens can move to the
phone app.
