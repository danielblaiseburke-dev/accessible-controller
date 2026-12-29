"""Finds the way where the hero walks freely in eight directions (see free_eyes.py)."""

from __future__ import annotations

import heapq
import time

from .free_eyes import CELL, SOLID, FreeState, Ground, Someone

WAYS = [(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1) if x or y]
SIDES = ((0, 1), (0, -1), (-1, 0), (1, 0))
ROOM = 15               # pixels kept from others while walking past
TIGHT_COST = 0.6        # beside a wall: allowed, but the middle of the path is better
MAYBE_COST = 4.0        # where it may be solid: only when the way round is much longer
BREATHE_EVERY = 60

Point = tuple[int, int]


def fits(g: Ground, p: Point) -> bool:
    """Can the hero stand at this corner of four cells (16 x 16 pixels)?"""
    x, y = p
    return g.open(x - 1, y - 1) and g.open(x, y - 1) and g.open(x - 1, y) and g.open(x, y)


def surely_fits(g: Ground, p: Point) -> bool:
    x, y = p
    return g.sure(x - 1, y - 1) and g.sure(x, y - 1) and g.sure(x - 1, y) and g.sure(x, y)


class _Over:
    """The ground, with one box in it that can be walked on for sure."""

    def __init__(self, g: Ground, box: tuple[float, float, float, float]):
        self.g = g
        self.box = (box[0] // CELL, box[1] // CELL, (box[2] - 1) // CELL, (box[3] - 1) // CELL)

    def _in(self, cx: int, cy: int) -> bool:
        return self.box[0] <= cx <= self.box[2] and self.box[1] <= cy <= self.box[3]

    def open(self, cx: int, cy: int) -> bool:
        return self._in(cx, cy) or self.g.open(cx, cy)

    def sure(self, cx: int, cy: int) -> bool:
        return self._in(cx, cy) or self.g.sure(cx, cy)


def find(g: Ground, s: FreeState, target: Someone, reach: float) -> list[Point] | None:
    """Points (in cells) to walk along until the target is `reach` pixels away, straight ahead.
    [] = there already; None = no way."""
    goals = {(round((target.x - dx * reach) / CELL), round((target.y - dy * reach) / CELL)) for dx, dy in SIDES}
    return walk(g, s, goals, target, min(ROOM, reach) - CELL / 2)


def walk(g: Ground, s: FreeState, goals: set[Point], keep_off: Someone | None = None, room: float = 0.0,
         inside: tuple[float, float, float, float] | None = None) -> list[Point] | None:
    """The way to the nearest of these points. `inside`: a box to walk on, whatever it looks like."""
    others = [(p.x, p.y) for p in s.others if keep_off is None or p.id != keep_off.id]
    # Things to walk round, also where the ground looks free (a bush or a whirlwind isn't in the way for long).
    solid = [(t.x0 - 5, t.y0 - 4, t.x1 + 5, t.y1 + 4) for t in s.things
             if t.kind in SOLID and inside != (t.x0, t.y0, t.x1, t.y1)]
    if inside:
        g = _Over(g, inside)
    known: dict[Point, bool] = {}

    def free(p: Point) -> bool:
        if p not in known:
            x, y = p[0] * CELL, p[1] * CELL
            known[p] = (fits(g, p) and (keep_off is None or max(abs(x - keep_off.x), abs(y - keep_off.y)) >= room)
                        and not any(max(abs(x - a), abs(y - b)) < ROOM for a, b in others)
                        and not any(x0 < x < x1 and y0 < y < y1 for x0, y0, x1, y1 in solid))
        return known[p]

    goals = {p for p in goals if free(p)}
    if not goals:
        return None
    here = (round(s.x / CELL), round(s.y / CELL))
    # The hero may stand between cells or right beside a wall: start from any point close by.
    starts = [p for p in ((here[0] + i, here[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1))
              if fits(g, p) and max(abs(p[0] * CELL - s.x), abs(p[1] * CELL - s.y)) <= CELL]
    left, right = min(x for x, _ in goals), max(x for x, _ in goals)
    top, bottom = min(y for _, y in goals), max(y for _, y in goals)

    def ahead(p: Point) -> float:
        return max(left - p[0], p[0] - right, top - p[1], p[1] - bottom, 0)

    best = {p: (abs(p[0] * CELL - s.x) + abs(p[1] * CELL - s.y)) / CELL for p in starts}
    came: dict[Point, Point] = {}
    queue = [(c + ahead(p), c, p) for p, c in best.items()]
    heapq.heapify(queue)
    looked = 0
    while queue:
        _, cost, p = heapq.heappop(queue)
        if cost > best[p]:
            continue
        looked += 1
        if looked % BREATHE_EVERY == 0:
            time.sleep(0.0001)              # the voice goes first
        if p in goals:
            path = [p]
            while p in came:
                p = came[p]
                path.append(p)
            return path[::-1]
        for dx, dy in WAYS:
            q = (p[0] + dx, p[1] + dy)
            if not free(q) or (dx and dy and not (free((q[0], p[1])) and free((p[0], q[1])))):
                continue
            c = cost + (1.42 if dx and dy else 1.0)
            c += TIGHT_COST * (not all(fits(g, (q[0] + i, q[1] + j)) for i, j in SIDES))
            c += MAYBE_COST * (not surely_fits(g, q))
            if c < best.get(q, 1e9):
                best[q], came[q] = c, p
                heapq.heappush(queue, (c + ahead(q), c, q))
    return None


def choose(g: Ground, s: FreeState, wanted: list[Someone], side: str | None, reach: float) -> Someone | None:
    """The one meant: on the side asked for, and the quickest to get to."""
    way = {"left": (-1, 0), "right": (1, 0), "up": (0, -1), "down": (0, 1)}.get(side or "")
    found = []
    for p in wanted:
        if way and (p.x - s.x) * way[0] + (p.y - s.y) * way[1] <= 0:
            continue
        path = find(g, s, p, reach)
        if path is not None:
            found.append((len(path), p.id, p))
    return min(found, key=lambda f: f[:2])[2] if found else None
