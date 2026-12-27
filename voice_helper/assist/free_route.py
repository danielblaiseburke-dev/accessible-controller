"""Finds the way where the hero walks freely in eight directions (see free_eyes.py)."""

from __future__ import annotations

import heapq
import time

from .free_eyes import CELL, FreeState, Ground, Someone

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


def find(g: Ground, s: FreeState, target: Someone, reach: float) -> list[Point] | None:
    """Points (in cells) to walk along until the target is `reach` pixels away, straight ahead.
    [] = there already; None = no way."""
    others = [(p.x, p.y) for p in s.others if p.id != target.id]
    known: dict[Point, bool] = {}

    def free(p: Point) -> bool:
        if p not in known:
            x, y = p[0] * CELL, p[1] * CELL
            known[p] = (fits(g, p) and max(abs(x - target.x), abs(y - target.y)) >= min(ROOM, reach) - CELL / 2
                        and not any(max(abs(x - a), abs(y - b)) < ROOM for a, b in others))
        return known[p]

    goals = {(round((target.x - dx * reach) / CELL), round((target.y - dy * reach) / CELL)) for dx, dy in SIDES}
    goals = {p for p in goals if free(p)}
    if not goals:
        return None
    here = (round(s.x / CELL), round(s.y / CELL))
    # The hero may stand between cells or right beside a wall: start from any point close by.
    starts = [p for p in ((here[0] + i, here[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1))
              if fits(g, p) and max(abs(p[0] * CELL - s.x), abs(p[1] * CELL - s.y)) <= CELL]
    tx, ty = target.x / CELL, target.y / CELL

    def ahead(p: Point) -> float:
        return max(0.0, max(abs(p[0] - tx), abs(p[1] - ty)) - reach / CELL - 1)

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
