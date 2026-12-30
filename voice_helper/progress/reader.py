"""Reads the words on the game's picture, in a program of its own.

Two small open models (PP-OCR, Apache 2.0), which come with the app: one finds lines of text, one
reads them. Nothing here is taught on any game. They run in a separate low-priority process, so that
reading can never hold up the player's voice commands.
"""

from __future__ import annotations

import json
import struct
import subprocess
import sys
import threading
from pathlib import Path

import numpy as np

FILES = ("text_find.onnx", "text_read.onnx")
FLAG = "--read-screen"
W, H = 240, 160             # the console's own size
ZOOM = 2                    # the finder sees the picture this much bigger
CELL = 4                    # it is looked at in blocks of this many of its pixels
READ_H = 48                 # the reader wants lines this tall
SURE = 0.5
LINE_W = 320                # the reader's usual width; longer lines get more
FIND, FIND_ONLY = 255, 254  # in place of a number of boxes: find the lines first (and don't read them)

Box = tuple[int, int, int, int]


def ready(folder: str | Path) -> bool:
    return all((Path(folder) / f).is_file() for f in FILES)


class Models:
    """The models themselves. Lives in the separate process (tests may use it directly)."""

    def __init__(self, folder: str | Path):
        import onnxruntime as ort
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = opt.inter_op_num_threads = 1
        opt.add_session_config_entry("session.intra_op.allow_spinning", "0")    # don't burn a core while waiting
        self.find, self.read = (ort.InferenceSession(str(Path(folder) / f), opt, providers=["CPUExecutionProvider"])
                                for f in FILES)
        letters = self.read.get_modelmeta().custom_metadata_map["character"].splitlines()
        self.letters = ["", *letters, " "]

    def text(self, picture: np.ndarray) -> list[str]:
        """The lines of text on the picture, top to bottom."""
        return [t for t in (self._line(picture, box) for box in self.boxes(picture)) if t]

    def boxes(self, picture: np.ndarray) -> list[tuple[int, int, int, int]]:
        """(left, top, right, bottom) of every line of text, in the console's pixels."""
        big = picture.repeat(ZOOM, 0).repeat(ZOOM, 1).astype(np.float32)[:, :, ::-1] / 255
        x = (big - (0.485, 0.456, 0.406)) / (0.229, 0.224, 0.225)
        found = self.find.run(None, {"x": x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0] > 0.3
        cells = found.reshape(H * ZOOM // CELL, CELL, W * ZOOM // CELL, CELL).any((1, 3))
        size = CELL / ZOOM
        out = []
        for top, left, bottom, right in _islands(cells):
            if (right - left) * size < 12:
                continue
            # the finder marks the heart of a line: the letters stick out around it, a thin first letter most
            out.append((max(0, int(left * size) - 10), max(0, int(top * size) - 3),
                        min(W, int(right * size) + 5), min(H, int(bottom * size) + 3)))
        return sorted(out, key=lambda b: (b[1] // 8, b[0]))

    def _line(self, picture: np.ndarray, box: tuple[int, int, int, int]) -> str:
        left, top, right, bottom = box
        line = picture[top:bottom, left:right, ::-1]
        width = max(16, round((right - left) * READ_H / (bottom - top)))
        x = _stretched(_stretched(line, width, 1), READ_H, 0) / 127.5 - 1
        full = np.zeros((READ_H, max(LINE_W, width), 3), np.float32)
        full[:, :width] = x
        scores = self.read.run(None, {"x": full.transpose(2, 0, 1)[None]})[0][0]
        best, sure = scores.argmax(1), scores.max(1)
        keep = (best > 0) & np.append(True, best[1:] != best[:-1])
        if not keep.any() or sure[keep].mean() < SURE:
            return ""
        return "".join(self.letters[i] for i in best[keep]).strip()


def _stretched(picture: np.ndarray, size: int, axis: int) -> np.ndarray:
    """One side of the picture made longer or shorter, smoothly: what Pillow's BILINEAR does, which the phone
    app doesn't have."""
    before = picture.shape[axis]
    scale = before / size
    reach = max(1.0, scale)
    middle = (np.arange(size) + 0.5) * scale
    weight = np.maximum(0, 1 - abs(np.arange(before) + 0.5 - middle[:, None]) / reach)
    weight = (weight / weight.sum(1, keepdims=True)).astype(np.float32)
    return np.rint(np.moveaxis(np.tensordot(weight, picture.astype(np.float32), (1, axis)), 0, axis))


def _islands(cells: np.ndarray) -> list[tuple[int, int, int, int]]:
    """Groups of touching cells: (top, left, bottom, right), the last two just outside."""
    left_over = {(int(y), int(x)) for y, x in zip(*np.nonzero(cells))}
    out = []
    while left_over:
        todo = [left_over.pop()]
        ys, xs = [todo[0][0]], [todo[0][1]]
        while todo:
            y, x = todo.pop()
            for n in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if n in left_over:
                    left_over.remove(n)
                    todo.append(n)
                    ys.append(n[0])
                    xs.append(n[1])
        out.append((min(ys), min(xs), max(ys) + 1, max(xs) + 1))
    return out


def serve(folder: str) -> None:
    """The separate process: a picture in, its lines of text out, until the app closes the pipe.
    Before each picture: how many places to read, and those places; or FIND or FIND_ONLY."""
    source, sink = sys.stdin.buffer, sys.stdout.buffer
    models = Models(folder)
    while True:
        head = source.read(1)
        count = head[0] if head and head[0] < FIND_ONLY else 0
        spots = source.read(4 * count)
        data = source.read(W * H * 3) if head else b""
        if len(data) < W * H * 3:
            return
        picture = np.frombuffer(data, np.uint8).reshape(H, W, 3)
        boxes = [tuple(spots[i:i + 4]) for i in range(0, 4 * count, 4)] if head[0] < FIND_ONLY else models.boxes(picture)
        raw = json.dumps([["" if head[0] == FIND_ONLY else models._line(picture, b), *b] for b in boxes]).encode()
        sink.write(struct.pack("<I", len(raw)) + raw)
        sink.flush()


class ReaderGone(Exception):
    """The reading program stopped."""


class Reader:
    """The app's side: starts the reading program and shows it pictures, one at a time."""

    def __init__(self, folder: str | Path):
        command = [sys.executable] + ([] if getattr(sys, "frozen", False) else ["-m", "voice_helper"]) + [FLAG, str(folder)]
        extra: dict = {}
        if sys.platform == "win32":
            extra["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
        else:
            command = ["nice", "-n", "10", *command]
        self._lock = threading.Lock()
        self._p = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **extra)

    def __call__(self, picture: np.ndarray) -> list[str]:
        return [t for t, *_ in self.lines(picture) if t]

    def lines(self, picture: np.ndarray, boxes: list[Box] | None = None,
              read: bool = True) -> list[tuple[str, int, int, int, int]]:
        """(text, left, top, right, bottom) of every line of text; or only of what is in these places.
        read=False: only where they are, which is quicker."""
        if boxes is not None and not boxes:
            return []
        ask = bytes([FIND if read else FIND_ONLY]) if boxes is None else bytes([len(boxes)]) + b"".join(bytes(b) for b in boxes)
        return [tuple(line) for line in self._ask(ask + picture.tobytes())]

    def _ask(self, question: bytes) -> list:
        with self._lock:
            try:
                self._p.stdin.write(question)
                self._p.stdin.flush()
                head = self._p.stdout.read(4)
                if len(head) == 4:
                    size = struct.unpack("<I", head)[0]
                    raw = self._p.stdout.read(size)
                    if len(raw) == size:
                        return json.loads(raw)
            except (OSError, ValueError):
                pass
            raise ReaderGone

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
