# Training add-on: the player's own movement model

Calibration (in STAGE2_SETUP.md) learns how big each *named* movement is. The training add-on
goes further: it records many short clips of each movement, can have GPT-6.3 Astra review them,
and trains a small model on the player's own face, so it can learn micro-movements that the 52
named face movements don't capture (a cheek twitch, a lip press on one side, a small jaw shift).

```
record  ->  clips: video + sound + 478 face points per frame, labelled by movement
coach   ->  (optional, cloud) GPT-6.3 Astra watches and listens to each clip:
            when the movement really started and stopped, micro-patterns, misfires, tiredness
train   ->  on the computer: learns the player's movements from all their clips (uses the coach's timings)
run     ->  live play stays on the computer; learned movements work like any other gesture
```

In Accessible Controller all of this is on the Calibrate page, under **Train the player's own
movements** (Record, Ask the coach, Train), and trained movements are added under Controls > Face.
The commands below are the same steps as developer tools.

## 1. Record clips

```
python -m face_helper record --player alex --clips 5 --show
```

Each clip lasts 9 seconds: relax, make the movement when the screen says NOW (twice), relax in
between. Clips rotate between movements, so the same one isn't repeated back to back. By default
it records every movement in `config/face.toml`. Add new ones by name:

```
python -m face_helper record --player alex --movement cheek_twitch="Twitch your left cheek" --only cheek_twitch
```

Ctrl+C stops at any time; finished clips are kept. Record over several days and at different times
(fresh, tired, different light): the model gets better with variety. Clips are saved in
`sessions\alex\<date-time>\` and stay on the computer.

Tip: 5 clips per movement is a start; 15 to 20 across a few sessions is better.

## 2. Coach review with GPT-6.3 Astra (optional)

```
$env:OPENAI_API_KEY = "sk-..."
python -m face_helper coach --player alex
```

It says how many clips will be sent and asks you to type `yes`. Each clip is uploaded, reviewed
and then deleted from OpenAI. For each clip the coach writes `clip_001.coach.json`, and for the
session `coach_report.md`:

- whether the movement happened at each cue, and exactly when it started and stopped
- micro-patterns it saw (which part of the face, whether consistent)
- movement during rest (would cause misfires), signs of effort or tiredness
- suggestions (a different movement, a longer hold, better light)

Cost: the model is billed per token ($8 per million input, $40 per million output tokens as of
December 2026). A 9-second clip is a small request; check the usage page after a first session.
Only recorded clips are ever sent. Live play never uses the cloud.

## 3. Train

```
python -m face_helper train --player alex
```

Trains on every session for that player, in a few seconds. Where the coach gave exact timings it
uses them; otherwise it assumes the player starts about 0.35 s after each cue. It then tests itself on
clips it didn't train on and prints, per movement, how many cues it caught, how quickly, and how
many false triggers happened while resting. Saved as `profiles\alex.model.npz` with a
`.report.json` next to it.

Aim for 90% or more caught and under 1 false trigger per minute before using a movement in play.

## 4. Play with learned movements

In `config/face.toml`, use `learned:<movement name>` as a gesture's signal:

```toml
[gestures.cheek_twitch]
signal = "learned:cheek_twitch"
button = "X"
prompt = "Twitch your left cheek"
```

Then `run` as usual. Learned movements need no calibration (they are already 0 to 1); the usual
`min_ms` and the talking mute (`mute_while_talking = true` for mouth movements) still apply.

## Privacy

- Clips contain the player's face and voice. They stay in `sessions\` on the computer unless you
  run `coach`. Delete a session folder to remove it.
- `coach` sends only that player's recorded clips, after you type `yes`, and deletes each
  uploaded file afterwards.

## How the model works

Every frame becomes a vector of 51 named face movements, 3 head angles and the 478 face points
(centred, scaled to eye distance, head tilt removed). PCA finds the main ways the face changes,
and a small classifier learns which pattern is which movement versus rest. It runs in well under
a millisecond per frame, so it adds no noticeable delay.
