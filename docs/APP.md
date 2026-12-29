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

## Console looks

Choosing a console in the hexagon on the home screen (Game Boy and Nintendo Switch ask which one, in the
middle of the hexagon) gives the whole app that console's look, with a short
start-up scene. Controls, Combos and Profiles keep the look of the game being played. Pressing **Play** on a game
shows its cartridge or disc going into the console; any word, key or click skips it.
**Settings > Console animations** turns all movement off. Research and sources: [CONSOLE_LOOKS.md](CONSOLE_LOOKS.md).

Each game's picture carries its console's logo where the real box has it (`voice_helper/web/logos`). The Everplay
logo is the symbol `everLogo` in `index.html`. Text sizes (`--t-xs` to `--t-xxl`) are set in one place in `app.css`.

## Pages

- **Play**: the controller picture lights up as buttons are pressed. "Now hearing" shows each word,
  "Say" lists every command for this profile, and you can type a command to test without a mic.
  The big button top right starts and stops listening (no keyboard shortcut needed); **Release all**
  lets go of everything.
- **Controls**: tabs for Buttons, Combos and Face (beta, admin only).
  - *Buttons*: works like the combo builder. Every button of the controller, by group, with its word; choose one (there
    or on the picture) for what its words do (Press, Hold, Repeat), the speed, the words, a description and a group.
    "Every button" is the same page for what can be said with any button ("hold a", "repeat a", "stop"); a button
    follows that for whatever it doesn't set itself. How to use each one is under More.
    A word can go before the button ("repeat a"), after it ("a repeat") or either way, and there can be
    as many as you like (`[phrases]` in the profile). After the button, the button is pressed once first,
    because a press never waits for a next word. "a hold b" in one go counts as "hold b", unless
    "hold" is set to go after the button only. A button's Hold and Repeat pages list these words too: change,
    add, remove or move one there and that button has its own list (`[button_words]`), until "Same as every button". A number works the same ("four a", "a four"); it starts off.
  - *Words to say*: add or remove words (type a word, then a space, Enter or Add).
  - The pause words "sleep" / "wake" (while paused only "wake" is heard, so the player can chat) and
    the word that steers the app are in Settings, under Hands-free.
    "sleep" and "controller" (steer the app) only work said on their own, with a short pause after,
    so talk in the room can't stop the game. A button's word in the middle of a sentence is ignored;
    "stop" always works.
  - *What it does in this game* and *Group*: name a button for this game (A = "Jump") and sort it
    into your own groups; the word list on the Play page follows these groups.
  - *Console*: the controller picture (PlayStation 5, Xbox One / PC, Nintendo Switch, Nintendo Switch 2, GameCube, N64, Game Boy Advance, Game Boy Advance SP) and what the game
    sees (virtual Xbox controller, virtual PlayStation controller, keyboard keys, or presses shown only).
  - *Face*: head as left stick or d-pad (dead zone, range, smoothing, swap directions) and which face
    movement presses which button, pressed once or held while the face holds it. Saved per profile.
  Changes save by themselves and take effect at once.
- **Combos**: the library of this game's custom commands, grouped (Movement, Combat...), each with
  a tag (*Yours*, *From the game*, *To start with*). A game without combos starts with three simple ones; **Find combos** looks for more.
  To build one, choose one button, or several to press together (on the controller picture or in the
  groups below it), then the speed, then **Add step**. Repeat for each step. Tap a step in the row to
  duplicate it, change its buttons or speed, move it or remove it, then **Save step**.
  Then type the word that plays it.
- **Profiles**: one set of controls per game or console. New, duplicate, export, import, delete.
- **Voice** ("calibrate" still opens it by voice): microphone choice and level meter, the wait before acting, and voice training (the player
  says each word a few times; the app sets the wait time for that voice and flags words to replace).
  **Face and head movements** (Stage 2) is here too: camera choice (a webcam or a phone in webcam
  mode), a live camera picture, **Use face and head** on/off, the guided face calibration, a
  sensitivity slider per movement, and the optional training of the player's own movements.
  See [STAGE2_SETUP.md](STAGE2_SETUP.md).
- **Settings**: start listening when the app opens, open with Windows, large text, updates, the
  controller driver and your data folder. The version text at the bottom opens the Admin page (PIN).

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

## Ready-made mGBA games

Profiles are included for The Minish Cap, A Link to the Past & Four Swords, Oracle of
Seasons, Oracle of Ages, Link's Awakening DX (Game Boy Color), Mario & Luigi: Superstar Saga,
Yoshi's Island, Kirby: Nightmare in Dream Land, Kirby & the Amazing Mirror, Fire Emblem,
and placeholders for Secret Agent Barbie and Shrek 2. Each names what its buttons do and
adds a few game words (e.g. "sword", "jump", "inhale"). mGBA is set up for the virtual
controller automatically, for Game Boy Advance and Game Boy Color games. Bring your own game files.

## Learn a game's controls from its own screen

Controls > Buttons > Add a picture of the game's controls. Open the game's controls screen (usually in its pause menu), then
**Grab this window** (or use a photo or screenshot). A vision model reads which button does
what, grouped by situation (On foot, Combat, Menus...), and suggests a spoken word for each
and combos for multi-button moves. Untick or edit anything, then **Save**.

- Saved actions name the buttons on the Controls page; combos keep a note of what they do.
- Every confirmed picture also goes into this game's controls library (per game and platform),
  so other profiles for the same game can use it ("Use what's known for this game").
  It is context only: it never presses anything by itself.
- Reader: **Groq** (free; its terms say it doesn't train on what is sent) or **Claude**
  (paid, most accurate, a few cents a picture). Paste your own key once in the Learn tab;
  it is kept in your settings folder (`vision.json`), never in the app download or the repository.
  Free Groq key: https://console.groq.com/keys

## Hands-free

Everything in the window works by voice. During play say **"controller"**: game input stops and a
highlight appears. Then **up / down / left / right** move it, **select** presses, **next / previous**,
**back**, or a page name (**library, controls, combos, profiles, voice, settings**). Sliders and lists
change with **left / right**. Say **"game"** to go back to playing. The keyboard works the same way
(arrows, Enter, Esc). New words can be added by picking from suggested words, no typing needed.

## Notes

- GameCube, N64, Game Boy Advance and SP pictures show only the buttons those pads have, and the button pickers offer only
  those. They drive the virtual Xbox controller the way the emulators map it: mGBA (Xbox A is GBA A, View is Select, LB/RB
  are L/R), Dolphin (same face letters, Z on RB, L/R on the triggers) and N64 emulators (N64 B on Xbox X, Z on LT, C buttons
  on the right stick).
- Switch and Switch 2 layouts: on a PC it drives the virtual Xbox controller with Nintendo button names. Playing on
  a real Switch needs the Pico dongle (phone app stage).
- The app is a small local web page in an Edge app window, served on `127.0.0.1` only. Closing the
  window quits it and lets go of every button.
- The command-line helper still works for testing: `AccessibleController.exe --type`, `--check`,
  `--list-mics`, `--train`.

## Recommended combos (game research)

Picking a game (new profile, or Change game) starts a background job. It combines the controls the
player confirmed on the Learn tab and in the controls library with the player's own setup (voice only
or voice + face, calibrated face movements, words, existing combos) and returns the hard parts of the
game for that setup plus up to 8 recommended combos. They appear under Research again on
the Combos tab, each with an Add button; a short message says how a run ended. Claude researches with web search; Groq uses its model
knowledge; without a key a basic list is made from the confirmed controls. Results are kept in
`%APPDATA%\VoiceHelper\insights\<profile>.json`. Context only: nothing is pressed until a combo is added.
The Combos page is one list of cards, about one per screen: the player's own combos, then the game's, then the recommended ones. They scroll with the page (or are steered with "up" and "down"); a card shows the name, the description and the buttons as symbols. The one in
view plays by itself: a TikTok video of the move in TikTok's own player, silent because the app is listening, or the
controller playing the combo where there is no video or no internet. It stops when you leave the page or the window.
Research (Claude) looks for the videos; the app keeps only those that were in its search results with a title that fits the game or move.
A few are picked by hand in `app.js` (`PICKED_CLIPS`). The game's own combos have **Watch on TikTok**, a search.

## Admin and player

The app always opens for the player, who sees play, controls, combos, profiles, calibration and simple
settings. Settings > Admin unlocks the Admin page (optional 4-8 digit PIN, stored as a salted hash in
`admin.json`): picture-reading and research keys and provider, updates, the controller driver, mGBA
set-up, profile import and the data folder. Admin locks again when the app closes. The server refuses
admin-only requests while locked.
