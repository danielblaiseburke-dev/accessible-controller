"""The small things AI Assist can be asked to do in FireRed and LeafGreen, and how they are said.

One sentence, one errand: "go into the Pokémon Center", "cut that tree", "use a potion on Pikachu".
Names of Pokémon, items and moves are kept as they were heard: they are compared with the names the
game writes on the screen when the time comes (menus.py), so nicknames work as well.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# What the vision model finds -> how a player may call it, best name first.
NAMES: dict[str, tuple[str, ...]] = {
    "center": ("pokemon center", "poke center", "pokecenter", "center", "hospital"),
    "mart": ("poke mart", "pokemart", "mart", "shop", "store", "supermarket"),
    "gym": ("gym",),
    "stairs": ("stairs", "ladder", "staircase", "steps", "escalator"),
    "exit": ("exit", "way out", "doormat"),
    "pad": ("teleporter", "warp pad", "warp panel", "warp tile", "teleport pad", "pad"),
    "door": ("door", "house", "building", "cave", "doorway", "entrance", "hut", "tower", "museum", "lab", "gate"),
    "map": ("town map", "poster", "map on the wall"),
    "sign": ("sign", "signpost", "notice", "notice board", "statue"),
    "ball": ("item", "ball", "item ball", "thing on the floor", "thing on the ground", "thing up", "thing"),
    "tree": ("tree", "bush", "small tree", "plant", "shrub"),
    "boulder": ("boulder", "big rock", "round rock", "huge rock"),
    "rock": ("rock", "stone", "cracked rock", "small rock"),
    "pc": ("computer", "pc", "p c"),
    "shelf": ("bookshelf", "shelf", "book shelf", "books", "bookcase"),
    "tv": ("tv", "television", "t v"),
    "bin": ("trash can", "bin", "trash", "garbage can", "garbage", "waste basket"),
    "switch": ("switch", "button", "lever"),
    "waterfall": ("waterfall",),
    "water": ("water", "sea", "lake", "river", "ocean", "pond"),
}
# Which kinds may be meant by one of these names, likeliest first.
ALIKE = {"door": ("door", "center", "mart", "gym", "stairs", "exit"), "exit": ("exit", "door", "stairs"), "stairs": ("stairs", "door", "exit"),
         "rock": ("rock", "boulder"), "boulder": ("boulder", "rock"), "sign": ("sign", "map"), "map": ("map", "sign"),
         "pc": ("pc", "tv"), "tv": ("tv", "pc"), "switch": ("switch", "bin", "sign"), "bin": ("bin", "switch"), "pad": ("pad", "stairs")}
ENTER = ("door", "center", "mart", "gym", "exit", "stairs", "pad")
READ = ("sign", "pc", "shelf", "tv", "map", "bin", "switch")

NUMBER = {"a": 1, "an": 1, "one": 1, "two": 2, "to": 2, "too": 2, "three": 3, "four": 4, "for": 4, "five": 5, "six": 6, "seven": 7,
          "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "dozen": 12, "couple": 2, "fifteen": 15, "twenty": 20, "thirty": 30, "fifty": 50}
ORDER = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "last": -1}
WAYS = {"left": "left", "right": "right", "up": "up", "upwards": "up", "north": "up", "forward": "", "down": "down", "downwards": "down",
        "south": "down", "west": "left", "east": "right"}

# Said with "use", these need nobody to use them on. (For the speech engines; any other item works too.)
ITEMS = ("potion", "super potion", "hyper potion", "max potion", "full restore", "revive", "max revive", "antidote", "paralyze heal",
         "burn heal", "ice heal", "awakening", "full heal", "ether", "elixir", "rare candy", "repel", "super repel", "max repel",
         "escape rope", "bicycle", "old rod", "good rod", "super rod", "poke flute", "town map", "item finder", "fire stone",
         "water stone", "thunder stone", "leaf stone", "moon stone", "fresh water", "soda pop", "lemonade", "silph scope", "vs seeker")
BALLS = ("poke ball", "great ball", "ultra ball", "master ball", "safari ball", "net ball", "timer ball", "repeat ball", "premier ball")
FIELD_MOVES = ("cut", "fly", "surf", "strength", "flash", "rock smash", "waterfall", "dig", "teleport", "sweet scent")
MOVES = ("tackle", "scratch", "ember", "water gun", "vine whip", "quick attack", "bite", "body slam", "flamethrower", "thunderbolt",
         "ice beam", "psychic", "earthquake", "razor leaf", "sleep powder", "wing attack", "fire blast", "hydro pump", "thunder", "blizzard",
         "headbutt", "slash", "bubble", "confusion", "thunder wave", "leech seed", "mega punch", "hyper beam")
POKEMON = """bulbasaur ivysaur venusaur charmander charmeleon charizard squirtle wartortle blastoise caterpie metapod butterfree weedle
kakuna beedrill pidgey pidgeotto pidgeot rattata raticate spearow fearow ekans arbok pikachu raichu sandshrew sandslash nidoran nidorina
nidoqueen nidorino nidoking clefairy clefable vulpix ninetales jigglypuff wigglytuff zubat golbat oddish gloom vileplume paras parasect
venonat venomoth diglett dugtrio meowth persian psyduck golduck mankey primeape growlithe arcanine poliwag poliwhirl poliwrath abra
kadabra alakazam machop machoke machamp bellsprout weepinbell victreebel tentacool tentacruel geodude graveler golem ponyta rapidash
slowpoke slowbro magnemite magneton doduo dodrio seel dewgong grimer muk shellder cloyster gastly haunter gengar onix drowzee hypno
krabby kingler voltorb electrode exeggcute exeggutor cubone marowak hitmonlee hitmonchan lickitung koffing weezing rhyhorn rhydon
chansey tangela kangaskhan horsea seadra goldeen seaking staryu starmie scyther jynx electabuzz magmar pinsir tauros magikarp gyarados
lapras ditto eevee vaporeon jolteon flareon porygon omanyte omastar kabuto kabutops aerodactyl snorlax articuno zapdos moltres dratini
dragonair dragonite mewtwo""".split()

DOING = {"enter": "Going in", "read": "Looking at", "pick": "Picking up", "cut": "Cutting", "smash": "Smashing", "push": "Pushing",
         "surf": "Surfing", "climb": "Climbing", "walk": "Walking", "nurse": "Asking the nurse to heal your Pokémon", "buy": "Buying",
         "item": "Using", "teach": "Teaching", "order": "Changing the order", "save": "Saving the game", "open": "Opening",
         "close": "Closing the menu", "choose": "Choosing", "catch": "Throwing a ball", "send": "Sending out", "run": "Running away",
         "move": "Using", "go": "Going to"}


@dataclass(frozen=True)
class Errand:
    act: str
    thing: str | None = None        # a kind the vision model knows
    where: str | None = None        # which one: "left", "right", "up", "down" of the player
    way: str | None = None          # which way to walk or push
    count: int = 0                  # steps, how many to buy, or which row to choose
    name: str = ""                  # an item, a move, a menu entry, as it was heard
    target: str = ""                # a Pokémon, as it was heard
    slot: int = 0                   # or its place in the party: 1 = first, -1 = last
    other: bool = False

    @property
    def kinds(self) -> tuple[str, ...]:
        return ALIKE.get(self.thing or "", (self.thing,) if self.thing else ())

    def describe(self) -> str:
        what = NAMES[self.thing][0] if self.thing else ""
        who = self.target or (f"Pokémon {self.slot}" if self.slot > 0 else "the last Pokémon" if self.slot else "")
        if self.act == "enter":
            return "Going out" if self.thing == "exit" else "Taking the stairs" if self.thing == "stairs" else f"Going into the {what}"
        if self.act == "walk":
            return f"Walking {self.way}" + (f" {self.count} step{'s' * (self.count > 1)}" if self.count else "")
        if self.act in ("buy", "item", "move", "choose", "open"):
            said = f"{self.count} {self.name}" if self.act == "buy" else self.name or (f"number {self.count}" if self.count else who)
            return f"{DOING[self.act]} {said}" + (f" on {who}" if self.act == "item" and who else "")
        if self.act == "teach":
            return f"Teaching {self.name} to {who}"
        if self.act in ("send",):
            return f"Sending out {who}"
        if self.act == "catch":
            return f"Throwing a {self.name or 'ball'}"
        return DOING[self.act] + (f" the {what}" if what and self.act not in ("surf", "climb") else "")


def _any(names) -> str:
    return "|".join(sorted((re.escape(n) for n in names), key=len, reverse=True))


_THING = {n: kind for kind, names in NAMES.items() for n in names}
_THINGS = _any(_THING)
_GO = r"go|walk|head|get|run|step|move|climb|come|take me|bring me|hop|jump|bike|ride"
_WHERE = (
    (r"\b(?:on|at|to) (?:the |my |your )(left|right)(?: hand)?(?: side)?(?: of me)?\b", None),
    (r"\babove(?: me| us)?\b|\bover (?:me|us|my head)\b|\bup there\b|\b(?:at|on) the top\b", "up"),
    (r"\b(?:below|beneath|under)(?: me| us)?\b|\bdown there\b|\b(?:at|on) the bottom\b", "down"),
)
_ADJECTIVE = {"left": "left", "right": "right", "top": "up", "upper": "up", "bottom": "down", "lower": "down"}
_STOP = r"stop|cancel|never ?mind|forget (it|that|about)|don't|do not"
_POLITE = (r"\b(please|can you|could you|would you|will you|i want you to|i want to|i'd like to|i would like to|i need to|let's|let us|"
           r"just|now|ok|okay|go ahead and|try to|go and|for me)\b")
_ON = r"(?:on|to|for|with)"
_MINE = r"(?:my|the|a|an|some|that|this|your|our|one of (?:my|the))"
_FOE = r"^(?:the |that |this |my |their |wild )*(?:enemy|foe|opponent|rival|wild pokemon|other pokemon|enemy pokemon)$"
_QUESTION = r" ?(where|who|why|when|which|is|are|do(?! an? | the )|does|did|how) "


def _clean(name: str) -> str:
    """The name in "my poke balls please"."""
    name = re.sub(rf"^(?:{_MINE} )+", "", name.strip())
    return re.sub(r"\s+(?:at it|at him|at her|at them|again|here|there|it|instead|item|menu)$", "", name).strip()


def _who(said: str) -> dict:
    """"pikachu", "my second pokemon", "the last one"."""
    said = _clean(said)
    m = re.search(rf"\b({'|'.join(ORDER)})(?: (?:pokemon|one|slot|in the party))?$", said)
    if m:
        return {"slot": ORDER[m[1]]}
    m = re.search(r"\b(?:pokemon|number) (?:number )?(\w+)$", said)
    if m and m[1] in NUMBER:
        return {"slot": NUMBER[m[1]]}
    return {"target": re.sub(r"\s*\bpokemon\b\s*", " ", said).strip()}


def _place(said: str) -> tuple[str | None, str]:
    """Which one ("on the left"), and the sentence without that."""
    for pattern, side in _WHERE:
        m = re.search(pattern, said)
        if m:
            return side or m[1], (said[:m.start()] + " " + said[m.end():]).strip()
    m = re.search(rf"\b(left|right|top|upper|bottom|lower)(?: hand)? (?={_THINGS}|one\b)", said)
    if m:
        return _ADJECTIVE[m[1]], said[:m.start()] + said[m.end():]
    return None, said


def understand(text: str) -> Errand | None | str:
    """An errand, None for "stop", or "" when it is none of these."""
    said = " ".join(re.sub(r"[^a-z' ]", " ", text.lower().replace("é", "e").replace("[unk]", " ")).split())
    said = re.sub(r"\bpok(?:e|ey|ay|y) ?(ball|mart|center|flute)", r"poke \1", said).replace("pokey mon", "pokemon")
    said = re.sub(r"\bpoker ball", "poke ball", said)
    # The spelling ear's usual slips: a clipped "assist" in front, and words run into each other.
    said = re.sub(r"^(?:the |a |this )?(?:cyst|cis|sist|sis) ", "", said)
    said = re.sub(r"^heading to\b", "head into", said)
    said = re.sub(r"^purchaser\b", "purchase", re.sub(r"^rolled\b", "roll", said))
    said = re.sub(r"\ba couple(?: of)?\b", "two", said)
    said = re.sub(r"\ba few\b", "three", said)
    if re.search(r"^(?:please )?(?:choose|select|pick|tap(?: on)?|click(?: on)?|press|hit) (?:the )?cancel(?: button)?$", said):
        return Errand("choose", name="cancel")
    if re.search(rf"\b(?:{_STOP})\b", said) and not re.search(r"until", said):
        return None
    if re.match(_QUESTION, said):
        return ""
    said = " ".join(re.sub(_POLITE, " ", said).split())
    for rule in (_menus, _battle, _party, _things, _walk):
        found = rule(said)
        if found:
            return found
    return ""


def _menus(s: str) -> Errand | None:
    if re.search(r"\bsave\b(?!.*\b(her|him|them)\b)", s) and len(s.split()) <= 6:
        return Errand("save")
    if re.search(r"^(close|exit|leave|get out of|go out of|back out of) (it|(the |this |that |all )?(menus?|bag|list|shop menu|party|screen))$", s):
        return Errand("close")
    m = re.search(r"^(?:open|show me|show|look (?:in|at)|check|go (?:to|in|into)|bring up) (?:the |my |up )*"
                  r"(bag|backpack|menu|pokemon(?: team| party| menu| list)?|party|team|pokedex|options?|start menu|items|trainer card)$", s)
    if m:
        return Errand("open", name={"backpack": "bag", "items": "bag", "party": "pokemon", "team": "pokemon", "start menu": "menu",
                                    "options": "option"}.get(m[1], "pokemon" if m[1].startswith("pokemon") else m[1]))
    m = re.search(rf"^(?:choose|select|pick|highlight|(?:click|tap)(?: on)?|say|answer|press) (?:the |number )?({'|'.join(ORDER)}|{'|'.join(n for n in NUMBER if len(n) > 2)})(?: (?:one|option|row|choice|thing))?$", s)
    if m:
        return Errand("choose", count=ORDER.get(m[1]) or NUMBER[m[1]])
    if s in ("yes", "yeah", "yep", "no", "nope"):
        return Errand("choose", name="yes" if s[0] == "y" else "no")
    m = re.search(r"^(?:choose|select|highlight|(?:click|tap)(?: on)?|say|answer) (.+)$", s)
    if m and not re.search(rf"\b(hello|hi|{_THINGS})\b(?<!item)", m[1]):
        return Errand("choose", name=_clean(re.sub(r"\boption\b", "", m[1])))
    return None


def _battle(s: str) -> Errand | None:
    ball = re.search(r"\b(?:(poke|great|ultra|master|safari|net|dive|nest|repeat|timer|luxury|premier) )?balls?\b", s)
    if ball and re.search(r"\b(throw|toss|chuck|use|try)\b", s) or re.search(r"\b(catch|capture)\b", s):
        kind = ball[1] if ball and ball[1] else ""
        return Errand("catch", name=f"{kind} ball" if kind else "")
    if re.search(r"^(run|escape|flee|get|go)( away| off)?( from)?( (the|this) (battle|fight))?$|\b(run away|escape from|flee|run from|get away|(?:get|let) me out of here)\b|\bout of (the|this) (battle|fight)\b", s) \
            and s not in ("get", "go"):
        return Errand("run")
    m = re.search(r"^i choose (?:you )?(.+)$", s)
    if m:
        return Errand("send", **_who(m[1]))
    m = re.search(r"^(?:send (?:out|in)|bring (?:out|in)|swap (?:in|to)|switch (?:in|to|out to)|change to|put in|call|send) (.+?)(?: out| in)?$", s)
    if m and re.search(r"\b(mother|mum|mom|father|dad|brother|sister|wife|husband|doctor|friend|you|me)\b", m[1]):
        return None
    if m and " and " not in m[1] and " with " not in m[1]:
        return Errand("send", **_who(m[1]))
    return None


def _party(s: str) -> Errand | None:
    m = re.search(r"^(?:teach|make|let|have|get) (.+?) (?:to learn|learn) (.+)$", s) or re.search(r"^teach (.+?) to (.+)$", s)
    if m:
        name, who = (m[2], m[1]) if "learn" in s else (m[1], m[2])
        return Errand("teach", name=re.sub(r"^(?:move|attack) | (?:move|attack)$", "", _clean(name)), **_who(who))
    m = re.search(rf"^teach ((?:my |the )?(?:{'|'.join(ORDER)}) (?:pokemon|one)) (.+)$", s) or re.search(r"^teach (\w+) (.+)$", s)
    if m:
        both = s.split(" ", 1)[1]
        move = next((x for x in sorted(FIELD_MOVES + MOVES, key=len, reverse=True) if both.startswith(x + " ")), None)
        if move:                    # "teach cut bulbasaur"
            return Errand("teach", name=move, **_who(both[len(move):]))
        return Errand("teach", name=_clean(m[2]), **_who(m[1]))
    m = re.search(r"^(?:put|move|bring|place|make) (.+?) (?:(?:to|at|in|up) (?:the )?|up )?(?:front|first|top|the leader|lead)(?: slot| place)?(?: of the (?:party|team))?$", s)
    if m and not re.search(rf"\b(?:{_THINGS})\b", m[1]):
        return Errand("order", slot=1, target=_who(m[1]).get("target", ""), count=_who(m[1]).get("slot", 0))
    m = re.search(r"^(?:make |have |let |i want |i need )?(.+?) (?:to )?(?:goes|go|be|is|starts?|leads?) (?:first|(?:in |at |to |up )*(?:the )?(?:front|top|lead))(?: slot| place)?$", s) or re.search(r"^(?:start|lead) with (.+)$", s)
    if m and not re.search(rf"\b(?:{_THINGS})\b", m[1]):
        return Errand("order", slot=1, target=_who(m[1]).get("target", ""), count=_who(m[1]).get("slot", 0))
    m = re.search(r"^(?:swap|switch|change|trade)(?: (?:the )?(?:places|places? of|spots|positions|order)(?: of)?)? (.+?) (?:and|with|for) (.+?)(?: around| over)?$", s)
    if m:
        return Errand("order", name=_clean(m[1]), **_who(m[2]))
    m = re.search(rf"^(?:give|feed) ((?:my |the )?(?:{'|'.join(ORDER)}) (?:pokemon|one)|\w+) (?:(?:a|an|the|my|some|one) (.+)|({_any(ITEMS)}))$", s)
    if m:                           # "give Snorlax a rare candy"
        return Errand("item", name=_clean(m[2] or m[3]), **_who(m[1]))
    m = re.search(r"^use (.+?) (?:to fish|for fishing)$", s)
    if m:
        return Errand("item", name=_clean(m[1]))
    m = re.search(rf"^(?:use|give|try|put|apply|feed|spray) (.+?) {_ON} (.+)$", s)
    if m and not re.search(rf"\b(?:{_THINGS})\b", m[2]) and _clean(m[1]) not in FIELD_MOVES and _clean(m[1]) not in _THING \
            and m[2] not in ("it", "him", "her", "them", "that") and not re.search(_FOE, m[2]) and not re.fullmatch(r"(the |my )?(left|right)", m[2]):
        return Errand("item", name=_clean(m[1]), **_who(m[2]))
    m = re.search(r"^evolve (.+?) (?:with|using) (.+)$", s)
    if m:
        return Errand("item", name=_clean(m[2]), **_who(m[1]))
    m = re.search(rf"^(?:put|spray|use) (?:on )?(?:{_MINE} )*((?:super |max )?repel)(?: on)?$", s)
    if m:
        return Errand("item", name=m[1])
    m = re.search(r"^revive (.+)$", s)
    if m:
        return Errand("item", name="revive", **_who(m[1]))
    m = re.search(rf"\b(?:buy|purchase|get me|get|grab|pick up|i need|i want)\b (?:me |us )?(?:a (?=dozen))?({'|'.join(NUMBER)}|some)?\b ?(?:of )?(.+?)(?: (?:from|at|in) (?:the )?(?:shop|store|mart|clerk|poke mart))?$", s)
    if m and (s.startswith(("buy", "purchase")) or re.search(r"\b(buy|purchase|shop|store|mart)\b", s) or _single(_clean(m[2])) in ITEMS + BALLS and (not s.startswith(("get", "grab", "pick")) or NUMBER.get(m[1] or "", 1) > 1)):
        name = _single(_clean(m[2]))
        if s.startswith(("get", "grab", "pick")) and re.match(r"(in|into|to|inside|out|off|on|up)\b", m[2]):
            name = ""                   # "get me into the shop"
        if name and name not in ("something", "stuff", "things"):
            return Errand("buy", count=NUMBER.get(m[1] or "", 1), name=name)
    everybody = r"(?:(?:my|all|the|our|of|every)\s+)*(pokemon|team|party|everyone|everybody|us|them|pokemons|one)\b"
    if re.search(rf"\b(heal|cure|restore|rest|fix|patch)\w*\b.*\b{everybody}|\b{everybody} .*\b(healed|healing|heal|better|rested|rest)\b|^heal( up)?$|\bheal (up )?at\b|\bnurse\b.*\b(heal|fix|cure|help)|^(take|bring|give) {everybody} to the nurse", s):
        return Errand("nurse")
    m = re.search(rf"^(?:heal|cure|wake up|wake) (.+?)(?: up)?(?: (?:with|using) (.+))?$", s)
    if m:
        return Errand("item", name=_clean(m[2] or "potion"), **_who(m[1]))
    return None


def _single(name: str) -> str:
    name = re.sub(r"(ball|potion|repel|rope|heal|revive|antidote|stone|candie|awakening|ether|elixir)s\b", r"\1", name)
    return name.replace("candie", "candy")


def _things(s: str) -> Errand | None:
    if _steps(s) and re.search(r"\bsteps?\b", s):
        s = re.sub(r"\bsteps?\b", "spaces", s)         # "two steps up" is walking, "up the steps" isn't
    where, rest = _place(s)
    other = bool(re.search(r"\b(other|another|different|next) (?!floor|level)\w+", rest))
    named = [n for n in re.findall(rf"\b(?:{_THINGS})\b", rest)]
    kind = _THING[named[0]] if named else None
    if len(named) > 1 and kind == "door":           # "the door of the Pokémon Center"
        kind = next((_THING[n] for n in named if _THING[n] in ("center", "mart", "gym")), kind)

    def one(act: str, thing: str | None, **more) -> Errand:
        return Errand(act, thing, more.pop("where", where), other=other, **more)
    way = next((WAYS[w] for w in re.findall(rf"\b({'|'.join(WAYS)})\b", s) if WAYS[w]), None)
    count = _steps(rest)
    if re.search(r"\b(cut|chop|slash|slice|hack|trim|get rid of|remove|clear)\b", rest) and (kind == "tree" or kind is None and re.search(r"\b(it|that|down)\b", rest)):
        return one("cut", "tree")
    if re.search(r"\b(smash|break|crush|destroy|crack|shatter|bash|blow up)\b", rest) and kind in ("rock", "boulder", None) and re.search(r"\b(it|that|rock\w*|stone|boulder)\b", rest):
        return one("smash", "rock")
    if re.search(r"\b(push\w*|shove\w*|move|roll|slide|nudge|budge|drag|scoot)\b", rest) and kind in ("boulder", "rock"):
        return Errand("push", "boulder", None if way else where, way, count, other=other)
    if kind in ("boulder", "rock") and re.search(r"\buse strength\b", rest):
        return Errand("push", "boulder", None if way else where, way, count, other=other)
    if re.search(r"\bpush (it|that)\b", rest) and way:
        return Errand("push", "boulder", None, way, count)
    if re.search(r"\bwaterfall\b", rest) and re.search(r"\b(climb|go|use|swim|up|surf)\b", rest):
        return one("climb", "waterfall")
    if re.search(r"\b(surf|swim|sail)\w*\b", rest) and not re.search(r"\buse surf$", rest) or kind == "water" and re.search(rf"\b(?:{_GO})\b", rest):
        return Errand("surf", "water", None, way, count)
    if re.search(r"^(use|take|ride|get on|turn on|switch on|start up|log ?in ?to|check|look at|open|access) .*\b(computer|pc|p c)\b", rest):
        return one("read", "pc")
    ride = re.search(r"\b(bike|bicycle)\b", rest)
    if ride and re.search(r"\b(get|hop|ride|use|take|jump|on|off)\b", rest):
        return Errand("item", name="bicycle")
    if kind in READ and not re.search(r"^use (the |my )?town map$", rest) and re.search(r"\b(read|check|look|search|inspect|examine|say|says|written|see|turn on|switch on|press|push|flip|hit|use|activate|watch|open|touch)\b", rest):
        return one("read", kind)
    if re.search(r"^(read|check|inspect|examine) (it|that|this|them)$", rest):
        return one("read", "sign")
    if kind == "ball" and re.search(r"\b(pick|grab|get|take|collect|fetch|pickup)\b", rest):
        return one("pick", "ball")
    if re.search(r"^(pick|grab) (that|it|this)( up)?$|^pick up (that|it|this)$", rest):
        return one("pick", "ball")
    going = re.search(rf"\b(?:{_GO}|enter|leave|exit|use|take|stand|open|return|back)\b", rest)
    if re.search(r"\b(leave|outside|exit|(?:get|go|head|walk|come|step)(?: back| right)? out|back out)\b", rest) and kind in (None, "door", "center", "mart", "gym", "exit") and not re.search(r"\benter\b", rest):
        if not re.search(r"\b(leave|get out|go out)\b.*\b(him|her|them|it|alone|battle)\b", rest):
            return one("enter", "exit")
    if re.search(r"\b(up|down)stairs\b", rest) or going and re.search(r"\b(next|other|top|bottom|upper|lower|first|second|third) (floor|level)\b|\b(up|down) (a|one) (floor|level)\b", rest):
        return one("enter", "stairs")
    if kind in ENTER and going:
        if kind == "door" and re.search(r"\b(out of|out)\b", rest):
            kind = "exit"
        return one("enter", kind)
    if going and re.search(r"\b(inside|in there|go in|get in|walk in)$", rest):
        return one("enter", "door")
    if kind and kind not in ("water",) and re.search(rf"\b(?:{_GO}|approach|stand)\b", rest) and re.search(r"\b(to|over|next|by|near|towards?|approach|in front of)\b", rest):
        return one("go", kind)
    # "use the escape rope", "play the flute", "fish with the old rod"; or a move: "use thunderbolt", "fly to Pewter City"
    m = re.search(r"^(?:use|play|put on|try|(?:attack|hit back|fight|strike)(?: (?:it|him|her|them|the enemy))? (?:with|using)|hit (?:it|him|her|them) with|fish with|do|light up .* with) (.+)$", rest) or re.search(
        r"^(fly|dig|flash|teleport)\b", s) or re.search(r"^(?:cast|do) (?:a |an )?(.+)$", s) or re.search(r"^(?:defeat|beat|attack|finish|hit) (?:it|him|her|them|the enemy|that one)(?: off)? with (.+)$", rest)
    if m:
        name = _clean(re.sub(r"\s+on (?:it|him|her|them|(?:the |that |this |my )*(?:enemy|foe|opponent|rival|wild pokemon))$|\bmove$", "", m[1]))
        if name and not re.search(r"\b(first|second|third|fourth|last|combos?|moves?|one|two|three|four)\b", name):
            return Errand("item" if re.search(rf"\b(?:{_any(ITEMS)}|rod|flute|rope|repel|potion|heal|stone|candy|map|scope|finder|berry)\b", name) else "move", name=name)
    m = re.search(rf"^(?:do |use )?(?:a |an |the )?({_any(MOVES)})$", rest)
    if m:
        return Errand("move", name=m[1])
    if re.search(r"^(fish|go fishing|start fishing)", rest):
        return Errand("item", name="rod")
    return None


def _steps(s: str) -> int:
    m = re.search(rf"\b({'|'.join(NUMBER)}) (?:of |more )?(?:steps?|spaces?|squares?|tiles?|blocks?|times?)\b", s)
    if m:
        return NUMBER[m[1]]
    m = re.search(rf"\b(?:left|right|up|down) ({'|'.join(n for n in NUMBER if len(n) > 1)})$", s)
    return NUMBER[m[1]] if m else 0


def _walk(s: str) -> Errand | None:
    if not re.search(rf"\b(?:{_GO}|keep going|keep walking|continue|take|steps?)\b", s) or len(s.split()) > 12:
        return None
    ways = [WAYS[w] for w in re.findall(rf"\b({'|'.join(WAYS)})\b", s) if WAYS[w]]
    if len(set(ways)) != 1 or re.search(r"\b(person|man|woman|boy|girl|him|her|them|guy|lady|nurse|clerk|trainer|one on|one to|somebody|someone)\b", s):
        return None
    return Errand("walk", way=ways[0], count=_steps(s))


# ---- what the speech engines should expect ------------------------------------------------------------
_VERBS = {"enter": ("go into the", "enter the", "go in the", "go through the", "take the"), "read": ("read the", "check the", "look at the"),
          "pick": ("pick up that", "pick up the", "grab the"), "cut": ("cut that", "cut down the"), "smash": ("smash that", "break the"),
          "push": ("push the", "push that"), "go": ("go to the", "walk to the")}
_KINDS = {"enter": ENTER, "read": READ, "pick": ("ball",), "cut": ("tree",), "smash": ("rock",), "push": ("boulder", "rock"),
          "go": tuple(k for k in NAMES if k not in ENTER and k != "water")}
_PLAIN = ("save the game", "open the bag", "open the menu", "show me my pokemon", "open the pokedex", "close the menu", "heal my pokemon",
          "heal my team", "run away", "catch it", "throw a ball", "surf", "climb the waterfall", "go outside", "leave", "go upstairs",
          "go downstairs", "say yes", "say no", "choose yes", "choose no", "choose the first one", "choose the second one",
          "choose the third one", "choose the last one", "ride the bike", "get off the bike", "go fishing")


def sentences() -> list[str]:
    """Every plain sentence, for the tests and for the speech engine with a fixed list."""
    out = list(_PLAIN)
    for act, verbs in _VERBS.items():
        for kind in _KINDS[act]:
            for name in NAMES[kind][:2]:
                out += [f"{verb} {name}{' to the right' if act == 'push' else ''}" for verb in verbs]
    out += [f"push the boulder {w}" for w in ("up", "down", "left", "right")]
    out += [f"walk {w}{n}" for w in ("left", "right", "up", "down")
            for n in ("", *(f" {n} steps" for n in ("two", "three", "four", "five", "six", "seven", "eight", "nine", "ten")))]
    out += [f"use the {n}" for n in ITEMS] + [f"use a {i} on my {o} pokemon" for i in ("potion", "revive") for o in ORDER]
    out += [f"throw a {b}" for b in BALLS] + [f"use {m}" for m in FIELD_MOVES + MOVES]
    out += [f"buy {n} {i}{'s' * (n != 'one')}" for n in ("one", "two", "five", "ten") for i in (*BALLS[:3], *ITEMS[:3], "antidote", "repel", "escape rope")]
    out += [f"send out my {o} pokemon" for o in ORDER] + [f"put my {o} pokemon first" for o in list(ORDER)[1:]]
    return out


def phrases(assist_word: str) -> list[str]:
    out = [assist_word, *(f"{assist_word} {s}" for s in sentences()), *(f"{k} on the {w}" for names in NAMES.values() for k in names[:1] for w in ("left", "right"))]
    known = [p for p in POKEMON if p in ("persian", "golem", "abra", "gloom", "seel", "ditto", "horsea")]      # the few that are ordinary words
    return list(dict.fromkeys(out + known))


def likely_words() -> list[str]:
    """For the ear that spells what it hears."""
    words = {n for names in NAMES.values() for n in names if len(n) > 2} | {*ITEMS, *BALLS, *FIELD_MOVES, *MOVES, *POKEMON}
    return sorted(words | {"heal my pokemon", "save the game", "send out", "run away", "teach", "catch it", "steps", "swap", "revive"})
