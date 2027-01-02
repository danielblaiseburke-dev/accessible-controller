"""Switch games: one profile for each, wherever the game is played.

config/switch_games.json holds the words and face movements. It is the same file the phone uses
(android/app/src/main/assets/switch_games.json), so change both together. A profile's [play_on]
says where its presses go; nothing else in the profile depends on it:

    where = "emulated"    an emulator on this computer: emulator = "astris" (as a controller) or
                          "ryubing" (as its default keys)
    where = "official"    a real Switch, through the Pico dongle in its dock
"""

from __future__ import annotations

import json
from pathlib import Path

FILE = Path(__file__).resolve().parent.parent / "config" / "switch_games.json"
WHERE = ("emulated", "official")
EMULATORS = {"astris": "dsu", "ryubing": "keyboard"}      # -> what the emulator gets
DEFAULT = {"where": "emulated", "emulator": "astris"}

# Ryubing's default keyboard layout (Settings > Input > Keyboard), for Everplay's button names.
RYUBING_KEYS = {
    "B": "z", "A": "x", "Y": "c", "X": "v", "START": "=", "BACK": "-",
    "LSTICK_UP": "w", "LSTICK_DOWN": "s", "LSTICK_LEFT": "a", "LSTICK_RIGHT": "d", "LEFT_THUMB": "f",
    "RSTICK_UP": "i", "RSTICK_DOWN": "k", "RSTICK_LEFT": "j", "RSTICK_RIGHT": "l", "RIGHT_THUMB": "h",
    "LEFT_SHOULDER": "e", "RIGHT_SHOULDER": "u", "LEFT_TRIGGER": "q", "RIGHT_TRIGGER": "o",
    "DPAD_UP": "up", "DPAD_DOWN": "down", "DPAD_LEFT": "left", "DPAD_RIGHT": "right",
}

SIGNALS = {
    "smile_left": ("mouthSmileLeft", "Pull the LEFT corner of your mouth up (half smile)"),
    "smile_right": ("mouthSmileRight", "Pull the RIGHT corner of your mouth up (half smile)"),
    "brows_up": ("browInnerUp", "Raise your eyebrows and hold"),
    "pucker": ("mouthPucker", "Pucker your lips (like a kiss) and hold"),
}
HEAD = {"mode": "mode", "deadzoneDeg": "deadzone_deg", "rangeDeg": "range_deg", "smoothing": "smoothing",
        "curve": "curve", "roll": "roll"}


def output_for(play_on: dict) -> str:
    """Which controller output a [play_on] section means. Raises ValueError for a mistake."""
    where = str(play_on.get("where", DEFAULT["where"])).lower()
    emulator = str(play_on.get("emulator", DEFAULT["emulator"])).lower()
    if where not in WHERE:
        raise ValueError(f"[play_on] where must be one of: {', '.join(WHERE)}.")
    if emulator not in EMULATORS:
        raise ValueError(f"[play_on] emulator must be one of: {', '.join(EMULATORS)}.")
    return "pico" if where == "official" else EMULATORS[emulator]


def presets(file: Path = FILE) -> dict[str, dict]:
    """Profile sections for each game in the shared file, by built-in game id."""
    try:
        games = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {f"builtin:{gid}": _preset(g) for gid, g in games.items()}


def _preset(g: dict) -> dict:
    labels: dict[str, str] = {}
    for word, does in g.get("does", {}).items():
        labels.setdefault(g["words"][word], does)
    face = g["face"]
    return {
        "replace_words": True,
        "buttons": dict(g["words"]),
        "modes": dict(g.get("modes", {})),
        "repeat": {"button": g.get("skip", "B")},
        "listening": {"alone_words": list(g.get("alone", []))},
        "labels": labels,
        "keyboard": dict(RYUBING_KEYS),
        "play_on": dict(DEFAULT),
        "face": {
            "head": {HEAD[k]: v for k, v in face["head"].items()},
            "gestures": {name: {"signal": SIGNALS[name][0], "button": m["button"], "mode": m["mode"],
                                "min_ms": m["minMs"], "prompt": SIGNALS[name][1]}
                         for name, m in face["gestures"].items()},
        },
    }
