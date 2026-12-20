"""Load and check the word-to-button mapping file."""

from __future__ import annotations

import tomllib
from dataclasses import dataclass, field
from pathlib import Path

VALID_BUTTONS = {
    "A", "B", "X", "Y", "START", "BACK", "GUIDE",
    "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
    "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_THUMB", "RIGHT_THUMB",
}


class ConfigError(ValueError):
    """The mapping file has a mistake the player or helper needs to fix."""


@dataclass(frozen=True)
class Config:
    buttons: dict[str, str]                 # spoken word -> button name (aliases resolved)
    hold_word: str | None = "go"
    stop_words: frozenset[str] = frozenset({"stop"})
    tap_ms: int = 120
    trigger_on_partial: bool = True
    confirm_ms: int = 200                   # a quick guess must stay the same this long before acting
    sample_rate: int = 16000
    vocabulary: list[str] = field(default_factory=list)  # every word the recogniser should listen for
    keyboard: dict[str, str] = field(default_factory=dict)  # button name -> key name, for --keyboard


def parse_config(data: dict) -> Config:
    settings = data.get("settings", {})
    raw_buttons = {str(k).lower(): str(v).upper() for k, v in data.get("buttons", {}).items()}
    if not raw_buttons:
        raise ConfigError("The [buttons] section is empty: add at least one word.")
    for word, button in raw_buttons.items():
        if button not in VALID_BUTTONS:
            raise ConfigError(f"Word '{word}' maps to unknown button '{button}'.")
        if " " in word:
            raise ConfigError(f"Use single words only, not '{word}'.")

    buttons = dict(raw_buttons)
    for alias, target in data.get("aliases", {}).items():
        alias, target = str(alias).lower(), str(target).lower()
        if target not in raw_buttons:
            raise ConfigError(f"Alias '{alias}' points to '{target}', which is not in [buttons].")
        if alias in raw_buttons:
            raise ConfigError(f"'{alias}' is both a button word and an alias.")
        buttons[alias] = raw_buttons[target]

    hold = data.get("hold", {})
    hold_word = hold.get("word", "go")
    hold_word = str(hold_word).lower() if hold_word else None
    stop_words = frozenset(str(w).lower() for w in hold.get("stop_words", ["stop"]))
    if not stop_words:
        raise ConfigError("Give at least one stop word, so a held button can always be released.")
    clashes = ({hold_word} | stop_words) & set(buttons) if hold_word else stop_words & set(buttons)
    if clashes:
        raise ConfigError(f"These words are used twice: {', '.join(sorted(clashes))}.")

    tap_ms = int(settings.get("tap_ms", 120))
    if not 20 <= tap_ms <= 2000:
        raise ConfigError("tap_ms must be between 20 and 2000.")

    confirm_ms = int(settings.get("confirm_ms", 200))
    if not 0 <= confirm_ms <= 2000:
        raise ConfigError("confirm_ms must be between 0 and 2000.")

    keyboard = {str(k).upper(): str(v).lower() for k, v in data.get("keyboard", {}).items()}
    for button in keyboard:
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[keyboard] has unknown button '{button}'.")

    vocabulary = sorted(set(buttons) | stop_words | ({hold_word} if hold_word else set()))
    return Config(
        buttons=buttons,
        hold_word=hold_word,
        stop_words=stop_words,
        tap_ms=tap_ms,
        trigger_on_partial=bool(settings.get("trigger_on_partial", True)),
        confirm_ms=confirm_ms,
        sample_rate=int(settings.get("sample_rate", 16000)),
        vocabulary=vocabulary,
        keyboard=keyboard,
    )


def load_config(path: str | Path) -> Config:
    with open(path, "rb") as f:
        return parse_config(tomllib.load(f))
