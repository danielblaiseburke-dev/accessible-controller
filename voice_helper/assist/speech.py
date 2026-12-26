"""The sentences AI Assist understands. A fixed list, so the speech engine the app already has can
hear them well, with no extra model."""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..wordlist import Phrases

TALK_VERBS = ("talk to", "go talk to", "go and talk to", "speak to", "go speak to", "go and speak to")
GO_VERBS = ("go to", "walk to")

# What can come after the verb -> (kind of person, which side). None = anybody.
TARGETS: dict[str, tuple[str | None, str | None]] = {
    **{t: (None, None) for t in ("that person", "this person", "the person", "the nearest person", "him", "her", "them")},
    **{f"the person {w}": (None, side) for w, side in (
        ("on the left", "left"), ("on the right", "right"), ("above", "up"), ("below", "down"))},
    **{f"{the} {k}": (k, None) for the in ("the", "that") for k in ("man", "woman", "boy", "girl")},
    "the nurse": ("nurse", None), "the clerk": ("clerk", None),
}
OTHER = ("the other one", "other one", "the other person", "somebody else")
CANCEL = ("stop", "cancel")


@dataclass(frozen=True)
class Goal:
    talk: bool = True               # press A once there
    kind: str | None = None         # "nurse", "man"...; None = anybody
    side: str | None = None         # "left", "right", "up", "down" of the player
    other: bool = False             # not the one chosen last time

    def describe(self) -> str:
        who = f"the {self.kind}" if self.kind else "somebody else" if self.other else "that person"
        return f"{'Talking' if self.talk else 'Going'} to {who}"


def _sentences() -> dict[str, Goal | None]:
    out: dict[str, Goal | None] = {}
    for verbs, talk in ((TALK_VERBS, True), (GO_VERBS, False)):
        for v in verbs:
            for t, (kind, side) in TARGETS.items():
                out[f"{v} {t}"] = Goal(talk, kind, side)
            for t in OTHER:
                out[f"{v} {t}"] = Goal(talk, other=True)
    for t in OTHER:
        out[t] = Goal(other=True)
    for t in CANCEL:
        out[t] = None
    return out


SENTENCES = _sentences()


def phrases(assist_word: str) -> Phrases:
    """What the recogniser listens for after the assist word. The word itself is in there too,
    because the audio is replayed from the start of the utterance."""
    return Phrases([assist_word] + [f"{assist_word} {s}" for s in SENTENCES] + list(SENTENCES))


def understand(text: str, assist_word: str) -> Goal | None | str:
    """A Goal, None ("stop"), or "" when nothing after the assist word was understood."""
    words = [w for w in re.sub(r"[^a-z' \[\]]", " ", text.lower()).split() if w != "[unk]"]
    if assist_word in words:
        words = words[len(words) - words[::-1].index(assist_word):]
    said = " ".join(words)
    if said in SENTENCES:
        return SENTENCES[said]
    if any(w in CANCEL for w in words):
        return None
    return ""
