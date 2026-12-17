# Stage 1 on the MacBook Pro

Same voice helper, same words, same game in mGBA. The only difference from Windows: on macOS the helper
presses **keyboard keys** that mGBA already understands, instead of creating a virtual Xbox controller
(ViGEmBus is Windows only).

```
microphone -> Vosk (only our words) -> config/default.toml -> key presses -> mGBA running FireRed
```

Stage 2 (face and head tracking with Windows tools) still moves to the Surface Pro.

## One-time setup

1. **mGBA.** Install it from [mgba.io/downloads](https://mgba.io/downloads.html) (macOS build) and open your FireRed (USA) ROM.
   Keep mGBA's default keyboard controls: arrows, X = A, Z = B, Enter = Start, Backspace = Select.
2. **Python 3.12** from [python.org](https://www.python.org/downloads/macos/), if you don't have 3.11 or newer.
3. **The helper.** Download this repo (Code > Download ZIP, branch `stage1-voice-helper`), unzip it, open Terminal in that folder and run:
   ```
   bash scripts/setup_mac.sh
   ```
   This installs the packages and downloads the speech model (about 40 MB).
4. **Permissions.** The first run asks for the **Microphone**. Also allow **Terminal** under
   System Settings > Privacy & Security > **Accessibility**, or macOS silently blocks the key presses.

## Every play session

1. Open mGBA with FireRed and put it on the projector screen.
2. Double-click `play.command` (or run `./play.command` in Terminal).
3. Click the mGBA window so it is in front. Key presses go to whichever window is in front.
4. Say `stop` at any time to let go of everything. Ctrl+C in the Terminal window quits.

Words are the same as on Windows; see [STAGE1_SETUP.md](STAGE1_SETUP.md#words).
To try without the game: `./play.command --dry-run`. To choose a mic: `./play.command --list-mics`, then `./play.command --mic <number>`.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| Words are heard but the game doesn't move | Allow Terminal under Accessibility, restart Terminal, and click the mGBA window |
| Wrong button | Change the key under `[keyboard]` in `config/default.toml` to match mGBA's Settings > Keyboard |
| "Python 3.11 or newer is needed" | Install Python from python.org, then run the setup script again |
