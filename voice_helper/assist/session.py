"""AI Assist inside the app: from the assist word to a finished goal.

listen() -> the next sentence goes to heard() -> a Runner carries it out -> the player may cancel()
at any moment with any word. The app window is told through "assist" events.
"""

from __future__ import annotations

import sys
import threading
import time
from dataclasses import replace
from pathlib import Path

from . import brain
from .capture import NoPicture, Window
from .eyes import Eyes
from .deed_runner import DeedRunner
from .deeds import Deed, suits
from .free_eyes import FreeEyes
from .free_runner import FreeRunner, saved_combos
from .runner import Runner
from .speech import Fight, Goal, best, best_deed, phrases, understand

SENTENCE_S = 6.0        # give the buttons back if no sentence follows the assist word


def folder(free: bool = False) -> Path:
    """Where the vision models are: on this computer only, never part of the app's download."""
    from ..settings import settings_path
    models = settings_path().parent / "vision"
    return models / "minishcap" if free else models


class AssistSession:
    def __init__(self, engine):
        self.engine = engine
        self.listening = False
        self.phrases = phrases("assist")
        self.runner: Runner | None = None
        self._since = 0.0
        self._status = {"state": "idle", "text": ""}
        self._met: list[tuple[int, int]] = []   # people already chosen, seen from the player, for "the other one"
        self._last: Goal | Fight | Deed | None = None   # what "the other one" is about
        self._free = ""                         # the open recogniser's version of the sentence
        self._brain: brain.Brain | None = None
        self._models: Path | None = None        # the folder it was started with
        self._window = None
        self._connecting = threading.Lock()
        self._gate = threading.Lock()           # starting a goal and giving way never overlap
        self.connect = self._connect            # tests replace this

    # ---- what the window shows -------------------------------------------------------
    def snapshot(self) -> dict:
        word = getattr(self.engine.cfg, "assist_word", None) if self.engine.cfg else None
        return {"word": word, **self._status}

    def _report(self, state: str, text: str) -> None:
        self._status = {"state": state, "text": text}
        self.engine.bus.publish("assist", self.snapshot())

    # ---- the sentence ----------------------------------------------------------------
    @property
    def word(self) -> str:
        return (self.engine.cfg.assist_word if self.engine.cfg else None) or "assist"

    @property
    def _small_things(self) -> bool:
        return bool(self.engine.cfg and self.engine.cfg.assist_free)

    def listen(self) -> None:
        self.phrases = phrases(self.word, self._small_things)
        self._since = time.monotonic()
        self._free = ""
        self.listening = True
        self._report("listening", "What should I do?")
        threading.Thread(target=self._warm_up, daemon=True).start()     # find the game while the player speaks

    def _warm_up(self) -> None:
        try:
            self._ready()
        except Exception:
            pass                # reported when the sentence is known

    def heard(self, kind: str, text: str) -> None:
        """What was recognised after the assist word."""
        if not self.listening:
            return
        if kind == "free":
            self._free = text                           # "final" follows at once
            return
        if kind == "final":
            goal = self._once_more((best_deed if self._small_things else best)(text, self._free, self.word))
            text, self._free = f"{text} {self._free}", ""
        else:
            goal = understand(text, self.word)
        if goal is None:                                # "stop" works before the sentence is over
            self.listening = False
            self._report("stopped", "Stopped")
        elif kind == "final" and isinstance(goal, (Goal, Fight, Deed)):
            self.listening = False
            self.begin(goal)
        elif kind == "final" and text.replace("[unk]", "").replace(self.word, "").strip():
            self.listening = False
            self._report("failed", "I didn't understand that")
        elif time.monotonic() - self._since > SENTENCE_S:
            self.listening = False
            self._report("failed", "I didn't hear what to do")

    def _once_more(self, goal):
        """"The other one", "the one on the right": what was asked last, with another one."""
        last = self._last
        if isinstance(goal, Goal) and goal.other and goal.kind is None and isinstance(last, Deed):
            goal = Deed("again", other=True)
        if isinstance(goal, Deed) and goal.act == "again":
            if isinstance(last, Goal):
                return replace(last, other=goal.other, side=goal.where[0] if goal.where else None)
            if not isinstance(last, Deed) or goal.thing and last.how.things and not suits(last.act, goal.thing):
                return ""
            return replace(last, where=goal.where, nth=goal.nth, count_from=goal.count_from, far=goal.far,
                           other=goal.other, beside=goal.beside, thing=goal.thing or last.thing)
        return goal

    def begin(self, goal: Goal | Fight | Deed) -> None:
        self._last = goal
        threading.Thread(target=self._begin, args=(goal, self._since), daemon=True).start()

    def _begin(self, goal: Goal | Fight | Deed, since: float) -> None:
        eyes = None
        try:
            grab, look = self._ready()
            cfg = self.engine.cfg
            free = cfg.assist_free
            eyes = (FreeEyes if free else Eyes)(grab, look).start()
            here = eyes.state()
        except NoPicture as exc:
            self._report("failed", str(exc))
        except Exception as exc:
            self.engine.diag.event("assist_error", error=repr(exc))
            self._report("failed", "I can't see the game right now")
        else:
            met = self._met if getattr(goal, "other", False) else []
            near = 16 if free else 1            # pixels or squares
            skip = frozenset(p.id for p in (*here.others, *(here.things if free else ())) for x, y in met
                             if abs(p.x - here.x - x) + abs(p.y - here.y - y) <= near)
            with self._gate:
                if since != self._since or self.listening or self.engine.pad is None:
                    return              # another command came first
                if isinstance(goal, Deed):
                    runner = DeedRunner(self.engine.pad, eyes, goal, self._report, skip=skip)
                elif free:
                    runner = FreeRunner(self.engine.pad, eyes, goal, self._report, combos=saved_combos(cfg), skip=skip)
                else:
                    runner = Runner(self.engine.pad, eyes, goal, self._report, skip=skip)
                self.runner = runner
                runner.start()
            runner.thread.join()
            if runner.person is not None:
                x, y = runner.at
                self._met = [(a + here.x - x, b + here.y - y) for a, b in met] + [(runner.person.x - x, runner.person.y - y)]
        finally:
            if eyes is not None:
                eyes.close()

    def cancel(self) -> None:
        """Called before every other command. Costs next to nothing when AI Assist isn't in use."""
        with self._gate:
            self._since = 0.0
            runner, self.runner = self.runner, None
            took_over = runner is not None and runner.cancel()
        if self.listening:
            self.listening = False
            self._report("stopped", "Stopped")
        elif took_over:
            self._report("stopped", "You took over")

    def close(self) -> None:
        self.cancel()
        with self._connecting:
            if self._brain is not None:
                self._brain.close()
                self._brain = None

    # ---- finding the running game ----------------------------------------------------
    def _ready(self):
        """(grab, look) for Eyes. The vision program stays open after its first use."""
        with self._connecting:
            grab = self.connect()
            free = self.engine.cfg.assist_free
            models = folder(free)
            if self._brain is not None and self._models != models:      # another game's
                self._brain.close()
                self._brain = None
            if self._brain is None or not self._brain.alive:
                if not brain.ready(models, free):
                    raise NoPicture("AI Assist's picture files for this game aren't on this computer yet")
                self._brain, self._models = brain.Brain(models), models
            return grab, self._brain.look

    def _connect(self) -> Window:
        from .. import roms
        if sys.platform != "win32":
            raise NoPicture("AI Assist only works on Windows for now")
        found = [hwnd for hwnd, _ in roms.mgba_windows()]
        if not found:
            raise NoPicture("Open the game in mGBA first")
        if self._window is None or self._window.hwnd.value not in found:
            self._window = Window(found[0])
        if not self._window.in_front:                   # mGBA only listens to the controller in front, too
            roms.bring_to_front(self._window.hwnd.value)
            time.sleep(0.2)
        return self._window
