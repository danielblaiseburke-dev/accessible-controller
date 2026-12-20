# Accessible Controller 1.0

Play games with spoken commands. The app shows the controller, lights up each button as it is
pressed, and lets you change every word and button without editing files.

## Install (once)

Open **PowerShell** (Start menu, type "PowerShell") and paste:

```
irm https://github.com/danielblaiseburke-dev/accessible-controller/releases/latest/download/install.ps1 | iex
```

This puts the app in `%LOCALAPPDATA%\AccessibleController`, adds **Accessible Controller** to the
Desktop and Start menu, installs the ViGEmBus controller driver if needed (Windows asks for
permission once), and opens the app.

Already have a downloaded zip? Unzip it anywhere, open `AccessibleController.exe` and press
**Install** on the blue banner: same result.

## Updates

Nothing to download by hand any more. Each time the app opens it checks GitHub for a newer build,
downloads it in the background and shows **Restart now** when it is ready (Settings > Updates has
**Check now**, and a switch to turn automatic installs off). The previous version is kept, and your
profiles and settings in `%APPDATA%\VoiceHelper` are never touched.

## Pages

- **Play**: the controller picture lights up as buttons are pressed. "Now hearing" shows each word,
  "Say" lists every command for this profile, and you can type a command to test without a mic.
  The big button top right starts and stops listening (no keyboard shortcut needed); **Release all**
  lets go of everything.
- **Controls**: click any button on the picture to change it.
  - *Spoken words*: add or remove words (type a word, press Enter).
  - *When the word is said*: **Press**, **Hold until stop**, **Toggle** (say again to let go) or
    **Repeat until stop**.
  - *Commands*: stop words, "go" (hold), "step" (one press), "skip" (repeat) and the pause words
    "sleep" / "wake" (while paused only "wake" is heard, so the player can chat).
  - *What it does in this game* and *Group*: name a button for this game (A = "Jump") and sort it
    into your own groups; the word list on the Play page follows these groups.
  - *Custom*: one word that presses several buttons together, e.g. "dash", or a timed sequence.
  - *Console*: the controller picture (PlayStation 5, Xbox One / PC, Nintendo Switch, Nintendo Switch 2) and what the game
    sees (virtual Xbox controller, virtual PlayStation controller, keyboard keys, or presses shown only).
  Changes save by themselves and take effect at once.
- **Combos**: the library of this game's custom commands, grouped (Movement, Combat...), each with
  **Preview** (plays the presses on the controller picture, nothing sent to the game) and **Try in game**.
  Combos are buttons together (pressed or held) or a sequence of steps with timing.
- **Profiles**: one set of controls per game or console. New, duplicate, export, import, delete.
- **Calibrate**: microphone choice and level meter, timing sliders, and voice training (the player
  says each word a few times; the app sets the wait time for that voice and flags words to replace).
  Face and head tracking joins here once the Stage 2 face helper is merged.
- **Settings**: start listening when the app opens, open with Windows, large text, updates, the
  controller driver and your data folder.

## Games, platforms and controllers

A profile belongs to one game on one platform, so the controller can't mismatch:

1. **Game**: search every game (IGDB.com list, refreshed daily).
2. **Platform**: only the platforms that game is on, grouped by how it is played here:
   on a computer, in an emulator on this computer, or on the console itself (that needs the
   Pico dongle, a later stage; it can be set up and tested here now).
3. **Controller**: only controllers that exist for that platform (Switch: Pro Controller or
   Joy-Con grip; PS5: DualSense; PC: Xbox, PlayStation or keyboard). When there is only one,
   it is picked for you.

The picture, button names and what the game is sent all follow from the controller.
Change it later under Controls > Game.

### Daily game catalog (one-time setup)

`.github/workflows/catalog.yml` calls the IGDB API every day and publishes
`games.json.gz` on the `game-catalog` release. The app downloads it at most once a day
into `%APPDATA%\VoiceHelper\catalog\` and searches it offline. No keys ship in the app.

1. Sign in at https://dev.twitch.tv/console (turn on two-factor authentication on the Twitch account first).
2. Register Your Application: any name, OAuth Redirect URL `http://localhost`, Category "Application Integration", Client type "Confidential".
3. Copy the Client ID, then New Secret for the Client Secret.
4. In GitHub: repository Settings > Secrets and variables > Actions > New repository secret:
   `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`.
5. Run the workflow once from the Actions tab. GitHub only runs the daily schedule from the
   default branch, so the daily run starts when this is merged into `main`.

Until the first catalog exists, a short built-in list is used (FireRed, Zelda games, Ship of Harkinian, any PC game).
IGDB data is free for non-commercial use; credit IGDB.com.

## The 3D controller

On Play, Controls and Combos the controller is a 3D model that turns in every direction. Drag it
(mouse, touch or pen), or use the buttons under it: **Turn left / right**, **Tilt up / down**,
**Flip over** to see the back and the triggers, and **Reset**. Pinch or Ctrl + scroll zooms, and a
double-click on the empty space resets. The buttons stay clickable while it turns, light up when
pressed, and are reachable by keyboard and by voice like everything else; buttons on the far side
are skipped until you turn it back. **2D** switches to the flat picture (and **3D** back); the
choice is remembered. With Windows' "reduce motion" setting on, turns happen instantly.

With photos of a real controller in `voice_helper/web/photos/` (see the README there), that
controller shows as a spin of those photos instead: drag sideways or use the turn buttons, and the
buttons light up over the photo. **3D** and **2D** still switch to the model and the flat picture.

The model is built from the app's own controller drawings, so restyling a drawing restyles the
model. It uses [three.js](https://threejs.org) (MIT licence), bundled in `voice_helper/web/lib/three`
so it works offline. No console maker's 3D models or logos are used.

The PlayStation pad has a sculpted body (`voice_helper/web/shapes/ps5-shell.json`): rounded grips,
a curved back and wings that sweep back like the real one, checked against photos from every side,
above and below. It is made by `scripts/make_ps5_shell.py` from the app's own front drawing and a
side profile traced from photos; the buttons still come from the drawing. The other pads use the
simpler drawn shape for now.

## Hands-free

Everything in the window works by voice. During play say **"controller"**: game input stops and a
highlight appears. Then **up / down / left / right** move it, **select** presses, **next / previous**,
**back**, or a page name (**play, controls, combos, profiles, calibrate, settings**). Sliders and lists
change with **left / right**. Say **"game"** to go back to playing. The keyboard works the same way
(arrows, Enter, Esc). New words can be added by picking from suggested words, no typing needed.

## Notes

- Switch and Switch 2 layouts: on a PC it drives the virtual Xbox controller with Nintendo button names. Playing on
  a real Switch needs the Pico dongle (phone app stage).
- The app is a small local web page in an Edge app window, served on `127.0.0.1` only. Closing the
  window quits it and lets go of every button.
- The command-line helper still works for testing: `AccessibleController.exe --type`, `--check`,
  `--list-mics`, `--train`.
