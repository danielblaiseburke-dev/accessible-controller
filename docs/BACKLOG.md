# Backlog

Ideas that are parked for later. Add the date and who asked.

- **Try a combo in the game** (Daniel, 22 Dec 2026). A button on each combo card that sends the combo to the game once, exactly as saying its word would, to check the timing. It was on the Combos page and was taken out for now; the server side (`type` with the combo word) still works.

## Future features

Bigger features for later, not part of the current builds.

- **Own Controller** (Daniel, 30 Dec 2026). Players build their own controller. Reference he shared: a phone clip of MediaPipe hand tracking, with two hands and 42 points tracked live, and gestures such as pinch, flick and fingers touching read out as they happen, used to play strings in mid air. That suggests MediaPipe Hand Landmarker (21 points per hand, Apache 2.0), the same family as the face kit in docs/PHONE_FACE_VOICE_KITS.md.
- **Soundless** (Daniel, 28 Dec 2026, described again 30 Dec). Playing by mouthing words with no sound: the camera reads the player's lips and turns each word into a button press. For players who can't speak, whose voice tires, or who play somewhere noisy or quiet. Daniel's rule (30 Dec): it is part of Voice and works by itself, to make voice more accurate, above all in noisy places; nothing about it in the app's pages for now. He wanted it to start once full face scanning and three-camera tracking are under way. Main limit: some words look the same on the lips (B and P), so each player gets a small set of words that look different, learned from their own mouth. Separate from the mouth sounds for shooters (clicks and pops), which do make a noise.
