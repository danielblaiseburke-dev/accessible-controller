# Echoes of Wisdom with Everplay on the MacBook Air M5

Everplay runs on the Mac and is the controller. There is one profile, **The Legend of Zelda: Echoes of Wisdom**,
with the same words and face movements everywhere. Its profile card asks what to **play on**:

| Play on | How Everplay reaches it |
|---|---|
| Emulated Console: Astris 1.0.32 or newer | As a controller over DSU: full buttons, smooth sticks, no Apple permission |
| Emulated Console: Ryubing | As Ryubing's default keys: full tilt in four directions, needs Accessibility |
| Official Console | A real Switch, through the Pico dongle in its dock, over Bluetooth: full buttons, smooth sticks |

An emulator needs the system files and the game copied from your own Switch and your own game. They
don't come with Everplay, and a Mac can't read a Switch game card.

## Set up Everplay once

1. Python 3.12 or newer from python.org.
2. Download this branch (Code > Download ZIP), unzip it, open Terminal in the folder and run
   `bash scripts/setup_mac.sh`. Choose **Allow** when macOS asks for the microphone and the camera.
3. Double-click **Everplay.command**. It opens in your browser; keep its Terminal window open while you play.

## Check the controller, no game or emulator needed

1. In Everplay, open Echoes of Wisdom, choose **Emulated Console** and **Astris**, press **Play**, then **Ready**.
2. For head and face (admin only: unlock Admin in Settings): calibrate them on the Voice page, then turn them on.
3. Double-click **Check controller.command**. It asks for words and movements one at a time and ticks each
   one when it arrives, read the way an emulator reads it. For words only, run
   `.venv/bin/python -m voice_helper.pad_check --no-face` in Terminal.

## Astris

1. In Everplay, choose **Emulated Console** and **Astris**, then press **Play**. The controller exists only while this profile is on,
   and the window says when the emulator reads it.
2. In Astris, choose the DSU controller for Player 1: server `127.0.0.1`, port `26760`, slot `0`.
   Leave "Swap A/B and X/Y" off.
3. Say "a". If B happens instead, add `"dsu": {"face_buttons": "positions"}` under `config` in that
   profile's own file (in Everplay's settings folder, under `profiles`) and restart Everplay.

Those Astris settings come from [pro-bridge](https://github.com/fullstackgabe/pro-bridge), a program that
feeds Astris the same way.

## Ryubing

1. Settings > Input: Player 1, **Keyboard**, Pro Controller, default keys.
2. Allow Terminal under System Settings > Privacy & Security > Accessibility.
3. In Everplay, choose **Emulated Console** and **Ryubing**, press **Play**, then click into the game window.

Check "start" and "map" first: they press `=` and `-`, which Ryubing calls Plus and Minus.

## Official Console

1. Put the firmware on the Pico and plug it into the Switch dock, as in [Stage 4](https://github.com/danielblaiseburke-dev/accessible-controller/blob/claude/everplay-flip8/docs/STAGE4.md).
2. In Everplay, choose **Official Console** and press **Play**. Choose **Allow** when macOS asks for Bluetooth.
3. The window says what is missing: the dongle, its plug, or a sleeping Switch.

## Tested without a person

`scripts/simulate_player.py` runs on GitHub's Apple Silicon Mac with every change. The Mac's own voice speaks the
words and a drawn face moves, and both go through the real speech model, face model, calibration and controller.
It can't show a real microphone, room, face, camera or permission question, an emulator, the game or a real Pico.

## Words

The same as on the phone: see [Stage 4](https://github.com/danielblaiseburke-dev/accessible-controller/blob/claude/everplay-flip8/docs/STAGE4.md).
Both come from one file, `config/switch_games.json`, a copy of the phone's. "home" only counts when said alone.
Head = camera. Pucker and hold = walk with the head. Half smile left = A, right = B. Eyebrows up = lock on.
Calibration stays separate for each camera.

## The 2026 Ocarina of Time

It is a Switch 2 game, so neither Astris nor Ryubing runs it.
