"""Carries out a spoken goal in a game with free walking and fights as they happen (The Minish Cap):
walk up to somebody and talk, or walk up to an enemy and play the player's own saved combos.
"""

from __future__ import annotations

import time

from . import free_route as route
from .free_eyes import CELL, Someone
from .runner import LOOK_EVERY_S, Runner
from .speech import Fight

BUTTON = {(-1, 0): "DPAD_LEFT", (1, 0): "DPAD_RIGHT", (0, -1): "DPAD_UP", (0, 1): "DPAD_DOWN"}
DIRECTIONS = set(BUTTON.values())
Steps = list[tuple[tuple[str, ...], int]]       # (buttons pressed together, milliseconds)

TALK_BUTTON = "RIGHT_SHOULDER"      # rolls while walking, so only ever pressed standing still
TALK_REACH = 16.0                   # pixels between two people who stand face to face
SWORD_REACH = 20.0
CLOSE = 7.0                         # this much nearer or further is near enough
IN_LINE = 5.0                       # this far to the side still counts as straight ahead
TURN_S = 0.08                       # pushing towards somebody this long: facing them
TALK_WAIT_S = 1.0
TALK_TRIES = 3
BLOCKED_S = 0.45                    # pushing without getting anywhere
REPLAN_S = 0.12
GONE_S = 1.2                        # an enemy not seen for this long is beaten
NO_WAY_S = 4.0
HOLD_MS = 1000                      # a "hold" combo has no length of its own
WALK_LIMIT_S = 60.0
FIGHT_LIMIT_S = 90.0


def saved_combos(cfg) -> list[Steps]:
    """The player's own combos, in the order they are saved. Without any: the sword.
    The game's own unlocked combos don't count: they would renumber "combo 1" as the game goes on."""
    out = []
    for c in cfg.combos.values():
        if not c.own:
            continue
        if c.mode == "sequence":
            out.append([(st.buttons, st.ms) for st in c.steps])
        else:
            out.append([(c.buttons, HOLD_MS if c.mode == "hold" else cfg.tap_ms)])
    return out or [[(("B",), cfg.tap_ms)]]


class FreeRunner(Runner):
    def __init__(self, pad, eyes, goal, report, combos: list[Steps] | None = None, **kw):
        """combos: what "combo 1", "combo 2"... press. With none asked for, the first one is used."""
        super().__init__(pad, eyes, goal, report, **kw)
        self.combos = combos or []
        self._down: set[str] = set()

    # ---- pressing -------------------------------------------------------------------
    def _let_go(self) -> None:
        if self._down:
            self.pad.change(set(), self._down)
            self._down = set()

    def _set(self, buttons: set[str]) -> bool:
        """Exactly these buttons down. False once the player has taken over."""
        with self._lock:
            if self._cancelled.is_set():
                return False
            if buttons != self._down:
                self.pad.change(buttons - self._down, self._down - buttons)
                self._down = set(buttons)
            return True

    def _push(self, step: tuple[int, int]) -> bool:
        return self._set({BUTTON[d] for d in ((step[0], 0), (0, step[1])) if d in BUTTON})

    def _play(self, steps: Steps, towards: tuple[int, int]) -> bool:
        """One combo. The direction in it, if there is just one, becomes the one the enemy is in."""
        ways = {b for buttons, _ in steps for b in buttons if b in DIRECTIONS}
        turn = {next(iter(ways)): BUTTON[towards]} if len(ways) == 1 else {}
        steps = [({turn.get(b, b) for b in buttons}, ms) for buttons, ms in steps]
        for i, (buttons, ms) in enumerate(steps):
            if not self._set(buttons) or not self.wait(ms / 1000):
                return False
            after = steps[i + 1][0] if i + 1 < len(steps) else set()
            if buttons and (not self._set(buttons & after & DIRECTIONS) or not self.wait(0.034)):
                return False            # let go in between, so that the same button twice is two presses
        return self._set(set())

    # ---- the work --------------------------------------------------------------------
    def _work(self) -> tuple[str, str]:
        if self.eyes.state().screen != "walk":
            return "failed", "Finish the talk or menu first"
        self.report("working", self.goal.describe())
        return self._fight() if isinstance(self.goal, Fight) else self._talk()

    def _talk(self) -> tuple[str, str]:
        s = self.eyes.state()
        first = route.choose(self.eyes.map(), s, [p for p in s.others if p.id not in self.skip and p.is_kind(self.goal.kind)],
                             self.goal.side, TALK_REACH)
        if first is None:
            who = f"a {self.goal.kind}" if self.goal.kind else "anybody else" if self.skip else "anybody"
            return "failed", f"I can't see {who} I can walk to"
        for _ in range(TALK_TRIES):
            end = self._reach(first, TALK_REACH, WALK_LIMIT_S)
            if isinstance(end[0], str):
                return end
            if not self.goal.talk:
                return "done", "Here they are"
            if not self._push(end) or not self.wait(TURN_S) or not self._set(set()) or not self.wait(0.05):
                break
            if not self._play([((TALK_BUTTON,), 80)], end):
                break
            until = time.monotonic() + TALK_WAIT_S
            while time.monotonic() < until and self.wait(LOOK_EVERY_S):
                if self.eyes.state().screen != "walk":
                    return "done", "Talking"
        return ("stopped", "Stopped") if self._cancelled.is_set() else ("failed", "They don't answer")

    def _fight(self) -> tuple[str, str]:
        numbers = self.goal.moves or (1,)
        missing = [n for n in numbers if n > len(self.combos)]
        if missing:
            return "failed", f"There's no combo {missing[0]}"
        began, turn, target = time.monotonic(), 0, None
        won = False
        while time.monotonic() - began < FIGHT_LIMIT_S:
            s = self.eyes.state()
            if target is None or target.id not in {p.id for p in s.enemies} and not self.goal.side:
                if won and self.goal.side:
                    return "done", "That one is beaten"
                target = route.choose(self.eyes.map(), s, s.enemies, self.goal.side, SWORD_REACH)
            if target is None:
                end = self._look_for_enemies(won)
                if end:
                    return end
                continue
            end = self._reach(target, SWORD_REACH, 15.0)
            if end == ("failed", "They're gone"):
                target, won = None, True
                continue
            if isinstance(end[0], str):
                return end
            if not self._push(end) or not self.wait(TURN_S / 2):
                break
            if not self._play(self.combos[numbers[turn % len(numbers)] - 1], end):
                break
            turn, won = turn + 1, True
        return ("stopped", "Stopped") if self._cancelled.is_set() else ("stopped", "This takes too long. Over to you")

    def _look_for_enemies(self, fought: bool) -> tuple[str, str] | None:
        """Nobody to go for: is it over, or are they only out of reach or flickering from a hit?"""
        self._set(set())
        since = seen = time.monotonic()
        place = self.eyes.state().place
        while self.wait(LOOK_EVERY_S):
            s, now = self.eyes.state(), time.monotonic()
            if s.screen != "walk":
                return "stopped", "Something started in the game"
            if s.place != place:
                return "stopped", "You're in a new place"
            if not s.enemies and not fought and any(t.kind == "boss" for t in s.things):
                return "failed", "A boss takes one step at a time. Say “hit the boss” or “shoot the boss”"
            if s.enemies:
                seen = now
                if route.choose(self.eyes.map(), s, s.enemies, None, SWORD_REACH):
                    return None
                if now - since > NO_WAY_S:
                    return ("done", "I can't get to any others") if fought else ("failed", "I can't get to the enemy")
            elif now - seen > GONE_S:
                return ("done", "No enemies left here") if fought else ("failed", "I can't see an enemy")
        return "stopped", "Stopped"

    def _reach(self, target: Someone, reach: float, limit: float) -> tuple:
        """Walks up to somebody, wherever they go. Returns the direction they are in then, as (x, y),
        or how it ended."""
        began = seen = moved = way_seen = time.monotonic()
        place = self.eyes.state().place
        planned, path, changes = 0.0, None, -1
        last = None
        step = (0, 0)
        while self.wait(LOOK_EVERY_S):
            now, s, g = time.monotonic(), self.eyes.state(), self.eyes.map()
            if s.screen != "walk":
                self._set(set())
                return "stopped", "Something started in the game"
            if s.place != place:
                return "stopped", "You're in a new place"
            if now - began > limit:
                return "failed", "I couldn't get there"
            there = next((p for p in s.others if p.id == target.id), None)
            if there is not None:
                target, seen = there, now
                self.person, self.at = there, (s.x, s.y)
            elif now - seen > GONE_S:
                return "failed", "They're gone"
            if not s.found or there is None:
                self._set(set())                # don't walk blind
                moved = now
                continue
            dx, dy = target.x - s.x, target.y - s.y
            flat = abs(dx) >= abs(dy)
            along, across = (dx, dy) if flat else (dy, dx)
            if abs(along) <= reach + CLOSE and abs(across) <= IN_LINE:
                if self._clear(g, s, target):
                    self._set(set())
                    way = 1 if along > 0 else -1
                    return (way, 0) if flat else (0, way)
            if path is None or now - planned > REPLAN_S or changes != g.changes:
                path, planned, changes = route.find(g, s, target, reach), now, g.changes
            if path is None:
                self._set(set())
                moved = now
                if now - way_seen > NO_WAY_S:
                    return "failed", "I can't get there"
                continue
            way_seen = now
            new = self._steer(s, path, target, flat)
            if new != step or last is None or max(abs(s.x - last[0]), abs(s.y - last[1])) > 3:
                step, last, moved = new, (s.x, s.y), now
            elif step != (0, 0) and now - moved > BLOCKED_S:
                self._set(set())
                self.eyes.shut(s.x, s.y, step)
                last, moved, path = None, now, None
                continue
            if not self._push(step):
                break
        return "stopped", "Stopped"

    @staticmethod
    def _clear(g, s, target: Someone) -> bool:
        """No wall between the two."""
        n = 4
        return all(g.open(int((s.x + (target.x - s.x) * i / n) // CELL), int((s.y + (target.y - s.y) * i / n) // CELL))
                   for i in range(1, n))

    @staticmethod
    def _steer(s, path: list, target: Someone, flat: bool) -> tuple[int, int]:
        """The way to push now: along the path, looking a little ahead so that corners aren't cut."""
        while len(path) > 1 and max(abs(path[0][0] * CELL - s.x), abs(path[0][1] * CELL - s.y)) <= 4:
            path.pop(0)
        x, y = path[0][0] * CELL, path[0][1] * CELL
        if len(path) == 1 and max(abs(x - s.x), abs(y - s.y)) <= 4:
            # At the last point, which lies on whole cells: line up with them exactly.
            x, y = (s.x if flat else target.x), (target.y if flat else s.y)
            if abs(x - s.x) <= 2 and abs(y - s.y) <= 2:
                x, y = target.x, target.y
        return tuple(0 if abs(d) <= 2 else 1 if d > 0 else -1 for d in (x - s.x, y - s.y))
