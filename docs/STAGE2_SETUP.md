# Stage 2 setup: face and head controls on the Surface Pro

Stage 2 adds a webcam. The face helper watches the player's face and head and turns small
movements into controller input, alongside the Stage 1 voice words. The game still sees one
normal Xbox controller.

```
webcam -> MediaPipe Face Landmarker (52 face movements + head angles, on the CPU)
       -> player's calibration (profiles/<name>.json) -> config/face.toml
       -> virtual Xbox pad (ViGEmBus)  <- also Stage 1 voice words (--voice)
```

## What you need

- The Surface Pro with ViGEmBus already installed (Stage 1, step 3).
- A camera facing the player at eye level, about an arm's length away, with light on the face:
  an Android phone (see below), the Surface front camera for a first try, or a 1080p USB webcam.
- `FaceHelper-windows.zip` from the latest successful run under Actions (or a release). Unzip
  it, for example to `C:\FaceHelper`. It contains its own copy of the voice model and config.

## Using a phone as the camera

No separate webcam is needed: an Android phone works.

1. **USB, best (Android 14 or newer):** plug the phone into the Surface, pull down the notification
   "USB" setting and choose **Webcam**. Windows sees it as a normal webcam: no app, lowest delay.
2. **App:** DroidCam or Iriun Webcam on the phone plus their Windows app. These also show up as a
   normal webcam. Use USB mode in the app if it has one; Wi-Fi adds delay.
3. **Wi-Fi address (no Windows app):** DroidCam shows an address like `http://192.168.1.20:4747/video`;
   pass it as `--camera http://192.168.1.20:4747/video` (or `url = ...` under `[camera]`). Expect
   roughly 100 to 200 ms more delay than USB, fine for FireRed, noticeable in Ship of Harkinian.

Find the camera number with `.\FaceHelper.exe cameras`, then use `--camera <number>`.
Mount the phone in a holder at eye level, about an arm's length away, in landscape, and set the
app to 640x480 (or 720p) at 30 fps: higher resolutions only add delay. Keep it charging.

## Studio (recommended)

Everything below is also in one window. Run:

```
.\FaceHelper.exe studio --player alex --voice --mic <number>
```

The browser opens Studio on this computer (only this computer can reach it):

- **Play**: camera with her face points, a meter per gesture (the yellow line is where it
  presses), the stick position, the last presses, words heard. Big **Pause** and
  **Let go of everything** buttons.
- **Tune**: head mode, dead zone, range, smoothing, swap directions, and per gesture sensitivity
  and minimum hold time. Changes apply at once; **Save** keeps them in her profile.
- **Calibrate**: the guided calibration with large on-screen cues.
- **Record & train**: record clips, optional coach review, train her model, see the results.

**Overlay for the player**: open `http://127.0.0.1:8765/overlay` in a small browser window on the
projector. It flashes each press in large letters and shows PAUSED or "Face not in view". To keep it
above the game, click it and press Win+Ctrl+T (Microsoft PowerToys, "Always On Top").

Add `--dry-run` to try Studio without the virtual controller.

## First time, for each player (about 2 minutes)

Open PowerShell in the FaceHelper folder.

1. **Check the camera:** `.\FaceHelper.exe preview --show`. A window shows the camera and the
   terminal shows the head angles and the face movements that change most. Ctrl+C to stop.
   If the wrong camera opens, add `--camera 1`.
2. **Calibrate:** `.\FaceHelper.exe calibrate --player alex`. The helper asks the player to relax
   for 4 seconds, then to make each movement in `config/face.toml` for 4 seconds. It learns how big
   each movement is *for this player*, so small movements work. If a movement isn't clear it says
   so and asks once more; if it sees the movement in a different signal (for example the other
   side of the mouth) it uses that one. The result is saved in `profiles\alex.json`.
3. **Find a movement that suits the player (optional):** `.\FaceHelper.exe discover`. The player
   makes any movement they can do comfortably; the helper lists which signals track it best.
   Put the top one in `config/face.toml` as a gesture's `signal`, then calibrate again.

## Every play session

1. Start the game (mGBA with FireRed, or the Stage 2 game) and click its window.
2. Face and voice together: `.\FaceHelper.exe run --player alex --voice --mic <number>`
   Face only: `.\FaceHelper.exe run --player alex`
3. Try without the game first: add `--dry-run` to print presses instead.

## Default controls (config/face.toml)

| Movement | Does |
| --- | --- |
| Turn head left/right, nod up/down | Left stick (or d-pad with `[head] mode = "dpad"`) |
| Left corner of mouth up | A |
| Right corner of mouth up | B |
| Raise eyebrows | Start |
| Pucker lips | Select |
| Say "freeze" / "unfreeze" (with `--voice`) | Pause / resume face control |
| Say "stop" (with `--voice`) | Let go of everything |

For FireRed, set `[head] mode = "dpad"`: walking is 4-way. For 3D games keep `"stick"`.

Safety built in: mouth gestures are ignored while the player is talking (so voice words don't
press A or B); if the face leaves the camera for 0.3 s the stick centres and held buttons let go.

## Tuning

| Problem | Change in config/face.toml |
| --- | --- |
| Character drifts when the head is still | Raise `deadzone_deg`, or recalibrate sitting as when playing |
| Have to turn the head too far | Lower `range_deg` |
| Stick is jittery | Raise `smoothing` (0.6 to 0.8) |
| Left/right or up/down is backwards | `invert_x` / `invert_y` = true |
| A blink or twitch presses a button | Raise that gesture's `min_ms` (for example 200) |
| A gesture is hard to trigger | Recalibrate with a relaxed but full movement |

Signal names (MediaPipe blendshapes) include: browInnerUp, browDownLeft/Right,
browOuterUpLeft/Right, eyeBlinkLeft/Right, eyeSquintLeft/Right, eyeWideLeft/Right, cheekPuff,
cheekSquintLeft/Right, jawOpen, jawLeft/Right, jawForward, mouthSmileLeft/Right,
mouthFrownLeft/Right, mouthLeft/Right, mouthPucker, mouthFunnel, mouthRollLower/Upper,
mouthShrugLower/Upper, mouthPressLeft/Right, mouthStretchLeft/Right, noseSneerLeft/Right.
With `[head] mode = "off"`, head_yaw, head_pitch and head_roll can be used as buttons too.

## Developing (any computer)

```
pip install -r requirements-dev.txt
python -m pytest -q                         # no camera needed
python -m face_helper preview --show
python -m face_helper calibrate --player test
python -m face_helper run --player test --dry-run
```
The model file goes in `models/face_landmarker.task`
([download](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task), 3.7 MB).
