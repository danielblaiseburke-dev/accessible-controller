# Combos by game progress

The app knows every combo of a game and offers the ones the player can do so far. The Minish Cap is
the first game with such a list (31 combos).

## How it knows what the player has

- It reads the words on the game's picture, on this computer. "You got the Gust Jar!" unlocks the Gust
  Jar's combos. It never reads the game's memory, its files or its saves.
- Something from the main story also proves everything the story gives before it. Things that can be
  missed (Boomerang, most sword techniques) are only unlocked when they are seen or ticked.
- The player can tick or untick anything: Combos > What I have. "Start over for a new game" clears it.
- It is kept in the profile, so it follows the player when signed in. It belongs to the profile, not to
  one save file.

A combo's word is only listened for once it is unlocked. Combos that are one press of a button (Sword
Beam, Dive) show the word the player already has for that button and add no new one. The player's own
words always win over the list's.

## Parts (voice_helper/progress)

- `minish_cap.py`: the list. Another game = another file like it, added to `_catalogues()`.
- `reader.py`: finds and reads text with two PP-OCR v3 models (Apache 2.0, from RapidOCR 1.2.3), in a
  low-priority program of its own. `scripts/build_windows.ps1` puts them in the download.
- `watcher.py`: looks five times a second while mGBA is in front, and reads only a still picture with
  something new on it. While a message box is up it reads at every look, so that a message
  which is pressed away quickly still counts.

## Checked on the real game's picture

On a video of a whole playthrough of the US version (27 Dec 2026): all 24 messages about items, elements
and swords in it were recognised, nothing was unlocked that the player didn't have, and the story order
above held. With the video slowed to a third, about as fast as somebody pressing A at once, the watcher
caught every one. The Items screen names the chosen item, so opening it also unlocks that item's combos.

## Not known yet

- Not tried in the running game. The video had only one of the eight sword technique messages (Spin Attack),
  no Boomerang and no Quest Status screen.
- The waits inside the sequences (`spin`, `lunge`, `thrust`...) are guesses; no guide gives timings.
- Whether Dash Attack also needs B held: guides disagree.

## Sources

Facts from the instruction booklet and guides, in our own words. The full list with a source for each combo:
https://claude.ai/artifact/6Z1YPfxAfbQZeRej5tBMQ1
