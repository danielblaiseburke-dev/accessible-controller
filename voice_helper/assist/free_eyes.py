"""Watches games where the hero walks freely, pixel by pixel (The Minish Cap), instead of square by square.

Two things differ from eyes.py. The view follows the hero but stops at the edges of a room, so the
hero isn't always in the middle and has to be found on the picture. And places are measured in pixels:
to the right and downwards from the picture's top left corner when the goal began.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field, replace

import numpy as np

from .eyes import REACH, SAME, SETTLED, Eyes

CELL = 8                    # pixels; the ground is remembered in squares of this size
# As the vision model numbers them. A hole is also deep water; "maybe" may turn out to be solid.
GROUND = ("free", "wall", "hole", "way_out", "maybe")
FEET = 6                    # the point somebody stands on, above the bottom of their box
AHEAD_S = 0.12              # the hero keeps walking while a picture is being looked at
FORGET_S = 0.4              # somebody not seen for this long isn't there (a hit makes characters flicker)
SAME_ONE = 28               # pixels somebody can have moved between two looks
SAME_THING = 14             # things stay where they are, but for a block being pushed
MISSED_S = 0.8              # a thing that should be in view but isn't seen for this long has gone
SOLID = frozenset(("block", "chest", "cracked", "dirt", "dust", "eye", "lever", "mushroom", "orb", "pot", "rock", "sign", "torch"))
VIEW = (4, 18, 236, 156)    # inside the picture's edges and below the hearts

_rng = np.random.default_rng(2)
_YS = _rng.integers(32, 160 - REACH - 8, 4000)          # not the hearts and items along the top
_XS = _rng.integers(REACH, 240 - REACH, 4000)
_AROUND = sorted(((x, y) for x in range(-REACH, REACH + 1) for y in range(-REACH, REACH + 1)),
                 key=lambda s: (max(abs(s[0]), abs(s[1])) > 6 and 0 not in s, abs(s[0]) + abs(s[1])))
_USUAL = sum(max(abs(x), abs(y)) <= 6 or 0 in (x, y) for x, y in _AROUND)      # the rest: knocked back slantwise


def drift(before: np.ndarray, now: np.ndarray, guess: tuple[int, int] = (0, 0)) -> tuple[int, int, float]:
    """How far the view moved between two pictures, slanting too: (right, down, how much agrees)."""
    a, b = before.astype(np.int16).sum(2), now.astype(np.int16).sum(2)
    here = b[_YS, _XS]
    useful = (abs(here - b[_YS, _XS + 1]) > 24) | (abs(here - b[_YS + 1, _XS]) > 24)
    ys, xs = _YS[useful][:700], _XS[useful][:700]
    if len(ys) < 40:
        return 0, 0, float((abs(here - a[_YS, _XS]) <= 18).mean())
    here = b[ys, xs]
    best = (-1.0, 0, 0, 0.0)
    for i, (dx, dy) in enumerate([guess, *_AROUND]):
        if i > _USUAL and best[3] >= SAME:
            break
        agree = float((abs(here - a[ys + dy, xs + dx]) <= 18).mean())
        best = max(best, (agree - 0.004 * (abs(dx) + abs(dy)), dx, dy, agree))
        if agree > 0.9:
            break
    return best[1:]


@dataclass(frozen=True)
class Someone:
    id: int
    kind: str               # "person" (or "man", "woman"...), "enemy", or "other" for a thing in the way
    x: float                # where they stand, in pixels
    y: float

    def is_kind(self, kind: str | None) -> bool:
        if kind is None or self.kind == "person":       # the model may not tell men from women
            return self.kind not in ("other", "enemy")
        return self.kind == kind


@dataclass(frozen=True)
class Thing:
    """A door, a pot, a switch... anything that doesn't walk, with the box around it."""
    id: int
    kind: str               # see deeds.NAMES
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def x(self) -> float:
        return (self.x0 + self.x1) / 2

    @property
    def y(self) -> float:
        return (self.y0 + self.y1) / 2


@dataclass(frozen=True)
class FreeState:
    x: float
    y: float
    found: bool             # the hero is in sight
    screen: str
    place: int
    others: tuple[Someone, ...] = ()
    things: tuple[Thing, ...] = ()
    hud: dict | None = None         # what hud.py read; None = it can't be read on this computer

    @property
    def enemies(self) -> list[Someone]:
        return [p for p in self.others if p.kind == "enemy"]


@dataclass
class Ground:
    """The ground seen so far. Cells never seen count as walls."""
    cells: dict[tuple[int, int], str] = field(default_factory=dict)
    closed: set[tuple[int, int]] = field(default_factory=set)       # turned out to be solid
    walked: set[tuple[int, int]] = field(default_factory=set)       # the hero has been there, whatever it looks like
    changes: int = 0

    def open(self, cx: int, cy: int) -> bool:
        """Worth trying to walk there."""
        return self.sure(cx, cy) or self.cells.get((cx, cy)) == "maybe" and (cx, cy) not in self.closed

    def sure(self, cx: int, cy: int) -> bool:
        return (cx, cy) in self.walked or self.cells.get((cx, cy)) == "free" and (cx, cy) not in self.closed


class FreeEyes(Eyes):
    people_every_s = 0.0        # in every look: enemies move all the time

    def __init__(self, grab, look):
        super().__init__(grab, look)
        self._map = Ground()
        self._hero: tuple[float, float] | None = None       # on the picture
        self._speed = (0.0, 0.0)            # over the ground, pixels a second
        self._hero_at = (0.0, 0.0, 0.0)     # over the ground, and when
        self._last_seen: dict[int, tuple[Someone, float]] = {}
        self._things: dict[int, tuple[Thing, float]] = {}
        self._hud: dict | None = None

    def state(self) -> FreeState:
        self._check()
        now = time.monotonic()
        with self._lock:
            x, y, when = self._hero_at
            found = self._hero is not None and now - when < FORGET_S
            ahead = min(AHEAD_S, now - when)
            return FreeState(x + self._speed[0] * ahead, y + self._speed[1] * ahead, found, self._screen or "walk",
                             self._place, tuple(p for p, seen in self._last_seen.values() if now - seen < FORGET_S),
                             tuple(t for t, _ in self._things.values()), self._hud)

    def map(self) -> Ground:
        return self._map

    def shut(self, x: float, y: float, step: tuple[int, int]) -> None:
        """Something solid is right there, although it didn't look like it."""
        cx, cy = round(x / CELL), round(y / CELL)
        with self._lock:
            for side in (-1, 0):
                if step[0]:
                    self._map.closed.add((cx + (1 if step[0] > 0 else -2), cy + side))
                if step[1]:
                    self._map.closed.add((cx + side, cy + (1 if step[1] > 0 else -2)))
            self._map.walked -= self._map.closed
            self._map.changes += 1

    def see(self, picture: np.ndarray) -> None:
        before = self.picture
        if before is None or np.array_equal(before, picture):
            dx, dy, agree = 0, 0, 1.0
        else:
            dx, dy, agree = drift(before, picture, self._going)
        with self._news:
            self.picture = picture
            if agree < SAME:
                if not self._lost:
                    self._lost, self._place = True, self._place + 1
                    self._last_seen.clear()
                    self._things.clear()
                self._still = 0
                return
            self._lost = False
            self._at = (self._at[0] + dx, self._at[1] + dy)
            self._going = (dx, dy)
            self._still = 0 if dx or dy else self._still + 1
            if self._still == SETTLED:
                self._news.notify_all()

    def _learn(self, seen: dict, at: tuple[int, int], on_square: bool) -> None:
        if seen["screen"] == self._maybe or not self._screen:
            self._screen = seen["screen"]
        self._maybe = seen["screen"]
        self._hud = seen.get("hud")
        if seen["screen"] != "walk":
            return
        now = time.monotonic()
        self._remember(np.asarray(seen["ground"]), at)
        others = []
        hero = None
        sure = len(seen["people"])
        for n, (kind, x0, y0, x1, y1) in enumerate([*seen["people"], *seen.get("perhaps", ())]):
            x, y = (x0 + x1) / 2 + at[0], y1 - FEET + at[1]
            if n >= sure and not self._just_seen(kind, x, y, now):
                continue
            if kind == "player":
                hero = hero or (x, y)
            else:
                others.append((kind, x, y))
        if hero:
            x, y, when = self._hero_at
            if self._hero is not None and 0 < now - when < FORGET_S:
                quick = [(a - b) / (now - when) for a, b in zip(hero, (x, y))]
                self._speed = tuple(0.0 if abs(v) < 20 else max(-110.0, min(110.0, v)) for v in quick)
            else:
                self._speed = (0.0, 0.0)
            self._map.walked |= {(int(hero[0] + i) // CELL, int(hero[1] + j) // CELL) for i in (-3, 3) for j in (-3, 3)}
            self._hero, self._hero_at = (hero[0] - at[0], hero[1] - at[1]), (*hero, now)
        self._recognise_free(others, now)
        if "things" in seen:
            self._recognise_things(seen["things"], at, now)

    def _recognise_things(self, found: list, at: tuple[int, int], now: float) -> None:
        """Things already known keep their number, also while the view has moved on."""
        for kind, *box in found:
            t = Thing(0, kind, box[0] + at[0], box[1] + at[1], box[2] + at[0], box[3] + at[1])
            same = min(((abs(o.x - t.x) + abs(o.y - t.y), i) for i, (o, seen) in self._things.items()
                        if o.kind == kind and seen != now), default=(99, 0))
            if same[0] > SAME_THING:
                same, self._next_id = (0, self._next_id), self._next_id + 1
            self._things[same[1]] = (replace(t, id=same[1]), now)
        left, top, right, bottom = VIEW

        def gone(t: Thing, seen: float) -> bool:
            in_view = left < t.x - at[0] < right and top < t.y - at[1] < bottom
            hidden = self._hero is not None and max(abs(t.x - self._hero_at[0]), abs(t.y - self._hero_at[1])) < 14
            return in_view and not hidden and now - seen > MISSED_S
        # What is out of view, or under the hero's feet, counts as seen: it can't be missed there.
        self._things = {i: (t, seen) for i, (t, seen) in self._things.items() if not gone(t, seen)}

    def _just_seen(self, kind: str, x: float, y: float, now: float) -> bool:
        """The model isn't sure of this one. Was somebody like that here a moment ago?"""
        if kind == "player":
            near = [self._hero_at] if self._hero is not None else []
        else:
            near = [(p.x, p.y, seen) for p, seen in self._last_seen.values() if (p.kind == "enemy") == (kind == "enemy")]
        return any(now - when < 1.0 and max(abs(a - x), abs(b - y)) <= SAME_ONE for a, b, when in near)

    def _remember(self, ground: np.ndarray, at: tuple[int, int]) -> None:
        """20 rows of 30 cells on the picture -> the cells of the ground, which rarely line up with them."""
        left, top = -(-at[0] // CELL), -(-at[1] // CELL)
        changed = False
        for cy in range(top, (at[1] + 160) // CELL):
            row = min(19, (cy * CELL + CELL // 2 - at[1]) // CELL)
            for cx in range(left, (at[0] + 240) // CELL):
                kind = GROUND[ground[row, min(29, (cx * CELL + CELL // 2 - at[0]) // CELL)]]
                if self._map.cells.get((cx, cy)) != kind:
                    self._map.cells[cx, cy] = kind
                    changed = True
        self._map.changes += changed

    def _recognise_free(self, others: list, now: float) -> None:
        old = {i: p for i, (p, seen) in self._last_seen.items() if now - seen < 2.0}
        near = sorted((abs(p.x - x) + abs(p.y - y) + (12 if p.kind != kind else 0), i, n)
                      for i, p in old.items() for n, (kind, x, y) in enumerate(others)
                      if (p.kind == "enemy") == (kind == "enemy"))
        names: dict[int, int] = {}
        for far, i, n in near:
            if far <= SAME_ONE and n not in names and i not in names.values():
                names[n] = i
        for n, (kind, x, y) in enumerate(others):
            if n not in names:
                names[n], self._next_id = self._next_id, self._next_id + 1
            self._last_seen[names[n]] = (Someone(names[n], kind, x, y), now)
        self._last_seen = {i: v for i, v in self._last_seen.items() if now - v[1] < 2.0}
