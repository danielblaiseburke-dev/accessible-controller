"""Game library: find a game, then only the platforms it is on, then only real controllers.

Games come from IGDB (the Internet Game Database, run by Twitch) through its API. A daily
GitHub Actions job pulls every game and platform into a catalog file that the app downloads,
so the Twitch keys stay in the repository's secrets and never ship in the app. Until the
first catalog arrives, a small built-in list covers the games this project is aiming at.

The chain is strict so a profile can't mismatch: game -> platforms that game is on ->
controllers that exist for that platform -> the controller picture, button names and
what the game is sent.
"""

from __future__ import annotations

import gzip
import json
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

from .config import ConfigError

COVER_URL = "https://images.igdb.com/igdb/image/upload/t_cover_small/{}.jpg"

# ---- controllers that really exist ------------------------------------------------------
# console = which picture and button names the app shows; outputs = what this PC can send.
CONTROLLERS: dict[str, dict] = {
    "xbox_wireless": {"name": "Xbox Wireless Controller", "console": "xbox", "outputs": ["virtual_xbox"]},
    "xbox_360": {"name": "Xbox 360 Controller", "console": "xbox", "outputs": ["virtual_xbox"]},
    "dualsense": {"name": "DualSense (PS5)", "console": "playstation", "outputs": ["virtual_playstation"]},
    "dualshock4": {"name": "DualShock 4 (PS4)", "console": "playstation", "outputs": ["virtual_playstation"]},
    "dualshock": {"name": "DualShock", "console": "playstation", "outputs": ["virtual_playstation"]},
    "switch_pro": {"name": "Switch Pro Controller", "console": "switch", "outputs": ["virtual_xbox"]},
    "joycon_grip": {"name": "Joy-Con in the grip", "console": "switch", "outputs": ["virtual_xbox"]},
    "joycon2_grip": {"name": "Joy-Con 2 in the grip", "console": "switch2", "outputs": ["virtual_xbox"]},
    "switch2_pro": {"name": "Switch 2 Pro Controller", "console": "switch2", "outputs": ["virtual_xbox"]},
    "gamecube_pad": {"name": "GameCube Controller", "console": "gamecube", "outputs": ["virtual_xbox"]},
    "n64_pad": {"name": "N64 Controller", "console": "n64", "outputs": ["virtual_xbox"]},
    "pc_xbox": {"name": "Xbox controller", "console": "xbox", "outputs": ["virtual_xbox"]},
    "pc_playstation": {"name": "PlayStation controller", "console": "playstation", "outputs": ["virtual_playstation"]},
    "keyboard": {"name": "Keyboard keys", "console": "xbox", "outputs": ["keyboard"]},
    "keyboard_mouse": {"name": "Keyboard and mouse", "console": "xbox", "outputs": ["keyboard_mouse"]},
    # Handhelds played in mGBA: the picture and buttons are the console's own; the app sends a
    # virtual Xbox pad and writes mGBA's mapping so each button lands on the real one.
    "gba_buttons": {"name": "Game Boy Advance buttons", "console": "gba", "outputs": ["virtual_xbox"]},
    "gbc_buttons": {"name": "Game Boy Color buttons", "console": "gbc", "outputs": ["virtual_xbox"]},
    "gba_sp": {"name": "Game Boy Advance SP", "console": "gbasp", "outputs": ["virtual_xbox"]},
}

# The buttons each handheld really has (named by position, Xbox style, like everywhere else).
HANDHELD_BUTTONS = {
    "gba": {"A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER", "START", "BACK"},
    "gbc": {"A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "START", "BACK"},
    # Not handhelds, but older pads with fewer buttons too (see "buttons" in controllers.js).
    "gamecube": {"A", "B", "X", "Y", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
                 "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
                 "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER", "START"},
    "n64": {"A", "X", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
            "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
            "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "START"},
}
HANDHELD_BUTTONS["gbasp"] = HANDHELD_BUTTONS["gba"]

# How a platform is played from here:
#   pc        - the game runs on this computer, works today
#   emulator  - an older console game played in an emulator on this computer (e.g. mGBA)
#   console   - the real console; needs the Pico dongle, which comes in a later stage.
#               Until then the app can still be set up and previewed on this computer.
FAMILIES: dict[str, dict] = {
    "pc": {"reach": "pc", "controllers": ["pc_xbox", "pc_playstation", "keyboard"]},
    "mac_linux": {"reach": "pc", "controllers": ["keyboard_mouse", "keyboard", "pc_xbox"]},
    "switch": {"reach": "console", "controllers": ["switch_pro", "joycon_grip"]},
    "switch2": {"reach": "console", "controllers": ["joycon2_grip", "switch2_pro"]},
    "ps5": {"reach": "console", "controllers": ["dualsense"]},
    "ps4": {"reach": "console", "controllers": ["dualshock4"]},
    "ps_old": {"reach": "emulator", "controllers": ["pc_playstation", "pc_xbox", "keyboard"]},
    "xbox_now": {"reach": "console", "controllers": ["xbox_wireless"]},
    "xbox_old": {"reach": "console", "controllers": ["xbox_360"]},
    "gamecube": {"reach": "emulator", "controllers": ["gamecube_pad", "pc_xbox", "keyboard"]},
    "n64": {"reach": "emulator", "controllers": ["n64_pad", "pc_xbox", "keyboard"]},
    "retro": {"reach": "emulator", "controllers": ["pc_xbox", "keyboard"]},
    "gba": {"reach": "emulator", "controllers": ["gba_buttons", "gba_sp", "keyboard"]},
    "gbc": {"reach": "emulator", "controllers": ["gbc_buttons", "keyboard"]},
}

REACH_TEXT = {
    "pc": "Plays on this computer.",
    "emulator": "Plays on this computer in an emulator, such as mGBA.",
    "console": "Needs the Pico dongle to play on the real console (a later stage). "
               "Until then you can set it up and test it on this computer.",
}

# IGDB platform ids. Names are matched as a fallback for anything not listed.
PLATFORM_FAMILY: dict[int, str] = {
    6: "pc", 14: "mac_linux", 3: "mac_linux",
    130: "switch", 508: "switch2",
    167: "ps5", 48: "ps4", 9: "ps_old", 8: "ps_old", 7: "ps_old",
    169: "xbox_now", 49: "xbox_now", 12: "xbox_old", 11: "xbox_old",
    24: "gba", 33: "gbc", 22: "gbc", 18: "retro", 19: "retro", 4: "n64",
    21: "gamecube", 20: "retro", 37: "retro", 5: "retro", 41: "retro", 29: "retro", 64: "retro",
}
NAME_HINTS = [
    ("windows", "pc"), ("pc (", "pc"), ("mac", "mac_linux"), ("linux", "mac_linux"),
    ("switch 2", "switch2"), ("switch", "switch"), ("playstation 5", "ps5"), ("playstation 4", "ps4"), ("playstation", "ps_old"),
    ("xbox series", "xbox_now"), ("xbox one", "xbox_now"), ("xbox", "xbox_old"),
    ("game boy advance", "gba"), ("game boy", "gbc"), ("nintendo 64", "n64"), ("gamecube", "gamecube"), ("nes", "retro"),
    ("nintendo ds", "retro"), ("nintendo 3ds", "retro"), ("wii", "retro"), ("sega", "retro"),
]


def family_for(pid: int | None, name: str = "") -> str | None:
    if pid in PLATFORM_FAMILY:
        return PLATFORM_FAMILY[pid]
    low = (name or "").lower()
    for hint, fam in NAME_HINTS:
        if hint in low:
            return fam
    return None


# The platform whose games belong to each console on Play. Only its own: a Switch 2 or a Game Boy
# Advance also plays older games, but Daniel wants no other console's games under the one he picked.
# A Game Boy Advance SP takes the same games as a Game Boy Advance, so those two share a list.
CONSOLE_PLATFORMS: dict[str, list[int]] = {
    "playstation": [167], "xbox": [49], "switch": [130], "switch2": [508], "gamecube": [21],
    "n64": [4], "gba": [24], "gbasp": [24], "gbc": [22],
}


def consoles_for(pid: int | None, fallback: str) -> list[str]:
    """The consoles a profile's game belongs to, by the game's platform and not by the controller
    used for it (a Super Nintendo game played with an Xbox pad is no Xbox game). A profile without
    a platform goes by its controller."""
    if pid is None:
        return [fallback]
    return [c for c, pids in CONSOLE_PLATFORMS.items() if pid in pids]


def platform_entry(pid: int | None, name: str, short: str = "") -> dict:
    fam = family_for(pid, name)
    if fam is None:
        return {"id": pid, "name": name, "short": short or name, "supported": False,
                "reach": None, "note": "No controller for this platform yet.", "controllers": []}
    f = FAMILIES[fam]
    return {
        "id": pid, "name": name, "short": short or name, "supported": True, "family": fam,
        "shelf": consoles_for(pid, ""),
        "reach": f["reach"], "note": REACH_TEXT[f["reach"]],
        "controllers": [{"id": c, **CONTROLLERS[c]} for c in f["controllers"]],
    }


# ---- platforms, offered first in the picker ------------------------------------------------------
# (IGDB id, name, short name). Each one's games are then searched or listed.
PLATFORMS = [
    (24, "Game Boy Advance", "GBA"), (22, "Game Boy Color", "GBC"), (33, "Game Boy", "GB"),
    (6, "PC (Microsoft Windows)", "PC"),
    (130, "Nintendo Switch", "Switch"), (508, "Nintendo Switch 2", "Switch 2"),
    (167, "PlayStation 5", "PS5"), (48, "PlayStation 4", "PS4"),
    (169, "Xbox Series X|S", "Series X|S"), (49, "Xbox One", "Xbox One"),
    (4, "Nintendo 64", "N64"), (19, "Super Nintendo (SNES)", "SNES"), (18, "Nintendo (NES)", "NES"),
    (21, "Nintendo GameCube", "GameCube"), (5, "Wii", "Wii"), (41, "Wii U", "Wii U"),
    (20, "Nintendo DS", "DS"), (37, "Nintendo 3DS", "3DS"),
    (7, "PlayStation", "PS1"), (8, "PlayStation 2", "PS2"), (9, "PlayStation 3", "PS3"),
]


def platform_list() -> list[dict]:
    out = [platform_entry(*p) for p in PLATFORMS]
    return [p for p in out if p["supported"]]


# ---- built-in games (used until the first catalog is downloaded) -------------------------------------
BUILTIN = [
    {"id": "builtin:firered", "name": "Pokémon FireRed Version", "year": 2004, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:leafgreen", "name": "Pokémon LeafGreen Version", "year": 2004, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:totk", "name": "The Legend of Zelda: Tears of the Kingdom", "year": 2023,
     "platforms": [(130, "Nintendo Switch", "Switch"), (508, "Nintendo Switch 2", "Switch 2")]},
    {"id": "builtin:echoes", "name": "The Legend of Zelda: Echoes of Wisdom", "year": 2024, "platforms": [(130, "Nintendo Switch", "Switch")]},
    # Made for the N64 (1998); re-released on its own GameCube disc (2002-03) and in Nintendo Switch Online.
    {"id": "builtin:oot", "name": "The Legend of Zelda: Ocarina of Time", "year": 1998,
     "platforms": [(4, "Nintendo 64", "N64"), (21, "Nintendo GameCube", "GameCube"), (130, "Nintendo Switch", "Switch")]},
    {"id": "builtin:soh", "name": "Ship of Harkinian (Ocarina of Time PC port)", "year": 2022,
     "platforms": [(6, "PC (Microsoft Windows)", "PC"), (14, "Mac", "Mac"), (3, "Linux", "Linux")]},
    # mGBA games (Game Boy Advance and Game Boy Color), with ready-made button names.
    {"id": "builtin:minish", "name": "The Legend of Zelda: The Minish Cap", "year": 2004, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:alttp_gba", "name": "The Legend of Zelda: A Link to the Past & Four Swords", "year": 2002, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:seasons", "name": "The Legend of Zelda: Oracle of Seasons", "year": 2001, "platforms": [(22, "Game Boy Color", "GBC")]},
    {"id": "builtin:ages", "name": "The Legend of Zelda: Oracle of Ages", "year": 2001, "platforms": [(22, "Game Boy Color", "GBC")]},
    {"id": "builtin:ladx", "name": "The Legend of Zelda: Link's Awakening DX", "year": 1998, "platforms": [(22, "Game Boy Color", "GBC")]},
    {"id": "builtin:mlss", "name": "Mario & Luigi: Superstar Saga", "year": 2003, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:sma2", "name": "Super Mario World: Super Mario Advance 2", "year": 2001, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:yoshi", "name": "Super Mario Advance 3: Yoshi's Island", "year": 2002, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:kirby_nidl", "name": "Kirby: Nightmare in Dream Land", "year": 2002, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:kirby_am", "name": "Kirby & the Amazing Mirror", "year": 2004, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:fe7", "name": "Fire Emblem", "year": 2003, "platforms": [(24, "Game Boy Advance", "GBA")]},
    {"id": "builtin:barbie", "name": "Secret Agent Barbie: Royal Jewels Mission", "year": 2002, "platforms": [(24, "Game Boy Advance", "GBA")]},
    # Shrek 2 came out on every 2004 system; the GBA one is its own side-scroller (the ready-made profile).
    {"id": "builtin:shrek2", "name": "Shrek 2", "year": 2004,
     "platforms": [(24, "Game Boy Advance", "GBA"), (21, "Nintendo GameCube", "GameCube"), (8, "PlayStation 2", "PS2"),
                   (11, "Xbox", "Xbox"), (6, "PC (Microsoft Windows)", "PC"), (14, "Mac", "Mac")]},
    {"id": "builtin:pc", "name": "Any PC game", "year": None, "platforms": [(6, "PC (Microsoft Windows)", "PC")]},
]


# Built-in games whose box art isn't shipped: their IGDB pictures.
IGDB_COVERS = {"leafgreen": "co1zip", "echoes": "co8d9b", "sma2": "co779k"}
COVERS_DIR = Path(__file__).with_name("web") / "covers"


def builtin_cover(game_id) -> str | None:
    """Box art shipped with the app for the built-in games (until the IGDB catalog supplies covers)."""
    key = str(game_id or "").removeprefix("builtin:")
    if key and (COVERS_DIR / f"{key}.jpg").is_file():
        return f"/static/covers/{key}.jpg"
    return COVER_URL.format(IGDB_COVERS[key]) if key in IGDB_COVERS else None


def _builtin_results(query: str, platform: int | None = None, console: str | None = None) -> list[dict]:
    q = _fold(query.strip())
    out = []
    for g in BUILTIN:
        if q and not all(w in _fold(g["name"]) for w in q.split()):
            continue
        if platform is not None and platform not in [p[0] for p in g["platforms"]]:
            continue
        plats = [platform_entry(*p) for p in g["platforms"]]
        if console and not {p[0] for p in g["platforms"]}.intersection(CONSOLE_PLATFORMS.get(console, [])):
            continue
        out.append({"id": g["id"], "name": g["name"], "year": g["year"], "cover": builtin_cover(g["id"]), "platforms": plats})
    return out


def builtin_choice(game_id: str, platform_id: int, controller: str) -> tuple[dict, dict, dict]:
    return find_game(game_id, platform_id, controller, _builtin_results(""))


def find_game(game_id: str | int, platform_id: int | None, controller: str, games: list[dict]) -> tuple[dict, dict, dict]:
    """Check a game/platform/controller choice against search results. Raises on any mismatch."""
    game = next((g for g in games if str(g["id"]) == str(game_id)), None)
    if not game:
        raise ConfigError("Pick the game again.")
    plat = next((p for p in game["platforms"] if p["id"] == platform_id), None)
    if not plat or not plat["supported"]:
        raise ConfigError(f"{game['name']} isn't on that platform here.")
    ctrl = next((c for c in plat["controllers"] if c["id"] == controller), None)
    if not ctrl:
        raise ConfigError(f"That controller doesn't exist for {plat['name']}.")
    return game, plat, ctrl


CATALOG_URL = "https://github.com/{repo}/releases/download/game-catalog/games.json.gz"
REFRESH_SECONDS = 24 * 3600


def load_catalog_bytes(raw: bytes) -> dict:
    data = json.loads(gzip.decompress(raw).decode("utf-8"))
    if data.get("v") != 1 or not isinstance(data.get("games"), list):
        raise ValueError("not a game catalog")
    return data


class GameLibrary:
    """Every game and the platforms it is on, from a catalog refreshed daily from the IGDB API.

    A scheduled GitHub Actions job (.github/workflows/catalog.yml) calls the IGDB API with
    Twitch keys kept in the repository's secrets and publishes games.json.gz. The app
    downloads it at most once a day into the player's settings folder and searches it
    locally, so no keys ever ship in the app and search works offline.
    """

    def __init__(self, root: Path, repo: str, opener=None):
        self.dir = root / "catalog"
        self.file = self.dir / "games.json.gz"
        self.url = CATALOG_URL.format(repo=repo)
        self._open = opener or urllib.request.urlopen
        self._data: dict | None = None
        self._index: list[tuple[str, list]] | None = None
        self.last_error = ""

    # ---- catalog file ------------------------------------------------------------------
    def _read(self) -> dict | None:
        if self._data is None and self.file.is_file():
            try:
                self._data = load_catalog_bytes(self.file.read_bytes())
            except (OSError, ValueError):
                self._data = None
        return self._data

    def status(self) -> dict:
        d = self._read()
        age = time.time() - self.file.stat().st_mtime if self.file.is_file() else None
        return {"ready": d is not None, "games": len(d["games"]) if d else 0,
                "updated": d.get("updated") if d else None, "origin": "IGDB.com" if d else "built-in list",
                "stale": age is None or age > REFRESH_SECONDS, "error": self.last_error}

    def refresh(self, force: bool = False) -> bool:
        """Download today's catalog if ours is over a day old. Returns True if it changed."""
        if not force and not self.status()["stale"]:
            return False
        try:
            req = urllib.request.Request(self.url, headers={"User-Agent": "AccessibleController"})
            with self._open(req, timeout=60) as r:
                raw = r.read()
            data = load_catalog_bytes(raw)
        except urllib.error.HTTPError as exc:
            self.last_error = "No game catalog published yet." if exc.code == 404 else f"Download failed ({exc.code})."
            return False
        except (urllib.error.URLError, OSError, ValueError) as exc:
            self.last_error = f"Couldn't download the game catalog: {exc}"
            return False
        self.dir.mkdir(parents=True, exist_ok=True)
        tmp = self.file.with_suffix(".tmp")
        tmp.write_bytes(raw)
        tmp.replace(self.file)
        self._data, self._index, self.last_error = data, None, ""
        return True

    # ---- search ------------------------------------------------------------------------
    def _rows(self) -> list[tuple[str, list]]:
        if self._index is None:
            d = self._read()
            self._index = [(_fold(g[1]), g) for g in d["games"]] if d else []
        return self._index

    def _entry(self, g: list) -> dict:
        d = self._data or {}
        plats_map = d.get("platforms", {})
        gid, name, year, pids, cover = (g + [None] * 5)[:5]
        plats = []
        for pid in pids or []:
            pname, short = (plats_map.get(str(pid)) or [f"Platform {pid}", ""])[:2]
            plats.append(platform_entry(pid, pname, short))
        plats.sort(key=_plat_order)
        return {"id": gid, "name": name, "year": year, "cover": COVER_URL.format(cover) if cover else None,
                "platforms": plats}

    def search(self, query: str, limit: int = 12, platform: int | None = None, console: str | None = None) -> dict:
        """Find games by name. With a platform, only games released on it (blank = its best known).
        With a console, only that console's games (blank = its best-known ones)."""
        q = _fold((query or "").strip()[:80])
        rows = self._rows()
        if not rows:
            return {**self.status(), "source": "builtin", "results": _builtin_results(query or "", platform, console)[:max(limit, 30)]}
        if not q and platform is None and not console:
            return {**self.status(), "source": "igdb", "results": _builtin_results("")}
        ok_pids = set(CONSOLE_PLATFORMS.get(console, [])) if console else None
        words = q.split()
        hits = []
        for folded, g in rows:
            if platform is not None and platform not in (g[3] or []):
                continue
            if ok_pids is not None and not ok_pids.intersection(g[3] or []):
                continue
            if all(w in folded for w in words):
                # exact name first, then names that start with the search, then the most rated
                rank = (bool(q) and folded != q, not folded.startswith(q), -(g[5] if len(g) > 5 and g[5] else 0), len(folded))
                hits.append((rank, g))
        hits.sort(key=lambda h: h[0])
        return {**self.status(), "source": "igdb", "results": [self._entry(g) for _, g in hits[:limit]]}

    def get(self, game_id) -> dict | None:
        for g in BUILTIN:
            if g["id"] == str(game_id):
                return _builtin_results(g["name"])[0]
        for _, g in self._rows():
            if str(g[0]) == str(game_id):
                return self._entry(g)
        return None

    def check_choice(self, game_id, platform_id, controller) -> tuple[dict, dict, dict]:
        game = self.get(game_id)
        return find_game(game_id, platform_id, controller, [game] if game else [])


def _plat_order(p: dict):
    """Platforms that play on this computer today come first."""
    return (not p["supported"], {"pc": 0, "emulator": 1, "console": 2}.get(p.get("reach"), 3), p["name"])


def _fold(text: str) -> str:
    """Lower case without accents or punctuation, so "pokemon" finds "Pokémon"."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return " ".join("".join(c if c.isalnum() else " " for c in text).split())


def game_section(game: dict, plat: dict, ctrl: dict) -> dict:
    """What a profile remembers about its game, platform and controller."""
    return {"id": str(game["id"]), "name": game["name"], "year": game.get("year"), "cover": game.get("cover"),
            "platform_id": plat["id"], "platform": plat["name"], "platform_short": plat["short"],
            "reach": plat["reach"], "controller": ctrl["id"], "controller_name": ctrl["name"],
            "controllers": [dict(c) for c in plat["controllers"]]}
