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
    step_word: str | None = "step"           # "step up" = one press (menus)
    directions_walk: bool = True             # a plain direction word walks until "stop"
    repeat_word: str | None = "skip"         # keeps tapping repeat_button until "stop"
    repeat_button: str = "A"
    repeat_every_ms: int = 300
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
    movement = data.get("movement", {})
    step_word = movement.get("step_word", "step")
    step_word = str(step_word).lower() if step_word else None
    directions_walk = bool(movement.get("directions_walk", True))

    repeat = data.get("repeat", {})
    repeat_word = repeat.get("word", "skip")
    repeat_word = str(repeat_word).lower() if repeat_word else None
    repeat_button = str(repeat.get("button", "A")).upper()
    if repeat_button not in VALID_BUTTONS:
        raise ConfigError(f"[repeat] button '{repeat_button}' is not a known button.")
    repeat_every_ms = int(repeat.get("every_ms", 300))
    if not 100 <= repeat_every_ms <= 5000:
        raise ConfigError("[repeat] every_ms must be between 100 and 5000.")

    specials = [w for w in (hold_word, step_word, repeat_word) if w] + sorted(stop_words)
    used = list(buttons) + specials
    clashes = {w for w in used if used.count(w) > 1}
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

    vocabulary = sorted(set(buttons) | set(specials))
    return Config(
        buttons=buttons,
        hold_word=hold_word,
        step_word=step_word,
        directions_walk=directions_walk,
        repeat_word=repeat_word,
        repeat_button=repeat_button,
        repeat_every_ms=repeat_every_ms,
        stop_words=stop_words,
        tap_ms=tap_ms,
        trigger_on_partial=bool(settings.get("trigger_on_partial", True)),
        confirm_ms=confirm_ms,
        sample_rate=int(settings.get("sample_rate", 16000)),
        vocabulary=vocabulary,
        keyboard=keyboard,
    )


def merge(base: dict, override: dict) -> dict:
    """Settings from `override` win, section by section; sections not mentioned keep the defaults."""
    out = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = {**out[key], **value}
        else:
            out[key] = value
    return out


def load_config(path: str | Path, user_path: str | Path | None = None) -> Config:
    """The default file from the download, then the player's own settings file on top."""
    with open(path, "rb") as f:
        data = tomllib.load(f)
    if user_path is not None and Path(user_path).is_file():
        try:
            with open(user_path, "rb") as f:
                data = merge(data, tomllib.load(f))
        except tomllib.TOMLDecodeError as exc:
            raise ConfigError(f"Your settings file {user_path} has a mistake: {exc}") from exc
    return parse_config(data)
