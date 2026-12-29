"""Watches the game's picture and keeps a small map of what has been seen.

Two speeds: every picture is compared with the one before, which shows how far the player has walked
(cheap, about 60 times a second); the vision models (brain.py) then say what is in it, as often as
they can keep up.
"""

from __future__ import annotations

import math
import threading
import time
from collections.abc import Callable

import numpy as np

from .scene import CHARACTERS, DOWN, LEFT, RIGHT, SQUARES, UP, Map, Person, State

SQUARE = 16                     # pixels
HOME_X, HOME_Y = 112, 72        # the player's square on the picture
REACH = 12                      # the furthest the picture can scroll between two looks
SAME = 0.35                     # less of the picture than this recognised again: another place
LOOK_EVERY_S = 1 / 60
PEOPLE_EVERY_S = 0.15
SETTLED = 4                     # looks without movement before the player stands still

_rng = np.random.default_rng(1)
_YS = _rng.integers(REACH, 160 - REACH, 6000)
_XS = _rng.integers(REACH, 240 - REACH, 6000)
_away = (abs(_XS - 120) > 18) | (abs(_YS - 74) > 22)      # not the player, who stays put in the middle
_YS, _XS = _YS[_away], _XS[_away]
_SHIFTS = [(0, 0)] + [s for d in range(1, REACH + 1) for s in ((d, 0), (-d, 0), (0, d), (0, -d))]
_CORNERS = [(x * i, y * (d - x)) for d in range(2, REACH + 1) for x in range(1, d) for i, y in ((1, 1), (1, -1), (-1, 1), (-1, -1))]


def scroll(before: np.ndarray, now: np.ndarray) -> tuple[int, int, float]:
    """How far the view moved between two pictures: (right, down, how much of the picture agrees)."""
    a, b = before.astype(np.int16).sum(2), now.astype(np.int16).sum(2)
    here = b[_YS, _XS]
    useful = (abs(here - b[_YS, _XS + 1]) > 24) | (abs(here - b[_YS + 1, _XS]) > 24)     # plain areas say nothing
    ys, xs = _YS[useful][:1200], _XS[useful][:1200]
    if len(ys) < 40:
        return 0, 0, float((abs(here - a[_YS, _XS]) <= 18).mean())
    here = b[ys, xs]
    best = (-1.0, 0, 0, 0.0)
    for shifts in (_SHIFTS, _CORNERS):      # corners are rare: the end of one step and the start of the next
        for dx, dy in shifts:
            agree = float((abs(here - a[ys + dy, xs + dx]) <= 18).mean())
            best = max(best, (agree - 0.004 * (abs(dx) + abs(dy)), dx, dy, agree))
            if best[3] > 0.97:
                break
        if best[3] >= SAME:
            break
    return best[1:]


class Eyes:
    """state() and map() for whoever carries out a goal."""
    people_every_s = PEOPLE_EVERY_S

    def __init__(self, grab: Callable[[], np.ndarray], look: Callable[[np.ndarray, bool], dict]):
        """grab() gives the game's picture now; look(picture, people?) is Brain.look."""
        self.grab, self.look = grab, look
        self.picture: np.ndarray | None = None
        self.error: Exception | None = None
        self._map = Map()
        self._lock = threading.Lock()
        self._news = threading.Condition(self._lock)
        self._stop = threading.Event()
        self._at = (0, 0)               # pixels walked since the start
        self._going = (0, 0)
        self._still = 0
        self._place = 0
        self._lost = False
        self._settled = False           # the screen is known and, when walking, so is where everything stands
        self._screen, self._maybe = "", ""
        self._face = 0
        self._people: tuple[Person, ...] = ()
        self._next_id = 1
        self._threads = [threading.Thread(target=self._guard, args=(f,), daemon=True, name=n)
                         for f, n in ((self._watch, "ai-eyes"), (self._think, "ai-brain"))]

    # ---- for the goal ------------------------------------------------------------------
    def start(self, wait_s: float = 3.0) -> "Eyes":
        """Returns once the player stands still and has been looked at properly."""
        for t in self._threads:
            t.start()
        until = time.monotonic() + wait_s
        with self._news:
            while self.error is None and not self._settled:
                if not self._news.wait(max(0.0, until - time.monotonic())) and time.monotonic() >= until:
                    break
        self._check()
        return self

    def close(self) -> None:
        self._stop.set()

    def _check(self) -> None:
        if self.error is not None:
            raise self.error

    def state(self) -> State:
        self._check()
        with self._lock:
            x, y = self._square()
            moving = self._still < SETTLED
            face = {(1, 0): RIGHT, (-1, 0): LEFT, (0, 1): DOWN, (0, -1): UP}.get(self._going, 0) if moving else 0
            return State(x, y, face or self._face, moving, self._screen or "walk", self._place, self._people)

    def map(self) -> Map:
        return self._map

    @property
    def lost(self) -> bool:
        """The picture is still jumping: a door, or a battle about to begin."""
        return self._lost

    def shut(self, x: int, y: int, direction: int) -> None:
        """That step didn't work: don't try it again."""
        with self._lock:
            self._map.closed.add((x, y, direction))
            self._map.changes += 1

    def _square(self) -> tuple[int, int]:
        """The square the player is on or walking onto."""
        def one(px: int, way: int) -> int:
            if way > 0:
                return math.ceil((px - 1) / SQUARE)
            return math.floor((px + 1) / SQUARE) if way < 0 else round(px / SQUARE)
        return one(self._at[0], self._going[0]), one(self._at[1], self._going[1])

    # ---- watching ----------------------------------------------------------------------
    def _guard(self, work) -> None:
        try:
            work()
        except Exception as exc:
            with self._news:
                self.error = self.error or exc
                self._news.notify_all()

    def _watch(self) -> None:
        while not self._stop.is_set():
            began = time.monotonic()
            self.see(self.grab())
            self._stop.wait(max(0.001, LOOK_EVERY_S - (time.monotonic() - began)))

    def see(self, picture: np.ndarray) -> None:
        """One picture: how far has the player walked?"""
        before = self.picture
        if before is None:
            self.picture = picture
            return
        if np.array_equal(before, picture):
            dx, dy, agree = 0, 0, 1.0
        else:
            dx, dy, agree = scroll(before, picture)
        with self._news:
            self.picture = picture
            if agree < SAME:
                if not self._lost:
                    self._lost = True
                    self._place += 1
                self._still = 0
                return
            self._lost = False
            if dx or dy:
                self._at = (self._at[0] + dx, self._at[1] + dy)
                self._going = (int(np.sign(dx)), int(np.sign(dy)))
                self._still = 0
            else:
                self._still += 1
                if self._still == SETTLED:      # standing still is always exactly on a square
                    self._at = tuple(round(v / SQUARE) * SQUARE for v in self._at)
                    self._face = {(1, 0): RIGHT, (-1, 0): LEFT, (0, 1): DOWN, (0, -1): UP}.get(self._going, self._face)
                    self._going = (0, 0)
                    self._news.notify_all()

    # ---- the vision models ---------------------------------------------------------------
    def _think(self) -> None:
        last_people = 0.0
        while not self._stop.is_set():
            with self._lock:
                picture, at, place, still = self.picture, self._at, self._place, self._still
            if picture is None:
                self._stop.wait(0.005)
                continue
            began = time.monotonic()
            people = began - last_people >= self.people_every_s
            if people:
                last_people = began
            seen = self.look(picture, people)
            with self._news:
                if place == self._place:
                    known = self._maybe == seen["screen"]
                    self._learn(seen, at, still >= 1 and at[0] % SQUARE == 0 and at[1] % SQUARE == 0)
                    if known and (self._screen != "walk" or (people and still >= SETTLED)):
                        self._settled = True
                        self._news.notify_all()
            self._stop.wait(max(0.001, 0.03 - (time.monotonic() - began)))

    def _learn(self, seen: dict, at: tuple[int, int], on_square: bool) -> None:
        if seen["screen"] == self._maybe or not self._screen:     # twice in a row, so that a flicker doesn't count
            self._screen = seen["screen"]
        self._maybe = seen["screen"]
        if seen["screen"] != "walk":
            return
        if on_square:
            self._face = seen["face"]
            cx, cy = at[0] // SQUARE, at[1] // SQUARE
            fresh = {(cx + i - 7, cy + j - 5): SQUARES[k] for j, row in enumerate(seen["squares"]) for i, k in enumerate(row)}
            fresh[(cx, cy)] = "free" if fresh[(cx, cy)] != "grass" else "grass"
            if any(self._map.squares.get(k) != v for k, v in fresh.items()):
                self._map.squares.update(fresh)
                self._map.changes += 1
            if "things" in seen:
                things = {(cx + i - 7, cy + j - 5): kind for i, j, kind in seen["things"]}
                for j in range(11):
                    for i in range(15):
                        spot = (cx + i - 7, cy + j - 5)
                        if spot != (cx, cy):                # the player hides what is under them
                            if spot in things:
                                self._map.things[spot] = things[spot]
                            else:
                                self._map.things.pop(spot, None)
        if "people" in seen:
            self._people = self._recognise([p for p in seen["people"] if not _is_player(p)], at)

    def _recognise(self, boxes: list, at: tuple[int, int]) -> tuple[Person, ...]:
        """Boxes on the picture -> people on squares, each keeping their number between looks."""
        old = list(self._people)
        out = []
        for kind, x0, y0, x1, y1 in boxes:
            foot = y1 if y1 < 157 else y0 + 21          # standing half below the picture
            px, py = (x0 + x1) / 2 - 8 - HOME_X + at[0], foot - 16 - HOME_Y + at[1]
            x, y = round(px / SQUARE), round(py / SQUARE)
            was = (x, y)
            if abs(px - x * SQUARE) > 4:                # between two squares: walking
                was = (x + (1 if px > x * SQUARE else -1), y)
            elif abs(py - y * SQUARE) > 5:
                was = (x, y + (1 if py > y * SQUARE else -1))
            near = [p for p in old if abs(p.x - x) + abs(p.y - y) <= 2]
            if near:
                same = min(near, key=lambda p: (abs(p.x - x) + abs(p.y - y), p.kind != kind))
                old.remove(same)
                number = same.id
            else:
                number, self._next_id = self._next_id, self._next_id + 1
            out.append(Person(number, kind, x, y, was))
        return tuple(out)


def _is_player(box) -> bool:
    kind, x0, y0, x1, y1 = box
    return abs((x0 + x1) / 2 - 120) < 7 and abs(y1 - 88) < 12


assert CHARACTERS[0] == "player"
