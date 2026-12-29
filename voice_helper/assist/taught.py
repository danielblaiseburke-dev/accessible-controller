"""What the taught reader (mind.py) wrote, made into goals, and whether to trust it.

It writes steps of four words, "action thing which way", joined by " ; ": "throw pot left - ; enter door any up".
"""

from __future__ import annotations

import difflib
import re

from .deeds import ACTS, ITEMS, NAMES, Deed
from .mind import SURE
from .speech import Fight, Goal, talks_about

# Its names for things, where they aren't the vision model's.
THINGS = {"gate": "shutdoor", "stump": "portal", "statue": "block", "crystal": "orb", "cart": "minecart", "tiles": "splittile",
          "wall": "cracked", "web": "dust"}
SIDES = {"left": ("left",), "right": ("right",), "up": ("up",), "down": ("down",),
         "upleft": ("up", "left"), "upright": ("up", "right"), "downleft": ("down", "left"), "downright": ("down", "right")}
COUNT = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "last": -1}
_ITEM = {i.replace(" ", ""): i for i in ITEMS}
# What it was never taught to say: the rules know better there.
UNTAUGHT = ("use", "slash", "again")


def _thing(name: str) -> str | None:
    name = THINGS.get(name, name)
    return name if name in NAMES else None


def goals(steps: str) -> list[Goal | Fight | Deed] | None:
    """None when it isn't written the way it should be. [] for "none": nothing to do in the game."""
    if steps == "none":
        return []
    out: list[Goal | Fight | Deed] = []
    for step in steps.split(" ; "):
        words = step.split()
        if len(words) != 4:
            return None
        act, thing, which, way = words
        side = SIDES.get(which, ())
        if act == "talk" or act == "approach" and thing == "person":
            out.append(Goal(act == "talk", None, side[0] if side else None, which == "other"))
        elif act == "fight":
            out.append(Fight(side=side[0] if side else None))
        elif act == "shield":
            out.append(Deed("use", item="shield"))
        elif act == "equip":
            if thing not in _ITEM:
                return None
            out.append(Deed("equip", item=_ITEM[thing], button=which.upper() if which in ("a", "b") else None))
        else:
            act = {"backoff": "back off"}.get(act, act)
            if act not in ACTS or thing != "none" and _thing(thing) is None or way not in ("-", "left", "right", "up", "down"):
                return None
            out.append(Deed(act, _thing(thing), side, None if way == "-" else way, nth=COUNT.get(which, 0), far=which == "far",
                            other=which == "other", beside=_thing(which[3:]) if which.startswith("by_") else None))
    return out


def _same(a: Goal | Fight | Deed, b: Goal | Fight | Deed) -> bool:
    """The same to do. The rules may know more: which person, which combo, counted from where."""
    if type(a) is not type(b):
        return False
    if isinstance(a, Goal):
        return (a.talk, a.side, a.other) == (b.talk, b.side, b.other)
    if isinstance(a, Fight):
        return a.side == b.side
    return ((a.act, a.thing, frozenset(a.where), a.way, a.button, a.nth, a.far, a.other, a.beside)
            == (b.act, b.thing, frozenset(b.where), b.way, b.button, b.nth, b.far, b.other, b.beside)
            and (a.act not in ("use", "equip") or a.item == b.item))


def decide(rules: list | None | str, answer: tuple[str, float] | None, text: str) -> list | None | str:
    """What to do about a sentence, as speech.steps() gives it. rules: what the key words make of it."""
    if rules is None or answer is None:             # "stop"; or no reader
        return rules
    if isinstance(rules, list) and any(isinstance(g, Deed) and g.act in UNTAUGHT and g.item != "shield" for g in rules):
        return rules
    steps, sure = answer
    taught = goals(steps)
    if taught is None:
        return rules
    if not taught:
        return ""
    if isinstance(rules, list) and len(rules) == len(taught) and all(map(_same, rules, taught)):
        return rules
    return talks_about(taught, text) if sure > SURE else ""


def after_word(heard: str, word: str, opened: bool) -> str:
    """The sentence without the word that opens it. opened: that word was said in this same breath,
    so if it isn't there, its beginning is what it was misheard as ("assess cut the grass")."""
    words = re.sub(r"[^a-z' ]", " ", heard.lower()).split()
    if word in words:
        return " ".join(words[words.index(word) + 1:])
    if not opened:
        return " ".join(words)
    alike = [(difflib.SequenceMatcher(None, "".join(words[:n]), word).ratio(), -n) for n in (1, 2, 3) if n < len(words)]
    best = max(alike, default=(0.0, 0))
    return " ".join(words[-best[1] if best[0] >= 0.5 else 0:])
