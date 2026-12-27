"""Carries out one spoken goal: look, take a step, look again.

It presses the same virtual controller as the player's words. Anything the player says takes over at
once: `cancel()` lets go and guarantees that no further press follows.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable

from . import route
from .battle import fight
from .capture import NoPicture
from .scene import DOWN, LEFT, RIGHT, UP, Person
from .speech import Fight, Goal

PAD = {UP: "DPAD_UP", DOWN: "DPAD_DOWN", LEFT: "DPAD_LEFT", RIGHT: "DPAD_RIGHT"}
LOOK_EVERY_S = 0.012        # a step in the game takes about 0.27 s
NO_PROGRESS_S = 5.0
TIME_LIMIT_S = 60.0
REPLAN_S = 0.25             # when only somebody else has moved
TALK_WAIT_S = 1.0
TALK_TRIES = 3
TURN_S = 0.35              # pushing towards them this long: surely turned by now
BLOCKED_S = 0.55            # pushing this long without moving: something the picture didn't show
NEW_PLACE_S = 1.5
GONE_S = 3.0                # nobody seen there for this long
IN_BATTLE = ("battle", "fight_menu", "move_menu")


class Runner:
    def __init__(self, pad, eyes, goal: Goal | Fight, report: Callable[[str, str], None],
                 skip: frozenset[int] = frozenset(), only: int | None = None):
        """eyes: see eyes.py. report(state, text): "working", then one of "done", "stopped" or "failed"."""
        self.pad, self.eyes, self.goal, self.report = pad, eyes, goal, report
        self.skip = skip
        self.target: int | None = only
        self.person: Person | None = None       # where they were last seen
        self.at = (0, 0)                        # where the player is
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

    def press(self, button: str) -> bool:
        """One tap. False once the player has taken over."""
        with self._lock:
            if self._cancelled.is_set():
                return False
            self._let_go()
            self.pad.tap(button)
            return True

    def wait(self, seconds: float) -> bool:
        """False once the player has taken over."""
        return not self._cancelled.wait(seconds)

    # ---- the work ------------------------------------------------------------------
    def _run(self) -> None:
        try:
            state, text = self._work()
        except NoPicture as exc:
            state, text = "failed", str(exc)
        except Exception as exc:  # never leave a direction held down
            state, text = "failed", f"Something went wrong ({type(exc).__name__})"
        with self._lock:
            cancelled = self._cancelled.is_set()
            self._let_go()
            self._cancelled.set()
        if not cancelled:
            self.report(state, text)

    def _work(self) -> tuple[str, str]:
        if isinstance(self.goal, Fight):
            self.report("working", self.goal.describe())
            return fight(self, self.eyes, self.goal)
        return self._walk()

    def _walk(self) -> tuple[str, str]:
        s, m = self.eyes.state(), self.eyes.map()
        if s.screen in IN_BATTLE:
            return "failed", "You're in a battle"
        if s.screen != "walk":
            return "failed", "Finish the talk or menu first"
        place = s.place
        if self.target is None:
            picked = route.choose(m, s, self.goal.kind, self.goal.side, self.skip)
            if picked is None:
                who = f"a {self.goal.kind}" if self.goal.kind else "anybody else" if self.skip else "anybody"
                return "failed", f"I can't see {who} I can walk to"
            self.target = picked[0].id
        self.report("working", self.goal.describe())

        began = moved = pushing = seen = time.monotonic()
        last_at: tuple[int, int] | None = None
        plan: tuple[tuple, tuple, float, route.Route | None] | None = None
        person = None
        tries, pressed_at, left = 0, 0.0, 0.0
        while not self._cancelled.is_set():
            now = time.monotonic()
            s = self.eyes.state()
            if s.screen in IN_BATTLE:
                return "stopped", "A battle started"
            if s.screen != "walk":
                return ("done", "Talking") if pressed_at else ("stopped", "Something started in the game")
            if s.place != place:                # another room, or a battle that is about to show
                self._hold(None)
                left = left or now
                if now - left > NEW_PLACE_S:
                    return "stopped", "You're in a new place"
                self._cancelled.wait(LOOK_EVERY_S)
                continue
            if (s.x, s.y) != last_at:
                last_at, moved = (s.x, s.y), now
                self.at = last_at
            if now - moved > NO_PROGRESS_S:
                return "failed", "I couldn't get there"
            if now - began > TIME_LIMIT_S:
                return "failed", "It took too long"

            there = next((p for p in s.others if p.id == self.target), None)
            if there is not None:
                person, seen = there, now
                self.person = person
            elif person is None or now - seen > GONE_S:
                return "failed", "They're gone"
            # A new plan as soon as the player, the target or the map has changed; soon after anybody else has.
            key = (s.x, s.y, person.x, person.y, m.changes)
            crowd = tuple((p.id, p.x, p.y, p.was) for p in s.others)
            if plan is None or plan[0] != key or (plan[1] != crowd and now - plan[2] > REPLAN_S):
                plan = (key, crowd, now, route.find(m, s, person))
            way = plan[3]
            if way is None:
                self._hold(None)                # somebody is in the way: wait for them to move
                pushing = now
            elif way.steps:
                tries, pressed_at = 0, 0.0      # they walked on: that press doesn't count
                if s.moving or self._holding != PAD[way.steps[0]]:
                    pushing = now
                self._hold(way.steps[0])
                if now - pushing > BLOCKED_S:
                    self._hold(None)
                    self.eyes.shut(s.x, s.y, way.steps[0])      # a way round it, then
            elif s.moving:
                self._hold(None)                # last step: arrive first
            elif s.facing != way.face and not (self._holding == PAD[way.face] and now - pushing > TURN_S):
                if self._holding != PAD[way.face]:
                    pushing = now
                self._hold(way.face)
            elif not self.goal.talk:
                return "done", "Here they are"
            elif not pressed_at or now - pressed_at > TALK_WAIT_S:
                if tries == TALK_TRIES:         # not a person after all? Try the next one
                    self.skip |= {self.target}
                    picked = route.choose(m, s, self.goal.kind, self.goal.side, self.skip)
                    if picked is None:
                        return "failed", "They don't answer"
                    self.target, person, plan = picked[0].id, None, None
                    tries, pressed_at, seen, moved = 0, 0.0, now, now
                    continue
                tries, pressed_at = tries + 1, now
                self.press("A")
            self._cancelled.wait(LOOK_EVERY_S)
        return "stopped", "Stopped"
