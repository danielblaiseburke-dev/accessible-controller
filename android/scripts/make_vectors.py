"""Writes core/src/test/resources/voice_vectors.json: made-up recogniser output and what the tuned
Windows rules (voice_helper/commands.py) do with it. The phone's Java rules must do the same.
Run from the repository's root: python android/scripts/make_vectors.py"""
import json
import random
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root))
from voice_helper.commands import UtteranceTracker, Hold, Release, ReleaseAll, Repeat, Sleep, Tap, Wake, AppMode  # noqa: E402
from voice_helper.config import parse_config  # noqa: E402

words = json.loads((root / "android/app/src/main/assets/controls.json").read_text())["firered"]["words"]
cfg = parse_config({"buttons": words, "hold": {"word": "go", "stop_words": ["stop", "halt"]}})
NAMES = {Tap: "tap", Hold: "hold", Repeat: "repeat", Release: "release"}


def text(a):
    if type(a) in NAMES:
        return f"{NAMES[type(a)]} {a.button}"
    return {ReleaseAll: "release_all", Sleep: "sleep", Wake: "wake", AppMode: "app"}[type(a)]


rng = random.Random(29)
pool = list(words) * 3 + ["go", "step", "release", "repeat", "skip", "hold", "stop", "halt", "sleep", "wake", "wake", "controller", "[talk]", "[talk]", "[unk]"]
cases = []
for _ in range(400):
    tracker = UtteranceTracker.for_config(cfg)
    steps = []
    for _ in range(rng.randint(1, 6)):              # a few things said in a row
        said = [rng.choice(pool) for _ in range(rng.randint(1, 3))]
        shown = []
        for w in said:
            if rng.random() < 0.35:                 # a wrong first guess for a while
                shown += [[*said[:said.index(w)], rng.choice(pool)]] * rng.randint(1, 6)
            shown += [said[:said.index(w) + 1]] * rng.randint(1, 8)
        for s in shown:
            t = " ".join(s)
            steps.append(["p", t, [text(a) for a in tracker.partial(t)]])
        t = " ".join(said if rng.random() < 0.9 else said[:-1] + [rng.choice(pool)])
        steps.append(["f", t, [text(a) for a in tracker.final(t)]])
    cases.append(steps)
out = root / "android/core/src/test/resources/voice_vectors.json"
out.write_text(json.dumps(cases, separators=(",", ":")))
print(len(cases), "conversations,", sum(len(c) for c in cases), "steps")
