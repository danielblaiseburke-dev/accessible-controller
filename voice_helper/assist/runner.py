"""Carries out one spoken goal: look, take a step, look again.

It presses the same virtual controller as the player's words. Anything the player says takes over at
once: `cancel()` lets go and guarantees that no further press follows.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable

from . import route
from .firered import DOWN, LEFT, RIGHT, UP, FireRed, Map, Person, State
from .memory import GameGone
from .speech import Goal

PAD = {UP: "DPAD_UP", DOWN: "DPAD_DOWN", LEFT: "DPAD_LEFT", RIGHT: "DPAD_RIGHT"}
LOOK_EVERY_S = 0.012        # a step in the game takes about 0.27 s
NO_PROGRESS_S = 5.0
TIME_LIMIT_S = 60.0
REPLAN_S = 0.25             # when only somebody else has moved
TALK_WAIT_S = 1.0
TALK_TRIES = 4


class Runner:
    def __init__(self, pad, game: FireRed, goal: Goal, report: Callable[[str, str], None],
                 skip: frozenset[int] = frozenset(), only: int | None = None):
        """report(state, text): "working", then one of "done", "stopped" or "failed"."""
        self.pad, self.game, self.goal, self.report = pad, game, goal, report
        self.skip = skip
        self.target: int | None = only
        self.map_id: tuple[int, int] | None = None
        self._lock = threading.Lock()
        self._cancelled = threading.Event()
        self._holding: str | None = None
        self.thread = threading.Thread(target=self._run, daemon=True, name="ai-assist")

    @property
    def active(self) -> bool:
        return self.thread.is_alive() and not self._cancelled.is_set()

    def start(self) -> None:
        self.thread.start()

    def cancel(self) -> bool:
        """Give way. True if it was still working. No press can follow once this returns."""
        with self._lock:
            was = not self._cancelled.is_set() and self.thread.is_alive()
            self._cancelled.set()
            self._let_go()
        return was

    # ---- pressing (only while not cancelled) ---------------------------------------
    def _let_go(self) -> None:
        if self._holding:
            self.pad.release(self._holding)
            self._holding = None

    def _hold(self, direction: int | None) -> None:
        button = PAD.get(direction or 0)
        with self._lock:
            if self._cancelled.is_set() or button == self._holding:
                return
            self._let_go()
            if button:
                self.pad.hold(button)
                self._holding = button

    def _press_a(self) -> None:
        with self._lock:
            if not self._cancelled.is_set():
                self._let_go()
                self.pad.tap("A")

    # ---- the work ------------------------------------------------------------------
    def _run(self) -> None:
        try:
            state, text = self._work()
        except GameGone:
            state, text = "failed", "mGBA was closed"
        except Exception as exc:  # never leave a direction held down
            state, text = "failed", f"Something went wrong ({type(exc).__name__})"
        with self._lock:
            cancelled = self._cancelled.is_set()
            self._let_go()
            self._cancelled.set()
        if not cancelled:
            self.report(state, text)

    def _work(self) -> tuple[str, str]:
        s = self.game.state()
        if s.in_battle:
            return "failed", "You're in a battle"
        if s.busy:
            return "failed", "Finish the talk or menu first"
        if s.surfing:
            return "failed", "I can't do this on the water yet"
        m = self.game.map()
        self.map_id = s.map_id
        if self.target is None:
            picked = route.choose(m, s, self.goal.kind, self.goal.side, self.skip)
            if picked is None:
                who = f"a {self.goal.kind}" if self.goal.kind else "anybody else" if self.skip else "anybody"
                return "failed", f"I can't see {who} I can walk to"
            self.target = picked[0].id
        self.report("working", self.goal.describe())

        began = moved = time.monotonic()
        last_seen: tuple | None = None
        plan: tuple[tuple, tuple, float, route.Route | None] | None = None
        tries, pressed_at = 0, 0.0
        while not self._cancelled.is_set():
            now = time.monotonic()
            s = self.game.state()
            if s.in_battle:
                return "stopped", "A battle started"
            if s.map_id != self.map_id:
                return "stopped", "You're in a new place"
            if s.busy:
                if pressed_at:
                    return "done", "Talking"
                return "stopped", "Something started in the game"
            place = (s.x, s.y)
            if place != last_seen:
                last_seen, moved = place, now
            if now - moved > NO_PROGRESS_S:
                return "failed", ("The game isn't moving. Is mGBA in front?" if now - began < NO_PROGRESS_S + 1
                                  else "I couldn't get there")
            if now - began > TIME_LIMIT_S:
                return "failed", "It took too long"

            person = next((p for p in s.others if p.id == self.target), None)
            if person is None:
                return "failed", "They're gone"
            # A new plan as soon as the player or the target has moved; soon after anybody else has.
            key = (s.x, s.y, s.level, person.x, person.y)
            crowd = tuple((p.slot, p.x, p.y, p.was) for p in s.others)
            if plan is None or plan[0] != key or (plan[1] != crowd and now - plan[2] > REPLAN_S):
                plan = (key, crowd, now, route.find(m, s, person))
            way = plan[3]
            if way is None:
                self._hold(None)                # somebody is in the way: wait for them to move
            elif way.steps:
                self._hold(way.steps[0])
                pressed_at = 0.0
            elif s.moving:
                self._hold(None)                # last step: arrive first
            elif s.facing != way.face:
                self._hold(way.face)
            elif not self.goal.talk:
                return "done", "Here they are"
            elif not pressed_at or now - pressed_at > TALK_WAIT_S:
                if tries == TALK_TRIES:
                    return "failed", "They don't answer"
                tries, pressed_at = tries + 1, now
                self._press_a()
            self._cancelled.wait(LOOK_EVERY_S)
        return "stopped", "Stopped"
