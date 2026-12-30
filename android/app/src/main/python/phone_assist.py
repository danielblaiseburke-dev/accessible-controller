"""AI Assist on the phone: the same code as in the Windows app (voice_helper/assist), with the phone's
picture, buttons and models in place of the mGBA window, the virtual controller and the helper programs.

`host` is core/AssistHost.java. The picture is all there is to know about the game: never its memory.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import onnxruntime

from voice_helper.assist import brain, session
from voice_helper.assist.capture import H, W, NoPicture
from voice_helper.assist.speech import phrases
from voice_helper.progress import reader as reading

GAMES = {"pokemon": False, "minish": True}      # the folder with a game's models -> the hero walks freely


class Pad:
    """What the runners press. Belongs to one sentence: worth nothing once the player has taken over."""

    def __init__(self, host):
        self._guest, self._tap_ms = host.guest(), host.tapMs()

    def hold(self, button: str) -> None:
        self._guest.hold(button)

    def release(self, button: str) -> None:
        self._guest.release(button)

    def tap(self, button: str) -> None:
        self._guest.tap(button, self._tap_ms)

    def change(self, press: set[str], release: set[str]) -> None:
        self._guest.change("+".join(sorted(press)), "+".join(sorted(release)))


class Eyes:
    """The vision models, here in the app itself. They run in the phone's low-priority threads."""

    alive = True

    def __init__(self, folder: Path):
        self._models, self._one = brain.Models(folder), threading.Lock()
        self.look(np.zeros((H, W, 3), np.uint8))        # the first look is slow: get it over with

    def look(self, picture: np.ndarray, people: bool = True) -> dict:
        with self._one:
            return self._models.look(picture, people)

    def close(self) -> None:
        pass


class Words:
    """Reads the menus: the same questions as reading.Reader, without a program of its own."""

    alive = True

    def __init__(self, folder: Path):
        self._models, self._one = reading.Models(folder), threading.Lock()

    def lines(self, picture: np.ndarray, boxes=None, read: bool = True) -> list[tuple]:
        with self._one:
            boxes = self._models.boxes(picture) if boxes is None else boxes
            return [(self._models._line(picture, b) if read else "", *b) for b in boxes]

    def close(self) -> None:
        pass


def _combos(text: str) -> dict:
    """The player's own combos from the Controls page, the way free_runner.saved_combos wants them."""
    out = {}
    for c in json.loads(text):
        steps = [SimpleNamespace(buttons=tuple(buttons), ms=ms) for buttons, ms in c["steps"]]
        if any({"A", "B", "START", "BACK"} <= set(st.buttons) for st in steps):
            continue                    # restarts the console: never
        every = tuple(dict.fromkeys(b for st in steps for b in st.buttons))
        out[len(out)] = SimpleNamespace(own=True, mode="hold" if c["hold"] else "sequence", steps=steps, buttons=every)
    return out


class Session(session.AssistSession):
    def __init__(self, host, folder: str, game: str, word: str):
        self._host, self._folder, self._game = host, Path(folder), game
        cfg = SimpleNamespace(assist_word=word, assist_free=GAMES[game], sample_rate=16000, combos=_combos(str(host.combos())), tap_ms=host.tapMs())
        super().__init__(SimpleNamespace(
            cfg=cfg, pad=None, settings_file=self._folder / "settings.json", model_path=str(self._folder / "reading" / "x"),
            bus=SimpleNamespace(publish=lambda kind, what: host.say(what["state"], what["text"])),
            diag=SimpleNamespace(event=lambda kind, **what: host.log(kind, json.dumps(what, default=str)))))

    @property
    def _reading(self) -> bool:
        return self.__dict__["reading"]

    @_reading.setter
    def _reading(self, on: bool) -> None:
        self.__dict__["reading"] = on
        if self.engine.pad is not None:
            self.engine.pad._guest.reading(on)          # "a" and "b" only turn the page then

    def listen(self) -> None:
        self.cancel()
        self.engine.pad = Pad(self._host)
        super().listen()

    def sentence(self, fixed: str, free: str) -> None:
        """What was said after the assist word: as one of our sentences, and word for word."""
        if free:
            self.heard("free", free)
        self.heard("final", fixed)

    def grab(self) -> np.ndarray:
        data = self._host.picture()
        if data is None:
            raise NoPicture("I can't see the game right now")
        return np.frombuffer(bytes(data), np.uint8).reshape(H, W, 3)

    def _ready(self):
        with self._connecting:
            if self._brain is None:
                models = self._folder / self._game
                if not brain.ready(models, GAMES[self._game]):
                    raise NoPicture("This app doesn't have AI Assist's picture files yet")
                self._brain = Eyes(models)
            return self.grab, self._brain.look

    def _words(self):
        with self._connecting:
            here = self._folder / "reading"
            if self._reader is None and reading.ready(here):
                self._reader = Words(here)
            return self._reader


def start(host, folder: str, game: str, word: str) -> Session:
    """Everything ready, so that the first sentence doesn't wait for it."""
    onnxruntime.host = host
    s = Session(host, folder, game, word)
    try:
        s._ready()
        if not GAMES[game]:
            s._words()              # only Pokémon's menus are read
    except NoPicture as exc:
        host.log("assist", str(exc))
    return s


def sentences(game: str, word: str) -> str:
    """The sentences to listen for, one a line."""
    return "\n".join(phrases(word, GAMES[game]))
