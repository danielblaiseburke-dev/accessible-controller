# AI Assist in the phone app

For FireRed, LeafGreen and The Minish Cap. The player says "assist", then what to do: "talk to the man on
the left", "go through the door", "light the torch on the right".

## The rule

AI Assist knows a game only by its picture, as with a real console: never the game's memory, the game file, a
save, or the log. `core/Screen.java` is the one way in, `AssistTest.itOnlyEverSeesThePicture` guards it.
A camera or a capture card in front of a real console is another `Screen`. It has to give the console's own
picture (240 x 160 for these games).

## How it fits together

| Part | What it does |
| --- | --- |
| `app/.../Ear.java` | After "assist": hears the sentence again from its start, as one of our sentences and, if it is none, word for word |
| `app/.../Assist.java` | Starts the Python code on low-priority threads and hands it the sentence |
| `app/src/main/python/phone_assist.py` | Joins `voice_helper/assist` (the Windows app's own code) to the phone |
| `app/src/main/python/onnxruntime.py`, `core/Models.java` | Run the models with ONNX Runtime for Android |
| `core/Pad.java`, `Guest` | AI Assist's hold on the buttons. The first press by voice, face, head, touch or a controller ends it inside the pad, before that press reaches the game. "a" and "b" only turn the page while a text is on the screen between two steps |

A game has AI Assist when `controls.json` says `"assist": "pokemon"` or `"minish"`: the folder with its models.

## The models

- Reading menus: open files, fetched by `scripts/fetch_models.sh`.
- Vision: private, because they learned from pictures of the games. They are not in this repository or in what it
  builds. `scripts/add_assist_files.sh in.apk folder out.apk` puts them into the finished app before `zipalign` and
  `apksigner`. An app without them says "This app doesn't have AI Assist's picture files yet".

## Checks

- `./gradlew -PcoreOnly :core:test` and `pytest tests/test_phone_assist.py`
- `.github/workflows/android-assist-check.yml` compiles the app's code and gathers its Python parts. It builds no app.

Not in it yet: the better hearing for whole sentences and the taught sentence model (Windows: `assist/mind.py`).

## The player's own controls

- Combos from the Controls page go along in their order: "fight with combo 1" plays the first one.
- A combo played by voice or face ends AI Assist, like any other press.
- A word or combo of the player's own named "assist" wins, and AI Assist is then off for that game.
- The in-game button swap changes the player's words and face moves only. AI Assist presses the game's real buttons.
