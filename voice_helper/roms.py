"""Games on this computer: the ROM files in the player's ROM folder, matched to My Games, and
opening one in mGBA.

Nothing here ships a game or a path: the admin picks the ROM folder (and mGBA, if it isn't found)
on the Admin page. The folder is read every time, so new files show up and removed ones go.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import zipfile
from pathlib import Path

ROM_EXTS = {".gba", ".gbc", ".gb", ".zip"}
MAX_DEPTH = 2           # the folder itself and two levels of subfolders

# GBA game codes (first three letters; the fourth is the region) for well-known games, so a ROM
# whose file name was shortened still finds its game. Only names, no game data.
GBA_CODES = {
    "BPR": "Pokemon FireRed", "BPG": "Pokemon LeafGreen", "BPE": "Pokemon Emerald",
    "AXV": "Pokemon Ruby", "AXP": "Pokemon Sapphire", "BZM": "Zelda Minish Cap",
    "AZL": "Zelda A Link to the Past Four Swords", "A88": "Mario Luigi Superstar Saga",
    "AMK": "Mario Kart Super Circuit", "BMX": "Metroid Zero Mission", "AMT": "Metroid Fusion",
    "AGS": "Golden Sun", "AGF": "Golden Sun Lost Age", "AWR": "Advance Wars", "AE7": "Fire Emblem",
    "BFT": "Final Fantasy Tactics Advance", "AA2": "Super Mario Advance 2 Super Mario World",
    "AX4": "Super Mario Advance 4 Super Mario Bros 3", "KYG": "Yoshi Topsy Turvy", "BKA": "Kirby Amazing Mirror",
    "A7K": "Kirby Nightmare in Dream Land", "BWX": "Wario Ware Twisted", "AZW": "WarioWare Mega Microgames",
    "BMG": "Mother 3",
    # Game Boy Color codes (inside the title area)
    "AZ7": "Zelda Oracle of Seasons", "AZ8": "Zelda Oracle of Ages", "AZL": "Zelda A Link to the Past Four Swords",
}
STOP = {"the", "of", "a", "an", "and", "version", "edition", "legend", "game", "boy", "advance", "gba"}


def norm_words(text: str) -> set[str]:
    """Words that identify a game: no accents, no (USA)/[!] tags, no small words."""
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"[\(\[][^\)\]]*[\)\]]", " ", text)
    text = text.replace("&", " ").replace("'", "")
    tokens = [w for w in re.findall(r"[a-z0-9]+", text) if w not in STOP]
    # "firered" and "fire red" are the same game
    joined = {a + b for a, b in zip(tokens, tokens[1:]) if len(a + b) > 6}
    return set(tokens) | joined


def read_header(path: Path) -> dict:
    """Title and game code from a GBA cartridge header (or a Game Boy one); {} if unreadable."""
    try:
        if path.suffix.lower() == ".zip":
            with zipfile.ZipFile(path) as z:
                inner = next((n for n in z.namelist() if Path(n).suffix.lower() in ROM_EXTS - {".zip"}), None)
                if inner is None:
                    return {}
                with z.open(inner) as f:
                    data = f.read(0x150)
                ext = Path(inner).suffix.lower()
        else:
            with open(path, "rb") as f:
                data = f.read(0x150)
            ext = path.suffix.lower()
    except (OSError, zipfile.BadZipFile, RuntimeError):
        return {}
    if ext == ".gba" and len(data) >= 0xB0:
        title = data[0xA0:0xAC].split(b"\0")[0].decode("ascii", "ignore").strip()
        code = data[0xAC:0xB0].decode("ascii", "ignore").strip()
        return {"system": "gba", "title": title, "code": code}
    if ext in (".gb", ".gbc") and len(data) >= 0x144:
        color = data[0x143] in (0x80, 0xC0)
        # Colour games end the title area with a 4-letter game code just before the colour flag.
        raw = data[0x134:0x143] if color else data[0x134:0x144]
        code = ""
        if color and re.fullmatch(rb"[A-Z0-9]{4}", data[0x13F:0x143]):
            code, raw = data[0x13F:0x143].decode(), data[0x134:0x13F]
        title = raw.split(b"\0")[0].decode("ascii", "ignore").strip()
        return {"system": "gbc" if ext == ".gbc" or color else "gb", "title": title, "code": code}
    return {}


def scan(folder: str | Path | None) -> list[dict]:
    """Every ROM file in the folder (and its subfolders, two levels down)."""
    if not folder:
        return []
    root = Path(folder).expanduser()
    if not root.is_dir():
        return []
    out = []
    for dirpath, dirnames, filenames in os.walk(root):
        depth = len(Path(dirpath).relative_to(root).parts)
        if depth >= MAX_DEPTH:
            dirnames[:] = []
        for name in filenames:
            p = Path(dirpath) / name
            if p.suffix.lower() in ROM_EXTS:
                info = read_header(p)
                if p.suffix.lower() == ".zip" and not info:
                    continue   # a zip with no game inside
                sav = p.with_suffix(".sav")
                out.append({"file": name, "path": str(p), **info, "states": save_states(p),
                            "save_time": sav.stat().st_mtime if sav.is_file() else None})
    return sorted(out, key=lambda r: r["file"].lower())


def save_states(rom_path: Path) -> list[dict]:
    """mGBA save states next to the ROM (game.ss1 ... game.ss9), newest first."""
    out = []
    for n in range(1, 10):
        st = rom_path.with_suffix(f".ss{n}")
        try:
            out.append({"slot": n, "path": str(st), "time": st.stat().st_mtime})
        except OSError:
            continue
    return sorted(out, key=lambda s: -s["time"])


def _rom_words(rom: dict) -> set[str]:
    words = norm_words(Path(rom["file"]).stem) | norm_words(rom.get("title", ""))
    known = GBA_CODES.get(rom.get("code", "")[:3])
    if known:
        words |= norm_words(known)
    return words


def match(game_name: str, roms: list[dict], links: dict | None = None) -> dict | None:
    """The ROM for a game: one the admin linked to it by hand, or the best match by name."""
    for rom in roms:
        if (links or {}).get(rom["file"]) == game_name:
            return rom
    want = norm_words(game_name)
    if not want:
        return None
    best, best_score = None, 0.0
    for rom in roms:
        if (links or {}).get(rom["file"]):        # linked to another game by hand
            continue
        have = _rom_words(rom)
        score = len(want & have) / len(want)
        if score > best_score:
            best, best_score = rom, score
    return best if best_score >= 0.75 else None


# ---- mGBA ----------------------------------------------------------------------------

def find_mgba(configured: str | None = None) -> str | None:
    """mGBA's program: the one set on the Admin page, else the usual install places."""
    if configured and Path(configured).is_file():
        return configured
    candidates = []
    if sys.platform == "win32":
        for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), os.environ.get("LOCALAPPDATA")):
            if base:
                candidates += [Path(base) / "mGBA" / "mGBA.exe", Path(base) / "Programs" / "mGBA" / "mGBA.exe"]
    elif sys.platform == "darwin":
        candidates.append(Path("/Applications/mGBA.app/Contents/MacOS/mGBA"))
    for c in candidates:
        if c.is_file():
            return str(c)
    return shutil.which("mGBA") or shutil.which("mgba-qt") or shutil.which("mgba")


def mgba_windows() -> list[tuple[int, str]]:
    """Windows only: open mGBA windows as (handle, title). mGBA puts the game's name in its title."""
    if sys.platform != "win32":
        return []
    import ctypes
    from ctypes import wintypes
    user32 = ctypes.windll.user32  # type: ignore[attr-defined]
    found: list[tuple[int, str]] = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def each(hwnd, _):
        buf = ctypes.create_unicode_buffer(512)
        user32.GetWindowTextW(hwnd, buf, 512)
        if buf.value.startswith("mGBA") and user32.IsWindowVisible(hwnd):
            found.append((hwnd, buf.value))
        return True

    user32.EnumWindows(each, 0)
    return found


def bring_to_front(hwnd: int) -> None:
    """Give a window the keyboard and controller focus (mGBA ignores the controller without it)."""
    if sys.platform != "win32":
        return
    import ctypes
    user32 = ctypes.windll.user32  # type: ignore[attr-defined]
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, 9)        # SW_RESTORE
    # Windows only lets the foreground app hand focus on; a tap of Alt lifts that lock.
    user32.keybd_event(0x12, 0, 0, 0)
    user32.keybd_event(0x12, 0, 2, 0)
    user32.SetForegroundWindow(hwnd)


def _title_core(title: str) -> str:
    """mGBA's window title without "mGBA - " and the fps / version parts after the game's name."""
    t = re.sub(r"^mGBA\s*-\s*", "", title)
    t = re.split(r"\s+-\s+(?:\d+(?:\.\d+)?\s*fps|\d+\.\d+\.\d+|Paused)\b", t, maxsplit=1)[0]
    return t.strip()


def window_shows(title: str, rom: dict, game: str = "") -> bool:
    """Does an mGBA window title belong to this ROM? mGBA shows the ROM's file name, its header title,
    or the game's name from its own list ("Pokemon - FireRed Version (USA, Europe) (Rev 1)")."""
    t = title.lower()
    stem = Path(rom["file"]).stem.lower()
    head = (rom.get("title") or "").lower()
    if (stem and stem in t) or (head and head in t):
        return True
    shown = norm_words(_title_core(title))
    if not shown:
        return False
    have = _rom_words(rom) | (norm_words(game) if game else set())
    return len(shown & have) / len(shown) >= 0.75


_launched: dict = {}     # the ROM file this app last opened, and when (titles alone can't always tell)


def open_state(rom: dict, game: str = "") -> tuple[str | None, int | None]:
    """("already_open", window) if mGBA shows this game, ("other_game_open", None) if it has another
    game, (None, None) if mGBA isn't open."""
    open_now = mgba_windows()
    for hwnd, title in open_now:
        if window_shows(title, rom, game):
            return "already_open", hwnd
    if len(open_now) == 1 and _launched.get("file") == rom["file"]:
        return "already_open", open_now[0][0]      # the one this app opened: still this game
    if open_now or (sys.platform == "win32" and _mgba_process_running()):
        return "other_game_open", None
    return None, None


def launch(rom: dict, mgba: str, state: str | None = None, wait: float = 12.0, game: str = "") -> dict:
    """Open the ROM in mGBA and give it focus, from its in-game save or (state) a save state.
    Never closes an mGBA that has another game open."""
    now, hwnd = open_state(rom, game)
    if now == "already_open":
        bring_to_front(hwnd)
        return {"state": "already_open"}
    if now == "other_game_open":
        return {"state": "other_game_open"}
    _launched.update(file=rom["file"], at=time.time())
    flags = 0x00000008 if sys.platform == "win32" else 0   # DETACHED_PROCESS: mGBA outlives the app
    args = [mgba] + (["-t", state] if state else []) + [rom["path"]]   # separate arguments: no shell
    subprocess.Popen(args, cwd=str(Path(mgba).parent), creationflags=flags, close_fds=True)
    if sys.platform == "win32":
        deadline = time.monotonic() + wait
        while time.monotonic() < deadline:
            wins = mgba_windows()
            if wins:
                time.sleep(0.5)          # let it finish loading the game before taking focus
                bring_to_front(wins[0][0])
                return {"state": "launched"}
            time.sleep(0.25)
    return {"state": "launched"}


def _mgba_process_running() -> bool:
    from .emulators import mgba_running
    try:
        return mgba_running()
    except Exception:
        return False


# ---- what the window shows ---------------------------------------------------------------

_cache: dict = {"key": None, "at": 0.0, "roms": []}


def cached_scan(folder: str | None, ttl: float = 3.0) -> list[dict]:
    now = time.monotonic()
    if _cache["key"] != folder or now - _cache["at"] > ttl:
        _cache.update(key=folder, at=now, roms=scan(folder))
    return _cache["roms"]


def library(app_settings: dict, game_names: list[str]) -> dict:
    """For My Games: which of the player's games have a ROM here, and ROMs no game has yet."""
    folder = app_settings.get("rom_folder") or ""
    links = app_settings.get("rom_links") or {}
    roms = cached_scan(folder)
    games, used = {}, set()
    for name in dict.fromkeys(n for n in game_names if n):
        rom = match(name, roms, links)
        if rom is not None:
            used.add(rom["file"])
            games[name] = {"file": rom["file"], "system": rom.get("system", ""), "save_time": rom.get("save_time"),
                           "states": [{"slot": s["slot"], "time": s["time"]} for s in rom["states"]]}
    unmatched = [{"file": r["file"], "title": r.get("title", ""), "code": r.get("code", ""),
                  "name": suggested_name(r)} for r in roms if r["file"] not in used]
    return {"folder": folder, "folder_ok": bool(folder) and Path(folder).expanduser().is_dir(),
            "mgba": find_mgba(app_settings.get("mgba_path")), "games": games, "unmatched": unmatched,
            "count": len(roms)}


def suggested_name(rom: dict) -> str:
    """A readable game name for a ROM with no profile yet: its known name, else its file name."""
    stem = re.sub(r"[\(\[][^\)\]]*[\)\]]", "", Path(rom["file"]).stem).strip(" -_")
    m = re.match(r"^(.*), The - (.*)$", stem)          # "Legend of Zelda, The - The Minish Cap"
    if m:
        stem = f"The {m.group(1)}: {m.group(2)}"
    return re.sub(r"\s+", " ", stem.replace(" - ", ": ", 1)).strip()


# ---- save and switch (voice only: no hands needed to close mGBA) -------------------------

SWITCH_SLOTS = (9, 8, 7)     # only slots the player hasn't used are ever written


def open_rom(roms_list: list[dict]) -> tuple[int | None, dict | None]:
    """The open mGBA window and which of these ROMs it shows (None if it can't be told for sure)."""
    wins = mgba_windows()
    if len(wins) != 1:
        return (wins[0][0] if wins else None), None    # none, or several copies: don't guess
    hwnd, title = wins[0]
    hits = [r for r in roms_list if window_shows(title, r)]
    if len(hits) == 1:
        return hwnd, hits[0]
    if not hits and _launched.get("file"):
        known = [r for r in roms_list if r["file"] == _launched["file"]]
        if known:
            return hwnd, known[0]
    return hwnd, None


def switch_slot(rom: dict, ours: int | None = None, ours_time: float | None = None) -> int | None:
    """A save-state slot for "save and switch": the one this app used before for this game, if its
    file is still the app's own save (same time as when the app wrote it), else the first of 9, 8, 7
    with no state in it. None if the player uses all three."""
    states = {s["slot"]: s["time"] for s in save_states(Path(rom["path"]))}
    if ours in SWITCH_SLOTS:
        t = states.get(ours)
        if t is None or (ours_time is not None and abs(t - ours_time) < 1.0):
            return ours                       # still ours (or gone): safe to write again
    for slot in SWITCH_SLOTS:
        if slot not in states:
            return slot
    return None


def _foreground() -> int:
    import ctypes
    return ctypes.windll.user32.GetForegroundWindow()  # type: ignore[attr-defined]


def _press_save_key(slot: int) -> None:
    """mGBA's own key for "save state <slot>": Shift + F<slot>."""
    import ctypes
    u = ctypes.windll.user32  # type: ignore[attr-defined]
    vk = 0x70 + slot - 1                     # VK_F1 ...
    u.keybd_event(0x10, 0, 0, 0)             # Shift down
    u.keybd_event(vk, 0, 0, 0)
    time.sleep(0.05)
    u.keybd_event(vk, 0, 2, 0)
    u.keybd_event(0x10, 0, 2, 0)


def _ask_to_close(hwnd: int) -> None:
    """The same as clicking mGBA's X: it saves the game's own save file as it closes."""
    import ctypes
    ctypes.windll.user32.PostMessageW(hwnd, 0x0010, 0, 0)  # type: ignore[attr-defined]  WM_CLOSE


def save_and_close(hwnd: int, rom: dict, slot: int, wait_save: float = 5.0, wait_close: float = 10.0) -> dict:
    """Save a state in `slot`, check the file really was written, then close mGBA.
    Any failure before the check leaves mGBA and the game exactly as they were."""
    state = Path(rom["path"]).with_suffix(f".ss{slot}")
    try:
        before = state.stat().st_mtime
    except OSError:
        before = 0.0
    bring_to_front(hwnd)
    time.sleep(0.3)
    if _foreground() != hwnd:
        return {"ok": False, "reason": "mGBA couldn't be brought to the front, so nothing was saved or closed."}
    _press_save_key(slot)
    deadline = time.monotonic() + wait_save
    saved = False
    while time.monotonic() < deadline:
        try:
            st = state.stat()
            if st.st_mtime > before and st.st_size > 0:
                saved = True
                time.sleep(0.5)               # let mGBA finish writing
                break
        except OSError:
            pass
        time.sleep(0.2)
    if not saved:
        return {"ok": False, "reason": "mGBA didn't save, so it was left open. Its save-state keys may have been changed."}
    try:
        written = state.stat().st_mtime       # remembered, so a later save by hand in this slot is noticed
    except OSError:
        written = None
    _ask_to_close(hwnd)
    deadline = time.monotonic() + wait_close
    while time.monotonic() < deadline:
        if not any(h == hwnd for h, _ in mgba_windows()):
            time.sleep(0.5)               # the program itself ends just after its window
            return {"ok": True, "slot": slot, "state": str(state), "written": written}
        time.sleep(0.2)
    return {"ok": False, "saved": True, "written": written,
            "reason": f"The game was saved (slot {slot}) but mGBA didn't close. Close it, then choose the game again."}
