# Echoes of Wisdom in a Switch emulator on the MacBook Air M5

Everplay runs on the Mac and is the controller. Not tried in a real emulator or with a real voice and face on a Mac yet.

| Emulator | Profile in Everplay | How Everplay reaches it |
|---|---|---|
| Astris 1.0.32 or newer | Echoes of Wisdom (Astris) | As a controller over DSU: full buttons, smooth sticks, no Apple permission |
| Ryubing | Echoes of Wisdom (Ryubing) | As Ryubing's default keys: full tilt in four directions, needs Accessibility |

The emulator needs the system files and the game copied from your own Switch and your own game. They
don't come with Everplay, and a Mac can't read a Switch game card.

## Set up Everplay once

1. Python 3.12 or newer from python.org.
2. Download this branch (Code > Download ZIP), unzip it, open Terminal in the folder and run
   `bash scripts/setup_mac.sh`. Choose **Allow** when macOS asks for the microphone and the camera.
3. Double-click **Everplay.command**. It opens in your browser; keep its Terminal window open while you play.

## Check the controller, no game or emulator needed

1. In Everplay, pick the profile **Echoes of Wisdom (Astris)** and turn listening on.
2. For head and face (admin only: unlock Admin in Settings): calibrate them on the Voice page, then turn them on.
3. Double-click **Check controller.command**. It asks for words and movements one at a time and ticks each
   one when it arrives, read the way an emulator reads it. For words only, run
   `.venv/bin/python -m voice_helper.pad_check --no-face` in Terminal.

## Astris

1. In Everplay, pick **Echoes of Wisdom (Astris)** first: the controller exists only while this profile is on.
2. In Astris, choose the DSU controller for Player 1: server `127.0.0.1`, port `26760`, slot `0`.
   Leave "Swap A/B and X/Y" off.
3. Say "a". If B happens instead, change `"letters"` to `"positions"` under `dsu` in that profile's own
   file (in Everplay's settings folder, under `profiles`) and restart Everplay.

Those Astris settings come from [pro-bridge](https://github.com/fullstackgabe/pro-bridge), a program that
feeds Astris the same way.

## Ryubing

1. Settings > Input: Player 1, **Keyboard**, Pro Controller, default keys.
2. Allow Terminal under System Settings > Privacy & Security > Accessibility.
3. Pick **Echoes of Wisdom (Ryubing)** in Everplay, then click into the game window.

Check "start" and "map" first: they press `=` and `-`, which Ryubing calls Plus and Minus.

## Words

The same as on the phone: see [Stage 4](https://github.com/danielblaiseburke-dev/accessible-controller/blob/claude/everplay-flip8/docs/STAGE4.md).
"home" is left out, and face movements are Everplay's usual ones for 3D games.

## The 2026 Ocarina of Time

It is a Switch 2 game, so neither Astris nor Ryubing runs it.
