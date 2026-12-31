"""The buttons each console really has. A looked-up button that isn't here is thrown away."""

from __future__ import annotations

import re

_DPAD = ["DPAD", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"]
_STICKS = ["LSTICK", "RSTICK"]
_GB = _DPAD + ["A", "B", "START", "SELECT"]
_SNES = _GB + ["X", "Y", "L", "R"]
_PS1 = _DPAD + _STICKS + ["CROSS", "CIRCLE", "SQUARE", "TRIANGLE", "L1", "R1", "L2", "R2", "L3", "R3"]
_XB = _DPAD + _STICKS + ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "LSTICK_CLICK", "RSTICK_CLICK"]
_SWITCH = _DPAD + _STICKS + ["A", "B", "X", "Y", "L", "R", "ZL", "ZR", "PLUS", "MINUS", "LSTICK_CLICK", "RSTICK_CLICK"]

# IGDB platform id -> (search name, short names, buttons)
CONSOLES: dict[int, tuple[str, list[str], list[str]]] = {
    33: ("Game Boy", ["gb"], _GB),
    22: ("Game Boy Color", ["gbc"], _GB),
    24: ("Game Boy Advance", ["gba"], _GB + ["L", "R"]),
    20: ("Nintendo DS", ["ds", "nds"], _SNES + ["TOUCHSCREEN"]),
    37: ("Nintendo 3DS", ["3ds"], _SNES + ["CIRCLE_PAD", "TOUCHSCREEN"]),
    18: ("Nintendo Entertainment System", ["nes"], _GB),
    19: ("Super Nintendo", ["snes"], _SNES),
    4: ("Nintendo 64", ["n64"], _DPAD + ["STICK", "A", "B", "Z", "L", "R", "C", "C_UP", "C_DOWN", "C_LEFT", "C_RIGHT", "START"]),
    21: ("Nintendo GameCube", ["gamecube", "gcn", "ngc", "gc"], _DPAD + ["STICK", "C_STICK", "A", "B", "X", "Y", "Z", "L", "R", "START"]),
    5: ("Nintendo Wii", ["wii"], _DPAD + ["STICK", "A", "B", "ONE", "TWO", "PLUS", "MINUS", "C", "Z", "SHAKE", "POINTER"]),
    41: ("Wii U", ["wiiu"], _SWITCH + ["TOUCHSCREEN"]),
    130: ("Nintendo Switch", ["switch", "ns"], _SWITCH),
    508: ("Nintendo Switch 2", ["switch 2", "switch2", "ns2"], _SWITCH + ["C", "GL", "GR"]),
    7: ("PlayStation", ["ps1", "psx"], _PS1 + ["START", "SELECT"]),
    8: ("PlayStation 2", ["ps2"], _PS1 + ["START", "SELECT"]),
    9: ("PlayStation 3", ["ps3"], _PS1 + ["START", "SELECT"]),
    48: ("PlayStation 4", ["ps4"], _PS1 + ["OPTIONS", "SHARE", "TOUCHPAD"]),
    167: ("PlayStation 5", ["ps5"], _PS1 + ["OPTIONS", "CREATE", "TOUCHPAD"]),
    38: ("PlayStation Portable", ["psp"], _DPAD + ["STICK", "CROSS", "CIRCLE", "SQUARE", "TRIANGLE", "L", "R", "START", "SELECT"]),
    46: ("PlayStation Vita", ["vita", "psv"], _DPAD + _STICKS + ["CROSS", "CIRCLE", "SQUARE", "TRIANGLE", "L", "R", "START", "SELECT", "TOUCHSCREEN"]),
    11: ("Xbox", ["xbox original"], _DPAD + _STICKS + ["A", "B", "X", "Y", "BLACK", "WHITE", "LT", "RT", "START", "BACK", "LSTICK_CLICK", "RSTICK_CLICK"]),
    12: ("Xbox 360", ["x360", "360"], _XB + ["START", "BACK"]),
    49: ("Xbox One", ["xone", "xb1"], _XB + ["MENU", "VIEW"]),
    169: ("Xbox Series X|S", ["xbox series", "series x", "xsx"], _XB + ["MENU", "VIEW"]),
    29: ("Sega Genesis", ["genesis", "mega drive"], _DPAD + ["A", "B", "C", "X", "Y", "Z", "START", "MODE"]),
}


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def find_console(text: str) -> int:
    want = _norm(text)
    for pid, (name, short, _) in CONSOLES.items():
        if want in {str(pid), _norm(name), *map(_norm, short)}:
            return pid
    raise ValueError(f"I don't know the console '{text}'. Known: " + ", ".join(c[0] for c in CONSOLES.values()))


def buttons(pid: int) -> list[str]:
    return CONSOLES[pid][2]


def valid(button: str, pid: int) -> bool:
    """True for a button this console has, or several of them held together ("ZL+B")."""
    parts = button.split("+")
    return len(parts) <= 3 and len(set(parts)) == len(parts) and all(p in CONSOLES[pid][2] for p in parts)


# How pages write a button, besides its own id. Used to prove that a quote is about that button.
_ALSO = {
    "DPAD": ["d pad", "dpad", "control pad", "directional", "direction pad", "arrow", "+"],
    "LSTICK": ["left stick", "left analog", "left analogue", "left joystick", "l stick", "ls", "left control stick", "left thumb"],
    "RSTICK": ["right stick", "right analog", "right analogue", "right joystick", "r stick", "rs", "right control stick", "right thumb"],
    "STICK": ["control stick", "analog stick", "analogue stick", "analog pad", "joystick", "stick", "analog nub"],
    "CIRCLE_PAD": ["circle pad", "slide pad"], "C_STICK": ["c stick", "cstick"],
    "CROSS": ["x", "cross", "\u2715", "\u00d7"], "CIRCLE": ["o", "circle", "\u25cb", "\u25ef"],
    "SQUARE": ["square", "\u25a1", "\u25a2", "\u2b1c"], "TRIANGLE": ["triangle", "\u25b3", "\u25b2"],
    "PLUS": ["plus", "+"], "MINUS": ["minus", "-", "\u2212"], "ONE": ["1", "one"], "TWO": ["2", "two"],
    "LSTICK_CLICK": ["l3", "ls", "left stick", "left thumbstick", "left analog", "l stick"],
    "RSTICK_CLICK": ["r3", "rs", "right stick", "right thumbstick", "right analog", "r stick"],
    "L3": ["l3", "left stick"], "R3": ["r3", "right stick"],
    "LB": ["lb", "l1", "left bumper"], "RB": ["rb", "r1", "right bumper"],
    "LT": ["lt", "left trigger"], "RT": ["rt", "right trigger"],
    "TOUCHPAD": ["touch pad", "touchpad"], "TOUCHSCREEN": ["touch screen", "touchscreen", "stylus", "tap"],
    "OPTIONS": ["options", "option button"], "SHAKE": ["shake", "swing"], "POINTER": ["pointer", "point"],
    "C": ["c", "c button", "c buttons"], "MENU": ["menu", "start"], "VIEW": ["view", "back", "select"],
}


_ARROW = {"UP": "\u2191", "DOWN": "\u2193", "LEFT": "\u2190", "RIGHT": "\u2192"}


def _spelt(name: str, text: str) -> bool:
    if not name.isascii() or name in "+-":
        return name in text
    if len(name) == 1 and name.isalpha():
        # A lone letter has to be a capital, or "a jump" would count as the A button.
        # "a Button" at the start of a line or a table cell is the button all the same.
        return re.search(rf"(?<![A-Za-z0-9'’]){name.upper()}(?![A-Za-z0-9'’])|(?:^|[\n|\[])\s*{name}(?i: button)", text) is not None
    return re.search(r"(?<![a-z0-9])" + r"[\s\-_]*".join(map(re.escape, name.split())) + r"s?(?![a-z0-9])", text.lower()) is not None


def named_in(button: str, text: str) -> bool:
    """Does this text name the button (every one of them, when several are held together)?"""
    for p in button.split("+"):
        head, _, way = p.rpartition("_")
        if way in {"UP", "DOWN", "LEFT", "RIGHT"} and head in {"DPAD", "C"}:
            if not (_ARROW[way] in text or _spelt(way.lower(), text) and any(_spelt(n, text) for n in [head.lower(), *_ALSO[head]])):
                return False
        elif not any(_spelt(n, text) for n in [p.lower().replace("_", " "), *_ALSO.get(p, [])]):
            return False
    return True


_FAMILY = {"playstation": ["playstation", "dualsense", "dualshock"], "xbox": ["xbox"]}


def _names(pid: int) -> list[str]:
    name, short, _ = CONSOLES[pid]
    family = next((v for k, v in _FAMILY.items() if name.lower().startswith(k)), []) + (["ps4", "ps5"] if pid in (48, 167) else [])
    return [name.lower(), *(x for x in short if len(x) > 2 or x in {"gb"}), *family, *(["snes"] if pid == 19 else [])]


def other_console(pid: int, text: str) -> bool:
    """True when the text names other consoles and never this one: the Super Nintendo's page about a game
    says little about its Game Boy Advance version."""
    low = text.lower()
    said = {p for p in CONSOLES if any(re.search(rf"(?<![a-z0-9]){re.escape(n)}(?![a-z0-9])", low) for n in _names(p))}
    if not said and "X" not in buttons(pid) and "CROSS" not in buttons(pid):
        # No console is named, but the text explains buttons this one doesn't have.
        return all(re.search(rf"\b{b} button\b", text, re.I) for b in "XY")
    return bool(said) and pid not in said


_SAY = {"DPAD": "D-pad", "LSTICK": "left stick", "RSTICK": "right stick", "LSTICK_CLICK": "press left stick", "RSTICK_CLICK": "press right stick",
        "STICK": "control stick", "PLUS": "plus", "MINUS": "minus", "TOUCHSCREEN": "touch screen", "CIRCLE_PAD": "circle pad"}


def spoken(button: str) -> str:
    return " + ".join(_SAY.get(b, b.replace("_", " ").replace("DPAD", "D-pad") if len(b) < 3 else b.replace("_", " ").lower().replace("dpad", "D-pad")) for b in button.split("+"))


def main_buttons(pid: int) -> list[str]:
    """The buttons nearly every game uses: finding all of these is what a look-up aims for."""
    return [b for b in buttons(pid) if not re.match(r"(?:DPAD|C)_", b) and b not in
            {"L3", "R3", "LSTICK_CLICK", "RSTICK_CLICK", "SHARE", "CREATE", "C", "GL", "GR", "TOUCHPAD", "TOUCHSCREEN", "MODE", "POINTER", "SHAKE"}
            and not (b == "DPAD" and any(x in buttons(pid) for x in ("LSTICK", "STICK", "CIRCLE_PAD")))]
