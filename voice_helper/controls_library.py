"""A library of each game's own controls, per game and platform, built from confirmed captures.

Every controls screen the player confirms is added here, so any profile for the same game
and platform can reuse it. It is context only: it names what buttons do and suggests words
and combos; it never presses anything by itself. Kept in <settings folder>/library/ for now;
the plan is a shared cloud copy so other players benefit too.
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path


def library_key(game: dict) -> str | None:
    gid, pid = game.get("id"), game.get("platform_id")
    if not gid or pid is None:
        return None
    return re.sub(r"[^a-z0-9_-]+", "-", f"{gid}__{pid}".lower())


def _same(a: dict, b: dict) -> bool:
    return (a.get("button") == b.get("button") and str(a.get("context", "")).lower() == str(b.get("context", "")).lower()
            and str(a.get("action", "")).lower() == str(b.get("action", "")).lower())


class ControlsLibrary:
    def __init__(self, root: Path):
        self.dir = root / "library"

    def _path(self, key: str) -> Path:
        return self.dir / f"{key}.json"

    def get(self, game: dict) -> dict:
        key = library_key(game or {})
        empty = {"key": key, "game": (game or {}).get("name"), "platform": (game or {}).get("platform"),
                 "controls": [], "combos": [], "references": [], "updated": None}
        if not key:
            return empty
        try:
            return {**empty, **json.loads(self._path(key).read_text(encoding="utf-8"))}
        except (OSError, ValueError):
            return empty

    def add(self, game: dict, controls: list[dict], combos: list[dict], reference: dict | None = None) -> dict:
        key = library_key(game or {})
        if not key:
            return {}
        lib = self.get(game)
        for c in controls:
            entry = {k: c.get(k) for k in ("button", "shown_as", "action", "context", "how", "with_buttons")}
            if not entry.get("action"):
                continue
            lib["controls"] = [x for x in lib["controls"] if not _same(x, entry)] + [entry]
        for c in combos:
            entry = {k: c.get(k) for k in ("buttons", "does", "mode", "context")}
            if not entry.get("does") or len(entry.get("buttons") or []) < 2:
                continue
            lib["combos"] = [x for x in lib["combos"]
                             if not (x.get("buttons") == entry["buttons"] and x.get("mode") == entry["mode"])] + [entry]
        if reference:
            lib["references"] = (lib["references"] + [reference])[-20:]
        lib.update(game=game.get("name"), platform=game.get("platform"), updated=int(time.time()))
        self.dir.mkdir(parents=True, exist_ok=True)
        tmp = self._path(key).with_suffix(".tmp")
        tmp.write_text(json.dumps(lib, indent=2), encoding="utf-8")
        tmp.replace(self._path(key))
        return lib
