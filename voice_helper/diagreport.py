"""Line up the three links of a press and show where it got lost.

1. You -> app:            what was heard, and the press the app chose ("heard", "action")
2. App -> controller:     what the app sent ("pad") and what Windows saw ("windows_pad")
3. Controller -> game:    what the game received (game-*.log from mgba-game-log.lua)

Writes report-<time>.txt in the logs folder, one row per press, oldest first.
"""

from __future__ import annotations

import json
import re
import time
from datetime import datetime
from pathlib import Path

# Xbox button -> GBA key, as mGBA should be mapped for the virtual controller.
TO_GBA = {"A": "A", "B": "B", "LEFT_SHOULDER": "L", "RIGHT_SHOULDER": "R", "BACK": "Select", "START": "Start",
          "DPAD_UP": "Up", "DPAD_DOWN": "Down", "DPAD_LEFT": "Left", "DPAD_RIGHT": "Right"}

WINDOWS_WAIT = 0.5     # seconds for Windows to show what the app sent
GAME_WAIT = 2.0        # the game log only has whole seconds


def _t(stamp: str) -> float:
    fmt = "%Y-%m-%d %H:%M:%S.%f" if "." in stamp else "%Y-%m-%d %H:%M:%S"
    return datetime.strptime(stamp, fmt).timestamp()


def read_app_log(path: Path) -> list[dict]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            row = json.loads(line)
            row["ts"] = _t(row["t"])
            rows.append(row)
        except (ValueError, KeyError):
            continue
    return rows


GAME_LINE = re.compile(r"^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) frame (\d+) keys (\S+)")


def read_game_log(path: Path) -> list[tuple[float, set[str]]]:
    out = []
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        m = GAME_LINE.match(line)
        if m:
            keys = set() if m.group(3) == "none" else set(m.group(3).split("+"))
            out.append((_t(m.group(1)), keys))
    return out


def presses(app: list[dict]) -> list[dict]:
    """Every moment the app newly pressed a button, with the words heard just before."""
    result, down, last_heard = [], set(), ""
    for row in app:
        if row["kind"] == "heard" and row.get("text"):
            last_heard = row["text"]
        elif row["kind"] == "pad":
            now = set(row.get("down") or [])
            for b in sorted(now - down):
                result.append({"ts": row["ts"], "t": row["t"], "button": b, "heard": last_heard})
            down = now
    return result


def _windows_saw(app: list[dict], button: str, ts: float) -> bool | None:
    rows = [r for r in app if r["kind"] == "windows_pad"]
    if not rows:
        return None                      # not on Windows, or no Windows readings in this log
    for r in rows:
        if ts - 0.05 <= r["ts"] <= ts + WINDOWS_WAIT and button in (r.get("buttons") or []):
            return True
    # Still held from an earlier reading that started before this press?
    before = [r for r in rows if r["ts"] <= ts]
    return bool(before and button in (before[-1].get("buttons") or []))


def _game_got(game: list[tuple[float, set[str]]], key: str | None, ts: float) -> bool | None:
    if not game or key is None:
        return None
    lo, hi = int(ts) - 1, ts + GAME_WAIT
    if any(lo <= t <= hi and key in keys for t, keys in game):
        return True
    before = [keys for t, keys in game if t <= lo]
    return bool(before and key in before[-1])


def _game_instead(game, key, ts: float) -> str:
    """Keys the game got around this press that weren't the one asked for (a mixed-up mapping)."""
    lo, hi = int(ts), ts + GAME_WAIT
    seen = set()
    for t, keys in game:
        if lo <= t <= hi:
            seen |= keys
    seen.discard(key)
    return "+".join(sorted(seen))


def build_report(logs_dir: Path) -> Path:
    logs_dir = Path(logs_dir)
    app_logs = sorted(logs_dir.glob("app-*.log"))
    game_logs = sorted(logs_dir.glob("game-*.log"))
    app = read_app_log(app_logs[-1]) if app_logs else []
    game: list = []
    for g in game_logs[-3:]:
        game += read_game_log(g)
    game.sort(key=lambda x: x[0])
    focus = [r for r in app if r["kind"] == "focus"]

    lines = ["Accessible Controller: where each press went",
             f"App log: {app_logs[-1].name if app_logs else 'none'}",
             f"Game log: {', '.join(g.name for g in game_logs[-3:]) or 'none (load mgba-game-log.lua in mGBA)'}",
             "",
             "time          heard            app sent        Windows saw  game got  focused window          result"]
    counts = {"ok": 0, "app": 0, "windows": 0, "game": 0}
    for p in presses(app):
        win = _windows_saw(app, p["button"], p["ts"])
        key = TO_GBA.get(p["button"])
        got = _game_got(game, key, p["ts"])
        fw = [f for f in focus if f["ts"] <= p["ts"]]
        window = fw[-1].get("window", "") if fw else ""
        if win is False:
            result = "LOST between app and Windows (virtual controller driver)"
            counts["windows"] += 1
        elif got is False:
            result = "LOST between controller and game (mGBA mapping or focus)"
            instead = _game_instead(game, key, p["ts"])
            if instead:
                result += f"; the game got {instead} instead"
            if "mgba" not in window.lower():
                result += "; mGBA was not the focused window"
            counts["game"] += 1
        elif got is None and key is None:
            result = "no GBA key for this button"
        elif got is None:
            result = "game side not logged"
        else:
            result = "reached the game"
            counts["ok"] += 1

        def yn(v):
            return "-" if v is None else ("yes" if v else "NO")
        lines.append(f"{p['t'][11:23]:<13} {p['heard'][:16]:<16} {p['button']:<15} {yn(win):<12} {yn(got):<9} "
                     f"{window[:23]:<23} {result}")
    lines += ["", f"Reached the game: {counts['ok']}.  Lost before Windows: {counts['windows']}.  "
                  f"Lost before the game: {counts['game']}."]
    out = logs_dir / f"report-{time.strftime('%Y%m%d-%H%M%S')}.txt"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out
