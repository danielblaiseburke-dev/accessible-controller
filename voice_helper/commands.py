"""Turn recognised words into controller actions. No audio or hardware here, so it is easy to test."""

from __future__ import annotations

from dataclasses import dataclass

from .config import DIRECTIONS, NUMBERS, Config
from .listener import BLOCK_MS
from .wordlist import TALK, UNKNOWN

DIRECTION_MS = 100  # a direction's word waits at most this long, so walking starts and turns sooner
STOP_PARTIALS = 3   # a stop word acts after 100 ms, however long other words wait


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
class Sequence:
    """Steps played in order: (buttons pressed together, milliseconds). No buttons = a pause."""
    name: str
    steps: tuple[tuple[tuple[str, ...], int], ...]


@dataclass(frozen=True)
class ReleaseAll:
    pass


@dataclass(frozen=True)
class Release:
    """Let go of one button: its hold or repeat ("release a", or its own end word)."""
    button: str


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
NAV_WORDS = ["up", "down", "left", "right", "next", "previous", "select", "back", "help", "home",
             "play", "library", "controls", "learn", "combos", "profiles", "voice", "calibrate", "settings", "admin", "game"]
NAV_PAGES = {"play", "library", "controls", "learn", "combos", "profiles", "voice", "calibrate", "settings", "admin"}
# On the home screen a console's name opens its shape. Said in full ("PlayStation five", "game cube") it is still one name.
CONSOLE_WORDS = {"playstation": "playstation", "xbox": "xbox", "switch": "switch", "nintendo": "n64", "gameboy": "gameboy",
                 "gamecube": "gamecube", "cube": "gamecube"}
CONSOLE_REST = ["sixty", "four", "five", "one"]


def console_named(text: str) -> str | None:
    """The home screen shape somebody said, or None. "nintendo switch" is the Switch, not the Nintendo 64."""
    said = [CONSOLE_WORDS[w] for w in text.lower().replace("game boy", "gameboy").split() if w in CONSOLE_WORDS]
    return said[-1] if said else None


# While a text box is being filled by voice, these words edit it instead of being typed.
DICTATION_WORDS = {"done": "done", "finished": "done", "cancel": "cancel", "delete": "delete", "clear": "clear"}


@dataclass(frozen=True)
class Assist:
    """The assist word: what follows is a sentence for AI Assist, not button words."""


Action = Tap | Hold | Repeat | Sequence | ReleaseAll | Release | Sleep | Wake | AppMode | Assist


def describe(action: Action) -> str:
    """Short text for the app's activity feed."""
    if isinstance(action, Tap):
        return f"press {action.button}"
    if isinstance(action, Hold):
        return f"hold {action.button}"
    if isinstance(action, Repeat):
        return f"repeat {action.button}"
    if isinstance(action, Sequence):
        return f"sequence {action.name}"
    if isinstance(action, ReleaseAll):
        return "release all"
    if isinstance(action, Release):
        return f"let go of {action.button}"
    if isinstance(action, Sleep):
        return "paused"
    if isinstance(action, Wake):
        return "listening again"
    if isinstance(action, AppMode):
        return "steering the app"
    if isinstance(action, Assist):
        return "AI Assist listens"
    return str(action)


class CommandParser:
    """Feeds words one at a time; remembers whether "go" or "step" was just said.

    With walk mode on (the default), a direction word keeps walking until "stop";
    saying another direction switches straight away. "step <direction>" is a single
    press, for menus. "skip" keeps tapping A until "stop".
    """

    def __init__(self, config: Config):
        self.config = config
        self._pending: str | None = None  # "hold", "step", "repeat" or "release"
        self._lead: str | None = None     # that word itself, as not every word goes with every button
        self._said: str | None = None     # the button named just before, for "a hold"
        self._joined: tuple[str, str, str, bool] | None = None    # what "a hold" just did: word, way, button, undo it?
        self._was_held = False            # the button named just before was already held by its own word
        self._count = 0                   # "four a": a number said before the button's word
        self._last: tuple[str, bool] | None = None   # (button, was a single press) for "a four"
        self.asleep = False

    def feed(self, word: str) -> list[Action]:
        word = word.lower()
        joined, self._joined = self._joined, None
        button = self.config.buttons.get(word)
        if joined and button and not self.asleep:
            # "a hold b" said in one go means "hold b": a goes back to the single press it was.
            lead, way, before, undo = joined
            if self._goes_before(lead, button):
                self._pending, self._lead = way, lead
                return ([Release(before)] if undo and before != button else []) + self._feed(word)
        return self._feed(word)

    def _goes_before(self, lead: str, button: str) -> bool:
        hit = self.config.phrase_for(lead, button)
        return bool(hit) and hit[1] != "after"

    def _feed(self, word: str) -> list[Action]:
        cfg = self.config
        if self.asleep:
            if cfg.wake_word and word == cfg.wake_word:
                self.asleep = False
                return [Wake()]
            return []
        if cfg.app_word and word == cfg.app_word:
            self._pending = self._said = None
            return [ReleaseAll(), AppMode()]
        if cfg.sleep_word and word == cfg.sleep_word:
            self._pending = self._said = None
            self.asleep = True
            return [ReleaseAll(), Sleep()]
        if word in cfg.stop_words:   # always lets go of everything, whatever a button's own end word is
            self._pending = self._said = None
            self._count, self._last = 0, None
            return [ReleaseAll()]
        if word in cfg.end_words:
            self._pending = self._said = self._last = None
            return [Release(cfg.end_words[word])]
        if word in NUMBERS and word not in cfg.buttons:
            return self._number(NUMBERS[word])
        if cfg.is_phrase(word):
            said = self._said
            way, order = (said and cfg.phrase_for(word, said)) or (None, "before")
            if order != "before":                                                       # "a hold", in one breath
                self._pending = self._said = None
                # A word that works either way round may belong to the button that comes next ("a hold b").
                if order == "both":
                    self._joined = (word, way, said, way != "release" and not self._was_held)
                return self._do(way, said)
            if cfg.leads(word):                                                         # "hold a"
                self._pending, self._lead = cfg.leads(word), word
            return []
        if cfg.step_word and word == cfg.step_word:
            self._pending, self._lead = "step", None
            return []
        if cfg.repeat_word and word == cfg.repeat_word:
            self._pending = self._said = None
            return [Repeat(cfg.repeat_button, cfg.repeat_every_ms)]
        combo = cfg.combos.get(word)
        if combo is not None:
            self._pending = self._said = None
            if combo.mode == "sequence":
                return [Sequence(word, tuple((st.buttons, st.ms) for st in combo.steps))]
            make = Hold if combo.mode == "hold" else Tap
            return [make(b) for b in combo.buttons]
        button = cfg.buttons.get(word)
        if button is None:
            return []  # unknown or "[unk]": ignore
        pending, self._pending = self._pending, None
        if pending and self._lead and not self._goes_before(self._lead, button):
            pending = None
        self._lead, self._was_held = None, False
        self._said = None if pending else button     # "hold a, go b": "go" belongs to b, because a has its word already
        count, self._count = self._count, 0
        self._last = None
        if pending == "release":
            return self._do("release", button)
        if count and cfg.count_for(button) in ("before", "both"):   # "four a": four presses
            every, _ = cfg.repeat_opts.get(button, (cfg.repeat_every_ms, 0))
            return [Repeat(button, every, count)]
        t = cfg.timing.get(button)       # the button's own lengths count for its own words and for "hold a" and "step up" alike
        if pending == "step":
            if t:
                return self._tapped(button, [Tap(button, t.press_ms, t.times, t.gap_ms)], t.times)
            return self._tapped(button, [Tap(button)])
        way = pending or cfg.mode_for_word(word, button)
        self._was_held = way == "hold"
        if way in ("hold", "repeat"):
            return self._do(way, button)
        if t:
            return self._tapped(button, [Tap(button, t.press_ms, t.times, t.gap_ms)], t.times)
        return self._tapped(button, [Tap(button)])

    def _do(self, way: str, button: str) -> list[Action]:
        cfg = self.config
        if way == "release":
            return [Release(button)]
        if way == "hold":
            t = cfg.timing.get(button)
            return [Hold(button, t.hold_ms if t else 0)]
        every, times = cfg.repeat_opts.get(button, (cfg.repeat_every_ms, 0))
        return self._repeated(button, [Repeat(button, every, times)])

    # "a four": the word already pressed once, so the number adds the rest straight away.
    def _tapped(self, button: str, actions: list[Action], done: int = 1) -> list[Action]:
        if self.config.count_for(button) in ("after", "both"):
            self._last = (button, done)
        return actions

    def _repeated(self, button: str, actions: list[Action]) -> list[Action]:
        if self.config.count_for(button) in ("after", "both"):
            self._last = (button, 0)
        return actions

    def _number(self, n: int) -> list[Action]:
        cfg = self.config
        if self._last:
            button, done = self._last
            self._last = None
            every, _ = cfg.repeat_opts.get(button, (cfg.repeat_every_ms, 0))
            if done == 0:   # "repeat a four": the repeat becomes four presses
                return [Repeat(button, every, n)]
            return [Repeat(button, every, n - done)] if n > done else []
        if {cfg.count_order, *cfg.counts.values()} & {"before", "both"}:
            self._count = n
        return []

    def end_of_utterance(self) -> None:
        # "go" or "step" followed by a pause does nothing; the next word is a normal press.
        self._pending = self._lead = self._said = self._joined = None
        self._count, self._last = 0, None


class UtteranceTracker:
    """Acts on words as soon as they appear in partial results, without acting twice.

    Vosk keeps re-sending the growing list of words for the current utterance
    ("up", then "up up", ...), then sends a final result. We remember which
    words of this utterance we already acted on.

    Vosk's first guess for a word can change ("a" becomes "up" a moment later), so a
    word in a partial result only counts once it has stayed the same for
    `confirm_partials` partial results in a row (one every BLOCK_MS from the listener).
    Stop words count sooner: letting go late is worse than letting go once too often.

    Directions act after DIRECTION_MS, before the full wait is over, so walking feels quick. Until
    the full wait is over the guess can still change, and then the early direction is let go.

    Two guards against talk in the room:
    - a command right next to an everyday word ("[talk]") is part of a sentence, so it is ignored;
    - the words that pause the app or switch it to steering itself never act on a quick guess.
      They need the final result, said on their own, because a false one stops the whole game.
    """

    def __init__(self, parser: CommandParser, trigger_on_partial: bool = True, confirm_partials: int = 1):
        self.parser = parser
        self.trigger_on_partial = trigger_on_partial
        self.confirm_partials = max(1, confirm_partials)
        self.stop_partials = min(self.confirm_partials, STOP_PARTIALS)
        self._acted: list[str] = []
        self._early: dict[int, str] = {}    # directions that acted before their full wait was over
        self._recent: list[list[str]] = []

    @classmethod
    def for_config(cls, cfg: Config) -> UtteranceTracker:
        return cls(CommandParser(cfg), cfg.trigger_on_partial, 1 + cfg.confirm_ms // BLOCK_MS)

    def _feed(self, word: str, in_talk: bool) -> list[Action]:
        if in_talk and word not in self.parser.config.stop_words:
            return []
        return self.parser.feed(word)

    def _mode_words(self) -> set[str]:
        cfg = self.parser.config
        return {w for w in (cfg.sleep_word, cfg.wake_word, cfg.app_word) if w} | cfg.alone_words

    def _settled(self, i: int, word: str, early: bool = False) -> bool:
        cfg = self.parser.config
        need = self.stop_partials if word in cfg.stop_words else self.confirm_partials
        if early:
            need = min(need, 1 + DIRECTION_MS // BLOCK_MS)
        recent = self._recent[-need:]
        return len(recent) == need and all(len(r) > i and r[i] == word for r in recent)

    def partial(self, text: str) -> list[Action]:
        if not self.trigger_on_partial:
            return []
        words, in_talk = _split(text)
        self._recent = (self._recent + [words])[-self.confirm_partials:]
        actions: list[Action] = []
        for i in range(len(self._acted), len(words)):
            if words[i] == self.parser.config.assist_word and not self.parser.asleep and self._settled(i, words[i]):
                self._reset()
                return actions + [Assist()]     # the rest of the sentence isn't for the buttons
            if words[i] in self._mode_words() or not self._settled(i, words[i]):
                break
            self._acted.append(words[i])
            actions.extend(self._confirm(i, words[i], in_talk[i]))
        for i in range(len(self._acted), len(words)):
            word = words[i]
            if self.parser.config.buttons.get(word) not in DIRECTIONS or in_talk[i] or not self._settled(i, word, early=True):
                break
            if self._early.get(i) != word:
                self._early[i] = word
                actions.extend(self.parser.feed(word))
        return actions

    def _confirm(self, i: int, word: str, in_talk: bool) -> list[Action]:
        """A word has settled. A direction that already acted early isn't pressed again; if the
        early one was wrong, it's let go and the real word acts as if nothing had happened."""
        early = self._early.pop(i, None)
        if early == word:
            return []
        return self._let_go(early) + self._feed(word, in_talk)

    def _let_go(self, early: str | None) -> list[Action]:
        return [Release(self.parser.config.buttons[early])] if early and not self.parser.asleep else []

    def final(self, text: str) -> list[Action]:
        words, in_talk = _split(text)
        actions: list[Action] = []
        for i, word in enumerate(words):
            if word == self.parser.config.assist_word:
                if self.parser.asleep:
                    break
                self._reset()
                return actions + [Assist()]
            if word in self._mode_words():
                if self._said_alone(word, words, text):
                    was_asleep = self.parser.asleep
                    actions.extend(self.parser.feed(word))
                    if was_asleep and not self.parser.asleep:
                        break       # "wake up" wakes the app; it doesn't also walk up
                continue
            if i < len(self._acted):
                # The last quick guess turned out to be another word: do what was really said.
                corrected = i == len(words) - 1 == len(self._acted) - 1 and self._acted[i] != word
                if not corrected:
                    continue
            actions.extend(self._confirm(i, word, in_talk[i]))
        for early in self._early.values():      # guessed early, but never really said
            if words[-1:] != [early]:           # (or said, one place along in the list)
                actions.extend(self._let_go(early))
        self._reset()
        return actions

    def _reset(self) -> None:
        self._early = {}
        self._acted = []
        self._recent = []
        self.parser.end_of_utterance()

    def _said_alone(self, word: str, words: list[str], text: str) -> bool:
        if TALK in text.split():
            return False
        if word == self.parser.config.wake_word:
            return True     # she may have been chatting just before
        return words[-1] == word and all(w in self.parser.config.stop_words for w in words[:-1])


def _split(text: str) -> tuple[list[str], list[bool]]:
    """The commands in a result, and for each one whether an everyday word is right beside it."""
    raw = text.lower().split()
    words, in_talk = [], []
    for i, w in enumerate(raw):
        if w in (UNKNOWN, TALK):
            continue
        words.append(w)
        in_talk.append(TALK in raw[max(0, i - 1):i + 2])
    return words, in_talk
