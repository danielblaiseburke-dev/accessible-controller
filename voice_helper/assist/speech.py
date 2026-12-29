"""What the player asked for, from the words that were heard.

Two ways, both on this computer: a fixed list of sentences, which the speech engine hears best, and
free wording ("could you have a word with the lady on my left"), understood from its key words.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace

from ..wordlist import Phrases
from . import deeds, errands
from .deeds import Deed
from .errands import Errand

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


@dataclass(frozen=True)
class Fight:
    moves: tuple[int, ...] = ()     # which of the four moves, in turn; () = the first one
    keep_going: bool = False        # also when health is low
    side: str | None = None         # only the one on this side (where fights happen as they come)

    def describe(self) -> str:
        if not self.moves:
            return "Fighting"
        return f"Fighting with {'combo' if len(self.moves) == 1 else 'combos'} {' and '.join(map(str, self.moves))}"


SOUNDS_LIKE = {"to": "two", "too": "two", "for": "four", "won": "one", "free": "three"}
NUMBER = {"one": 1, "two": 2, "three": 3, "four": 4}
FIGHT = ("defeat the enemy", "beat the enemy", "defeat them", "win the battle", "fight")


def _fights() -> dict[str, Fight]:
    out = {f: Fight() for f in FIGHT}
    for f in FIGHT:
        for a, i in NUMBER.items():
            for using in ("using combo", "with combo", "using move"):
                out[f"{f} {using} {a}"] = Fight((i,))
                for b, j in NUMBER.items():
                    if a != b:
                        out[f"{f} {using} {a} and {b}"] = Fight((i, j))
    for first in ("use", "attack with", "defeat them with"):
        for n, i in (("first", 1), ("second", 2), ("third", 3), ("fourth", 4)):
            out[f"{first} my {n} move"] = Fight((i,))
        out[f"{first} my first two moves"] = Fight((1, 2))
        for a, i in NUMBER.items():
            out[f"{first} combo {a}"] = Fight((i,))
            for b, j in NUMBER.items():
                if a != b:
                    out[f"{first} combo {a} and {b}"] = Fight((i, j))
    return out


def _sentences() -> dict[str, Goal | Fight | None]:
    out: dict[str, Goal | Fight | None] = dict(_fights())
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


def phrases(assist_word: str, small_things: bool = False) -> Phrases:
    """What the recogniser listens for after the assist word. The word itself is in there too,
    because the audio is replayed from the start of the utterance.
    small_things: The Minish Cap's, "bomb that wall on the right" and the like (deeds.py), not FireRed's (errands.py)."""
    more = deeds.phrases(assist_word) if small_things else errands.phrases(assist_word)
    more += ["and", "then", "and then"]
    return Phrases([assist_word] + [f"{assist_word} {s}" for s in SENTENCES] + list(SENTENCES) + more)


def likely_words(assist_word: str, small_things: bool = False) -> list[str]:
    """What an ear that knows ordinary English should expect in particular (mind.py)."""
    words = {assist_word, "on the left", "on the right", "above me", "below me"}
    if small_things:
        words |= {n for names in deeds.NAMES.values() for n in names if len(n) > 2}
        words |= {n for names in deeds.ITEMS.values() for n in names} | {s for act in deeds.ACTS.values() for s in act.say}
    else:
        words |= {*FIGHT, *(v for v in TALK_VERBS + GO_VERBS), *(t for t in TARGETS if len(t) > 4), *OTHER}
        words |= {f"{a} {n}" for a in ("combo", "move") for n in NUMBER} | {f"{n} move" for n in ("first", "second", "third", "fourth")}
        words |= set(errands.likely_words())
    return sorted(words)


def _after(words: list[str], assist_word: str) -> list[str]:
    return words[len(words) - words[::-1].index(assist_word):] if assist_word in words else words


def understand(text: str, assist_word: str) -> Goal | Fight | None | str:
    """One of the fixed sentences: a goal, None ("stop"), or "" when it is none of them."""
    words = _after([w for w in re.sub(r"[^a-z' \[\]]", " ", text.lower()).split() if w != "[unk]"], assist_word)
    said = " ".join(words)
    if said in SENTENCES:
        return SENTENCES[said]
    if any(w in CANCEL for w in words):
        return None
    return ""


# ---- free wording ------------------------------------------------------------------------------
_STOP = r"stop|cancel|never ?mind|forget (it|that|about)|don't|do not|leave (it|them|him|her)"
_FIGHT = (r"defeat\w*|the feet|de feet|beat|fight\w*|kill|destroy|attack\w*|win|battle|crush|combos?|moves|"
          r"(my|using|use|with|first|second|third|fourth|last) move|move (one|two|three|four|[1-4]|number)|"
          r"knock (it|him|her|them) out|knock out|finish (it|him|her|them) off|"
          r"use (my|the|your) (first|second|third|fourth|last)|"
          r"take (it|him|her|them|this|that)( \w+)? (down|out)|take (down|out)|faints?")
_TALK = (r"talk\w*|whisper|speak\w*|chat\w*|conversation|word (with|when)|say|says|hello|hi|ask|greet|tell|wants?|see|meet|visit|"
         r"question|listen|interact|find out")
_GO = r"go|walk|head|move over|run|get|take me|bring me|lead me|approach|stand|follow|over to|towards?|next to|near"
_WHO = (
    ("nurse", r"nurse|nurses|nerves|joy|feel my|heal\w*|doctor|pok[eé]mon cent(er|re)"),
    ("clerk", r"clerk\w*|shop ?\w*|store ?\w*|seller|sales\w*|cashier|vendor|merchant|mart|buy|sell"),
    ("woman", r"woman|lady|women|ladies|madam|mum|mom|mother|grandma|granny"),
    ("man", r"man|men|guy|gentleman|bloke|dude|fellow|sir|father|dad|grandpa"),
    ("girl", r"girl|girls|lass|daughter"),
    ("boy", r"boy|boys|kid|lad|son|child|youngster"),
)
_ANYBODY = (r"person|people|someone|somebody|anyone|anybody|everyone|him|her|them|they|he|she|whoever|character|one|"
            r"folks?|stranger|trainer|villager|neighbou?r")
_OTHER = (r"other|else|another|different|next (person|one|guy|lady|man|woman|boy|girl)|"
          r"not (him|her|them|that|this|the)( one| person| man| woman| guy| lady| boy| girl)?")
_SIDE = (("left", r"left"),
         ("right", r"right(?! (now|away|there|here|in front|next|beside|behind|by|over|at))"),
         ("up", r"above|top|north|upstairs|(up|higher) (there|the|from)|further up"),
         ("down", r"below|bottom|south|beneath|under\w*|down (there|from|below)|further down|lower"))
_KEEP_GOING = r"whatever happens|no matter what|even if|until the end|don't (stop|give up)|do not stop|keep going"
_QUESTION = r"(what|where|who|why|how|when|which|is|are|do|does|did)\b"


def _has(pattern: str, text: str) -> bool:
    return re.search(rf"\b(?:{pattern})\b", text) is not None


def _moves(text: str) -> tuple[int, ...]:
    """The numbers said, as move numbers; "to" and "for" only where a number makes sense."""
    text = re.sub(r"\bfirst (to|too|for|free)\b", lambda m: f"first {SOUNDS_LIKE[m[1]]}", text)
    counted = re.search(r"\bfirst (two|three|four)\b", text)
    if counted:
        return tuple(range(1, NUMBER[counted[1]] + 1))
    if _has("all (four|of them|the|my|your)|every|everything", text):
        return (1, 2, 3, 4)
    # Said after "combo" or "and", these are numbers.
    text = re.sub(r"\b(combos?|(?:with|using|use) moves?|attacks?|and|then|number) (to|too|for|won|free)\b",
                  lambda m: f"{m[1]} {SOUNDS_LIKE[m[2]]}", text)
    words = {**NUMBER, "first": 1, "second": 2, "third": 3, "fourth": 4, "last": 4, "1": 1, "2": 2, "3": 3, "4": 4}
    out = [words[w] for w in re.sub(r"\b(this|that|the|another) one\b", "", text).split() if w in words]
    return tuple(dict.fromkeys(out))


def talks_about(goals: list, text: str) -> list:
    """Adds what the taught reader (taught.py) doesn't write down, when there is only one it can be about:
    what kind of person, and which combos."""
    kinds = [k for k, pattern in _WHO if _has(pattern, text)]
    if len(kinds) == 1 and sum(isinstance(g, Goal) for g in goals) == 1:
        goals = [replace(g, kind=kinds[0]) if isinstance(g, Goal) else g for g in goals]
    if _has("combos?|moves", text) and sum(isinstance(g, Fight) for g in goals) == 1:
        goals = [replace(g, moves=_moves(text)) if isinstance(g, Fight) else g for g in goals]
    return goals


def interpret(text: str, assist_word: str) -> Goal | Fight | None | str:
    """Free wording: a goal, None ("stop, never mind"), or "" when it isn't something AI Assist does."""
    words = " ".join(_after(re.sub(r"[^a-z0-9' é]", " ", text.lower()).split(), assist_word))
    keep_going = _has(_KEEP_GOING, words)
    words = re.sub(rf"\b(?:{_KEEP_GOING})\b", " ", words)
    if _has(_STOP, words):
        return None
    if (re.match(_QUESTION, words) and not _has("you to|if you|you please", words)) or _has("throw|catch|run away|escape|save|map", words):
        return ""
    kind = next((k for k, pattern in _WHO if _has(pattern, words)), None)
    if _has(_FIGHT, words) and kind not in ("nurse", "clerk") and not _has("talk|speak|ask|chat|(have|has) a", words):
        return Fight(_moves(words), keep_going, next((s for s, pattern in _SIDE if _has(pattern, words)), None))
    if kind is None and not _has(_ANYBODY, words) and not (_has(_OTHER, words) and _has(_TALK, words)):
        return ""
    side = next((s for s, pattern in _SIDE if _has(pattern, words)), None)
    talk = _has(_TALK + "|heal\\w*|feel my|buy|sell", words)
    other = _has(_OTHER, words)
    if not (talk or other or _has(_GO, words)):
        return ""
    if other:           # "not that man, the other one": what follows "not" is whom she doesn't mean
        rest = re.sub(r"\bnot (?:him|her|them|(?:that|this|the)(?: \w+)?)", " ", words)
        kind = next((k for k, pattern in _WHO if _has(pattern, rest)), None)
    return Goal(talk or not _has(_GO, words), kind, side, other)


def best_deed(fixed: str, free: str, assist_word: str) -> Goal | Fight | Deed | None | str:
    """The same for a game with small things to do. Talks and fights are told apart from them first."""
    goal = understand(fixed, assist_word)
    if goal != "":
        own = interpret(free, assist_word) if "[unk]" in fixed and free else ""
        return own if goal is not None and type(own) is type(goal) else goal       # it missed a part: "...on the left"
    heard = [_deed(" ".join(_after(re.sub(r"[^a-z' ]", " ", t.lower().replace("[unk]", " ")).split(), assist_word)))
             for t in (fixed, free) if t]
    found = [d for d in heard if isinstance(d, (Deed, Goal, Fight))]
    if not found:
        return best(fixed, free, assist_word)
    # The fixed recogniser knows our words best, but what isn't one of them it leaves out or bends.
    if len(found) == 2 and getattr(found[0], "act", "") != getattr(found[1], "act", "") and "[unk]" in fixed:
        return found[1]
    return found[0] if heard[0] != "" and heard[0] is not None else found[-1]


def best_errand(fixed: str, free: str, assist_word: str) -> Goal | Fight | Errand | None | str:
    """The same for FireRed and LeafGreen."""
    goal = understand(fixed, assist_word)
    if goal is None and re.search(r"\b(choose|select|pick|tap|click|press|hit)( on)?( the)? cancel\b", fixed):
        goal = errands.understand(fixed)
    if goal != "" or not (fixed or free):
        return goal
    heard = [errands.understand(" ".join(_after(re.sub(r"[^a-zé' ]", " ", t.lower().replace("[unk]", " ")).split(), assist_word))) for t in (fixed, free)]
    found = [e for e in heard if isinstance(e, Errand)]
    if not found or fixed != free and not isinstance(heard[1], Errand) and isinstance(interpret(free, assist_word), (Goal, Fight)):
        return best(fixed, free, assist_word)           # a talk or a fight, whatever the fixed one made of it
    # As in best_deed: the fixed recogniser knows our words best, but bends what isn't one of them.
    if len(found) == 2 and "[unk]" in fixed and found[0] != found[1]:
        return found[1]
    return found[0]


def _deed(text: str) -> Goal | Fight | Deed | None | str:
    """deeds.understand, but "talk to the woman on the left" is a talk, not "the woman on the left" (once more)."""
    deed = deeds.understand(text)
    if isinstance(deed, Deed) and deed.act == "again" and _has(f"{_TALK}|{_FIGHT}", text):
        goal = interpret(text, "")
        if isinstance(goal, (Goal, Fight)):
            return goal
    return deed


# ---- several steps in one sentence ---------------------------------------------------------------
_NUMBERS = r"one|two|three|four|to|too|for|won|free|first|second|third|fourth|last"
_NOT_A_JOIN = (
    (r"\bbow and arrows?\b", "bow"),
    (r"\b(swap|switch|trade)((?: (?!and\b|then\b)[\w']+){1,5}) and (?=(?:my |the )?[\w']+(?: [\w']+)?$)", r"\1\2 & "),   # "swap Raichu and Onix"
    (r"\b(go|try|come) and (?!then\b)", r"\1 "),                       # "go and get the key" is one step
    (rf"\b(combos?|moves?|{_NUMBERS})( combo| move)? and (?=(?:the |my |your )?(?:combos?|moves?|{_NUMBERS})\b(?! (?:the|that|this|person|man|woman)\b))", r"\1\2 & "),
)
_JOIN = r"\s*(?:\band after that\b|\bafter that\b|\band then\b|\bthen\b|\band\b)\s*"
_WHO_DOES = r"(?:you|i|we|he|she|link)(?:'ve| have)?"
_ON_THE_WAY = r"(go|walk|head|run|move|get|come|step)( (up|over|on|straight|there|here|to|closer|near|him|her|them|it))*"


def _pieces(text: str) -> list[str]:
    """The sentence cut into its steps, in the order they are to be done."""
    for pattern, instead in _NOT_A_JOIN:
        text = re.sub(pattern, instead, text)
    text = re.sub(r"^first (?!combo|move|attack)", "", text)
    m = re.fullmatch(rf"(.+?) (before|after) {_WHO_DOES} (.+)", text)
    if m:
        text = f"{m[1]} then {m[3]}" if m[2] == "before" else f"{m[3]} then {m[1]}"
    parts = [" ".join(p.replace("&", "and").split()) for p in re.split(_JOIN, text)]
    return [p for p in parts if p.replace("[unk]", "").strip()]


def steps(fixed: str, free: str, assist_word: str, small_things: bool) -> list[Goal | Fight | Deed | Errand] | None | str:
    """What to do, one after the other. None for "stop", "" when any part of it wasn't understood."""
    one = best_deed if small_things else best_errand
    said = [" ".join(_after(re.sub(r"[^a-z0-9' é\[\]]", " ", t.lower()).split(), assist_word)) for t in (fixed, free)]
    said = [re.sub(r"\bthan\b", "then", t) for t in said]
    cut = [_pieces(t) for t in said]
    if max(map(len, cut)) < 2:
        goal = one(fixed, free, assist_word)
        return [goal] if isinstance(goal, (Goal, Fight, Deed, Errand)) else goal
    if not small_things and any("nurse" in c[0] and re.search(r"\b(heal|cure)", c[1]) for c in cut if len(c) == 2):
        cut = [[" ".join(c)] for c in cut]         # "talk to the nurse and heal everyone" is one errand
    if len(cut[0]) == len(cut[1]):
        ways = [list(zip(*cut))]
    else:                               # they disagree on where a step ends: the one with more steps left nothing out
        ways = [[(p, p) for p in c] for c in sorted(cut, key=len, reverse=True) if c]
    for way in ways:
        out: list = []
        for a, b in way:
            goal = one(a, b, assist_word)
            if goal is None:
                return None
            if goal == "" and out and isinstance(out[-1], (Goal, Deed, Errand)) and _has(f"{_TALK}|{_FIGHT}", b):
                before = way[len(out) - 1][1]           # "walk up to that man and say hello"
                both = interpret(f"{before} {b}", "")
                if isinstance(both, (Goal, Fight)):
                    out[-1] = both
                    continue
            if goal != "" or not re.fullmatch(_ON_THE_WAY, b):      # "go over there and talk to him"
                out.append(goal)
        if out and "" not in out:
            return out
    return ""


def best(fixed: str, free: str, assist_word: str) -> Goal | Fight | None | str:
    """One sentence as both recognisers heard it. The fixed one knows only our words, so it hears the
    move numbers better, but it squeezes any talk into them: the free one decides what is meant."""
    goal = understand(fixed, assist_word)
    if goal != "" or not free:
        return goal
    goal = interpret(free, assist_word)
    if isinstance(goal, Fight):
        other = interpret(fixed.replace("[unk]", " "), assist_word)
        if isinstance(other, Fight) and len(other.moves) > len(goal.moves):
            return Fight(other.moves, goal.keep_going, goal.side)
    return goal
