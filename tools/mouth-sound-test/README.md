# Mouth sound test

A stand-alone page that tests four quick sounds made without the vocal cords: tongue click, lip pop,
"Sss" and "Shh". It is not part of the released app. Open `mouth-sound-test.html` in Edge or Chrome.

Build the page: `python3 build.py mouth-sound-test.html` (joins `template.html`, `sounds.js`, `words.json`).

- `sounds.js`: the detector. It learns from the player's own examples in the first half of the test.
  Click and pop are decided 25 ms after they start, or 50 ms when unsure. "Sss" and "Shh" start after 60 ms.
- `words.json`: averages of ordinary spoken words to ignore, from Google Speech Commands v0.02 (CC BY 4.0).
- `measure.js`: the offline measurement. Paths at the top point at local copies of Speech Commands and the
  Deeply Nonverbal Vocalization sample (CC BY-NC-ND, for measuring only: nothing from it is in the page).

Words are ignored using twelve kinds of burst found in ordinary words, a loudness check (12 dB below the player's
own taps is ignored) and a stricter match straight after voice.

Measured 26 Dec 2026 on word speakers not used for tuning (first version in brackets): false click or pop on 2.6% of
3,720 spoken words (11.5%), click caught 87% (88%, n=75), pop 74% (71%, n=96, taught from other people's pops),
"Sss" 19 of 20 and "Shh" 23 of 23 (stretched from spoken words, not real held hisses). The click, pop and hiss clips
were also used while tuning. If words are 10 dB louder than the taps, the false rate was about 4% (measured just before the last fix).
Clicks as fast as one every 120 ms: 66 of 75 caught. Spoken "stop" sets off "Sss"/"Shh" 28% of the time at a 60 ms wait
and about 5% at 200 ms; "off" about 6% and 2%. The player's own sounds, microphone and game noise are not measured.
