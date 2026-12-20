# Stage 2 setup: face and head controls in Accessible Controller

Stage 2 adds a camera. Accessible Controller watches the player's face and head and turns small
movements into controller input, at the same time as the voice words. It is all in the one app:
no separate download, window or command line. The game still sees one normal controller.

```
camera -> MediaPipe Face Landmarker (face movements + head angles, on the CPU)
       -> this player's calibration -> the profile's Face controls
       -> the same virtual controller the voice words press
```

## What you need

- Accessible Controller installed on the Surface Pro (see [APP.md](APP.md)). The face model comes
  with it.
- A camera facing the player at eye level, about an arm's length away, with light on the face:
  an Android phone (below), the Surface front camera for a first try, or a USB webcam.

## Using a phone as the camera

1. **USB, best (Android 14 or newer):** plug the phone into the Surface, pull down the "USB"
   notification and choose **Webcam**. Windows sees a normal webcam: no app, lowest delay.
2. **App:** DroidCam or Iriun Webcam on the phone plus their Windows app. Also shows up as a normal
   webcam. Use USB mode if the app has one; Wi-Fi adds delay.
3. **Wi-Fi address (no Windows app):** DroidCam shows an address like `http://192.168.1.20:4747/video`.
   Paste it under **Or a phone app over Wi-Fi** on the Calibrate page. Expect about 100 to 200 ms
   more delay than USB: fine for FireRed, noticeable in Ship of Harkinian.

Mount the phone in landscape at eye level, set it to 640x480 or 720p at 30 fps (higher only adds
delay) and keep it charging.

## First time, for each player (about 2 minutes)

On the **Calibrate** page, in **Face and head movements**:

1. Pick the camera (**Find cameras** lists them) and press **Show camera**. The player's face
   should be in the middle of the picture.
2. Press **Calibrate face and head**. Large cues ask the player to relax, then to make each
   movement of the current profile. It learns how big each movement is *for this player*, so
   small movements work. If a movement isn't clear it asks again; if it sees the movement in a
   similar signal (for example the other side of the mouth) it uses that one.
   When a new game adds a movement (Ship of Harkinian adds a pucker for the shield), the card
   shows **Calibrate only the new**: about 30 seconds, and the earlier movements are kept.
3. Turn on **Use face and head**. The meters show each movement; the slider under each one sets
   how big the movement must be (left = smaller).

## Choosing the movements

**Controls > Face** sets, for the current profile:

- **Head**: left stick (3D games) or d-pad (FireRed), dead zone, range, smoothing, swap directions.
- **Face movements**: which movement presses which button, **Press once** or **Hold while the face
  holds it**, and the shortest time it must last (raise it if blinks press it by accident).

After changing movements, calibrate again. The **Play** page shows the head stick and the meters
next to the controller picture.

## Ship of Harkinian (Stage 2 test game)

The app adds a **Ship of Harkinian** profile with face and voice controls ready. Details in
[STAGE2_GAME.md](STAGE2_GAME.md).

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "Could not open camera" | Pick another camera number; close the Camera app, Teams or DroidCam's own preview; Windows Settings > Privacy & security > Camera > "Let desktop apps access your camera" On |
| Picture shows, badge says "no face in view" | Light on the face, phone at eye level, about an arm's length away |
| A movement never presses | Move its Sensitivity slider left, or calibrate again with a bigger movement |
| The game ignores the presses | Click the game window once so it has focus; check the top bar says the virtual controller is connected |
| "Not calibrated yet for this game" | Press Calibrate only the new |

## Safety built in

Mouth movements are ignored while the player is talking, so voice words don't press buttons.
If the face leaves the camera for 0.3 s the stick centres and held buttons let go. "Sleep" pauses
face control along with voice; **Release all** lets go of everything.

## Training the player's own movements (optional)

Calibrate page, **Train the player's own movements**: record 9-second clips of each movement,
optionally ask the coach (OpenAI GPT-6.3 Astra, only after ticking consent; uploads are deleted
after each review), then **Train**. Training runs on the Surface. Add the result under
Controls > Face with **Add trained movement**. Details in [STAGE2_TRAINING.md](STAGE2_TRAINING.md).

## Tuning

| Problem | Change |
| --- | --- |
| Character drifts when the head is still | Raise the dead zone, or recalibrate sitting as when playing |
| Have to turn the head too far | Lower the range |
| Stick is jittery | Raise smoothing (0.6 to 0.8) |
| Left/right or up/down is backwards | Swap directions |
| A blink or twitch presses a button | Raise that movement's shortest time (for example 200 ms) |
| A movement is hard to trigger | Move its sensitivity slider left, or recalibrate with a relaxed but full movement |

Where things are kept (the app's data folder, `%APPDATA%\VoiceHelper`, never the download):
`face\face.json` (on/off, camera), `face\calibration.json`, `face\model.npz` and `face\sessions\`.

## Developing (any computer)

```
pip install -r requirements-dev.txt
python -m pytest -q                  # no camera needed
python -m voice_helper               # the app, from source
python -m face_helper preview --show # developer tools: preview, discover, calibrate, run, record, coach, train, cameras
```
The face model goes in `models/face_landmarker.task`
([download](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task), 3.7 MB).
