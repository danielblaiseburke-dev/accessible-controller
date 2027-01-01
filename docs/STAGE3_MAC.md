# Stage 3: pure Mac (MacBook Air M5), Steam games with keys and mouse

Everplay on the Mac reads your face, head and voice with the Mac's own camera and mic, and plays
Steam games by pressing keys and moving the mouse. No phone, no extra hardware, no Apple gamepad
permission. Only **Accessibility** has to be allowed once.

```
camera -> face and head tracking --\
                                    >-> profile "Steam game (Mac)" -> keys + mouse -> game window in front
mic    -> Vosk (only our words) ---/
```

## What moves what (profile "Steam game (Mac)", from config/mac_steam.toml)

| You do | Game gets |
| --- | --- |
| Lean head forward / back / left / right | W / S / A / D (walking, see modes below) |
| Tilt head left / right | Mouse moves left / right: the camera turns smoothly |
| Raise eyebrows and hold | Look around: head turns move the camera in all directions |
| Pucker | Re-centre the head |
| Left half smile | Left click |
| Right half smile | Right click |
| Voice words | Their keys under `[keyboard]` (X = E, Y = Space, Start = Esc, Back = Tab) |

Walking modes, under `[walking]` `mode`:
- `on_off`: lean past half way walks.
- `walk_run` (default): small lean = `walk_key` + direction, big lean = direction (+ `sprint_key`).
- `pulse`: the direction key taps `pulse_hz` times a second; a half lean is about half speed.

Camera speed is `[mouse]` `speed` (pixels a second at a full head tilt).

## One-time setup on the Mac

1. Python 3.12 or newer from python.org.
2. Download branch `claude/everplay-mac` (Code > Download ZIP), unzip, open Terminal in the folder:
   ```
   bash scripts/setup_mac.sh
   python3 -m pip install pyobjc-framework-Quartz
   ```
3. Allow **Terminal** under System Settings > Privacy & Security > **Accessibility**, and the camera and
   microphone when macOS asks.

## First test: does app-made mouse movement reach the game?

Open a Steam game that turns the camera with the mouse, start playing, then in Terminal:
```
python3 scripts/mac_mouse_check.py --keys
```
You have 5 seconds to click into the game. The camera should turn right, left, up and down, and W
should walk three times. If the pointer moves on the desktop but the game camera doesn't, that
game ignores app-made mouse movement: note the game's name.

## Play

```
python3 -m voice_helper --app
```
Pick the profile **Steam game (Mac)**, start Steam's game, click into its window, and play. Say
`stop` to let go of everything.

## Not tested yet (this was built and tested on Linux with stand-ins for the Mac)
- Real Quartz mouse and key events on macOS, and whether each game accepts them.
- Face tracking on the Mac camera with MediaPipe, and its speed on the MacBook Air M5.
- Steam overlay and Big Picture with keys and mouse.
