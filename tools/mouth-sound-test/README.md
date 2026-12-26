# Mouth sound test

A stand-alone page that tests four quick sounds made without the vocal cords: tongue click, lip pop,
"Sss" and "Shh". It is not part of the released app. Open `mouth-sound-test.html` in Edge or Chrome.

Build the page: `python3 build.py mouth-sound-test.html` (joins `template.html`, `sounds.js`, `words.json`).

- `sounds.js`: the detector. It learns from the player's own examples in the first half of the test.
  Click and pop are decided 25 ms after they start, or 50 ms when unsure. "Sss" and "Shh" start after 60 ms.
- `words.json`: averages of ordinary spoken words to ignore, from Google Speech Commands v0.02 (CC BY 4.0).
- `measure.js`: the offline measurement. Paths at the top point at local copies of Speech Commands and the
  Deeply Nonverbal Vocalization sample (CC BY-NC-ND, for measuring only: nothing from it is in the page).

Measured on held-out recordings, 26 Dec 2026: click caught 88% (n=56), pop 68% (n=72, taught from other
people's pops), "Sss" 16 of 16 and "Shh" 18 of 18 (stretched from spoken words, not real held hisses).
About 1 word in 10 set off a false click or pop. Spoken "stop" set off "Sss"/"Shh" 23% of the time.
Requiring 250 ms of hiss nearly removes that. The player's own sounds, microphone and game noise are not measured.
