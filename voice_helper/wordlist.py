"""The word list given to the speech recogniser: the player's words, plus everyday words to ignore.

Vosk can only answer with words it was given, so with a short list ordinary talk (a TV, someone
in the room) gets squeezed into the nearest command. A set of common words gives that talk
somewhere else to go. The listener reports each of them as "[talk]", never as the word itself.
"""

from __future__ import annotations

import json

UNKNOWN = "[unk]"
TALK = "[talk]"

# The player's words are listed this many times, so the recogniser still expects them far more
# than the everyday ones. Lower ignores more talk but starts to miss real commands.
COMMAND_WEIGHT = 60

# Common words that don't sound like the default commands (so no "now", "night", "tea", "tell"...).
EVERYDAY = """
about actually after again always and anything as because been before being big by came car come coffee
could day did dinner do does door even everyone feel food from give great guess had have here him his
house if into it just kids kitchen last leave little long look love make man many maybe mean might
money morning much mum dad must my need never nothing only other our over people please probably put
really room said say see should some something sorry still take talking thanks that their them then
there they thing think this time to too very wait want was water week were what when where which who
why will with woman work would year you your
""".split()


# Little words that come up in nearly every sentence: as a button's word they press it during ordinary talk.
SMALL_WORDS = set("""
about after again also always am an and any are as at be because been before being but by can could did do does
for from get give got had has have he her here him his how i if in into is it its just like me mean might my never of
oh on only or our out over people really said say see she should so some something still than thanks that the
their them then there these they thing think this those to too very want was we were what when where which who
why will with would yeah you your i'm it's don't that's
""".split())


def everyday(word: str) -> bool:
    """A word people say all the time without meaning a button."""
    return word in SMALL_WORDS


class Rare(str):
    """A command word said now and then (the AI Assist word). Listed far fewer times than the others,
    so it doesn't take anything away from "stop" and the button words."""


# Measured: at 60 "stop" is sometimes lost to "assist"; at 1 the start of "assist" is sometimes guessed as "up".
RARE_WEIGHT = 8


class Phrases(list):
    """Whole sentences to listen for (AI Assist), instead of single command words."""


def _near(a: str, b: str) -> bool:
    """Spelled the same or one letter apart ("word" / "sword"): too close to tell apart safely."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) <= 1
    short, long = sorted((a, b), key=len)
    return any(long[:i] + long[i + 1:] == short for i in range(len(long)))


def everyday_words(commands: list[str]) -> list[str]:
    """Everyday words safe to add next to these commands."""
    return [w for w in EVERYDAY if not any(_near(w, c) for c in commands)]


def grammar(commands: list[str]) -> str:
    """The recogniser's word list, as the JSON Vosk expects."""
    if isinstance(commands, Phrases):
        return json.dumps([*commands, UNKNOWN])
    rare = [w for w in commands if isinstance(w, Rare)]
    usual = [w for w in commands if not isinstance(w, Rare)]
    return json.dumps(usual * COMMAND_WEIGHT + rare * RARE_WEIGHT + everyday_words(commands) + [UNKNOWN])


def mark_talk(text: str, commands: set[str]) -> str:
    """Replace every everyday word in a result with "[talk]"."""
    return " ".join(w if w in commands or w == UNKNOWN else TALK for w in text.split())
