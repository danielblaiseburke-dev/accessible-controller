# Stage 1 setup on the Surface Pro

Stage 1: the first player plays FireRed in the mGBA emulator on the Surface Pro (Windows), shown on the projector over HDMI, using only her voice.
The game is not changed. The voice helper runs beside it and presents itself to Windows as an Xbox controller.

```
microphone -> Vosk (only our words) -> config/default.toml -> virtual Xbox pad (ViGEmBus) -> mGBA running FireRed
```

## One-time setup

1. **Install mGBA** from [mgba.io/downloads](https://mgba.io/downloads.html) (Windows 64-bit installer).
2. **Load the game.** In mGBA, File > Load ROM, and pick your own FireRed (USA) ROM file. Later the FireRed Remaster can replace mGBA; the helper works with either.
3. **Install ViGEmBus** (the driver that creates the virtual controller): run `ViGEmBusSetup_x64.msi`, which comes inside the VoiceHelper zip (step 4), accept the licence, and restart. The ViGEmBus project is retired, but its driver still works on Windows 11.
4. **Get the voice helper.** Download `VoiceHelper-windows.zip` from the repo's latest release (or the latest successful run under Actions), and unzip it anywhere, for example `C:\VoiceHelper`.
5. **Pick the microphone.** Open PowerShell in that folder and run `.\VoiceHelper.exe --list-mics`. Note the number of the microphone nearest the player.

## Every play session

1. Start mGBA and load FireRed. Click the mGBA window so it has focus.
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
| The wrong button fires, then `heard:` shows the right word | The quick first guess was wrong. Raise `confirm_ms` (for example to 300), or set `trigger_on_partial = false` to always wait for the end of the word |
| The `heard:` line comes after its press | Normal: the press happens as soon as the word is recognised, `heard:` is printed when you pause |
| Game ignores the voice presses | In mGBA, Tools > Settings > Controllers: pick the Xbox 360 controller and check A, B, Start, Select and the D-pad are mapped |
| Character keeps walking | Say `stop`; quitting the helper also lets go of everything |
