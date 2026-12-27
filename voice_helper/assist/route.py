"""Finds the way to a person over the squares seen in the picture: round walls, water, ledges and
other people. Avoids ways out of the place and (when it can) tall grass and
squares that may be a wall."""

from __future__ import annotations

import heapq
import time
from dataclasses import dataclass

from .scene import DOWN, LEFT, RIGHT, STEP, UP, Map, Person, State

LEDGE = {"ledge_down": DOWN, "ledge_right": RIGHT, "ledge_left": LEFT}      # jumped one way, two squares
OPEN = {"free", "grass", "maybe"}

COST = {"grass": 4.0, "maybe": 8.0}      # on top of the step itself
TURN_COST = 0.1
BREATHE_EVERY = 40      # squares looked at before letting other threads (the voice) go first


@dataclass(frozen=True)
class Route:
    steps: tuple[int, ...]      # directions, one per step
    face: int                   # which way to look once there
    cost: float


def spots(m: Map, target: Person) -> dict[tuple[int, int], int]:
    """Squares from which the player can talk to this person -> which way to face there."""
    out = {}
    for d, (dx, dy) in STEP.items():
        near = (target.x - dx, target.y - dy)
        out[near] = d
        if m.at(*near) == "counter":            # across a shop counter
            out[(near[0] - dx, near[1] - dy)] = d
    return out


def _next(m: Map, taken: set[tuple[int, int]], x: int, y: int, d: int) -> tuple[int, int] | None:
    """Where one step leads (a ledge jump lands two squares on), or None."""
    if (x, y, d) in m.closed:
        return None
    dx, dy = STEP[d]
    x, y = x + dx, y + dy
    if LEDGE.get(m.at(x, y)) == d:
        x, y = x + dx, y + dy
    if m.at(x, y) not in OPEN or (x, y) in taken:
        return None
    return x, y


def find(m: Map, s: State, target: Person) -> Route | None:
    goals = spots(m, target)
    taken = {(p.x, p.y) for p in s.others} | {p.was for p in s.others if p.id != target.id}

    def ahead(x: int, y: int) -> int:       # at least this much further (two less: across a counter)
        return max(0, abs(x - target.x) + abs(y - target.y) - 2)

    start = (s.x, s.y)
    best = {start: 0.0}
    came: dict[tuple[int, int], tuple[tuple[int, int], int]] = {}
    queue = [(0.0, 0, 0.0, start, s.facing)]
    n = looked = 0
    while queue:
        _, _, cost, here, facing = heapq.heappop(queue)
        if cost > best[here]:
            continue
        looked += 1
        if looked % BREATHE_EVERY == 0:
            time.sleep(0.0001)
        if here in goals:
            steps, at = [], here
            while at in came:
                at, d = came[at]
                steps.append(d)
            return Route(tuple(reversed(steps)), goals[here], cost)
        for d in STEP:
            there = _next(m, taken, *here, d)
            if there is None:
                continue
            c = cost + abs(there[0] - here[0]) + abs(there[1] - here[1])
            c += COST.get(m.at(*there), 0) + (TURN_COST if d != facing else 0)
            if c < best.get(there, 1e9):
                best[there] = c
                came[there] = (here, d)
                n += 1
                heapq.heappush(queue, (c + ahead(*there), n, c, there, d))
    return None


def choose(m: Map, s: State, kind: str | None = None, side: str | None = None,
           skip: frozenset[int] = frozenset()) -> tuple[Person, Route] | None:
    """Who "that person" is: whoever the player is looking towards, else whoever is quickest to reach."""
    want = {"left": LEFT, "right": RIGHT, "up": UP, "down": DOWN}.get(side or "")

    def towards(p: Person, d: int) -> bool:
        if d not in STEP:
            return False
        dx, dy = STEP[d]
        along = (p.x - s.x) * dx + (p.y - s.y) * dy
        across = abs((p.x - s.x) * dy) + abs((p.y - s.y) * dx)
        return along > 0 and across <= along

    found = []
    for p in s.others:
        if p.id in skip or not p.is_kind(kind):
            continue
        if want:
            dx, dy = STEP[want]
            if (p.x - s.x) * dx + (p.y - s.y) * dy <= 0:
                continue
        route = find(m, s, p)
        if route:
            found.append((not towards(p, want or s.facing), route.cost, p.id, p, route))
    return min(found, key=lambda f: f[:3])[3:] if found else None
