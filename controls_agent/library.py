"""The controls library: one JSON file for every game and console, the format Everplay ships."""

from __future__ import annotations

import gzip
import json
import re
import unicodedata
from datetime import date
from pathlib import Path

from .consoles import CONSOLES


def plain(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s.replace("&", " and ")).strip()


class Library:
    def __init__(self, path: Path):
        self.path = path
        self.data = {"v": 1, "as_of": "", "note": "Facts in our own words, read from the linked pages. Not tried in the games.",
                     "games": []}
        if path.exists():
            self.data = json.loads(path.read_text(encoding="utf-8"))

    def get(self, igdb: int, platform: int) -> dict | None:
        return next((g for g in self.data["games"] if (g["igdb"], g["platform"]) == (igdb, platform)), None)

    def put(self, entry: dict) -> None:
        games = [g for g in self.data["games"] if (g["igdb"], g["platform"]) != (entry["igdb"], entry["platform"])]
        games.append(entry)
        self.data["games"] = sorted(games, key=lambda g: (plain(g["name"]), g["platform"]))
        self.data["as_of"] = date.today().isoformat()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        tmp.replace(self.path)


def merge(lib: Library, before: Path, mine: Path) -> int:
    """Puts the games that changed between two copies of the library into this one."""
    old = Library(before)
    new = [g for g in Library(mine).data["games"] if g != old.get(g["igdb"], g["platform"])]
    for g in new:
        lib.put(g)
    return len(new)


def find_game(catalog: Path, name: str, platform: int) -> dict:
    """The game in the daily IGDB list. Exact title first, then the best-known title that has every word."""
    d = json.loads(gzip.decompress(catalog.read_bytes()))
    want = plain(name)
    here = [g for g in d["games"] if platform in g[3]]
    exact = [g for g in here if plain(g[1]) == want]
    words = set(want.split())
    found = exact or [g for g in here if words and words <= set(plain(g[1]).split())]
    if not found:
        raise LookupError(f"'{name}' isn't in the game list for {CONSOLES[platform][0]}. Check the spelling.")
    g = max(found, key=lambda g: (g[5] or 0, -len(g[1])))
    return {"igdb": g[0], "name": g[1], "platform": platform}


def rivals(catalog: Path, name: str) -> list[list[str]]:
    """What other games add to this one's title: "Hollow Knight" has "silksong", so a page titled
    "Hollow Knight: Silksong controls" is about another game."""
    drop = {"the", "of", "a", "and", "version", "edition", "s"}
    want = [w for w in plain(name).split() if w not in drop]
    out = set()
    for g in json.loads(gzip.decompress(catalog.read_bytes()))["games"]:
        if re.search(r"[&/+]| and |bundle|collection|deluxe|edition|remaster|pack\b|demo\b|hack\b|mod\b", g[1], re.I) or (g[5] or 0) < 5:
            continue
        have = [w for w in plain(g[1]).split() if w not in drop]
        more = tuple(w for w in have if w not in want)
        if more and set(want) <= set(have):
            out.add(more)
    return [list(x) for x in sorted(out)]


def alone(catalog: Path, game: dict) -> bool:
    """True when this game is on one console only."""
    here = [g for g in json.loads(gzip.decompress(catalog.read_bytes()))["games"] if plain(g[1]) == plain(game["name"])]
    return {p for g in here for p in g[3]} == {game["platform"]}
