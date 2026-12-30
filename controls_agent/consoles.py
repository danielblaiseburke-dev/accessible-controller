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
