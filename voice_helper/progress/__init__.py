"""Combos by game progress: the app knows all of a game's combos and offers the ones the player can do.

- minish_cap.py: one game's combos, what unlocks them, and the game's own messages about it
- reader.py: reads the words on the game's picture (a program of its own)
- watcher.py: looks at the game now and then and notices "You got the Gust Jar!"

What was found is kept in the profile ("progress"). It comes from the picture on the screen or from
the player's own ticks, never from the game's memory or its files.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from ..config import ConfigError, parse_config

ERRORS = 8          # one misread letter is forgiven for every this many
HEADING = 14        # letters; anything longer is a sentence


@dataclass(frozen=True)
class Unlock:
    id: str
    name: str
    kind: str
    said: tuple[str, ...]       # the game's messages, as shape() gives them
    title: str                  # its name in the game's menu, likewise


@dataclass(frozen=True)
class GameCombo:
    id: str
    name: str
    group: str
    needs: tuple[str, ...]
    on_a: str
    tip: str
    how: dict


@dataclass
class Catalogue:
    game: str
    unlocks: dict[str, Unlock]
    combos: list[GameCombo]
    earlier: dict[str, set[str]] = field(default_factory=dict)      # what having something tells about the rest


def letters(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def shape(text: str) -> str:
    """Letters that a reader mixes up in small game lettering count as the same: m, rn and n; c and t; l, i and 1."""
    return letters(text).replace("rn", "n").translate(str.maketrans("mcl1jq0", "ntiiigo"))


def _load(module) -> Catalogue:
    unlocks = {k: Unlock(k, name, kind, tuple(shape(s) for s in said), shape(title))
               for k, (name, kind, said, title) in module.UNLOCKS.items()}
    earlier: dict[str, set[str]] = {}
    before: set[str] = set()
    for stage in module.STAGES:
        for u in stage:
            earlier[u.rstrip("?")] = set(before)
        before |= {u for u in stage if not u.endswith("?")}
    for u, more in module.IMPLIES.items():
        for m in more:
            earlier[u] |= {m} | earlier[m]
    return Catalogue(module.GAME, unlocks, [GameCombo(i, n, g, tuple(needs), on_a, tip, how)
                                            for i, n, g, needs, on_a, tip, how in module.COMBOS], earlier)


def _catalogues() -> dict[str, Catalogue]:
    from . import minish_cap
    return {letters(m.GAME): _load(m) for m in (minish_cap,)}


CATALOGUES = _catalogues()


def catalogue_for(config: dict | None) -> Catalogue | None:
    return CATALOGUES.get(letters(((config or {}).get("game") or {}).get("name") or ""))


# ---- what the player has ------------------------------------------------------------
# progress = {"have": {id: "seen" or "ticked"}, "not": [ids the player unticked]}

def have(cat: Catalogue, progress: dict | None) -> set[str]:
    """Everything found, including what must have been found on the way there."""
    p = progress or {}
    found = {u for u in p.get("have") or {} if u in cat.unlocks}
    for u in list(found):
        found |= cat.earlier[u]
    return found - set(p.get("not") or ())


def mark(cat: Catalogue, progress: dict | None, unlock: str, on: bool, how: str) -> dict:
    """progress with one thing found (how: "seen" or "ticked") or not found after all."""
    if unlock not in cat.unlocks:
        raise ConfigError("That isn't in this game.")
    p = progress or {}
    has, no = dict(p.get("have") or {}), [u for u in p.get("not") or [] if u != unlock]
    if on:
        has.setdefault(unlock, how)
    else:
        has.pop(unlock, None)
        if unlock in have(cat, {"have": has}):
            no.append(unlock)           # something later in the story says otherwise: the player knows best
    return {"have": has, "not": no}


# ---- the combos -----------------------------------------------------------------------
def combos(cat: Catalogue, config: dict) -> list[dict]:
    """Every combo of the game as the window shows it. "word" is what to say; "on" = its word works now."""
    found = have(cat, config.get("progress"))
    buttons = {str(w).lower(): str(b).upper() for w, b in (config.get("buttons") or {}).items()}
    taken = _words(config)
    changed = {c.get("from") for c in (config.get("combos") or {}).values() if isinstance(c, dict)}
    out = []
    for c in cat.combos:
        if c.id in changed:
            continue                    # the player made their own version of it
        row = {"id": c.id, "name": c.name, "group": c.group, "on_a": c.on_a, "tip": c.tip,
               "missing": [cat.unlocks[n].name for n in c.needs if n not in found]}
        row["unlocked"] = not row["missing"]
        if "press" in c.how:
            b, usual = c.how["press"], c.how["say"]
            row["combo"] = {"mode": "tap", "buttons": [b]}
            row["word"] = usual if buttons.get(usual) == b else next((w for w, x in buttons.items() if x == b), "")
            row["own_word"] = False
        else:
            row["combo"] = c.how["combo"]
            row["word"] = c.how["word"]
            row["own_word"] = True
        row["clash"] = row["own_word"] and row["word"] in taken
        row["on"] = row["unlocked"] and row["own_word"] and not row["clash"]
        out.append(row)
    return out


def _words(config: dict) -> set[str]:
    """Every word the player's own settings already use."""
    return {str(w) for w in parse_config(config).vocabulary}


def with_combos(config: dict) -> dict:
    """The profile plus the unlocked combos of its game, ready for parse_config. The player's own
    words always win, and nothing is written back to the profile."""
    cat = catalogue_for(config)
    if cat is None:
        return config
    extra = {r["word"]: {**r["combo"], "group": r["group"], "unlocked": True}
             for r in combos(cat, config) if r["on"]}
    return {**config, "combos": {**extra, **(config.get("combos") or {})}}


def snapshot(config: dict | None) -> dict | None:
    """For the window: all combos and everything there is to find. None = a game without a list."""
    cat = catalogue_for(config)
    if cat is None:
        return None
    p = config.get("progress") or {}
    found = have(cat, p)
    return {"combos": combos(cat, config),
            "items": [{"id": u.id, "name": u.name, "kind": u.kind, "have": u.id in found,
                       "how": (p.get("have") or {}).get(u.id) or ("story" if u.id in found else "")}
                      for u in cat.unlocks.values()]}


# ---- the game's messages ---------------------------------------------------------------
def spotted(cat: Catalogue, lines: list[str]) -> set[str]:
    """What the words on the screen say was found."""
    text = shape("".join(lines))
    if not text:
        return set()
    out = set()
    menu = shape("ITEMS") in {shape(line) for line in lines}        # the game's Items screen names the chosen item
    best: tuple[float, str] | None = None
    for u in cat.unlocks.values():
        for said in u.said:
            wrong = _errors(said, text)
            if wrong <= len(said) // ERRORS and (best is None or wrong / len(said) < best[0]):
                best = (wrong / len(said), u.id)
        # Its name alone on a line, under nothing or a short heading: the game's own menu. Under a longer
        # line it's the end of a sentence ("My brother can teach you the / Roll Attack").
        if menu and u.title and any(shape(line) == u.title for line in lines):
            out.add(u.id)
        if len(u.title) >= 7 and any(shape(line) == u.title and (i == 0 or len(letters(lines[i - 1])) < HEADING)
                                     for i, line in enumerate(lines)):
            out.add(u.id)
    return out | ({best[1]} if best else set())


def _errors(needle: str, text: str) -> int:
    """The fewest wrong, missing or extra letters with which `needle` is somewhere in `text`."""
    row = [0] * (len(text) + 1)
    for i, a in enumerate(needle, 1):
        last, row[0] = row[0], i
        for j, b in enumerate(text, 1):
            last, row[j] = row[j], min(last + (a != b), row[j] + 1, row[j - 1] + 1)
    return min(row)
