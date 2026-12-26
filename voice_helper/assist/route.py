"""Finds the way to a person, following the game's own walking rules: walls, heights, one-way
edges, ledges, people in the way. Avoids doors, water and (when it can) tall grass."""

from __future__ import annotations

import heapq
import time
from dataclasses import dataclass

from .firered import DOWN, LEFT, RIGHT, STEP, UP, Map, Person, State

# Tile behaviours (numbers from the game).
GRASS = {0x02, 0xD1}
WATER = {0x10, 0x11, 0x12, 0x13, 0x15, 0x1A, 0x1B}
CARRIED = set(range(0x40, 0x48)) | set(range(0x50, 0x59)) | {0x23, 0x26, 0x27, 0x66}   # slides, currents, spinners, ice
WARPS = set(range(0x60, 0x72))
COUNTER = 0x80
LEDGE = {0x38: RIGHT, 0x39: LEFT, 0x3A: UP, 0x3B: DOWN}
NO_ENTRY = {   # a side of the square that can't be crossed, either way
    RIGHT: {0x30, 0x34, 0x36}, LEFT: {0x31, 0x35, 0x37}, UP: {0x32, 0x34, 0x35}, DOWN: {0x33, 0x36, 0x37}}
OPPOSITE = {UP: DOWN, DOWN: UP, LEFT: RIGHT, RIGHT: LEFT}

GRASS_COST = 4.0
TURN_COST = 0.1
BREATHE_EVERY = 40      # squares looked at before letting other threads (the voice) go first


@dataclass(frozen=True)
class Route:
    steps: tuple[int, ...]      # directions, one per square
    face: int                   # which way to look once there
    cost: float


def _levels_meet(a: int, b: int) -> bool:
    return a == 0 or b == 0 or a == b


def spots(m: Map, target: Person) -> dict[tuple[int, int], int]:
    """Squares from which the player can talk to this person -> which way to face there."""
    out = {}
    for d, (dx, dy) in STEP.items():
        out[(target.x - dx, target.y - dy)] = d
        if m.behaviour(target.x - dx, target.y - dy) == COUNTER:      # across a shop counter
            out[(target.x - 2 * dx, target.y - 2 * dy)] = d
    return out


def _next(m: Map, taken: dict[tuple[int, int], list[int]], x: int, y: int, level: int, d: int) -> tuple[int, int, int] | None:
    """Where one step leads (a ledge jump lands two squares on), or None."""
    dx, dy = STEP[d]
    nx, ny = x + dx, y + dy
    if LEDGE.get(m.behaviour(nx, ny)) == d:
        nx, ny = nx + dx, ny + dy
        if m.blocked(nx, ny):
            return None
    elif (m.blocked(nx, ny) or m.behaviour(x, y) in NO_ENTRY[d] or m.behaviour(nx, ny) in NO_ENTRY[OPPOSITE[d]]):
        return None
    elif level and m.level(nx, ny) not in (0, 15, level):
        return None
    x0, y0, x1, y1 = m.inside
    if not (x0 <= nx < x1 and y0 <= ny < y1) or (nx, ny) in m.warps:
        return None
    if m.behaviour(nx, ny) in WATER | CARRIED | WARPS:
        return None
    if any(_levels_meet(level, other) for other in taken.get((nx, ny), ())):
        return None
    new_level = m.level(nx, ny)
    return nx, ny, level if new_level == 15 else new_level


def find(m: Map, s: State, target: Person) -> Route | None:
    goals = spots(m, target)
    taken: dict[tuple[int, int], list[int]] = {}
    for p in s.others:
        taken.setdefault((p.x, p.y), []).append(p.level)
        if p.slot != target.slot:
            taken.setdefault(p.was, []).append(p.level)

    def ahead(x: int, y: int) -> int:       # at least this much further (two less: across a counter)
        return max(0, abs(x - target.x) + abs(y - target.y) - 2)

    start = (s.x, s.y, s.level)
    best = {start: 0.0}
    came: dict[tuple[int, int, int], tuple[tuple[int, int, int], int]] = {}
    queue = [(0.0, 0, 0.0, start, s.facing)]
    n = looked = 0
    while queue:
        _, _, cost, here, facing = heapq.heappop(queue)
        if cost > best[here]:
            continue
        looked += 1
        if looked % BREATHE_EVERY == 0:
            time.sleep(0.0001)
        x, y, level = here
        if (x, y) in goals and _levels_meet(level, target.level):
            steps, at = [], here
            while at in came:
                at, d = came[at]
                steps.append(d)
            return Route(tuple(reversed(steps)), goals[(x, y)], cost)
        for d in STEP:
            there = _next(m, taken, x, y, level, d)
            if there is None:
                continue
            c = cost + abs(there[0] - x) + abs(there[1] - y) + (GRASS_COST if m.behaviour(there[0], there[1]) in GRASS else 0) + (TURN_COST if d != facing else 0)
            if c < best.get(there, 1e9):
                best[there] = c
                came[there] = (here, d)
                n += 1
                heapq.heappush(queue, (c + ahead(there[0], there[1]), n, c, there, d))
    return None


def choose(m: Map, s: State, kind: str | None = None, side: str | None = None,
           skip: frozenset[int] = frozenset()) -> tuple[Person, Route] | None:
    """Who "that person" is: whoever the player is looking towards, else whoever is quickest to reach."""
    want = {"left": LEFT, "right": RIGHT, "up": UP, "down": DOWN}.get(side or "")

    def towards(p: Person, d: int) -> bool:
        dx, dy = STEP[d]
        along = (p.x - s.x) * dx + (p.y - s.y) * dy
        across = abs((p.x - s.x) * dy) + abs((p.y - s.y) * dx)
        return along > 0 and across <= along

    found = []
    for p in s.people:
        if p.id in skip or not p.is_kind(kind):
            continue
        if want:
            dx, dy = STEP[want]
            if (p.x - s.x) * dx + (p.y - s.y) * dy <= 0:
                continue
        route = find(m, s, p)
        if route:
            found.append((not towards(p, want or s.facing), route.cost, p.slot, p, route))
    return min(found, key=lambda f: f[:3])[3:] if found else None
