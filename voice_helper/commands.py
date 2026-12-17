"""Turn recognised words into controller actions. No audio or hardware here, so it is easy to test."""

from __future__ import annotations

from dataclasses import dataclass

from .config import Config


@dataclass(frozen=True)
class Tap:
    button: str


@dataclass(frozen=True)
class Hold:
    button: str


@dataclass(frozen=True)
class ReleaseAll:
    pass


Action = Tap | Hold | ReleaseAll


class CommandParser:
    """Feeds words one at a time; remembers whether the hold word was just said."""

    def __init__(self, config: Config):
        self.config = config
        self._hold_pending = False

    def feed(self, word: str) -> list[Action]:
        word = word.lower()
        cfg = self.config
        if word in cfg.stop_words:
            self._hold_pending = False
            return [ReleaseAll()]
        if cfg.hold_word and word == cfg.hold_word:
            self._hold_pending = True
            return []
        button = cfg.buttons.get(word)
        if button is None:
            return []  # unknown or "[unk]": ignore
        if self._hold_pending:
            self._hold_pending = False
            return [Hold(button)]
        return [Tap(button)]

    def end_of_utterance(self) -> None:
        # "go" followed by a pause does nothing; the next word is a normal press.
        self._hold_pending = False


class UtteranceTracker:
    """Acts on words as soon as they appear in partial results, without acting twice.

    Vosk keeps re-sending the growing list of words for the current utterance
    ("up", then "up up", ...), then sends a final result. We remember how many
    words of this utterance we already acted on.
    """

    def __init__(self, parser: CommandParser, trigger_on_partial: bool = True):
        self.parser = parser
        self.trigger_on_partial = trigger_on_partial
        self._done = 0

    def _new_words(self, words: list[str]) -> list[Action]:
        actions: list[Action] = []
        for w in words[self._done:]:
            actions.extend(self.parser.feed(w))
        self._done = max(self._done, len(words))
        return actions

    def partial(self, text: str) -> list[Action]:
        if not self.trigger_on_partial:
            return []
        return self._new_words(_split(text))

    def final(self, text: str) -> list[Action]:
        actions = self._new_words(_split(text))
        self._done = 0
        self.parser.end_of_utterance()
        return actions


def _split(text: str) -> list[str]:
    return [w for w in text.lower().split() if w != "[unk]"]
