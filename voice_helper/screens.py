"""Saves the game's own picture now and then while somebody plays, with the buttons held at that
moment, so that AI Assist's vision models can learn the game from it.

Only the game's picture is kept (240 x 160, nothing else on the screen), only while mGBA is in front,
and only on this computer. It stops by itself when the folder is full.
"""

from __future__ import annotations

import csv
import re
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

import numpy as np

from .assist.capture import NoPicture, Window

GAMES = ("minishcap",)          # the games AI Assist still has to learn
EVERY_S = 1.0
APART_S = 0.1                   # two pictures each time: what moved between them shows walls and people
AWAY_S = 2.0                    # the game isn't in front
FULL_MB = 2000


def learning(config: dict | None) -> str | None:
    """The folder name for this profile's game, or None when there is nothing to learn."""
    name = str(((config or {}).get("game") or {}).get("name") or "")
    plain = re.sub(r"[^a-z]", "", name.lower())
    return next((g for g in GAMES if g in plain), None)


class Recorder:
    def __init__(self, engine, root: Path):
        self.engine, self.root = engine, Path(root)
        self.connect: Callable[[], Callable[[], np.ndarray]] = self._connect        # tests replace this
        self.count, self.bytes = 0, 0
        self._last: np.ndarray | None = None
        self._window: Window | None = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread is None:
            thread = threading.Thread(target=self._run, daemon=True, name="game-pictures")
            thread.start()
            self._thread = thread       # only now: the app may be closing at this very moment

    def close(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(2)

    def snapshot(self) -> dict:
        return {"count": self.count, "mb": round(self.bytes / 1e6, 1), "full": self.full, "folder": str(self.root)}

    @property
    def full(self) -> bool:
        return self.bytes >= FULL_MB * 1e6

    def _run(self) -> None:
        for f in self.root.glob("*/*/*.png"):
            self.count, self.bytes = self.count + 1, self.bytes + f.stat().st_size
        while not self._stop.is_set():
            wait = AWAY_S
            try:
                game = learning((self.engine.profile or {}).get("config"))
                if game and not self.full and self.engine.store.app().get("save_screens"):
                    self.save(game, self.connect())
                    wait = EVERY_S
            except NoPicture:
                pass
            except Exception as exc:            # never more than a missed picture
                self.engine.diag.event("screens_error", error=repr(exc))
                wait = 30.0
            self._stop.wait(wait)

    def save(self, game: str, grab: Callable[[], np.ndarray]) -> None:
        """Two pictures shortly after each other, unless nothing has changed since the last ones."""
        first = grab()
        if self._last is not None and np.array_equal(first, self._last):
            return
        held = self._held()
        began = time.time()
        self._stop.wait(APART_S)
        second = grab()
        self._last = second
        self._write(game, began, [(first, held), (second, self._held())])

    def _held(self) -> str:
        return " ".join(sorted(self.engine.pad.down)) if self.engine.pad is not None else ""

    def _write(self, game: str, when: float, shots: list) -> None:
        from PIL import Image
        folder = self.root / game / time.strftime("%Y-%m-%d", time.localtime(when))
        folder.mkdir(parents=True, exist_ok=True)
        name = time.strftime("%H%M%S", time.localtime(when)) + f"-{int(when * 1000) % 1000:03d}"
        with open(folder / "buttons.csv", "a", newline="", encoding="utf-8") as f:
            for letter, (picture, held) in zip("ab", shots):
                file = folder / f"{name}{letter}.png"
                Image.fromarray(picture).save(file)
                csv.writer(f).writerow([file.name, held])
                self.count, self.bytes = self.count + 1, self.bytes + file.stat().st_size

    def _connect(self) -> Window:
        from . import roms
        if sys.platform != "win32":
            raise NoPicture
        found = [hwnd for hwnd, title in roms.mgba_windows()]
        if not found:
            raise NoPicture
        if self._window is None or self._window.hwnd.value not in found:
            if self._window is not None:
                self._window.close()
            self._window = Window(found[0])
        return self._window
