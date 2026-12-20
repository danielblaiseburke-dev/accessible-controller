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

from .config import ConfigError, load_config_data, merge, parse_config

APP_DEFAULTS = {
    "active_profile": None,
    "auto_listen": True,        # start listening as soon as the app opens
    "mic": None,                # microphone index, None = Windows default
    "auto_update": True,        # install updates by themselves when the app starts
    "open_at_login": False,
    "big_text": False,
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
    return t


def _templates() -> dict[str, dict]:
    return {
        "xbox": {"output": {"console": "xbox", "controller": "virtual_xbox"}},
        "playstation": {
            "output": {"console": "playstation", "controller": "virtual_playstation"},
            "buttons": {
                "up": "DPAD_UP", "down": "DPAD_DOWN", "left": "DPAD_LEFT", "right": "DPAD_RIGHT",
                "cross": "A", "circle": "B", "square": "X", "triangle": "Y",
                "options": "START", "share": "BACK",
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
            "modes": {"LEFT_TRIGGER": "toggle"},
            "repeat": {"button": "B"},
            "labels": {"B": "Confirm", "A": "Cancel", "LEFT_TRIGGER": "Shield"},
            "groups": {"LEFT_TRIGGER": "Combat"},
            "combos": {
                "sprint": {"buttons": ["A", "LSTICK_UP"], "mode": "hold", "group": "Movement"},
                "spin": {"mode": "sequence", "group": "Combat", "steps": [
                    {"buttons": ["LSTICK_LEFT"], "ms": 80}, {"buttons": ["LSTICK_DOWN"], "ms": 80},
                    {"buttons": ["LSTICK_RIGHT"], "ms": 80}, {"buttons": ["LSTICK_UP"], "ms": 80},
                    {"buttons": ["Y"], "ms": 150}]},
            },
        },
    }


class ProfileStore:
    def __init__(self, root: Path, default_config: Path, legacy_settings: Path | None = None):
        self.root = root
        self.dir = root / "profiles"
        self.default_config = default_config
        self.legacy_settings = legacy_settings
        self.app_file = root / "app.json"

    # ---- app-wide preferences -------------------------------------------------
    def app(self) -> dict:
        try:
            data = json.loads(self.app_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        return {**APP_DEFAULTS, **data}

    def set_app(self, **changes) -> dict:
        data = self.app()
        data.update({k: v for k, v in changes.items() if k in APP_DEFAULTS})
        self.root.mkdir(parents=True, exist_ok=True)
        self.app_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
        return data

    # ---- profiles ---------------------------------------------------------------
    def base_data(self) -> dict:
        return load_config_data(self.default_config)

    def ensure(self) -> None:
        """First run: turn the default word list (plus the player's settings.toml) into a profile."""
        self.dir.mkdir(parents=True, exist_ok=True)
        if any(self.dir.glob("*.json")):
            if not self.app().get("active_profile") or not (self.dir / f"{self.app()['active_profile']}.json").exists():
                self.set_app(active_profile=self.list()[0]["id"])
            return
        try:
            data = load_config_data(self.default_config, self.legacy_settings)
            parse_config(data)
        except (ConfigError, OSError):
            data = self.base_data()
        pid = self.save(None, "FireRed (mGBA)", data)
        self.create("Switch game (preview)", "switch")
        self.create("PlayStation game", "playstation")
        self.set_app(active_profile=pid)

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
            out.append({
                "id": f.stem, "name": p.get("name", f.stem),
                "console": cfg.get("output", {}).get("console", "xbox"),
                "words": len(cfg.get("buttons", {})) + len(cfg.get("aliases", {})) + len(cfg.get("combos", {})),
                "updated": p.get("updated", 0),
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
        parse_config(config)  # raises ConfigError with a readable message
        if pid is None:
            pid, n = _slug(name), 2
            while (self.dir / f"{pid}.json").exists():
                pid, n = f"{_slug(name)}-{n}", n + 1
        self.dir.mkdir(parents=True, exist_ok=True)
        body = {"name": name, "updated": int(time.time()), "config": config}
        tmp = self._path(pid).with_suffix(".tmp")
        tmp.write_text(json.dumps(body, indent=2), encoding="utf-8")
        tmp.replace(self._path(pid))
        return pid

    def create(self, name: str, console: str) -> str:
        over = template_overrides().get(console, {})
        base = self.base_data()
        if "buttons" in over:  # a console template replaces the word list rather than adding to it
            base = {k: v for k, v in base.items() if k not in ("buttons", "aliases")}
        return self.save(None, name, merge(base, over))

    def duplicate(self, pid: str) -> str:
        p = self.get(pid)
        return self.save(None, f"{p['name']} copy", p["config"])

    def rename(self, pid: str, name: str) -> None:
        p = self.get(pid)
        self.save(pid, name, p["config"])

    def delete(self, pid: str) -> None:
        if len(self.list()) <= 1:
            raise ConfigError("Keep at least one profile.")
        self._path(pid).unlink(missing_ok=True)
        if self.app().get("active_profile") == pid:
            self.set_app(active_profile=self.list()[0]["id"])

    def import_json(self, text: str) -> str:
        try:
            p = json.loads(text)
        except ValueError as exc:
            raise ConfigError("That file isn't a profile.") from exc
        if not isinstance(p, dict) or "config" not in p:
            raise ConfigError("That file isn't a profile.")
        return self.save(None, str(p.get("name", "Imported")), p["config"])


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
