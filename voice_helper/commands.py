"""Turn recognised words into controller actions. No audio or hardware here, so it is easy to test."""

from __future__ import annotations

from dataclasses import dataclass

from .config import Config


@dataclass(frozen=True)
class Tap:
    button: str
    ms: int = 0             # how long it stays down; 0 = the usual length
    times: int = 1          # presses in a row
    gap_ms: int = 200       # time between those presses


@dataclass(frozen=True)
class Hold:
    button: str
    ms: int = 0             # let go by itself after this long; 0 = until "stop"


@dataclass(frozen=True)
class Repeat:
    """Keep tapping a button (e.g. A to skip through text) until stopped."""
    button: str
    every_ms: int
    times: int = 0          # presses before it stops by itself; 0 = until "stop"


@dataclass(frozen=True)
class Toggle:
    """Hold a button down; saying its word again lets go."""
    button: str


@dataclass(frozen=True)
class Sequence:
    """Steps played in order: (buttons pressed together, milliseconds). No buttons = a pause."""
    name: str
    steps: tuple[tuple[tuple[str, ...], int], ...]


@dataclass(frozen=True)
class ReleaseAll:
    pass


@dataclass(frozen=True)
class Sleep:
    """Stop acting on words until the wake word (the app shows "Paused")."""


@dataclass(frozen=True)
class Wake:
    pass


@dataclass(frozen=True)
class AppMode:
    """Switch to steering the app window by voice (the engine changes the word list)."""


# Words understood while steering the app window. "game" (or the app word) goes back to playing.
NAV_WORDS = ["up", "down", "left", "right", "next", "previous", "select", "back", "help",
             "play", "controls", "learn", "combos", "profiles", "calibrate", "settings", "admin", "game"]
NAV_PAGES = {"play", "controls", "learn", "combos", "profiles", "calibrate", "settings", "admin"}
# While a text box is being filled by voice, these words edit it instead of being typed.
DICTATION_WORDS = {"done": "done", "finished": "done", "cancel": "cancel", "delete": "delete", "clear": "clear"}


Action = Tap | Hold | Repeat | Toggle | Sequence | ReleaseAll | Sleep | Wake | AppMode


def describe(action: Action) -> str:
    """Short text for the app's activity feed."""
    if isinstance(action, Tap):
        return f"press {action.button}"
    if isinstance(action, Hold):
        return f"hold {action.button}"
    if isinstance(action, Toggle):
        return f"toggle {action.button}"
    if isinstance(action, Repeat):
        return f"repeat {action.button}"
    if isinstance(action, Sequence):
        return f"sequence {action.name}"
    if isinstance(action, ReleaseAll):
        return "release all"
    if isinstance(action, Sleep):
        return "paused"
    if isinstance(action, Wake):
        return "listening again"
    if isinstance(action, AppMode):
        return "steering the app"
    return str(action)


class CommandParser:
    """Feeds words one at a time; remembers whether "go" or "step" was just said.

    With walk mode on (the default), a direction word keeps walking until "stop";
    saying another direction switches straight away. "step <direction>" is a single
    press, for menus. "skip" keeps tapping A until "stop".
    """

    def __init__(self, config: Config):
        self.config = config
        self._pending: str | None = None  # "hold" or "step"
        self.asleep = False

    def feed(self, word: str) -> list[Action]:
        word = word.lower()
        cfg = self.config
        if self.asleep:
            if cfg.wake_word and word == cfg.wake_word:
                self.asleep = False
                return [Wake()]
            return []
        if cfg.app_word and word == cfg.app_word:
            self._pending = None
            return [ReleaseAll(), AppMode()]
        if cfg.sleep_word and word == cfg.sleep_word:
            self._pending = None
            self.asleep = True
            return [ReleaseAll(), Sleep()]
        if word in cfg.stop_words:
            self._pending = None
            return [ReleaseAll()]
        if cfg.hold_word and word == cfg.hold_word:
            self._pending = "hold"
            return []
        if cfg.step_word and word == cfg.step_word:
            self._pending = "step"
            return []
        if cfg.repeat_word and word == cfg.repeat_word:
            self._pending = None
            return [Repeat(cfg.repeat_button, cfg.repeat_every_ms)]
        combo = cfg.combos.get(word)
        if combo is not None:
            self._pending = None
            if combo.mode == "sequence":
                return [Sequence(word, tuple((st.buttons, st.ms) for st in combo.steps))]
            make = Hold if combo.mode == "hold" else Tap
            return [make(b) for b in combo.buttons]
        button = cfg.buttons.get(word)
        if button is None:
            return []  # unknown or "[unk]": ignore
        pending, self._pending = self._pending, None
        if pending == "hold":
            return [Hold(button)]
        if pending == "step":
            return [Tap(button)]
        mode = cfg.mode_for_word(word, button)
        t = cfg.timing.get(button)
        if mode == "hold":
            return [Hold(button, t.hold_ms if t else 0)]
        if mode == "toggle":
            return [Toggle(button)]
        if mode == "repeat":
            every, times = cfg.repeat_opts.get(button, (cfg.repeat_every_ms, 0))
            return [Repeat(button, every, times)]
        if t:
            return [Tap(button, t.press_ms, t.times, t.gap_ms)]
        return [Tap(button)]

    def end_of_utterance(self) -> None:
        # "go" or "step" followed by a pause does nothing; the next word is a normal press.
        self._pending = None


class UtteranceTracker:
    """Acts on words as soon as they appear in partial results, without acting twice.

    Vosk keeps re-sending the growing list of words for the current utterance
    ("up", then "up up", ...), then sends a final result. We remember how many
    words of this utterance we already acted on.

    Vosk's first guess for a word can change ("a" becomes "up" a moment later), so a
    word in a partial result only counts once it has stayed the same for
    `confirm_partials` partial results in a row (one every 100 ms from the listener).
    """

    def __init__(self, parser: CommandParser, trigger_on_partial: bool = True, confirm_partials: int = 1):
        self.parser = parser
        self.trigger_on_partial = trigger_on_partial
        self.confirm_partials = max(1, confirm_partials)
        self._done = 0
        self._recent: list[list[str]] = []

    def _act_up_to(self, words: list[str], upto: int) -> list[Action]:
        actions: list[Action] = []
        for w in words[self._done:upto]:
            actions.extend(self.parser.feed(w))
        self._done = max(self._done, upto)
        return actions

    def partial(self, text: str) -> list[Action]:
        if not self.trigger_on_partial:
            return []
        words = _split(text)
        self._recent = (self._recent + [words])[-self.confirm_partials:]
        if len(self._recent) < self.confirm_partials:
            return []
        stable = 0
        while stable < len(words) and all(len(r) > stable and r[stable] == words[stable] for r in self._recent):
            stable += 1
        return self._act_up_to(words, stable)

    def final(self, text: str) -> list[Action]:
        words = _split(text)
        actions = self._act_up_to(words, len(words))
        self._done = 0
        self._recent = []
        self.parser.end_of_utterance()
        return actions


def _split(text: str) -> list[str]:
    return [w for w in text.lower().split() if w != "[unk]"]
