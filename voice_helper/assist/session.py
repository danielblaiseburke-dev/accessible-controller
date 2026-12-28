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

from . import brain, files, taught
from ..commands import Tap
from ..progress import reader as reading
from .capture import NoPicture, Window
from .eyes import Eyes
from .deed_runner import DeedRunner
from .deeds import Deed, suits
from .errand_runner import ErrandRunner
from .errands import Errand
from .free_eyes import FreeEyes
from .free_runner import FreeRunner, saved_combos
from .runner import Runner
from .mind import Mind
from .speech import Fight, Goal, likely_words, phrases, steps, understand

SENTENCE_S = 6.0        # give the buttons back if no sentence follows the assist word
READ_S = 90.0           # between two steps: this long for the player to read a text to its end
SETTLED_S = 0.4         # the game shows the hero this long: a door or a text is really over
READ_ON = ("A", "B")    # the buttons that turn the page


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
        self._last: Goal | Fight | Deed | Errand | None = None   # what "the other one" is about
        self._news = ""                         # about its files, for the window
        self._clear = False                     # that one was typed, or heard by the better ear
        self._free = ""                         # the open recogniser's version of the sentence
        self._brain: brain.Brain | None = None
        self._models: Path | None = None        # the folder it was started with
        self._window = None
        self._reader = None                     # of the words in the menus
        self._connecting = threading.Lock()
        self._busy = 0.0                        # the sentence being carried out (its _since)
        self._reading = False                   # between two steps, while a text is on the screen
        self._gate = threading.Lock()           # starting a goal and giving way never overlap
        self.mind = Mind(files.folder(engine.settings_file), engine.diag.event)
        self.connect = self._connect            # tests replace this

    # ---- what the window shows -------------------------------------------------------
    def snapshot(self) -> dict:
        word = getattr(self.engine.cfg, "assist_word", None) if self.engine.cfg else None
        return {"word": word, "news": self._news, **self._status}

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
        self._free, self._clear = "", False
        self.listening = True
        self._report("listening", "What should I do?")
        threading.Thread(target=self._warm_up, daemon=True).start()     # find the game while the player speaks

    # ---- the better ear and the reader (mind.py) ---------------------------------------
    def prepare(self) -> None:
        """Called when the microphone goes on: gets both ready, if this game has AI Assist."""
        if not (self.engine.cfg and self.engine.cfg.assist_word):
            return self.mind.rest()
        self.mind.start(reader=self._small_things)
        if files.wanted() and not self.mind.folder.is_dir():
            threading.Thread(target=self._fetch, daemon=True).start()

    def _fetch(self) -> None:
        shown = 0

        def progress(part: float) -> None:
            nonlocal shown
            if int(part * 20) > shown:
                shown = int(part * 20)
                self._getting(f"Getting better hearing for AI Assist: {shown * 5}%")
        try:
            if files.fetch(self.mind.folder, progress):
                self._getting("")
                self.mind.start(reader=self._small_things)
        except Exception as exc:        # offline, no room...: tried again the next time the microphone goes on
            self.engine.diag.event("assist_mind", error=repr(exc))
            self._getting("")

    def _getting(self, text: str) -> None:
        self._news = text
        self.engine.bus.publish("assist", self.snapshot())

    def better_ear(self):
        """What hears the next sentence: sound in, text out. None while it isn't there."""
        if not self.mind.hears:
            return None
        rate, words = self.engine.cfg.sample_rate, likely_words(self.word, self._small_things)
        return lambda sound: self.mind.hear(sound, rate, words)

    def _understand(self, fixed: str, free: str):
        """The steps in a sentence, from both recognisers' versions of it."""
        if not (free and self._clear):
            return steps(fixed, free, self.word, self._small_things)
        said = taught.after_word(free, self.word, self.word in fixed.split())
        if not self._small_things:
            clear = steps(said, said, self.word, False)     # the fixed one bends the names of Pokémon and items
            if clear == "" or isinstance(clear, list) and any(isinstance(g, Fight) for g in clear):
                return steps(fixed, said, self.word, False)     # but it hears the numbers of the combos best
            return clear
        rules = steps(said, said, self.word, True)      # it hears better than the fixed one, also our own words
        return taught.decide(rules, self.mind.read(said) if rules is not None else None, said)

    def _warm_up(self) -> None:
        try:
            self._ready()
        except Exception:
            pass                # reported when the sentence is known

    def heard(self, kind: str, text: str) -> None:
        """What was recognised after the assist word."""
        if not self.listening:
            return
        if kind in ("free", "clear"):
            self._free, self._clear = text, kind == "clear"     # "final" follows at once
            return
        if kind == "final":
            goal = self._in_order(self._understand(text, self._free))
            text, self._free = f"{text} {self._free}", ""
        else:
            goal = understand(text, self.word)
        if goal is None:                                # "stop" works before the sentence is over
            self.listening = False
            self._report("stopped", "Stopped")
        elif kind == "final" and isinstance(goal, list):
            self.listening = False
            self.begin(goal)
        elif kind == "final" and text.replace("[unk]", "").replace(self.word, "").strip():
            self.listening = False
            self._report("failed", "I didn't understand that")
        elif time.monotonic() - self._since > SENTENCE_S:
            self.listening = False
            self._report("failed", "I didn't hear what to do")

    def _in_order(self, goals):
        """Each step in full: "the torch on the left, then the one on the right" is two torches to light."""
        if not isinstance(goals, list):
            return goals
        out: list[Goal | Fight | Deed | Errand] = []
        for goal in goals:
            goal = self._once_more(goal, out[-1] if out else self._last)
            if goal == "":
                return ""
            out.append(goal)
        return out

    @staticmethod
    def _once_more(goal, last):
        """"The other one", "the one on the right": what was asked last, with another one."""
        if isinstance(goal, Goal) and goal.other and goal.kind is None and isinstance(last, Errand) and last.thing:
            return replace(last, other=True)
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

    def begin(self, goals: list[Goal | Fight | Deed | Errand]) -> None:
        self._last = goals[-1]
        threading.Thread(target=self._begin, args=(goals, self._since), daemon=True).start()

    def _begin(self, goals: list[Goal | Fight | Deed | Errand], since: float) -> None:
        """One step after the other. A step that doesn't end well ends the sentence."""
        with self._gate:
            if since != self._since:
                return
            self._busy = since
        try:
            for i, goal in enumerate(goals, 1):
                if self._step(goal, since, i, len(goals)) != "done":
                    return
        finally:
            with self._gate:
                if self._busy == since:
                    self._busy, self._reading = 0.0, False

    def _step(self, goal: Goal | Fight | Deed | Errand, since: float, number: int, of: int) -> str:
        """Carries out one step. Returns how it ended ("done", "failed", "stopped" or "" when the player took over)."""
        eyes, ended = None, ""

        def report(state: str, text: str) -> None:
            nonlocal ended
            ended = state
            if of > 1:
                text = f"Step {number} of {of}: {text}"
                if state == "done" and number < of:
                    state = "working"
            if since == self._since:
                self._report(state, text)

        try:
            grab, look = self._ready()
            reader = self._words() if isinstance(goal, Errand) else None
            cfg = self.engine.cfg
            free = cfg.assist_free
            eyes = (FreeEyes if free else Eyes)(grab, look).start()
            if number > 1 and not self._settled(eyes, since, number, of):
                return ""
            here = eyes.state()
        except NoPicture as exc:
            report("failed", str(exc))
        except Exception as exc:
            self.engine.diag.event("assist_error", error=repr(exc))
            report("failed", "I can't see the game right now")
        else:
            met = self._met if getattr(goal, "other", False) else []
            near = 16 if free else 1            # pixels or squares
            skip = frozenset(p.id for p in (*here.others, *(here.things if free else ())) for x, y in met
                             if abs(p.x - here.x - x) + abs(p.y - here.y - y) <= near)
            with self._gate:
                if since != self._since or self.listening or self.engine.pad is None:
                    return ""           # another command came first
                if isinstance(goal, Deed):
                    runner = DeedRunner(self.engine.pad, eyes, goal, report, skip=skip)
                elif isinstance(goal, Errand):
                    runner = ErrandRunner(self.engine.pad, eyes, goal, report, skip=skip, reader=reader)
                elif free:
                    runner = FreeRunner(self.engine.pad, eyes, goal, report, combos=saved_combos(cfg), skip=skip)
                else:
                    runner = Runner(self.engine.pad, eyes, goal, report, skip=skip)
                self.runner = runner
                runner.start()
            runner.thread.join()
            if runner.person is not None:
                x, y = runner.at
                self._met = [(a + here.x - x, b + here.y - y) for a, b in met] + [(runner.person.x - x, runner.person.y - y)]
        finally:
            if eyes is not None:
                eyes.close()
        return ended

    def _settled(self, eyes, since: float, number: int, of: int) -> bool:
        """Before the next step: the new room is there, and any text has been read. The player reads on
        with their own words, so those don't end the sentence here (see cancel)."""
        began = walking = time.monotonic()
        while since == self._since and not self.listening:
            now = time.monotonic()
            if eyes.state().screen == "walk":
                if now - walking >= SETTLED_S:
                    with self._gate:
                        self._reading = False
                    return since == self._since
            else:
                walking = now
                if not self._reading and now - began > SETTLED_S:
                    with self._gate:
                        self._reading = True
                    self._report("working", f"Step {number} of {of} follows when this text is over")
                if now - began > READ_S:
                    self._report("stopped", f"Step {number} of {of} is off: this takes too long")
                    return False
            time.sleep(0.02)
        return False

    def cancel(self, actions=()) -> None:
        """Called before every other command. Costs next to nothing when AI Assist isn't in use."""
        with self._gate:
            if self._reading and actions and all(isinstance(a, Tap) and a.button in READ_ON for a in actions):
                return                  # "a" only turns the page
            took_over = self._busy != 0.0 and self._status["state"] == "working"      # also in between two steps
            self._since, self._busy, self._reading = 0.0, 0.0, False
            runner, self.runner = self.runner, None
            took_over = runner is not None and runner.cancel() or took_over
        if self.listening:
            self.listening = False
            self._report("stopped", "Stopped")
        elif took_over:
            self._report("stopped", "You took over")

    def close(self) -> None:
        self.cancel()
        self.mind.close()
        with self._connecting:
            if self._brain is not None:
                self._brain.close()
                self._brain = None
            if self._reader is not None:
                self._reader.close()
                self._reader = None

    def _words(self):
        """What reads the menus, or None. It comes with the app, and stays open after its first use."""
        with self._connecting:
            if self._reader is None or not self._reader.alive:
                here = Path(self.engine.model_path).parent
                if not reading.ready(here):
                    return None
                self._reader = reading.Reader(here)
            return self._reader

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
