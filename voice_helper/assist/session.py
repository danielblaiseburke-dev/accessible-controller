"""AI Assist inside the app: from the assist word to a finished goal.

listen() -> the next sentence goes to heard() -> a Runner carries it out -> the player may cancel()
at any moment with any word. The app window is told through "assist" events.
"""

from __future__ import annotations

import sys
import threading
import time

from . import memory
from .firered import FireRed
from .runner import Runner
from .speech import Goal, phrases, understand

SENTENCE_S = 6.0        # give the buttons back if no sentence follows the assist word


class AssistSession:
    def __init__(self, engine):
        self.engine = engine
        self.listening = False
        self.phrases = phrases("assist")
        self.runner: Runner | None = None
        self._since = 0.0
        self._status = {"state": "idle", "text": ""}
        self._met: set[int] = set()             # people already chosen, for "the other one"
        self._met_on: tuple | None = None
        self._game: FireRed | None = None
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

    def listen(self) -> None:
        self.phrases = phrases(self.word)
        self._since = time.monotonic()
        self.listening = True
        self._report("listening", "What should I do?")
        threading.Thread(target=self._warm_up, daemon=True).start()     # find the game while she speaks

    def _warm_up(self) -> None:
        try:
            self._ready()
        except Exception:
            pass                # reported when the sentence is known

    def heard(self, kind: str, text: str) -> None:
        """What was recognised after the assist word."""
        if not self.listening:
            return
        goal = understand(text, self.word)
        if goal is None:                                # "stop" works before the sentence is over
            self.listening = False
            self._report("stopped", "Stopped")
        elif kind == "final" and isinstance(goal, Goal):
            self.listening = False
            self.begin(goal)
        elif kind == "final" and text.replace("[unk]", "").replace(self.word, "").strip():
            self.listening = False
            self._report("failed", "I didn't understand that")
        elif time.monotonic() - self._since > SENTENCE_S:
            self.listening = False
            self._report("failed", "I didn't hear what to do")

    def begin(self, goal: Goal) -> None:
        threading.Thread(target=self._begin, args=(goal, self._since), daemon=True).start()

    def _begin(self, goal: Goal, since: float) -> None:
        try:
            game = self._ready()
            here = game.state().map_id
        except NotReady as exc:
            self._report("failed", str(exc))
            return
        except Exception as exc:
            self.engine.diag.event("assist_error", error=repr(exc))
            self._report("failed", "I can't read the game right now")
            return
        if not goal.other or here != self._met_on:
            self._met, self._met_on = set(), here
        with self._gate:
            if since != self._since or self.listening or self.engine.pad is None:
                return              # another command came first
            runner = Runner(self.engine.pad, game, goal, self._report, skip=frozenset(self._met))
            self.runner = runner
            runner.start()
        runner.thread.join()
        if runner.target is not None:
            self._met.add(runner.target)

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

    # ---- finding the running game ----------------------------------------------------
    def _ready(self) -> FireRed:
        with self._connecting:
            if self._game is not None:
                try:
                    if self._game.valid():
                        return self._game
                except memory.GameGone:
                    pass
                self._game.mem.close()
                self._game = None
            self._game = self.connect()
            return self._game

    def _connect(self) -> FireRed:
        from .. import roms
        if sys.platform != "win32":
            raise NotReady("AI Assist only works on Windows for now")
        pids = memory.mgba_pids()
        if not pids:
            raise NotReady("Open the game in mGBA first")
        found = [r for r in roms.cached_scan(self.engine.store.app().get("rom_folder")) if r.get("code") in ("BPRE", "BPGE")]
        if not found:
            raise NotReady("I can't find the FireRed game file. Set the games folder in Settings, Admin")
        for rom in found:
            data = memory.load_rom(rom["path"])
            if not FireRed.supports(data):
                continue
            for pid in pids:
                blocks = memory.windows_blocks(pid)
                for read, close in blocks:
                    game = FireRed(memory.GameMemory(read, data, close))
                    if game.valid():
                        return game
        raise NotReady("I can't find FireRed or LeafGreen running in mGBA")


class NotReady(Exception):
    """AI Assist can't start; the text tells the player why."""
