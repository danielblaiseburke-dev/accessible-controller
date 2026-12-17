# Stage 1 setup on the Surface Pro

Stage 1: the first player plays FireRed Remaster on the Surface Pro (Windows), shown on the projector over HDMI, using only her voice.
The game is not changed. The voice helper runs beside it and presents itself to Windows as an Xbox controller.

```
microphone -> Vosk (only our words) -> config/default.toml -> virtual Xbox pad (ViGEmBus) -> FireRed Remaster
```

## One-time setup

1. **Build the game.** Follow `docs/BUILD.md` in [firered-remake-and-remaster](https://github.com/notaxeltv/firered-remake-and-remaster) with your own FireRed (USA) ROM. There are no ready-made downloads.
2. **Set the game's controls.** In the Remaster's menu, open Controls and choose the Xbox A/B layout.
3. **Install ViGEmBus** (the driver that creates the virtual controller): download the latest `ViGEmBus_*_x64_x86_arm64.exe` from [ViGEmBus releases](https://github.com/nefarius/ViGEmBus/releases), run it and restart. The project is retired but the last release still works on Windows 11.
4. **Get the voice helper.** Download `VoiceHelper-windows.zip` from the repo's latest release (or the latest successful run under Actions), and unzip it anywhere, for example `C:\VoiceHelper`.
5. **Pick the microphone.** Open PowerShell in that folder and run `.\VoiceHelper.exe --list-mics`. Note the number of the microphone nearest the player.

## Every play session

1. Start FireRed Remaster.
2. In PowerShell: `.\VoiceHelper.exe --mic <number>`
3. Leave the window open behind the game. Say `stop` at any time to let go of everything. Ctrl+C in the window quits.

## Words

| Say | Does |
| --- | --- |
| up, down, left, right | One step (one press) |
| go up / go left ... | Keep walking that way |
| stop, halt | Let go of everything |
| a, yes, okay | A button (talk, confirm) |
| b, no, back | B button (cancel) |
| start, menu | Start (open the menu) |
| select | Select |

Words, aliases and press length live in `config/default.toml`. Edit it in Notepad and restart the helper.

## Testing without the game

- `.\VoiceHelper.exe --dry-run` listens and prints the presses instead of using the controller.
- `.\VoiceHelper.exe --type` lets you type words to check the mapping without a microphone.
- To see the virtual controller, open `joy.cpl` (Game Controllers) while the helper runs and say words.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| "Could not start the virtual controller" | ViGEmBus is not installed; do step 3 and restart |
| Words are misheard | Move the mic closer, lower game volume, or add an alias in the config |
| A word fires twice | Set `trigger_on_partial = false` in the config (slightly slower) |
| Character keeps walking | Say `stop`; quitting the helper also lets go of everything |
