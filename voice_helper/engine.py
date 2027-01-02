"""The app's engine: one profile, one virtual controller, one microphone listener.

The window (app.py + web/) only talks to this class. Everything it does is reported as
events ("pad", "heard", "state", ...) that the window shows live.
"""

from __future__ import annotations

import json
import queue
import threading
import time
from pathlib import Path

from . import progress
from .commands import DIRECTION_MS, DICTATION_WORDS, NAV_WORDS, CONSOLE_REST, CONSOLE_WORDS, console_named, AppMode, Assist, ReleaseAll, Sleep, UtteranceTracker, Wake, describe
from .config import Config, ConfigError, parse_config
from .pad import BasePad, PrintPad, make_pad
from .profiles import ProfileStore
from .wordlist import TALK, UNKNOWN


class EventBus:
    def __init__(self):
        self._subs: list[queue.Queue] = []
        self._lock = threading.Lock()
        self.taps: list = []        # e.g. the diagnostic log; called for every event

    # A window counts as open only while its connection really takes what we send: the page gets at least
    # a ping every 5 s, so one that hasn't for this long is gone (e.g. a connection left half-open by the
    # computer sleeping), and must not keep the app from quitting and updating.
    STALE_S = 20.0

    def subscribe(self) -> queue.Queue:
        q: queue.Queue = queue.Queue(maxsize=500)
        q.last_ok = time.monotonic()          # set by whoever delivers to the window
        with self._lock:
            self._subs.append(q)
        return q

    @staticmethod
    def delivered(q: queue.Queue) -> None:
        q.last_ok = time.monotonic()

    def unsubscribe(self, q: queue.Queue) -> None:
        with self._lock:
            if q in self._subs:
                self._subs.remove(q)

    @property
    def count(self) -> int:
        """Windows that are really connected (see STALE_S)."""
        now = time.monotonic()
        with self._lock:
            return sum(1 for q in self._subs if now - getattr(q, "last_ok", now) < self.STALE_S)

    def publish(self, kind: str, data) -> None:
        for tap in self.taps:
            try:
                tap(kind, data)
            except Exception:
                pass
        with self._lock:
            subs = list(self._subs)
        for q in subs:
            try:
                q.put_nowait((kind, data))
            except queue.Full:
                pass


class Engine:
    def __init__(self, store: ProfileStore, model_path: str | Path, settings_file: Path):
        self.store = store
        self.model_path = str(model_path)
        self.settings_file = settings_file
        self.bus = EventBus()
        self._lock = threading.RLock()
        self.cfg: Config | None = None
        self.profile: dict | None = None
        self.pad: BasePad | None = None
        self.pad_error: str | None = None
        self._pad_output: str | None = None
        self.tracker: UtteranceTracker | None = None
        self.listening = False
        self.asleep = False
        self.app_mode = False
        self.dictating = False      # a text box in the app is being filled by voice
        self.listen_error: str | None = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_level = 0.0
        self._last_partial = ""
        self.training = False
        self._train_stop = threading.Event()
        self.update_status: dict = {"state": "idle"}
        from .diaglog import DiagLog
        self.diag = DiagLog(store.root)
        self.bus.taps.append(self._log_event)
        from .face_input import FaceInput   # Stage 2: face and head, next to voice
        self.face = FaceInput(self, Path(self.model_path).parent / "face_landmarker.task")
        from .assist.session import AssistSession
        self.assist = AssistSession(self)
        from .progress.watcher import Watcher
        self.watcher = Watcher(self, Path(self.model_path).parent)
        from .screens import Recorder
        self.recorder = Recorder(self, store.root / "screens")
        store.ensure()
        self.load_profile(store.app()["active_profile"])

    # ---- state -------------------------------------------------------------------
    def snapshot(self) -> dict:
        pad = self.pad
        return {
            "listening": self.listening,
            "asleep": self.asleep,
            "app_mode": self.app_mode,
            "dictating": self.dictating,
            "nav_words": self.nav_words(),
            "assist": self.assist.snapshot(),
            "screens": self.recorder.snapshot(),
            "listen_error": self.listen_error,
            "pad_error": self.pad_error,
            "pad_link": getattr(pad, "link", None),      # Switch games: "" = linked, else what it waits for
            "profile": self.profile,
            "profiles": self.store.list(),
            "app": self.store.app(),
            "down": sorted(pad.down) if pad else [],
            "held": sorted(pad.held) if pad else [],
            "repeating": pad.repeating if pad else None,
            "vocabulary": self.cfg.vocabulary if self.cfg else [],
            "training": self.training,
            "last_training": self.last_training(),
            "update": self.update_status,
            "face": self.face.snapshot() if getattr(self, "face", None) else None,
            "library": self.library(),
            "progress": progress.snapshot((self.profile or {}).get("config")),
        }

    def last_training(self) -> dict | None:
        """The last voice training's results, so they are still shown after the app reopens."""
        f = Path(self.store.root) / "training" / "summary.json"
        try:
            mtime = f.stat().st_mtime
        except OSError:
            return None
        if getattr(self, "_last_training", (None, None))[0] != mtime:
            try:
                self._last_training = (mtime, json.loads(f.read_text(encoding="utf-8")))
            except (OSError, ValueError):
                return None
        return self._last_training[1]

    def library(self) -> dict:
        """My Games: which games have their ROM on this computer (see roms.py)."""
        from . import roms
        try:
            return roms.library(self.store.app(), [p.get("game") for p in self.store.list()])
        except Exception as exc:   # an unreadable folder must never break the window
            return {"folder": "", "folder_ok": False, "mgba": None, "games": {}, "unmatched": [], "count": 0,
                    "error": str(exc)}

    LOGGED = ("heard", "action", "pad", "nav", "dictate", "assist")

    def _log_event(self, kind: str, data) -> None:
        if kind in self.LOGGED:
            if kind == "pad":
                pad = self.pad
                data = {**data, "stick": list(pad.stick) if pad is not None else None}
            self.diag.event(kind, **(data if isinstance(data, dict) else {"data": data}))   # "kind" in data -> "type"

    def _state_changed(self) -> None:
        self.bus.publish("state", self.snapshot())

    # ---- profiles ----------------------------------------------------------------
    def load_profile(self, pid: str) -> None:
        self.assist.cancel()
        with self._lock:
            profile = self.store.get(pid)
            cfg = parse_config(progress.with_combos(profile["config"]))
            self.profile, self.cfg = profile, cfg
            game_name = ((profile.get("config") or {}).get("game") or {}).get("name")
            if game_name:
                last = dict(self.store.app().get("last_profiles") or {})
                if last.get(game_name) != pid:
                    last[game_name] = pid
                    self.store.set_app(last_profiles=last, _quiet=True)
            self.diag.event("profile", id=pid, name=profile.get("name"), output=cfg.output,
                            buttons=cfg.buttons, modes=cfg.modes, word_modes=cfg.word_modes,
                            timing={b: str(t) for b, t in cfg.timing.items()}, directions_walk=cfg.directions_walk,
                            tap_ms=cfg.tap_ms,
                            confirm_ms=cfg.confirm_ms, direction_ms=DIRECTION_MS, trigger_on_partial=cfg.trigger_on_partial)
            self.store.set_app(active_profile=pid)
            self.tracker = UtteranceTracker.for_config(cfg)
            self.asleep = False
            # Steering stays as it was: a profile chosen by voice in the app mustn't drop the player
            # out of steering (page names were ignored until "controller" again).
            self._make_pad()
            if self.listening:
                self._restart_listener()
        if getattr(self, "face", None) is not None:
            self.face.reload()
        self._state_changed()

    def save_profile(self, pid: str, name: str, config: dict) -> None:
        # What was found in the game is only changed by found() and set_progress(): the window may
        # still be holding an older copy of it.
        kept = self.store.get(pid)["config"].get("progress")
        config = {k: v for k, v in config.items() if k != "progress"}
        self.store.save(pid, name, {**config, "progress": kept} if kept else config)
        if self.profile and pid == self.profile["id"]:
            self.load_profile(pid)
        else:
            self._state_changed()

    # ---- combos by game progress ---------------------------------------------------
    def found(self, pid: str, unlocks: set[str]) -> None:
        """Seen on the game's screen (progress/watcher.py)."""
        self._progress(pid, unlocks, True, "seen")

    def set_progress(self, pid: str, unlock: str, on: bool) -> None:
        """Ticked or unticked by the player."""
        self._progress(pid, {unlock}, on, "ticked")

    def reset_progress(self, pid: str) -> None:
        """A new game: nothing found yet."""
        self._progress(pid, set(), False, "")

    def _progress(self, pid: str, unlocks: set[str], on: bool, how: str) -> None:
        with self._lock:
            profile = self.store.get(pid)
            config = profile["config"]
            cat = progress.catalogue_for(config)
            if cat is None:
                raise ConfigError("There is no list of combos for this game yet.")
            was = {c["id"]: c for c in progress.combos(cat, config)}
            new = None
            for u in unlocks:
                new = progress.mark(cat, new or config.get("progress"), u, on, how)
            new = new or {"have": {}, "not": []}
            if new == config.get("progress"):
                return
            config["progress"] = new
            self.store.save(pid, profile["name"], config)
            fresh = [c for c in progress.combos(cat, config) if c["unlocked"] and not was[c["id"]]["unlocked"]]
            self.diag.event("progress", profile=pid, unlocks=sorted(unlocks), on=on, how=how, combos=[c["id"] for c in fresh])
            if self.profile and pid == self.profile["id"]:
                # In the middle of a game: only the words change. Nothing is let go and the microphone stays on.
                self.profile = self.store.get(pid)
                self.cfg = parse_config(progress.with_combos(self.profile["config"]))
                if self.tracker is not None:
                    self.tracker.parser.config = self.cfg
        self._state_changed()
        if how == "seen" and fresh:
            self.bus.publish("unlocked", {"items": [cat.unlocks[u].name for u in sorted(unlocks)],
                                          "combos": [{"name": c["name"], "word": c["word"]} for c in fresh]})

    def _make_pad(self) -> None:
        cfg = self.cfg
        assert cfg is not None
        if self.pad is not None and self._pad_output == cfg.output:
            self.pad.tap_ms = cfg.tap_ms
            if cfg.output == "dsu" and hasattr(self.pad, "settings"):
                self.pad.settings = cfg.dsu
            return
        if self.pad is not None:
            self.pad.release_all()
            self.pad.close()
        try:
            pad = make_pad(cfg.output, cfg.tap_ms, cfg.keyboard, cfg.mouse, cfg.walking, cfg.dsu)
            self.pad_error = None
        except RuntimeError as exc:
            pad = PrintPad(cfg.tap_ms, quiet=True)
            self.pad_error = str(exc)
        pad.listeners.append(self._on_pad)
        if hasattr(pad, "on_link"):
            pad.on_link = self._state_changed
        self.pad, self._pad_output = pad, cfg.output
        self.diag.event("pad_made", output=cfg.output, pad=type(pad).__name__, error=self.pad_error,
                        tap_ms=cfg.tap_ms)

    def _on_pad(self, down: set[str], held: set[str]) -> None:
        self.bus.publish("pad", {"down": sorted(down), "held": sorted(held),
                                 "repeating": self.pad.repeating if self.pad else None})

    # ---- actions -----------------------------------------------------------------
    def nav_words(self) -> list[str]:
        cfg = self.cfg
        extra = [w for w in ((cfg.app_word, cfg.sleep_word) if cfg else ()) if w and w not in NAV_WORDS]
        return NAV_WORDS + [*CONSOLE_WORDS, *CONSOLE_REST] + extra

    def _vocab(self) -> list[str] | None:
        if self.app_mode and self.dictating:
            return None     # open dictation
        if self.assist.listening and not self.app_mode:
            return self.assist.phrases
        return self.nav_words() if self.app_mode else (self.cfg.vocabulary if self.cfg else [])

    def set_dictation(self, on: bool) -> None:
        self.dictating = bool(on) and self.app_mode
        self._state_changed()

    def _dictate(self, text: str) -> None:
        """Words for the text box the app highlighted; done / cancel / delete / clear edit it."""
        words = [w for w in text.lower().split() if w != "[unk]"]
        typed: list[str] = []
        for w in words:
            cmd = DICTATION_WORDS.get(w)
            if cmd is None:
                typed.append(w)
                continue
            if typed:
                self.bus.publish("dictation", {"text": " ".join(typed)})
                typed = []
            self.bus.publish("dictation", {"cmd": cmd})
            if cmd in ("done", "cancel"):
                self.set_dictation(False)
                return
        if typed:
            self.bus.publish("dictation", {"text": " ".join(typed)})

    def set_app_mode(self, on: bool) -> None:
        self.assist.cancel()
        if on and self.pad is not None:
            self.pad.release_all()
        self.app_mode = on
        if not on:
            self.dictating = False
        if self.tracker is not None:
            self.tracker.final("")
        self._state_changed()

    def _nav(self, text: str) -> None:
        """While steering the app: each recognised word moves around the window."""
        talking = TALK in text.split()      # somebody chatting, not steering: only "game" still counts
        shape = None if talking else console_named(text)
        if shape:
            return self.bus.publish("nav", {"cmd": "console", "shape": shape})
        for word in text.lower().split():
            if word in (UNKNOWN, TALK) or (talking and word != "game"):
                continue
            if word == "game" or (self.cfg and word == self.cfg.app_word):
                self.set_app_mode(False)
                self.bus.publish("action", {"text": "back to the game", "source": "voice", "t": time.time()})
                return
            if self.cfg and word == self.cfg.sleep_word and not talking:
                # "sleep" works while steering too: back to the game, paused, until the wake word.
                self.set_app_mode(False)
                self.asleep = True
                self._state_changed()
                self.bus.publish("action", {"text": "paused", "source": "voice", "t": time.time()})
                return
            if word in NAV_WORDS:
                self.bus.publish("nav", {"cmd": word})

    def _apply(self, actions, source: str) -> None:
        if actions:
            self.assist.cancel(actions)     # the player's own words always win
        for action in actions:
            if isinstance(action, Assist):
                if self.pad is not None:
                    self.pad.release_all()
                self.assist.listen()
            elif isinstance(action, AppMode):
                self.set_app_mode(True)
            elif isinstance(action, Sleep):
                self.asleep = True
                self._state_changed()
            elif isinstance(action, Wake):
                self.asleep = False
                self._state_changed()
            elif self.pad is not None:
                self.pad.apply(action)
            self.bus.publish("action", {"text": describe(action), "source": source, "t": time.time()})

    def type_text(self, text: str) -> None:
        """Act on typed words exactly as if they were spoken (for testing without a mic)."""
        with self._lock:
            tracker = self.tracker
        if tracker is None:
            return
        self.bus.publish("heard", {"kind": "final", "text": text.lower().strip(), "typed": True})
        if self.app_mode:
            self._dictate(text) if self.dictating else self._nav(text)
            return
        actions = tracker.final(text)
        self._apply(actions, "typed")
        if any(isinstance(a, Assist) for a in actions):
            self.assist.heard("clear", text)
            self.assist.heard("final", text)
        self.asleep = tracker.parser.asleep

    def try_button(self, button: str) -> None:
        self.assist.cancel()
        if self.pad is not None:
            self.pad.tap(button)

    def release_all(self) -> None:
        if self.pad is not None:
            self._apply([ReleaseAll()], "button")

    def install_driver(self, msi: Path) -> None:
        import subprocess
        subprocess.Popen(["msiexec", "/i", str(msi)])

    def retry_pad(self) -> None:
        with self._lock:
            self._pad_output = None
            self._make_pad()
        self.face.reload()
        self._state_changed()

    # ---- listening ---------------------------------------------------------------
    def start_listening(self) -> None:
        with self._lock:
            if self.listening or self.training:
                return
            self.listening = True
            self.listen_error = None
            self._start_listener()
        self.diag.event("listening", on=True, mic=self.store.app().get("mic"))
        self._state_changed()

    def stop_listening(self) -> None:
        with self._lock:
            self.listening = False
            self._stop_listener()
            if self.pad is not None:
                self.pad.release_all()
        self.diag.event("listening", on=False)
        self.bus.publish("level", 0)
        self._state_changed()

    def set_listening(self, on: bool) -> None:
        self.start_listening() if on else self.stop_listening()

    def _restart_listener(self) -> None:
        self._stop_listener()
        self._start_listener()

    def _stop_listener(self) -> None:
        self.assist.cancel()
        self._stop.set()
        t = self._thread
        if t is not None and t is not threading.current_thread():
            t.join(timeout=3)
        self._thread = None

    def _start_listener(self) -> None:
        self._stop = threading.Event()
        stop = self._stop
        cfg = self.cfg
        self.assist.prepare()
        mic = self.store.app().get("mic")
        self._thread = threading.Thread(target=self._listen_loop, args=(cfg, mic, stop), daemon=True)
        self._thread.start()

    def _on_level(self, level: float) -> None:
        if abs(level - self._last_level) > 0.02 or level == 0:
            self._last_level = level
            self.bus.publish("level", round(level, 3))

    def _heard(self, kind: str, text: str) -> None:
        self.bus.publish("heard", {"kind": kind, "text": text.replace(TALK, UNKNOWN)})

    def _listen_loop(self, cfg: Config, mic, stop: threading.Event) -> None:
        try:
            from .listener import listen
            before = ""
            for kind, text in listen(self.model_path, self._vocab(), cfg.sample_rate, mic,
                                     stop=stop.is_set, on_level=self._on_level, vocab_fn=self._vocab,
                                     on_words=lambda words: self.diag.event("confidence", words=words),
                                     better_ear=self.assist.better_ear):
                if stop.is_set():
                    break
                tracker = self.tracker
                if tracker is None:
                    continue
                if kind == "reset":         # the word list changed: a new sentence starts
                    self._apply(tracker.final(""), "voice")
                    continue
                if self.app_mode:
                    if kind == "final" and text:
                        self._heard("final", text)
                        self._dictate(text) if self.dictating else self._nav(text)
                    elif kind == "partial" and text != self._last_partial:
                        self._last_partial = text
                        self._heard("partial", text)
                    continue
                if kind in ("free", "clear") and not self.assist.listening:
                    continue
                if self.assist.listening:
                    if text and (kind == "clear" or kind == "final" and before != "clear"):
                        self._heard("final", text)
                    before = kind
                    self.assist.heard(kind, text)
                    continue
                if text.replace(UNKNOWN, "").strip():
                    self.face.notice_speech()   # talking moves the mouth: mouth gestures wait
                if kind == "partial":
                    if text != self._last_partial:
                        self._last_partial = text
                        self._heard("partial", text)
                    actions = tracker.partial(text)
                else:
                    self._last_partial = ""
                    if text:
                        self._heard("final", text)
                    actions = tracker.final(text)
                self._apply(actions, "voice")
        except Exception as exc:  # missing model, no microphone, missing library...
            if not stop.is_set():
                self.listen_error = _friendly(exc)
                self.diag.event("listen_error", error=repr(exc))
                self.listening = False
                if self.pad is not None:
                    self.pad.release_all()
                self._state_changed()

    # ---- training ----------------------------------------------------------------
    def start_training(self, words: list[str] | None, rounds: int) -> None:
        from .trainer import default_words, record_samples, recommend_confirm_ms, summarise, training_dir
        with self._lock:
            if self.training:
                return
            cfg = self.cfg
            assert cfg is not None
            words = [w for w in (words or default_words(cfg)) if w in cfg.vocabulary] or default_words(cfg)
            was_listening = self.listening
            if was_listening:
                self.stop_listening()
            self.training = True
            self._train_stop = threading.Event()
        self._state_changed()
        stop = self._train_stop
        mic = self.store.app().get("mic")
        rec_dir = training_dir(self.settings_file)
        samples = []
        app_word = cfg.app_word
        by_voice = []   # the app word ("controller") said during training stops it and steers the app

        def prompt(word, n, total):
            self.bus.publish("train", {"step": "prompt", "word": word, "n": n, "rounds": total,
                                       "index": words.index(word), "count": len(words)})

        def preview(word):
            self.bus.publish("train", {"step": "preview", "word": word, "rounds": rounds,
                                       "index": words.index(word), "count": len(words)})

        def result(sample, n):
            if app_word and app_word not in words and app_word in (sample.final or "").split():
                by_voice.append(True)
                stop.set()
                return
            samples.append(sample)
            self.bus.publish("train", {"step": "result", "word": sample.target, "n": n,
                                       "correct": sample.correct, "heard": sample.final})

        def run():
            error = None
            try:
                record_samples(cfg, self.model_path, mic, rec_dir, words, rounds, prompt, result, stop.is_set, preview)
            except Exception as exc:
                error = _friendly(exc)
            summary = {"step": "done", "error": error, "samples": len(samples)}
            done = {w: sum(1 for s in samples if s.target == w) for w in words}
            left = [w for w in words if done[w] < rounds]
            if left and stop.is_set():
                summary["left"] = left       # stopped early: "Carry on" trains just these
            if samples:
                lines, weak = summarise(samples)
                # Nothing heard right (e.g. the microphone heard silence): no timing advice from that.
                confirm = recommend_confirm_ms(samples) if any(s.correct for s in samples) else None
                per_word = {}
                for s in samples:
                    w = per_word.setdefault(s.target, {"right": 0, "total": 0, "instead": []})
                    w["total"] += 1
                    w["right"] += int(s.correct)
                    if not s.correct:
                        w["instead"].append(s.final or "(nothing)")
                summary.update({"confirm_ms": confirm, "weak": weak, "words": per_word, "folder": str(rec_dir)})
                try:
                    rec_dir.mkdir(parents=True, exist_ok=True)
                    (rec_dir / "report.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
                except OSError:
                    pass
                try:   # the last result, kept with the player's data (it follows her when signed in)
                    keep = Path(self.store.root) / "training" / "summary.json"
                    keep.parent.mkdir(parents=True, exist_ok=True)
                    keep.write_text(json.dumps({k: v for k, v in summary.items() if k != "folder"}, indent=2), encoding="utf-8")
                    self.store._changed("app")
                except OSError:
                    pass
            self.training = False
            self.bus.publish("train", summary)
            self._state_changed()
            if was_listening or by_voice:
                self.start_listening()
            if by_voice:
                self.set_app_mode(True)

        threading.Thread(target=run, daemon=True).start()

    def stop_training(self) -> None:
        self._train_stop.set()

    def shutdown(self) -> None:
        self._train_stop.set()
        self._stop.set()
        self.assist.close()
        self.watcher.close()
        self.recorder.close()
        try:
            self.face.stop_all()
        except Exception:
            pass
        if self.pad is not None:
            self.pad.release_all()
            self.pad.close()
        self.diag.event("app_closed")
        self.diag.close()


def _friendly(exc: Exception) -> str:
    text = str(exc) or exc.__class__.__name__
    if isinstance(exc, ModuleNotFoundError):
        return f"Part of the speech engine is missing ({exc.name}). Reinstall the app."
    if "Error querying device" in text or "Invalid device" in text or "PortAudio" in text:
        return "Couldn't open the microphone. Pick another one on the Voice page."
    if isinstance(exc, ConfigError):
        return text
    return text
