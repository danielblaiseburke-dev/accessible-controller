# Switch prototype: phone app + Pico 2 W dongle

> Since 30 December 2026 the Switch is played from the Everplay app, not from Chrome: see [STAGE4.md](STAGE4.md).
> Steps 1, 3 and 4 below (the Switch setting, flashing, plugging in) are still right.

The first player's phone (Samsung Galaxy Z Flip8, Chrome) tracks her face and head and
listens for voice commands. It sends controller presses over Bluetooth to a Raspberry
Pi Pico 2 W plugged into the Switch dock, which the Switch sees as a wired controller.
No PC is needed while playing.

```
phone (Chrome)                       Pico 2 W dongle                Switch dock
voice ─┐                             Bluetooth LE in                USB
face  ─┼─> one controller ──BLE──>   8-byte report  ──USB──>        wired controller
head  ─┘   (webapp/)                 (dongle/)                      (HORI Pokken format)
```

## What you need

- Raspberry Pi Pico 2 W (or 2 WH). Buy two: one spare.
- A micro-USB to USB-A **data** cable (charge-only cables don't work).
- The original Switch in its dock.
- The Galaxy Z Flip8 with Chrome, and the internet (Chrome's speech recognition is online for now).

## 1. Switch setting (once)

System Settings → Controllers and Sensors → **Pro Controller Wired Communication** → On.

## 2. Get the dongle firmware

On GitHub: **Actions** → *Switch prototype (dongle + phone app)* → the latest green run →
**Artifacts** → `avc-dongle-uf2`. Unzip it to get `avc_dongle.uf2`.

## 3. Flash the Pico (2 minutes)

1. Hold the white **BOOTSEL** button on the Pico.
2. While holding it, plug the Pico into the MacBook with the data cable. Let go.
3. A drive called **RP2350** appears. Drag `avc_dongle.uf2` onto it.
4. The drive disappears and the Pico's LED blinks slowly: it is waiting for the phone.

## 4. Plug into the Switch

Unplug the Pico from the Mac and plug it into a USB port on the Switch dock.

## 5. Open the app on the phone

In **Chrome** on the Flip8, open
<https://danielblaiseburke-dev.github.io/accessible-controller/>
(menu → *Add to Home screen* makes it an app icon).

Tap **Connect dongle** and pick **AVC Dongle**. Chrome asks for Nearby devices permission
the first time. The Pico's LED turns solid.

## 6. Check the link (Test pad)

Open **Test pad** and hold **A**: the Switch should react. On the Switch's home screen,
Controllers → Change Grip/Order is an easy place to see presses arrive. The header shows
the Bluetooth round trip; under 30 ms is the target.

## 7. First run: face scan and calibration (the intro)

The first time the app opens (or for a new player) it walks her through:

1. **Welcome**, then **Set up the phone** (eye level, arm's length, light in front) and **Turn on the camera**.
2. **Face scan:** the face points show on the picture and six checks tick off: face in view,
   distance (face 22% to 60% of the picture's width), centred, light, facing the phone (within 15°),
   holding still (under 2.5° of wobble for 1.5 s). Each failing check says what to change.
   The scan saves her resting head angles, face size and light.
3. **Learn your movements:** turn right and left, nod up and down, tilt to each shoulder (2 s each),
   then each face movement (3 s each). It learns which way is her right and up, how far she can
   comfortably turn (the head reaches full speed a little before that), and how big each face
   movement is. A failed item says why and can be tried again.
4. **Try it:** live sticks and meters, then **Connect to the Switch** (or Later).

Afterwards the **Calibrate** tab lists the head items and each face movement with its own
**Calibrate** button and an Easier/Harder slider, plus **Scan face again** and **Show the intro again**.

## 7b. Calibrate the player again (Calibrate tab)

Type the player's name, tap **Use this player**, then **Calibrate all gestures**. She
follows the prompts: relax, then each face movement for 3 seconds, then turn the head
right and tilt it up. Calibration measures her own resting face and movement size, so
small movements work. **Find my movement** suggests which face score tracks a movement
she can make comfortably; add it as a gesture in Settings and calibrate again.

Profiles are saved on the phone. **Export profile** saves a copy (same format as the PC
helper's `profiles/<name>.json`).

## 8. Play

On **Play**, switch on **Face and head** and **Voice**. Prop the phone at eye level,
plugged in to charge. Half-folded on a table also works.

| Control | Default |
|---|---|
| Head turn / nod | Left stick: walk and run. Small turns walk slowly (curve 1.5) |
| Head tilt, ear to shoulder | Right stick left and right: turn the camera |
| Raise eyebrows and hold | Look around: the head moves the camera while they stay up |
| Pucker | Re-centre: the head's position now becomes its rest (also a button on Play) |
| Left half smile | A |
| Right half smile | B |
| "a", "b", "x", "y", "l", "r", "zl", "zr", "plus", "minus", "home" | That button |
| "up", "down", "left", "right" | D-pad tap |
| "go up" / "go left" … | Push the left stick and keep walking |
| "stop" | Let go of everything voice is holding |
| "jump", "attack", "shield", "aim", "interact", "cancel", "menu", "map", "ability", "crouch", "camera" | Tears of the Kingdom actions |
| "freeze" / "unfreeze" | Pause / resume face control |
| **Let go of everything** button | Releases all |

Mouth gestures are ignored for 0.6 s after speech so talking doesn't press buttons.
If her face leaves the camera, face buttons are released. If the phone goes quiet for
0.5 s or Bluetooth drops, the dongle releases everything by itself.

## Logs

The **Logs** tab keeps one line per event on the phone (last three sessions), like the PC app's
`app-<time>.log`: camera start, face scan checks, every calibration step with its numbers, once a
second the frame rate and ms per frame, face lost and found, each movement on and off with its
level, look-around and re-centre, sticks (10 a second at most), each report sent to the dongle and
the dongle's answer with its round trip, what voice heard. **Send log file** shares it (or saves
it), and **Press report** lines up each face press with the report that carried it and the dongle's
answer, like the PC's comparison report.

## If something doesn't work

- **No RP2350 drive:** the cable is charge-only, or BOOTSEL wasn't held while plugging in.
- **Connect dongle finds nothing:** turn on Location and Bluetooth on the phone; unplug and
  replug the Pico. Only one phone can connect at a time.
- **Switch ignores the dongle:** check step 1, try another dock port, press a button on the
  Test pad (the Switch may only list it after a press). Tell Claude what you saw.
- **Voice does nothing:** allow the microphone for the page in Chrome; the phone needs
  internet for now.

## What's in the code

- `dongle/`: Pico 2 W firmware (pico-sdk 2.2, btstack BLE + TinyUSB). Built in CI.
  Its Bluetooth-in plus USB-out design follows the same pattern as
  [awalol/DS5Dongle](https://github.com/awalol/DS5Dongle) on the same board.
- `webapp/`: the phone app (plain JavaScript, MediaPipe Face Landmarker, Web Speech,
  Web Bluetooth). `npm test` in `webapp/` runs the logic tests. Calibration, gesture and
  voice logic are ports of `face_helper/` and `voice_helper/`.

## Not in this prototype yet

Offline voice (Vosk in the browser), the personal trained movements and coach from
`face_helper/` (record/train/coach), cloud profile backup, and a wired fallback.
Nothing here has run on real hardware yet: the firmware compiles and the app's logic
tests pass, but the first real test is step 6.
