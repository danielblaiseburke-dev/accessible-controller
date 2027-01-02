"""Controller profiles: one per game or console, saved in the player's own folder.

Each profile is a JSON file in <settings folder>/profiles/ holding the same sections as
config/default.toml (buttons, modes, combos, hold, movement, repeat, listening, output...).
They live outside the download folder, so updates never touch them.
"""

from __future__ import annotations

import copy
import json
import re
import time
from pathlib import Path

from . import switch_games
from .config import ConfigError, load_config_data, merge, parse_config
from .games import builtin_cover, consoles_for, game_section

APP_DEFAULTS = {
    "active_profile": None,
    "auto_listen": True,        # start listening as soon as the app opens
    "mgba_mapped_once": False,  # the app set mGBA's buttons once; after that it never rewrites them
    "mic": None,                # microphone index, None = Windows default
    "auto_update": True,        # install updates by themselves when the app starts
    "open_at_login": False,
    "big_text": False,
    "stage2_game_added": False,  # the Ship of Harkinian profile was offered once
    "mac_steam_added": False,    # the pure Mac Steam profile (Stage 3) was offered once
    "switch_games_added": False,  # the Echoes of Wisdom profile was offered once
    "mgba_pack_added": False,    # the ready-made mGBA game profiles were added once
    "sma2_run_hold": False,      # SMA2's "run" holds B (fix for profiles made by build 290), done once
    "rom_games_added": False,    # LeafGreen and Super Mario Advance 2 (Daniel's game files) were added once
    "handheld_controllers": False,  # Game Boy profiles moved to the console's own picture once
    "letter_words_fixed": False,  # letter words that pointed at another console's buttons were fixed once
    "rom_folder": "",            # the player's own games (ROM files); set on the Admin page, never uploaded
    "mgba_path": "",             # mGBA's program, if it isn't in the usual place
    "rom_links": {},             # ROM file -> game name, where the admin linked one by hand
    "save_screens": True,        # keep pictures of games AI Assist still has to learn (screens.py)
    "last_profiles": {},
    "switch_slots": {},          # ROM file -> the save-state slot "Save and switch" uses for it (7-9, never the player's)         # game name -> the profile last used for it (My Games reopens that one)
}


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "profile"


def template_overrides() -> dict[str, dict]:
    """Starting points offered when making a new profile (on top of config/default.toml)."""
    t = _templates()
    # Switch 2 uses the same button letters and positions as Switch; only the picture differs.
    t["switch2"] = copy.deepcopy(t["switch"])
    t["switch2"]["output"]["console"] = "switch2"
    # The SP has the same buttons as the Game Boy Advance.
    t["gbasp"] = copy.deepcopy(t["gba"])
    t["gbasp"]["output"]["console"] = "gbasp"
    return t


def starter_data(base: dict, console: str) -> dict:
    """A new profile's settings for a console: its own words, named as its buttons are labelled."""
    over = copy.deepcopy(template_overrides().get(console, {}))
    extra = over.pop("extra_words", {})
    if "buttons" in over:  # a console template replaces the word list rather than adding to it
        base = {k: v for k, v in base.items() if k not in ("buttons", "aliases")}
    data = merge(base, over)
    data["buttons"] = {**(data.get("buttons") or {}), **{w: b for w, b in extra.items() if w not in (data.get("buttons") or {})}}
    data["output"] = {**data.get("output", {}), "console": console}
    _keep_real_buttons(data)
    return data


def _rematch_words(cfg: dict, base: dict, old: str, new: str) -> None:
    """Moving a profile to another console's controller: the starting words follow the new labels.

    A word still set as the old console left it (Switch "a" on the right button) is set as the new
    console has it (GameCube "a" on the big A); the player's own words are kept."""
    if old == new:
        return
    was = starter_data(base, old).get("buttons", {})
    now = starter_data(base, new).get("buttons", {})
    words = cfg.get("buttons") or {}
    for w, b in list(words.items()):
        if w in was and was[w] == b:
            if w in now:
                words[w] = now[w]
            else:
                del words[w]
    for w, b in now.items():
        if w not in words:
            words[w] = b
    cfg["buttons"] = words


# PlayStation and Xbox games walk with the left stick, and most of them guard, aim and strike with the shoulder
# buttons and triggers. The words were tried on the speech model with ten computer voices.
_STICK = {"up": "LSTICK_UP", "down": "LSTICK_DOWN", "left": "LSTICK_LEFT", "right": "LSTICK_RIGHT"}
_SHOULDERS = {"guard": "LEFT_SHOULDER", "strike": "RIGHT_SHOULDER", "aim": "LEFT_TRIGGER", "fire": "RIGHT_TRIGGER", "look": "RIGHT_THUMB"}
_HELD = {"LEFT_SHOULDER": "hold", "LEFT_TRIGGER": "hold"}


def _templates() -> dict[str, dict]:
    return {
        "xbox": {
            "output": {"console": "xbox", "controller": "virtual_xbox"},
            "buttons": {**_STICK, "a": "A", "b": "B", "x": "X", "y": "Y", "start": "START", "select": "BACK", "view": "BACK", **_SHOULDERS},
            "aliases": {"yes": "a", "okay": "a", "no": "b", "back": "b", "menu": "start"},
            "modes": dict(_HELD),
        },
        "playstation": {
            "output": {"console": "playstation", "controller": "virtual_playstation"},
            "buttons": {**_STICK, "cross": "A", "circle": "B", "square": "X", "triangle": "Y", "options": "START", "share": "BACK", **_SHOULDERS},
            "modes": dict(_HELD),
            "repeat": {"button": "A"},
        },
        # Game Boy Advance: the standard words (up, down, a, b, start, select) already fit, as
        # mGBA is set up so Xbox A is GBA A and View is Select.
        "gba": {"output": {"console": "gba", "controller": "virtual_xbox"}},
        "gamecube": {
            # As Dolphin maps a virtual Xbox pad: same-named face buttons, Z on RB.
            "output": {"console": "gamecube", "controller": "virtual_xbox"},
            "buttons": {
                "up": "LSTICK_UP", "down": "LSTICK_DOWN", "left": "LSTICK_LEFT", "right": "LSTICK_RIGHT",
                "a": "A", "b": "B", "x": "X", "y": "Y", "start": "START", "zed": "RIGHT_SHOULDER",
            },
            "repeat": {"button": "A"},
        },
        "n64": {
            # As N64 emulators map a virtual Xbox pad: N64 B sits on Xbox X, Z on LT.
            "output": {"console": "n64", "controller": "virtual_xbox"},
            "buttons": {
                "up": "LSTICK_UP", "down": "LSTICK_DOWN", "left": "LSTICK_LEFT", "right": "LSTICK_RIGHT",
                "a": "A", "b": "X", "start": "START", "zed": "LEFT_TRIGGER",
            },
            "repeat": {"button": "A"},
        },
        "switch": {
            # Words follow the letters printed on a Nintendo controller. Inside the app,
            # buttons are named by position (Xbox style), so Nintendo "A" (right) is "B".
            "output": {"console": "switch", "controller": "virtual_xbox"},
            "buttons": {
                "up": "LSTICK_UP", "down": "LSTICK_DOWN", "left": "LSTICK_LEFT", "right": "LSTICK_RIGHT",
                "a": "B", "b": "A", "x": "Y", "y": "X",
                "plus": "START", "minus": "BACK", "shield": "LEFT_TRIGGER",
                "look": "RIGHT_THUMB",
            },
            "modes": {"LEFT_TRIGGER": "hold"},
            "repeat": {"button": "B"},
            "labels": {"B": "Confirm", "A": "Cancel", "LEFT_TRIGGER": "Shield"},
            "groups": {"LEFT_TRIGGER": "Combat"},
            "combos": {
                "sprint": {"buttons": ["A", "LSTICK_UP"], "mode": "hold", "group": "Movement",
                           "does": "Sprint forward until you say stop"},
                "spin": {"mode": "sequence", "group": "Combat", "does": "Spin attack: circle the stick, then swing", "steps": [
                    {"buttons": ["LSTICK_LEFT"], "ms": 80}, {"buttons": ["LSTICK_DOWN"], "ms": 80},
                    {"buttons": ["LSTICK_RIGHT"], "ms": 80}, {"buttons": ["LSTICK_UP"], "ms": 80},
                    {"buttons": ["Y"], "ms": 150}]},
            },
        },
    }


def game_presets() -> dict[str, dict]:
    """Ready-made words and face controls for games we test with, applied when the game is picked."""
    return {
        # Stage 2 test game. Ship of Harkinian's default Xbox layout: A = action, B = sword,
        # left trigger = Z-target, right trigger = shield, right stick = C-buttons, Start = pause.
        "builtin:soh": {
            "replace_words": True,
            "buttons": {
                "action": "A", "sword": "B", "menu": "START", "map": "BACK",
                "target": "LEFT_TRIGGER", "shield": "RIGHT_TRIGGER",
                "item": "RSTICK_DOWN", "left": "RSTICK_LEFT", "right": "RSTICK_RIGHT",
                "camera": "RSTICK_UP", "talk": "A", "attack": "B", "pause": "START",
            },
            "labels": {"A": "Action", "B": "Sword", "LEFT_TRIGGER": "Z-target", "RIGHT_TRIGGER": "Shield",
                       "RSTICK_DOWN": "C-down", "RSTICK_LEFT": "C-left", "RSTICK_RIGHT": "C-right",
                       "RSTICK_UP": "C-up"},
            "repeat": {"button": "A"},
            "face": {
                # Right stick = C-buttons here, so the head never touches it: no tilt camera, no look-around.
                "head": {"mode": "stick", "deadzone_deg": 5, "range_deg": 14, "smoothing": 0.55, "curve": 1.4,
                         "roll": "off"},
                "gestures": {
                    "smile_left": {"signal": "mouthSmileLeft", "button": "A", "mode": "tap", "min_ms": 80,
                                   "prompt": "Pull the LEFT corner of your mouth up (half smile)"},
                    "smile_right": {"signal": "mouthSmileRight", "button": "B", "mode": "tap", "min_ms": 80,
                                    "prompt": "Pull the RIGHT corner of your mouth up (half smile)"},
                    "brows_up": {"signal": "browInnerUp", "button": "LEFT_TRIGGER", "mode": "hold", "min_ms": 120,
                                 "prompt": "Raise your eyebrows and hold (Z-target)"},
                    "pucker": {"signal": "mouthPucker", "button": "RIGHT_TRIGGER", "mode": "hold", "min_ms": 150,
                               "prompt": "Pucker your lips and hold (shield)"},
                },
            },
        },
    }


# Ready-made profiles for games played in mGBA (Game Boy Advance / Game Boy Color).
# GBA buttons through the virtual pad: A=A, B=B, L=LB, R=RB, Start, Select=Back, d-pad.
# Game Boy Color games have no L or R. Labels say what each button does in that game;
# "Learn" can refine them from the game's own controls screen.
MGBA_PACK = [
    # (builtin id, profile name, platform id, words, labels, groups)
    ("builtin:minish", "Zelda: The Minish Cap", 24,
     {"sword": "B", "item": "A", "roll": "RIGHT_SHOULDER", "talk": "RIGHT_SHOULDER", "fuse": "LEFT_SHOULDER", "hint": "BACK"},
     {"B": "Sword (hold: spin)", "A": "Use item", "RIGHT_SHOULDER": "Action: roll, talk, lift",
      "LEFT_SHOULDER": "Kinstone fusion", "START": "Items menu", "BACK": "Ask Ezlo"},
     {"B": "Combat", "A": "Combat", "RIGHT_SHOULDER": "Movement"}),
    ("builtin:alttp_gba", "Zelda: A Link to the Past", 24,
     {"sword": "B", "action": "A", "dash": "A", "item": "RIGHT_SHOULDER", "map": "BACK"},
     {"B": "Sword (hold: spin)", "A": "Action: talk, lift, dash", "RIGHT_SHOULDER": "Use item",
      "START": "Items menu", "BACK": "Map"},
     {"B": "Combat", "RIGHT_SHOULDER": "Combat", "A": "Movement"}),
    ("builtin:seasons", "Zelda: Oracle of Seasons", 22,
     {"sword": "B", "item": "A", "map": "BACK"},
     {"B": "Item on B (sword)", "A": "Item on A", "START": "Items menu", "BACK": "Map"}, {}),
    ("builtin:ages", "Zelda: Oracle of Ages", 22,
     {"sword": "B", "item": "A", "map": "BACK"},
     {"B": "Item on B (sword)", "A": "Item on A", "START": "Items menu", "BACK": "Map"}, {}),
    ("builtin:ladx", "Zelda: Link's Awakening DX", 22,
     {"sword": "B", "item": "A", "map": "BACK"},
     {"B": "Item on B (sword)", "A": "Item on A", "START": "Items menu", "BACK": "Map"}, {}),
    ("builtin:mlss", "Mario & Luigi: Superstar Saga", 24,
     {"mario": "A", "luigi": "B", "swap": "RIGHT_SHOULDER", "lead": "START"},
     {"A": "Mario's action", "B": "Luigi's action", "RIGHT_SHOULDER": "Change Mario's action",
      "LEFT_SHOULDER": "Change Luigi's action", "START": "Menu / swap lead"},
     {"A": "Brothers", "B": "Brothers"}),
    # Controls from the game's manual (almarsguides.com SMA2 controls page, checked 25 Dec 2026).
    ("builtin:sma2", "Super Mario Advance 2", 24,
     {"jump": "A", "run": "B", "fire": "B", "spin": "RIGHT_SHOULDER", "item": "BACK"},
     {"A": "Jump (hold: higher) · swim · cape float · Yoshi fly", "B": "Run (“run” holds it until “stop”) · carry · fireball · cape spin",
      "RIGHT_SHOULDER": "Spin jump · get off Yoshi", "LEFT_SHOULDER": "Scroll the map (with up or down)",
      "START": "Pause", "BACK": "Use the reserve item"},
     {"A": "Movement", "B": "Movement", "RIGHT_SHOULDER": "Movement"}),
    ("builtin:yoshi", "Yoshi's Island", 24,
     {"jump": "A", "tongue": "B", "throw": "RIGHT_SHOULDER", "egg": "RIGHT_SHOULDER", "pound": "DPAD_DOWN"},
     {"A": "Jump (hold: flutter)", "B": "Tongue: eat enemies", "RIGHT_SHOULDER": "Aim and throw egg",
      "DPAD_DOWN": "Make egg / ground pound", "START": "Pause"},
     {"A": "Movement", "B": "Eggs", "RIGHT_SHOULDER": "Eggs"}),
    ("builtin:kirby_nidl", "Kirby: Nightmare in Dream Land", 24,
     {"jump": "A", "inhale": "B", "power": "B", "drop": "BACK"},
     {"A": "Jump (again: float)", "B": "Inhale / use power", "BACK": "Drop power", "START": "Pause"},
     {"A": "Movement", "B": "Powers"}),
    ("builtin:kirby_am", "Kirby & the Amazing Mirror", 24,
     {"jump": "A", "inhale": "B", "power": "B", "phone": "RIGHT_SHOULDER", "drop": "BACK"},
     {"A": "Jump (again: float)", "B": "Inhale / use power", "RIGHT_SHOULDER": "Phone: call helpers",
      "BACK": "Drop power", "START": "Map / pause"},
     {"A": "Movement", "B": "Powers"}),
    ("builtin:fe7", "Fire Emblem", 24,
     {"choose": "A", "cancel": "B", "info": "RIGHT_SHOULDER", "next": "LEFT_SHOULDER", "map": "START"},
     {"A": "Select / confirm", "B": "Cancel", "RIGHT_SHOULDER": "Unit info", "LEFT_SHOULDER": "Next unit",
      "START": "Map / skip scene", "BACK": "Danger zone"},
     {"A": "Menus", "B": "Menus", "RIGHT_SHOULDER": "Units", "LEFT_SHOULDER": "Units"}),
    ("builtin:barbie", "Secret Agent Barbie (placeholder)", 24, {}, {}, {}),
    ("builtin:shrek2", "Shrek 2 (placeholder)", 24, {}, {}, {}),
]


def _keep_real_buttons(data: dict) -> None:
    """On a handheld, drop words for buttons it doesn't have (a GBA has no X, Y or sticks)."""
    from .games import HANDHELD_BUTTONS
    has = HANDHELD_BUTTONS.get((data.get("output") or {}).get("console"))
    if not has:
        return
    data["buttons"] = {w: b for w, b in (data.get("buttons") or {}).items() if str(b).upper() in has}
    for key in ("labels", "groups"):
        if key in data:
            data[key] = {b: v for b, v in data[key].items() if str(b).upper() in has}
    data["combos"] = {w: c for w, c in (data.get("combos") or {}).items()
                      if all(str(b).upper() in has for b in c.get("buttons", []))
                      and all(str(b).upper() in has for st in c.get("steps", []) for b in st.get("buttons", []))}
    rep = data.get("repeat") or {}
    if rep.get("button") and str(rep["button"]).upper() not in has:
        data["repeat"] = {**rep, "button": "A"}


# More than words for some pack games: how a word presses its button.
# SMA2 (Surface test 25 Dec): Mario only runs while B is held, so "run" holds B until "stop"
# (a direction word can be added: "run", then "right"); "fire" stays a tap.
PACK_EXTRA = {"builtin:sma2": {"word_modes": {"run": "hold"}}}


def mgba_presets() -> dict[str, dict]:
    out = {}
    for gid, _, _, words, labels, groups in MGBA_PACK:
        out[gid] = {"buttons": dict(words), "labels": dict(labels), "groups": dict(groups), **copy.deepcopy(PACK_EXTRA.get(gid, {}))}
    return out


class ProfileStore:
    def __init__(self, root: Path, default_config: Path, legacy_settings: Path | None = None):
        self.root = root
        self.dir = root / "profiles"
        self.default_config = default_config
        self.legacy_settings = legacy_settings
        self.app_file = root / "app.json"
        self.on_change = None   # set by the cloud: called as on_change(kind, pid) after a local change

    def _changed(self, kind: str, pid: str | None = None) -> None:
        if self.on_change:
            try:
                self.on_change(kind, pid)
            except Exception:
                pass

    # ---- app-wide preferences -------------------------------------------------
    def app(self) -> dict:
        try:
            data = json.loads(self.app_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        return {**APP_DEFAULTS, **data}

    def set_app(self, _quiet: bool = False, **changes) -> dict:
        data = self.app()
        data.update({k: v for k, v in changes.items() if k in APP_DEFAULTS})
        self.root.mkdir(parents=True, exist_ok=True)
        self.app_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
        if not _quiet and {"auto_listen", "big_text"} & set(changes):
            self._changed("app")
        return data

    # ---- profiles ---------------------------------------------------------------
    def base_data(self) -> dict:
        return load_config_data(self.default_config)

    def ensure(self) -> None:
        """First run: turn the default word list (plus the player's settings.toml) into a profile."""
        self.dir.mkdir(parents=True, exist_ok=True)
        if any(self.dir.glob("*.json")):
            self._link_old_profiles()
            self._add_stage2_game()
            self._add_mgba_pack()
            self._add_rom_games()
            self._sma2_run_hold()
            self._handheld_controllers()
            self._fix_letter_words()
            self._one_movement_group()
            self._add_mac_steam()
            self._add_switch_games()
            if not self.app().get("active_profile") or not (self.dir / f"{self.app()['active_profile']}.json").exists():
                self.set_app(active_profile=self.list()[0]["id"])
            return
        try:
            data = load_config_data(self.default_config, self.legacy_settings)
            parse_config(data)
        except (ConfigError, OSError):
            data = self.base_data()
        pid = self.save(None, "FireRed (mGBA)", data)
        from .games import builtin_choice
        try:
            self.set_game(pid, *builtin_choice("builtin:firered", 24, "gba_buttons"))
        except ConfigError:
            pass
        self.create_for_game("Tears of the Kingdom", *builtin_choice("builtin:totk", 130, "switch_pro"))
        self.create("PlayStation game", "playstation")
        self.create_for_game("Ship of Harkinian", *builtin_choice("builtin:soh", 6, "pc_xbox"))
        self.set_app(active_profile=pid, stage2_game_added=True)
        self._add_mgba_pack()
        self._add_rom_games()
        self._add_mac_steam()
        self._add_switch_games()

    def _add_rom_games(self) -> None:
        """Once (Daniel 25 Dec, "add the pending games"): profiles for the two game files on his computer
        that had none. LeafGreen gets the same words as the FireRed profile he plays with (the same game
        underneath). Nothing existing is changed; a game that already has a profile is left alone."""
        if self.app().get("rom_games_added"):
            return
        from .games import builtin_choice
        profiles = self.list()
        have = {p.get("game") for p in profiles}
        try:
            for gid, name in (("builtin:sma2", "Super Mario Advance 2"), ("builtin:leafgreen", "Pokémon LeafGreen")):
                game, platform, ctrl = builtin_choice(gid, 24, "gba_buttons")
                if game["name"] in have:
                    continue
                pid = self.create_for_game(name, game, platform, ctrl)
                if gid == "builtin:leafgreen":
                    fr = "Pokémon FireRed Version"
                    base = (self.app().get("last_profiles") or {}).get(fr)
                    base = base if any(p["id"] == base for p in profiles) else next(
                        (p["id"] for p in profiles if p.get("game") == fr), None)
                    if base:
                        made = self.get(pid)["config"]
                        words = copy.deepcopy(self.get(base)["config"])
                        words["game"], words["output"] = made["game"], made["output"]
                        _keep_real_buttons(words)
                        self.save(pid, name, words)
        except ConfigError:
            pass
        self.set_app(rom_games_added=True)

    def _sma2_run_hold(self) -> None:
        """Once: Super Mario Advance 2 profiles made by build 290 tapped B for "run", so Mario walked.
        Only "run" changes, and only where it is still the untouched starting word (pressing B, with no
        way of its own); anything the player set is left as it is."""
        if self.app().get("sma2_run_hold"):
            return
        for p in self.list():
            if p.get("game") != "Super Mario World: Super Mario Advance 2":
                continue
            cfg = self.get(p["id"])["config"]
            modes = cfg.get("word_modes") or {}
            if (cfg.get("buttons") or {}).get("run") == "B" and "run" not in modes:
                cfg["word_modes"] = {**modes, "run": "hold"}
                labels = cfg.get("labels") or {}
                if labels.get("B") == "Run (hold) · carry · fireball · cape spin":
                    labels["B"] = "Run (“run” holds it until “stop”) · carry · fireball · cape spin"
                self.save(p["id"], p["name"], cfg)
        self.set_app(sma2_run_hold=True)

    def _add_mgba_pack(self) -> None:
        """Once: add the ready-made mGBA game profiles. Deleting any of them is respected."""
        if self.app().get("mgba_pack_added"):
            return
        from .games import builtin_choice
        have = {p.get("game") for p in self.list()}
        for gid, name, plat, *_ in MGBA_PACK:
            try:
                game, platform, ctrl = builtin_choice(gid, plat, "gba_buttons" if plat == 24 else "gbc_buttons")
                if game["name"] not in have:
                    self.create_for_game(name, game, platform, ctrl)
            except ConfigError:
                continue
        self.set_app(mgba_pack_added=True)

    def _handheld_controllers(self) -> None:
        """Once: Game Boy profiles made with the Xbox picture now show the console's own buttons."""
        if self.app().get("handheld_controllers"):
            return
        fam = {24: ("gba", "gba_buttons", "Game Boy Advance buttons"), 22: ("gbc", "gbc_buttons", "Game Boy Color buttons"),
               33: ("gbc", "gbc_buttons", "Game Boy Color buttons")}
        from .games import platform_entry
        for p in self.list():
            try:
                full = self.get(p["id"])
            except (ConfigError, OSError):
                continue
            cfg = full["config"]
            g = cfg.get("game") or {}
            if g.get("platform_id") in fam and g.get("controller") == "pc_xbox":
                console, cid, cname = fam[g["platform_id"]]
                cfg["output"] = {**cfg.get("output", {}), "console": console, "controller": "virtual_xbox"}
                plat = platform_entry(g["platform_id"], g.get("platform", ""), g.get("platform_short", ""))
                cfg["game"] = {**g, "controller": cid, "controller_name": cname, "controllers": [dict(c) for c in plat["controllers"]]}
                try:
                    self.save(p["id"], full["name"], cfg)
                except ConfigError:
                    continue
        self.set_app(handheld_controllers=True)

    def _fix_letter_words(self) -> None:
        """Once: a, b, x and y press the button printed with that letter on the profile's controller.

        Profiles moved between controllers before could keep another console's letters (a GameCube
        profile where "x" pressed Y, as on a Switch)."""
        if self.app().get("letter_words_fixed"):
            return
        base = self.base_data()
        for p in self.list():
            try:
                full = self.get(p["id"])
            except (ConfigError, OSError):
                continue
            cfg = full["config"]
            right = starter_data(base, (cfg.get("output") or {}).get("console", "xbox")).get("buttons", {})
            words = cfg.get("buttons") or {}
            bad = {w for w in ("a", "b", "x", "y") if w in words and w in right and words[w] != right[w]}
            if bad:
                for w in bad:
                    words[w] = right[w]
                try:
                    self.save(p["id"], full["name"], cfg)
                except ConfigError:
                    continue
        self.set_app(letter_words_fixed=True)

    def _one_movement_group(self) -> None:
        """Once: ready-made profiles said "Moving" where everything else says "Movement"."""
        if self.app().get("one_movement_group"):
            return
        for p in self.list():
            try:
                full = self.get(p["id"])
                groups = full["config"].get("groups") or {}
                if "Moving" in groups.values():
                    full["config"]["groups"] = {b: "Movement" if g == "Moving" else g for b, g in groups.items()}
                    self.save(p["id"], full["name"], full["config"])
            except (ConfigError, OSError):
                continue
        self.set_app(one_movement_group=True)

    def _add_stage2_game(self) -> None:
        """Once, after an update: add the Stage 2 test game (face + voice). Deleting it is respected."""
        if self.app().get("stage2_game_added"):
            return
        from .games import builtin_choice
        if not any("Harkinian" in (p.get("game") or "") for p in self.list()):
            try:
                self.create_for_game("Ship of Harkinian", *builtin_choice("builtin:soh", 6, "pc_xbox"))
            except ConfigError:
                pass
        self.set_app(stage2_game_added=True)

    def _add_mac_steam(self, platform: str | None = None) -> None:
        """Once, on a Mac: a pure Mac profile for Steam games with keyboard and mouse controls (Stage 3).
        Deleting it is respected."""
        import sys
        if (platform or sys.platform) != "darwin" or self.app().get("mac_steam_added"):
            return
        extra = Path(self.default_config).parent / "mac_steam.toml"
        if extra.is_file():
            try:
                self.save(None, "Steam game (Mac)", load_config_data(self.default_config, extra))
            except (ConfigError, OSError):
                pass
        self.set_app(mac_steam_added=True)

    def _add_switch_games(self, platform: str | None = None) -> None:
        """Once, on a Mac: Echoes of Wisdom, for an emulator or the real Switch. Deleting it is respected."""
        import sys
        from .games import builtin_choice
        if (platform or sys.platform) != "darwin" or self.app().get("switch_games_added"):
            return
        try:
            self.create_for_game("Echoes of Wisdom", *builtin_choice("builtin:echoes", 130, "switch_pro"))
        except ConfigError:
            pass
        self.set_app(switch_games_added=True)

    def set_play_on(self, pid: str, where: str | None = None, emulator: str | None = None) -> None:
        """Play the same profile somewhere else: only its [play_on] changes."""
        p = self.get(pid)
        if "play_on" not in p["config"]:
            raise ConfigError("This game is played in one place only.")
        p["config"]["play_on"] = {**p["config"]["play_on"], **({"where": where} if where else {}),
                                  **({"emulator": emulator} if emulator else {})}
        parse_config(p["config"])
        self.save(pid, p["name"], p["config"])

    def _link_old_profiles(self) -> None:
        """Profiles made before the game library: link the FireRed one to its game."""
        from .games import builtin_choice
        for p in self.list():
            if p.get("game") or "firered" not in p["name"].lower().replace(" ", ""):
                continue
            try:
                out = self.get(p["id"])["config"].get("output", {}).get("controller", "virtual_xbox")
                self.set_game(p["id"], *builtin_choice("builtin:firered", 24, "keyboard" if out == "keyboard" else "gba_buttons"))
            except ConfigError:
                continue

    def _path(self, pid: str) -> Path:
        if not re.fullmatch(r"[a-z0-9-]+", pid or ""):
            raise ConfigError("Unknown profile.")
        return self.dir / f"{pid}.json"

    def list(self) -> list[dict]:
        out = []
        for f in sorted(self.dir.glob("*.json")):
            try:
                p = json.loads(f.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            cfg = p.get("config", {})
            game = cfg.get("game") or {}
            console = cfg.get("output", {}).get("console", "xbox")
            out.append({
                "id": f.stem, "name": p.get("name", f.stem), "console": console,
                "consoles": consoles_for(game.get("platform_id"), console),
                "game": game.get("name"), "platform": game.get("platform_short") or game.get("platform"),
                "controller": game.get("controller_name"), "cover": game.get("cover") or builtin_cover(game.get("id")),
                "words": len(cfg.get("buttons", {})) + len(cfg.get("aliases", {})) + len(cfg.get("combos", {})),
                "combos": len(cfg.get("combos", {})),
                "updated": p.get("updated", 0), "play_on": cfg.get("play_on"),
            })
        return sorted(out, key=lambda p: p["name"].lower())

    def get(self, pid: str) -> dict:
        try:
            p = json.loads(self._path(pid).read_text(encoding="utf-8"))
        except OSError as exc:
            raise ConfigError("That profile no longer exists.") from exc
        p["id"] = pid
        p["config"] = normalise(p.get("config", {}))
        return p

    def save(self, pid: str | None, name: str, config: dict) -> str:
        name = (name or "").strip()[:60]
        if not name:
            raise ConfigError("Give the profile a name.")
        config = normalise(config)
        _match_game(config)
        parse_config(config)  # raises ConfigError with a readable message
        if pid is None:
            pid, n = _slug(name), 2
            while (self.dir / f"{pid}.json").exists():
                pid, n = f"{_slug(name)}-{n}", n + 1
        self.dir.mkdir(parents=True, exist_ok=True)
        self._write(pid, name, config, time.time())
        self._changed("save", pid)
        return pid

    def _write(self, pid: str, name: str, config: dict, updated: float) -> None:
        body = {"name": name, "updated": updated, "config": config}
        tmp = self._path(pid).with_suffix(".tmp")
        tmp.write_text(json.dumps(body, indent=2), encoding="utf-8")
        tmp.replace(self._path(pid))

    def updated(self, pid: str) -> float:
        try:
            return float(json.loads(self._path(pid).read_text(encoding="utf-8")).get("updated") or 0)
        except (OSError, ValueError):
            return 0.0

    def put_raw(self, pid: str, name: str, config: dict, updated: float) -> None:
        """A profile from the cloud: checked like any other, kept with its own time, not sent back."""
        import re as _re
        if not _re.fullmatch(r"[a-z0-9-]{1,80}", pid):
            raise ConfigError("Bad profile id.")
        config = normalise(config)
        _match_game(config)
        parse_config(config)
        self.dir.mkdir(parents=True, exist_ok=True)
        self._write(pid, (name or pid).strip()[:60] or pid, config, updated)

    def create(self, name: str, console: str) -> str:
        return self.save(None, name, starter_data(self.base_data(), console))

    def create_for_game(self, name: str, game: dict, plat: dict, ctrl: dict) -> str:
        """A profile tied to one game on one platform, with a controller that exists for it."""
        data = starter_data(self.base_data(), ctrl["console"])
        preset = copy.deepcopy({**mgba_presets(), **game_presets(), **switch_games.presets()}.get(str(game["id"]), {}))
        if preset.pop("replace_words", False):
            data = {k: v for k, v in data.items() if k not in ("buttons", "aliases", "labels", "groups", "combos")}
        data = merge(data, preset)
        data["output"] = {**data.get("output", {}), "console": ctrl["console"], "controller": ctrl["outputs"][0]}
        data["game"] = game_section(game, plat, ctrl)
        _keep_real_buttons(data)
        return self.save(None, name, data)

    def set_game(self, pid: str, game: dict, plat: dict, ctrl: dict) -> None:
        """Point an existing profile at a game, platform and controller (words are kept)."""
        p = self.get(pid)
        cfg = p["config"]
        _rematch_words(cfg, self.base_data(), (cfg.get("output") or {}).get("console", "xbox"), ctrl["console"])
        cfg["output"] = {**cfg.get("output", {}), "console": ctrl["console"], "controller": ctrl["outputs"][0]}
        cfg["game"] = game_section(game, plat, ctrl)
        _keep_real_buttons(cfg)
        self.save(pid, p["name"], cfg)

    def set_controller(self, pid: str, controller: str) -> None:
        """Swap to another controller that exists for the profile's platform."""
        p = self.get(pid)
        cfg = p["config"]
        game = cfg.get("game") or {}
        ctrl = next((c for c in game.get("controllers", []) if c.get("id") == controller), None)
        if not ctrl:
            raise ConfigError("That controller doesn't exist for this platform.")
        _rematch_words(cfg, self.base_data(), (cfg.get("output") or {}).get("console", "xbox"), ctrl["console"])
        cfg["output"] = {**cfg.get("output", {}), "console": ctrl["console"], "controller": ctrl["outputs"][0]}
        cfg["game"] = {**game, "controller": ctrl["id"], "controller_name": ctrl["name"]}
        _keep_real_buttons(cfg)
        self.save(pid, p["name"], cfg)

    def duplicate(self, pid: str, name: str | None = None) -> str:
        p = self.get(pid)
        return self.save(None, f"{p['name']} copy" if name is None else str(name), p["config"])

    def rename(self, pid: str, name: str) -> None:
        p = self.get(pid)
        self.save(pid, name, p["config"])

    def delete(self, pid: str, quiet: bool = False) -> None:
        if len(self.list()) <= 1:
            raise ConfigError("Keep at least one profile.")
        self._path(pid).unlink(missing_ok=True)
        if self.app().get("active_profile") == pid:
            self.set_app(active_profile=self.list()[0]["id"])
        if not quiet:
            self._changed("delete", pid)

    def import_json(self, text: str) -> str:
        try:
            p = json.loads(text)
        except ValueError as exc:
            raise ConfigError("That file isn't a profile.") from exc
        if not isinstance(p, dict) or "config" not in p:
            raise ConfigError("That file isn't a profile.")
        return self.save(None, str(p.get("name", "Imported")), p["config"])


def _match_game(config: dict) -> None:
    """A profile linked to a game always shows and sends that game's controller."""
    game = config.get("game")
    if not isinstance(game, dict):
        return
    ctrl = next((c for c in game.get("controllers", []) if isinstance(c, dict) and c.get("id") == game.get("controller")), None)
    if not ctrl:
        return
    out = dict(config.get("output", {}))
    out["console"] = ctrl["console"]
    if out.get("controller") not in [*ctrl["outputs"], "print"]:
        out["controller"] = ctrl["outputs"][0]
    config["output"] = out


def normalise(config: dict) -> dict:
    """Fold [aliases] into [buttons] (an alias is just another word for the same button)."""
    c = copy.deepcopy(config)
    buttons = {str(k).lower(): str(v).upper() for k, v in c.get("buttons", {}).items()}
    for alias, target in c.pop("aliases", {}).items():
        t = buttons.get(str(target).lower())
        if t and str(alias).lower() not in buttons:
            buttons[str(alias).lower()] = t
    c["buttons"] = buttons
    return c
