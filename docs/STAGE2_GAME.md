# Stage 2 test game: Ship of Harkinian, cel-shaded fork

Decided 2026-12-19: Stage 2 is tested on **RoboRich's cel-shaded fork of Ship of Harkinian**, the
open-source PC port of Ocarina of Time. Ocarina of Time is also a later Switch target, so what we
learn here carries over.

- Fork: [github.com/roborich/Shipwright](https://github.com/roborich/Shipwright)
- Cel-shading builds are the `9.2.3-celshade0.x` releases (latest seen: `9.2.3-celshade0.11`,
  released 17 July). Work continues on the `wind-waker-style-cel-shading` branch.
- The same fork also has "SoH: Unbound" releases (`9.3.0-unbound0.x`), a modding format change;
  those don't include the cel shading. Use a `celshade` release.
- Upstream (non cel-shaded) Ship of Harkinian: [HarbourMasters/Shipwright](https://github.com/HarbourMasters/Shipwright).
  It works the same with our helper if the fork has no Windows build.

## Install on the Surface

1. Open the fork's Releases page and download the Windows zip of the newest `celshade` release.
   (Check that a Windows file is listed; if not, use the upstream Ship of Harkinian release.)
2. Unzip, run `soh.exe`. On first start it asks for an Ocarina of Time ROM and builds its asset
   file (`oot.o2r`) from it. Ship of Harkinian contains no Nintendo game data, so you supply the
   ROM. It only accepts specific versions: check your file at [ship.equipment](https://ship.equipment/)
   before starting.
3. Controller: Ship of Harkinian sees the helper's virtual Xbox controller like a real one. Its
   default layout is what `config/games/soh_face.toml` and `soh_voice.toml` expect.

## Play with face, head and voice

In Accessible Controller, pick the **Ship of Harkinian** profile (added by the app; or make one with
**New profile > Ship of Harkinian**, which fills in the same controls). Turn on **Use face and head**
on the Calibrate page and calibrate once with this profile, so the movements match the player's.

| Input | Does in the game |
| --- | --- |
| Turn head / nod | Walk and run (left stick) |
| Left half smile | A: action, talk, open |
| Right half smile | B: sword |
| Raise eyebrows and hold | Z-target (left trigger), held while eyebrows stay up |
| Pucker and hold | Shield (right trigger), held |
| Say "action" / "sword" | A / B |
| Say "item", "left", "right" | C-down, C-left, C-right (right stick) |
| Say "camera" | C-up, first-person look |
| Say "menu" / "map" | Pause menu / map |
| Say "go target", "go shield" ... "stop" | Hold, then let go |
| Say "sleep" / "wake" | Pause / resume voice and face |

Everything can be changed on the Controls page (Face tab for the movements).
`config/games/soh_face.toml` and `soh_voice.toml` hold the same controls for the developer tools.

## Other 3D games (added 29 Dec 2026)

A profile for a game on a 3D console (PC with an Xbox or PlayStation pad, Switch, Switch 2,
GameCube, N64) starts with these face controls, unless the game has its own (Ship of Harkinian
does, above):

| Input | Does in the game |
| --- | --- |
| Turn head / nod | Walk and run (left stick). Small turns walk slowly, bigger turns run (Fine control 1.5) |
| Tilt head, ear to shoulder | Turn the camera (right stick left and right) |
| Raise eyebrows and hold | Look around: while the eyebrows stay up, the head moves the camera instead of walking |
| Pucker | Re-centre: the head's position now becomes its resting position |
| Left half smile / right half smile | A / B (B / A on Nintendo consoles, so the left smile still confirms) |

On the Controls page, Face tab: the head can also steer the right stick all the time
(**Right stick**), and any movement can be set to **Look around** or **Re-centre the head**.
Ship of Harkinian keeps tilt and look-around off, because its right stick is the C-buttons.

Desk test, 29 Dec (synthetic head turns rendered from one photo, cloud CPU, 640x480): the face
model took 12 ms a frame; turns moved only the left stick and tilts only the right stick, and the
stick settled within 3 to 4 frames (about 0.1 s at 30 fps, from the smoothing). Not yet tried with
a real camera, a real player or in the game.
