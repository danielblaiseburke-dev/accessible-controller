"""The two small vision models, in a program of their own.

They run in a separate low-priority process, so that a slow, stuck or crashed model can never hold
up the player's voice commands. The app sends it a picture (240 x 160, the console's own size) and
gets back what is in it.

  screen.onnx   what kind of screen this is, which way the player faces, and what each square is
  people.onnx   where the characters are, and what kind of person (D-FINE nano)

Games where the hero walks freely (The Minish Cap) have a folder of their own, with ground.onnx
instead of screen.onnx: the kind of screen, and what the ground is every 8 pixels.
Two more files there are used when they exist: things.onnx (doors, pots, switches...) and hud.npz
(what the game writes on the screen, see hud.py). The other games may have a things.onnx too: what
stands on each square (scene.THINGS).
"""

from __future__ import annotations

import json
import os
import struct
import subprocess
import sys
import threading
from pathlib import Path

import numpy as np

from . import hud
from . import scene
from .scene import CHARACTERS, SCREENS, SQUARES

PLACES, PEOPLE = "screen.onnx", "people.onnx"
GROUND = "ground.onnx"  # in place of PLACES
THINGS = "things.onnx"
# As that model numbers them.
THING_KINDS = ("block", "bush", "chest", "cracked", "dirt", "door", "dust", "eye", "hole", "item", "lever", "lily", "minecart",
               "mushroom", "orb", "portal", "pot", "rock", "shutdoor", "sign", "splittile", "sprout", "stairs", "switch",
               "torch", "vine", "whirlwind", "boss")
SURE_THING = 0.25
SURE_SQUARE = 0.6       # the same, for a thing on a square
FREE_CHARACTERS = ("player", "person", "enemy", "tiny_player")      # as that people model numbers them
FREE_SCREENS = ("walk", "talk", "other")
FLAG = "--ai-eyes"
W, H = 240, 160
SURE = 0.5              # how sure the model must be that somebody is there
PERHAPS = 0.25          # enough for somebody who was just seen there
UNSURE = 0.1            # a wall with at least this chance of being floor may be tried
TINY = (4, 23)          # pixels from the corner of tiny Link's bubble to his feet
FACES = (1, 2, 3, 4)    # down, up, left, right: the order the model numbers them


def ready(folder: str | Path, free: bool = False) -> bool:
    return all((Path(folder) / f).is_file() for f in (GROUND if free else PLACES, PEOPLE))


class Models:
    """The models themselves. Lives in the separate process (tests may use it directly)."""

    def __init__(self, folder: str | Path):
        import onnxruntime as ort
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = max(1, min(2, (os.cpu_count() or 2) // 2))
        opt.add_session_config_entry("session.intra_op.allow_spinning", "0")    # don't burn a core while waiting
        self.free = ready(folder, free=True)
        self.screen, self.people = (ort.InferenceSession(str(Path(folder) / f), opt, providers=["CPUExecutionProvider"])
                                    for f in (GROUND if self.free else PLACES, PEOPLE))
        things, words = Path(folder) / THINGS, Path(folder) / hud.FILE
        self.things = ort.InferenceSession(str(things), opt, providers=["CPUExecutionProvider"]) if things.is_file() else None
        self.hud = hud.Reader(words) if self.free and words.is_file() else None

    def look(self, picture: np.ndarray, people: bool) -> dict:
        x = picture.transpose(2, 0, 1)[None].astype(np.float32)
        if self.free:
            ground, screen = self.screen.run(None, {self.screen.get_inputs()[0].name: x})
            out = {"screen": FREE_SCREENS[int(screen[0].argmax())], "ground": ground[0].argmax(0).tolist()}
            if self.hud:
                out["hud"] = self.hud.read(picture)
                if "menu" in out["hud"]:
                    out["screen"] = "other"             # whatever the model thinks of it
            if self.things and out["screen"] == "walk":
                out["things"] = _things(*(o[0] for o in self.things.run(None, {self.things.get_inputs()[0].name: x})))
            if people:
                everybody = self._people(x, FREE_CHARACTERS, PERHAPS)
                out["people"] = [_full_size(b[:5]) for b in everybody if b[5] >= SURE]
                out["perhaps"] = [_full_size(b[:5]) for b in everybody if b[5] < SURE]
            return out
        squares, screen, face = self.screen.run(None, {self.screen.get_inputs()[0].name: x})
        out = {"screen": SCREENS[int(screen[0].argmax())], "face": FACES[int(face[0].argmax())],
               "squares": _squares(squares[0]).tolist()}
        if self.things and out["screen"] == "walk":
            out["things"] = _on_squares(self.things.run(None, {self.things.get_inputs()[0].name: x})[0][0])
        if people:
            out["people"] = [b[:5] for b in self._people(x, CHARACTERS, SURE)]
        return out

    def _people(self, x: np.ndarray, names: tuple[str, ...], least: float) -> list[tuple]:
        big = (x / 255).repeat(2, 2).repeat(2, 3)
        return _boxes(self.people.run(None, {self.people.get_inputs()[0].name: big})[0][0], names, least)


def _full_size(box: tuple[str, float, float, float, float]) -> tuple[str, float, float, float, float]:
    """Tiny Link is a dot under a bubble with his face: the hero stands where the dot is."""
    kind, x0, y0, x1, y1 = box
    if kind != "tiny_player":
        return box
    x, y = x0 + TINY[0], y0 + TINY[1]
    return ("player", x - 4, y - 8, x + 4, y)


def _squares(scores: np.ndarray) -> np.ndarray:
    """The kind of every square, as a number in SQUARES."""
    chance = np.exp(scores - scores.max(0))
    chance /= chance.sum(0)
    kind = chance.argmax(0)
    walk = chance[SQUARES.index("free")] + chance[SQUARES.index("grass")]
    shut = (kind == SQUARES.index("wall")) | (kind == SQUARES.index("water"))
    return np.where(shut & (walk > UNSURE), SQUARES.index("maybe"), kind)


def _on_squares(scores: np.ndarray) -> list[tuple[int, int, str]]:
    """(column, row, kind) of the things on the picture's squares."""
    chance = np.exp(scores - scores.max(0))
    chance /= chance.sum(0)
    kind, sure = chance.argmax(0), chance.max(0)
    return [(x, y, scene.THINGS[int(kind[y, x])]) for y, x in np.argwhere((kind > 0) & (sure > SURE_SQUARE)).tolist()]


def _boxes(rows: np.ndarray, names: tuple[str, ...] = CHARACTERS, least: float = SURE) -> list[tuple]:
    """(kind, left, top, right, bottom, how sure) in pixels; of boxes on top of each other only the surest."""
    kinds, sure = rows[:, 4:].argmax(1), rows[:, 4:].max(1)
    out: list[tuple] = []
    for i in np.argsort(-sure):
        if sure[i] < least:
            break
        cx, cy, w, h = rows[i, :4]
        box = (float(cx - w / 2) * W, float(cy - h / 2) * H, float(cx + w / 2) * W, float(cy + h / 2) * H)
        if all(_overlap(box, o[1:5]) < 0.6 for o in out):
            out.append((names[int(kinds[i])], *box, float(sure[i])))
    return out


def _things(heat: np.ndarray, where: np.ndarray) -> list[tuple]:
    """(kind, left, top, right, bottom). heat: how sure of each kind in every square of 8 pixels, highest only
    in the middle of a thing; where: right and down from that square's corner, then the logarithms of width
    and height, all counted in squares."""
    out: list[tuple] = []
    for k, y, x in sorted(np.argwhere(heat >= SURE_THING).tolist(), key=lambda f: -heat[tuple(f)]):
        cx, cy = x + where[0, y, x], y + where[1, y, x]
        w, h = np.exp(where[2:, y, x])
        box = tuple(float(v) * 8 for v in (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2))
        if all(_overlap(box, o[1:]) < 0.4 for o in out):
            out.append((THING_KINDS[k], *box))
    return out


def _overlap(a, b) -> float:
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    return w * h / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h)


def serve(folder: str) -> None:
    """The separate process: a picture in, an answer out, until the app closes the pipe."""
    source, sink = sys.stdin.buffer, sys.stdout.buffer
    models = Models(folder)
    models.look(np.zeros((H, W, 3), np.uint8), True)        # the first look is slow: get it over with
    send(sink, {"ready": True})
    while True:
        head = source.read(1)
        data = source.read(W * H * 3) if head else b""
        if len(data) < W * H * 3:
            return
        send(sink, models.look(np.frombuffer(data, np.uint8).reshape(H, W, 3), head == b"P"))


def send(sink, answer: dict) -> None:
    raw = json.dumps(answer).encode()
    sink.write(struct.pack("<I", len(raw)) + raw)
    sink.flush()


class BrainGone(Exception):
    """The vision program stopped."""


class Helper:
    """The app's side of a program that runs models: starts it and asks it questions, one at a time.
    Every question gets one answer. `flag` tells the app's own program which one to be."""

    def __init__(self, flag: str, folder: str | Path):
        command = [sys.executable] + ([] if getattr(sys, "frozen", False) else ["-m", "voice_helper"]) + [flag, str(folder)]
        extra: dict = {}
        if sys.platform == "win32":
            extra["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
        else:
            command = ["nice", "-n", "10", *command]
        self._lock = threading.Lock()
        self._p = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **extra)
        self._answer()

    def ask(self, question: bytes) -> dict:
        with self._lock:
            try:
                self._p.stdin.write(question)
                self._p.stdin.flush()
            except (OSError, ValueError) as exc:
                raise BrainGone from exc
            return self._answer()

    def _answer(self) -> dict:
        try:
            head = self._p.stdout.read(4)
            if len(head) == 4:
                size = struct.unpack("<I", head)[0]
                raw = self._p.stdout.read(size)
                if len(raw) == size:
                    return json.loads(raw)
        except (OSError, ValueError):
            pass
        raise BrainGone

    @property
    def alive(self) -> bool:
        return self._p.poll() is None

    def close(self) -> None:
        self._p.kill()
        self._p.wait()
        for pipe in (self._p.stdin, self._p.stdout):
            try:
                pipe.close()
            except OSError:
                pass


class Brain(Helper):
    """The vision program."""

    def __init__(self, folder: str | Path):
        super().__init__(FLAG, folder)

    def look(self, picture: np.ndarray, people: bool = True) -> dict:
        return self.ask((b"P" if people else b"S") + picture.tobytes())


assert len(SQUARES) == 11 and len(CHARACTERS) == 8
