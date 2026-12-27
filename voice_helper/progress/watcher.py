"""Notices in the game's picture that the player found something.

The picture is looked at a few times a second, which costs next to nothing. It is only read when
it holds still and shows something new, as a message or a menu does.
"""

from __future__ import annotations

import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

import numpy as np

from ..assist.capture import NoPicture, Window
from . import catalogue_for, spotted
from .reader import Reader, ReaderGone, ready

LOOK_S = 0.2
STILL = 0.90            # this much of the picture unchanged between two looks: not walking
NEW_PIXELS = 100        # changed since it was last read: about two letters
READ_EVERY_S = 0.6      # while there are words on the screen
PLAIN_EVERY_S = 1.5     # while there are none
BOX_EVERY_S = 0.2       # while a message box is up: the player may press it away at once
AWAY_S = 2.0            # the game isn't in front


class Watcher:
    def __init__(self, engine, folder: Path):
        """engine.found(ids) is told what was seen. folder: where the reading models are."""
        self.engine, self.folder = engine, folder
        self.connect: Callable[[], Callable[[], np.ndarray]] = self._connect        # tests replace this
        self.seen_text: list[str] = []
        self._window: Window | None = None
        self._reader: Reader | None = None
        self._before: np.ndarray | None = None
        self._read: np.ndarray | None = None
        self._read_at = 0.0
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread is None and ready(self.folder):
            thread = threading.Thread(target=self._run, daemon=True, name="game-progress")
            thread.start()
            self._thread = thread       # only now: the app may be closing at this very moment

    def close(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(2)
        if self._reader is not None:
            self._reader.close()
            self._reader = None

    def _run(self) -> None:
        while not self._stop.is_set():
            wait = AWAY_S
            try:
                if catalogue_for((self.engine.profile or {}).get("config")) is not None:
                    self.look(self.connect()())
                    wait = LOOK_S
            except NoPicture:
                self._before = None
            except ReaderGone:
                self._reader = None
                wait = 30.0
            except Exception as exc:        # never more than a missed message
                self.engine.diag.event("progress_error", error=repr(exc))
                wait = 30.0
            self._stop.wait(wait)

    def look(self, picture: np.ndarray, now: float | None = None) -> None:
        now = time.monotonic() if now is None else now
        before, self._before = self._before, picture
        if before is None or (before == picture).all(2).mean() < STILL:
            return
        if self._read is not None and (self._read != picture).any(2).sum() < NEW_PIXELS:
            return
        every = BOX_EVERY_S if _box(picture) else READ_EVERY_S if self.seen_text else PLAIN_EVERY_S
        if now - self._read_at < every - 0.01:
            return
        if self._reader is None:
            self._reader = Reader(self.folder)
        self._read, self._read_at = picture, now
        profile = self.engine.profile
        self.seen_text = self._reader(picture)
        cat = catalogue_for((profile or {}).get("config"))
        found = spotted(cat, self.seen_text) if cat else set()
        if found and profile["id"] == (self.engine.profile or {}).get("id"):
            self.engine.found(profile["id"], found)

    def _connect(self) -> Window:
        from .. import roms
        if sys.platform != "win32":
            raise NoPicture
        open_now = [hwnd for hwnd, _ in roms.mgba_windows()]
        if not open_now:
            raise NoPicture
        if self._window is None or self._window.hwnd.value not in open_now:
            if self._window is not None:
                self._window.close()
            self._window = Window(open_now[0])
        return self._window


def _box(picture: np.ndarray) -> bool:
    """A wide dark area with something bright in it, as a message box has."""
    light = picture.max(2)
    rows = (light < 40).mean(1) > 0.5
    return 14 <= int(rows.sum()) <= 60 and int((light[rows] > 150).sum()) > NEW_PIXELS
