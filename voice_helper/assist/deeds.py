"""The small things AI Assist can be asked to do in The Minish Cap, and how they are said.

One sentence, one deed: "bomb that wall on the right", "push the block up", "put the bow on A".
`understand` works from key words, so the fixed sentences and free wording go the same way.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..wordlist import Phrases

# What the vision model finds -> how a player may call it, best name first.
NAMES: dict[str, tuple[str, ...]] = {
    "door": ("door", "doorway", "entrance", "house", "cave", "exit", "shop", "building", "archway"),
    "shutdoor": ("locked door", "big door", "gate"),
    "stairs": ("stairs", "ladder", "steps", "staircase"),
    "vine": ("vine", "beanstalk", "vines"),
    "portal": ("stump", "portal", "tree stump"),
    "chest": ("chest", "treasure", "treasure chest", "box"),
    "sign": ("sign", "signpost", "notice"),
    "pot": ("pot", "jar", "skull", "vase", "pots", "jug"),
    "rock": ("rock", "stone", "boulder", "rocks", "stones"),
    "bush": ("bush", "grass", "bushes", "plant", "shrub"),
    "block": ("block", "statue", "blocks", "ice block", "ice", "crate"),
    "torch": ("torch", "lamp", "torches", "candle", "fireplace"),
    "switch": ("switch", "button", "floor switch", "plate"),
    "lever": ("lever", "handle"),
    "eye": ("eye", "eye switch"),
    "orb": ("orb", "crystal", "crystal ball", "crystal switch"),
    "hole": ("hole", "pit"),
    "minecart": ("mine cart", "cart", "minecart"),
    "splittile": ("glowing tiles", "tiles", "tile", "glowing tile"),
    "mushroom": ("mushroom",),
    "lily": ("lily pad", "lily"),
    "dirt": ("dirt", "cloud", "mud", "sand", "soil", "earth"),
    "cracked": ("wall", "cracked wall", "crack", "weak wall"),
    "whirlwind": ("whirlwind", "tornado", "wind"),
    "item": ("heart", "rupee", "key", "kin stone", "kinstone", "gem", "money", "treasure on the floor", "it"),
    "dust": ("dust", "web", "cobweb", "spider web", "webs"),
    "sprout": ("sprout", "bean", "seedling"),
    "enemy": ("enemy", "monster", "bad guy", "enemies"),
    "boss": ("boss", "big one", "big enemy"),
    "person": ("person", "man", "woman", "boy", "girl", "him", "her", "them", "guy", "lady", "somebody", "someone", "cat", "dog", "cow"),
}
ITEMS: dict[str, tuple[str, ...]] = {
    "sword": ("sword",), "gust jar": ("gust jar", "gust char", "vacuum"), "cane": ("cane", "cane of pacci", "stick", "wand"),
    "boomerang": ("boomerang",), "shield": ("shield",), "mitts": ("mole mitts", "mitts", "mittens", "gloves", "claws"),
    "lantern": ("lantern", "flame lantern"), "bombs": ("bombs", "bomb"), "boots": ("boots", "pegasus boots"),
    "cape": ("cape", "rock's cape", "cloak"), "ocarina": ("ocarina", "flute"), "bow": ("bow", "bow and arrow", "arrows", "arrow"),
    "bottle": ("bottle", "water"),
}


@dataclass(frozen=True)
class Act:
    way_of: str                         # how it is carried out: a method of DeedRunner
    verbs: str                          # a pattern
    things: tuple[str, ...] = ()        # what it can be done to; the first is meant when none is named
    item: str | None = None
    doing: str = ""                     # "Bombing"
    say: tuple[str, ...] = ()           # verbs for the fixed sentences
    way: bool = False                   # needs or takes a direction


GET = r"go|get|walk|head|run|climb|move|hop|jump|step|take me|bring me"
# Tried from top to bottom.
ACTS: dict[str, Act] = {
    "equip": Act("equip", r"(put|place|set|equip|assign|change|switch|give me)\b.*\b(on|to|in|ready)|equip|switch to|change to|take out|get out|give me",
                 item="?", doing="Getting out"),
    "fuse": Act("fuse", r"fuse|fusion|few|kinstones? with|match kinstones?", ("person",), doing="Fusing with", say=("fuse with", "fuse kin stones with")),
    "bomb": Act("bomb", r"bomb|bum|blow up|blow a hole|explode|blast|destroy", ("cracked", "rock", "block", "door", "shutdoor", "enemy", "boss", "eye"), "bombs", "Bombing", ("bomb",)),
    "water": Act("use_on", r"water|pour", ("sprout", "torch"), "bottle", "Watering", ("water", "pour water on")),
    "shoot": Act("shoot", r"shoot|chute|shot|fire at|fire an?|arrow", ("eye", "orb", "enemy", "boss", "torch", "person"), "bow", "Shooting", ("shoot",), True),
    "boomerang": Act("shoot", r"boomerang", ("orb", "enemy", "boss", "lever", "item"), "boomerang", "Throwing the boomerang at", ("throw the boomerang at",), True),
    "light": Act("use_on", r"light|lights|burn|melt|set fire|ignite", ("torch", "block", "enemy", "boss", "dust", "eye"), "lantern", "Lighting", ("light", "burn", "melt")),
    "dig": Act("dig", r"dig|digging|tunnel", ("dirt", "cracked"), "mitts", "Digging", ("dig", "dig through"), True),
    "launch": Act("launch", r"launch|shoot me|fling me|charge", ("hole",), "cane", "Launching out of", ("launch out of",)),
    "flip": Act("use_on", r"flip|turn over|cane", ("pot", "hole", "minecart", "enemy", "boss", "portal", "block"), "cane", "Flipping", ("flip",)),
    "suck": Act("suck", r"suck\w*|clear|clean|vacuum|blow (it )?(away|off)|dust off|gust jar", ("dust", "mushroom", "enemy", "boss", "pot", "item", "lily"), "gust jar", "Clearing", ("clear", "suck up")),
    "split": Act("split", r"split|copy|copies|clone\w*|duplicate", ("splittile",), "sword", "Splitting on", ("split on",)),
    "shrink": Act("shrink", r"shrink|shrank|get small|become small|make me small|tiny|get smaller|grow|get big\w*|make me big|normal size", ("portal",), doing="Using", say=("shrink on", "grow on", "shrink", "grow")),
    "fill": Act("use", r"fill|scoop", (), "bottle", "Filling", ("fill the bottle",), True),
    "spin": Act("spin", r"spin|charge (up )?(the|my) sword", (), "sword", "Spinning", ("spin attack", "spin")),
    "thrust": Act("thrust", r"down ?thrust|stab down", (), "cape", "Stabbing down", ("down thrust",)),
    "tread": Act("tread", r"(roll|turn|move|walk in) (the|that|this) barrel|keep (walking|pushing|holding|rolling)|hold", (), doing="Pushing on",
                 say=("keep walking", "keep pushing", "roll the barrel"), way=True),
    "sail": Act("sail", r"(ride|sail|drive|steer|move|float|push).*(lily|pad)|sail", ("lily",), "gust jar", "Sailing", ("sail",), True),
    "dash": Act("dash", r"dash|charge|sprint|ram|ran into", (), "boots", "Dashing", ("dash",), True),
    "glide": Act("glide", r"glide|fly|long jump", (), "cape", "Gliding", ("glide",), True),
    "jump": Act("jump", r"(jump|leap)(?! (in|into|on|onto|down the)\b)", (), "cape", "Jumping", ("jump",), True),
    "roll": Act("roll", r"roll|role", (), doing="Rolling", say=("roll",), way=True),
    "dive": Act("dive", r"dive|go under\s?water", (), doing="Diving", say=("dive",)),
    "swim": Act("go_way", r"swim", (), doing="Swimming", say=("swim",), way=True),
    "throw": Act("throw", r"throw|toss|smash|break|shatter|destroy|blow", ("pot", "rock", "bush"), doing="Throwing", say=("throw", "smash"), way=True),
    "pull": Act("pull", r"pull|drag|tug|pool|yank|stretch", ("lever", "mushroom", "block", "shutdoor"), doing="Pulling", say=("pull",), way=True),
    "push": Act("push", r"push|shove|slide", ("block", "lever", "rock", "shutdoor", "pot"), doing="Pushing", say=("push",), way=True),
    "slash": Act("slash", r"(slash|swing|slice|sword)( (to|the|my|sword|a))* (left|right|up|down)", (), "sword", "Slashing", ("slash",), True),
    "cut": Act("hit", r"cut|chop|slash|mow", ("bush", "vine", "dust", "pot"), "sword", "Cutting", ("cut",)),
    "hit": Act("hit", r"hit|slash|swing|slice|strike|whack|activate|flick|flip the switch|smack", ("orb", "lever", "eye", "switch", "rock", "pot", "enemy", "boss"), "sword", "Hitting", ("hit",)),
    "read": Act("press", r"read|what does", ("sign",), doing="Reading", say=("read",)),
    "lift": Act("lift", r"lift|pick up|pickup|carry|buy", ("pot", "rock", "bush", "item"), doing="Lifting", say=("lift", "pick up", "buy")),
    "step": Act("onto", r"step on|stand on|press|get on|get in|get into|ride|hop (on|in)|walk (on|onto)|jump (in|into)", ("switch", "minecart", "lily", "whirlwind", "hole", "portal", "splittile", "stairs"),
                doing="Stepping on", say=("step on", "stand on", "get on")),
    "back off": Act("retreat", r"(back|get|move|stay|keep|run) (off|away|back)|dodge|step back|escape|flee", (), doing="Backing off", say=("back off", "step back", "dodge")),
    "hint": Act("hint", r"(ask|talk to|speak to|call) (ezlo|the hat|my hat|the cap)|hint|give me a hint|help me", (), doing="Asking Ezlo", say=("give me a hint", "ask the hat")),
    "open": Act("open", r"open|unlock", ("chest", "shutdoor", "door"), doing="Opening", say=("open", "unlock")),
    "enter": Act("enter", rf"enter|leave|go (in|into|inside|through|out|down|up)\b.*(door\w*|house|cave|stairs|ladder|steps|building|shop|gate|entrance|exit|vine\w*|hole|cart|minecart)"
                 rf"|(climb|take|use)\b.*(door|stairs|ladder|steps|vine\w*|beanstalk|whirlwind|tornado|exit|hole|minecart|cart)|({GET}) (in|into|inside|through|out)",
                 ("door", "stairs", "vine", "whirlwind", "shutdoor", "hole", "minecart"), doing="Going through", say=("go through", "go into", "climb", "take")),
    "collect": Act("onto", r"collect|grab|get|take|fetch|pick", ("item", "chest"), doing="Getting", say=("get", "collect")),
    "use": Act("use", r"use|play|try|hold up|raise|block", (), "?", "Using", way=True),
    "again": Act("", r"(?!)", tuple(NAMES), doing=""),        # "the other one", "the one on the right": the last deed once more
    "approach": Act("approach", rf"{GET}|approach|stand|follow|next to|towards?", tuple(k for k in NAMES), doing="Going to", say=("go to", "walk to")),
    "walk": Act("go_way", rf"{GET}|keep going|continue", (), doing="Walking", say=("go", "walk", "climb"), way=True),
}
# The words of a direction. "to the right" is where something goes; "on the right" is where it is.
WAYS = {"left": "left", "right": "right", "up": "up", "upwards": "up", "upward": "up", "north": "up", "down": "down", "downwards": "down",
        "downward": "down", "south": "down", "west": "left", "east": "right", "top": "up", "bottom": "down"}
_WAY = "|".join(WAYS)
_ADJ = {"left": "left", "right": "right", "top": "up", "upper": "up", "higher": "up", "bottom": "down", "lower": "down",
        "left hand": "left", "right hand": "right", "northern": "up", "southern": "down"}
_WHERE = (
    (r"(?:(?:on|at|in|to) (?:the|my|your) )?(top|upper|bottom|lower) (left|right)(?: corner| side)?", None),
    (r"(?:on|at|in|by) (?:the |my |your |link's )?(left|right|top|bottom)(?: hand)?(?: side| corner)?", None),
    (r"(?:to|on|by) (?:my|your|his|link's|the) (left|right) of (?:me|him|link)", None),
    (r"to (?:my|your|his|link's) (left|right)", None),
    (r"above(?: me| him| link| us)?|over (?:me|him)|(?:to|in) the north|up there|over my head", "up"),
    (r"below(?: me| him| link| us)?|under(?:neath)?(?: me| him| link)?|beneath(?: me| him)?|(?:to|in) the south|down there", "down"),
)
_NEXT_TO = r"(?:next to|beside|near|by|close to|behind|in front of|under|above|below) (?:the|that|this) "
_ORDER = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "last": -1}
_STOP = r"stop|cancel|never ?mind|forget (it|that|about)|don't|do not"


@dataclass(frozen=True)
class Deed:
    act: str
    thing: str | None = None            # a kind the vision model knows; None = the usual one for the act
    where: tuple[str, ...] = ()         # which one: "left", "right", "up", "down" of the player
    way: str | None = None              # which way to go, push, throw...
    item: str | None = None
    button: str | None = None           # "A" or "B", for "put the bow on A"
    nth: int = 0                        # 1 = first, -1 = last, counted from `count_from`
    count_from: str = ""
    far: bool = False
    other: bool = False
    beside: str | None = None           # "the pot next to the door"

    @property
    def how(self) -> Act:
        return ACTS[self.act]

    @property
    def kinds(self) -> tuple[str, ...]:
        """What it may be done to, most likely first."""
        if self.thing is None:
            return self.how.things[:1] if self.act != "approach" else ()
        same = {"enemy": ("enemy", "boss"), "boss": ("boss", "enemy"), "door": ("door", "shutdoor", "stairs"), "shutdoor": ("shutdoor", "door"), "stairs": ("stairs", "door", "vine"), "vine": ("vine", "stairs"),
                "switch": ("switch", "orb", "lever", "eye"), "lever": ("lever", "orb", "switch"), "orb": ("orb", "lever"),
                "cracked": ("cracked", "rock", "block"), "bush": ("bush", "sprout"), "rock": ("rock", "block", "pot"), "hole": ("hole",),
                "block": ("block", "rock"), "pot": ("pot",), "dust": ("dust",), "sprout": ("sprout", "bush", "vine")}
        kinds = same.get(self.thing, (self.thing,))
        if self.how.things and self.act != "approach":
            fit = tuple(k for k in kinds if k in self.how.things)
            return fit or kinds[:1]
        return kinds

    def describe(self) -> str:
        if self.act == "again":
            return "The other one"
        if self.act == "equip":
            return f"{self.how.doing} the {self.item}"
        if self.act == "use" and not self.thing:
            return f"Using the {self.item}"
        named = self.thing or (self.how.things[0] if self.how.things else None)
        what = f" the {NAMES[named][0]}" if named else ""
        place = f" {' '.join({'left': 'on the left', 'right': 'on the right', 'up': 'above', 'down': 'below'}[w] for w in self.where)}" if self.where else ""
        return f"{self.how.doing}{what}{place}{' ' + self.way if self.way else ''}"


def _names(table: dict[str, tuple[str, ...]]) -> list[tuple[str, str]]:
    """(name, kind), long names first, so that "eye switch" isn't a switch."""
    return sorted(((n, k) for k, names in table.items() for n in names), key=lambda f: -len(f[0]))


_THINGS, _ITEMS = _names(NAMES), _names(ITEMS)
_ANY_THING = "|".join(re.escape(n) + "s?" for n, _ in _THINGS if n != "it")


def _find(text: str, names: list[tuple[str, str]]) -> tuple[str, str] | None:
    """The thing named first in the sentence, by its longest name."""
    found = [(m.start(), -len(n), n, k) for n, k in names for m in [re.search(rf"\b{re.escape(n)}s?\b", text)] if m]
    return min(found)[2:] if found else None


def _where(text: str) -> tuple[tuple[str, ...], str]:
    where: list[str] = []
    for pattern, side in _WHERE:
        m = re.search(rf"\b{pattern}\b", text)
        if m:
            where += [side] if side else [_ADJ[g] for g in m.groups() if g]
            text = text[:m.start()] + " " + text[m.end():]
    adj = "|".join(sorted(_ADJ, key=len, reverse=True))
    m = re.search(rf"\b({adj})(?: most)? (?=(?:\w+ )?(?:{_ANY_THING}|one)\b)", text)
    if m and not re.search(rf"\b(?:go|walk|push|pull|dash|roll|turn) {m[1]}\b", text):
        where.append(_ADJ[m[1]])
        text = text[:m.start()] + text[m.end():]
    return tuple(dict.fromkeys(where)), text


def understand(text: str) -> Deed | None | str:
    """A deed, None for "stop, never mind", or "" when it isn't one of these."""
    said = " " + " ".join(re.sub(r"[^a-z' ]", " ", text.lower().replace("[unk]", " ")).split()) + " "
    if re.search(rf"\b(?:{_STOP})\b", said):
        return None
    if re.match(r" (what|where|who|why|how|when|which|is|are|do|does|did) ", said) and not re.search("what does", said):
        return ""
    said = re.sub(r"\b(please|can you|could you|would you|i want you to|i want to|let's|now|just|and then|then|link|ok|okay)\b", " ", said)
    said = re.sub(r"\b(on|press) (the|that) bottom(?! (left|right|of|corner)\b)", r"\1 \2 button", said)       # these sound the same
    said = re.sub(r"\b(use|equip) (the|my) cave\b", r"\1 \2 cape", said)
    button = re.search(r"\b(?:on|to|in) (?:the )?(?:button |letter )?(a|b|be|bee|hey|eight)\b(?: button)?\s*$", said)
    other = bool(re.search(r"\b(other|another|different|(?:the|that) next) (?!to\b)\w+\b|\bnot that\b", said))
    far = bool(re.search(r"\b(far|furthest|farthest|far away)\b", said))
    beside = None
    m = re.search(rf"\b{_NEXT_TO}({_ANY_THING})\b", said)
    if m and re.search(rf"\b(?:{_ANY_THING}|one)\b", said[:m.start()]):
        beside = _find(m[1], _THINGS)[1]
        said = said[:m.start()] + said[m.end():]
    nth, count_from = 0, ""
    m = re.search(rf"\b(first|second|third|fourth|fifth|last)\b(.*?)(?:\bfrom (?:the )?(left|right|top|bottom)\b|$)", said)
    if m:
        nth, count_from = _ORDER[m[1]], WAYS.get(m[3] or "", "")
        said = said[:m.start()] + m[2] + said[m.end():]
    where, rest = _where(said)
    item = _find(rest, _ITEMS)
    if re.search(r"\b(throw|drop|place|lay|put down|set) (a|the|my) bombs?\b", rest) and not _find(rest, [t for t in _THINGS if t[0] != "it"]) and not button:
        way = next((WAYS[w] for w in re.findall(rf"\b({_WAY})\b", rest)), None)
        return Deed("use", None, (), where[0] if where else way, "bombs")
    if re.search(r"\b(lift|pick up) (a|the|that|my) bomb\b", rest):
        return Deed("lift")
    if re.search(r"\b(shield|block with)\b", rest) and not button and not re.search(r"equip|put|switch|change|get", rest):
        return Deed("use", None, (), None, "shield")
    for name, act in ACTS.items():
        m = re.search(rf"\b(?:{act.verbs})\b", rest)
        if not m:
            continue
        after = rest[:m.start()] + " " + rest[m.end():] if name not in ("enter", "sail", "equip", "suck", "flip", "boomerang", "dig") else rest
        if act.item == "?" and (item is None or (name == "equip" and not button and not re.search(r"equip|switch to|change to|out|give me|ready", rest))):
            continue
        if act.item:            # "use the gust jar on that pot": the first jar isn't the pot
            for n in ITEMS[item[1]] if act.item == "?" else ITEMS[act.item]:
                after = re.sub(rf"\b(?:with |use |using )?(?:the |a |an |my )?{re.escape(n)}\b", " ", after)
        thing = _find(after, _THINGS)
        if name == "fuse":
            thing = _find(after.replace("kinstone", " ").replace("kin stone", " "), _THINGS) or ("person", "person")
        if thing and thing[0] in ("it", "them") and name not in ("fuse", "approach"):
            thing = None if thing[0] == "it" else (thing[0], "enemy")
        kind = thing[1] if thing else None
        if name in ("equip", "use"):
            kind = None if name == "equip" else kind
            with_it = _WITH.get(item[1])
            if name == "use" and with_it and kind and suits(with_it, kind):
                name, act = with_it, ACTS[with_it]
        way = next((WAYS[w] for w in re.findall(rf"\b({_WAY})\b", (m[0] if name == "slash" else "") + rest[m.end():] if act.way and name != "sail" else "")), None) if act.way or name == "sail" else None
        if name == "sail":
            way = next((WAYS[w] for w in re.findall(rf"\b({_WAY})\b", rest)), None)
        if name == "enter" and kind == "cracked" and "through" in rest:
            kind = "door"                   # nobody walks through a wall
        if kind and act.things and name not in ("approach",) and not suits(name, kind):
            continue
        if name == "walk" and way is None:
            way = next((WAYS[w] for w in re.findall(rf"\b({_WAY})\b", rest)), None) or (where[0] if where else None)
            where = ()
        if name in ("walk", "swim", "dash", "roll", "jump", "glide", "tread", "fill"):
            if kind and name in ("walk", "dash"):
                continue
            way = way or (where[0] if where else None)
            kind, where_ = None, ()
            if name in ("walk", "swim", "tread") and way is None:
                continue
            return Deed(name, None, where_, way, act.item)
        if name == "approach" and kind is None:
            continue
        if name == "collect" and kind is None:
            continue
        if name == "open" and kind is None and not re.search(r"\bit\b|that|this", rest):
            continue
        if name == "shoot" and kind is None and way is None and where:
            way, where = where[0], ()
        letter = {"a": "A", "hey": "A", "eight": "A", "b": "B", "be": "B", "bee": "B"}.get(button[1]) if button else None
        return Deed(name, kind, where, way, item[1] if act.item == "?" else act.item, letter if name == "equip" else None,
                    nth, count_from, far, other, beside)
    thing = _find(rest, _THINGS)
    if len(rest.split()) <= 5 and (other or where or nth or far) and (thing or re.search(r"\bone\b", rest)):
        return Deed("again", thing[1] if thing and thing[0] != "it" else None, where, None, None, None, nth, count_from, far, other, beside)
    return ""


_WITH = {"bombs": "bomb", "bow": "shoot", "lantern": "light", "cane": "flip", "gust jar": "suck", "mitts": "dig", "bottle": "water",
         "boomerang": "boomerang", "sword": "hit"}


def suits(name: str, kind: str) -> bool:
    return any(k in ACTS[name].things for k in Deed(name, kind).kinds)


# What the recogniser listens for. It learns which words follow each other, so short pieces are enough.
_PLACES = ("on the left", "on the right", "above me", "below me", "on the top left", "on the top right", "on the bottom left",
           "on the bottom right", "next to me", "far away")


_OWN_WORDS = ["hold up the shield", "pick up that bomb", "throw that bomb", "could you please open", "can you push", "please go", "the one on the left", "the one on the right", "the one above me", "the one below me",
              "break the", "break that", "take the stairs", "go inside the house", "go into the cave", "walk over to the", "go over to the",
              "go up the stairs", "go down the stairs", "go up the ladder", "go down the ladder", "go back down", "go back up",
              "drop a bomb", "throw a bomb", "with the sword", "shoot an arrow at the", "shoot an arrow", "hit it", "push it", "pull it",
              "lift it", "open it", "throw it", "bomb it", "get in the", "get into the", "get out the", "give me the", "stand next to the",
              "jump across", "jump over", "cut down that", "grab that", "grab the", "over there", "fuse with that man", "fuse with that woman"]


def sentences() -> list[str]:
    """Every plain sentence, for the tests and for showing what can be said."""
    out = []
    for name, act in ACTS.items():
        for verb in act.say:
            if act.things and name != "approach":
                for kind in act.things:
                    if kind in ("person",) and name != "fuse":
                        continue
                    out.append(f"{verb} that {NAMES[kind][0]}")
            elif name == "approach":
                out += [f"{verb} that {names[0]}" for kind, names in NAMES.items() if kind not in ("person", "enemy", "boss")]
            if act.way and not act.things:
                out += [f"{verb} {w}" for w in ("left", "right", "up", "down")]
            elif not act.things and act.item != "?":
                out.append(verb)
            elif act.way:
                out += [f"{verb} that {NAMES[act.things[0]][0]} {w}" for w in ("left", "right", "up", "down")]
    for kind, names in ITEMS.items():
        out += [f"use the {names[0]}", *(f"put the {names[0]} on {b}" for b in ("a", "b"))]
    return out


def phrases(assist_word: str) -> Phrases:
    pieces = [assist_word, *(f"{assist_word} {s}" for s in sentences())]
    names = [n for kinds in NAMES.values() for n in kinds if n not in ("it", "minecart", "kinstone")]      # two the recogniser has no sound for
    pieces += [f"{the} {n} {p}" for n in {names[0] for names in NAMES.values()} | {"ladder", "pot", "house", "grass", "ice", "cloud"}
               for the in ("that", "the") for p in _PLACES]
    pieces += [f"the other {n}" for n in {names[0] for names in NAMES.values()}] + ["the other one"]
    pieces += [f"{o} {n} from the {s}" for o in ("the first", "the second", "the third") for n in ("pot", "door", "block", "chest", "switch") for s in ("left", "right")]
    pieces += [f"that {n}" for n in names]
    pieces += [f"{verb} the" for act in ACTS.values() for verb in act.say] + _OWN_WORDS
    pieces += [f"{verb} to the {w}" for act in ACTS.values() if act.way for verb in act.say for w in ("left", "right")]
    pieces += [f"{p} the {n}" for p in ("next to", "in") for n in ("door", "wall", "pot", "block", "stairs", "chest", "sign", "house")]
    pieces += [f"switch to the {names[0]}" for names in ITEMS.values()]
    return Phrases(dict.fromkeys(pieces))
