"""Load and check the word-to-button mapping file."""

from __future__ import annotations

import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from .wordlist import Rare

VALID_BUTTONS = {
    "A", "B", "X", "Y", "START", "BACK", "GUIDE",
    "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
    "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_THUMB", "RIGHT_THUMB",
    "LEFT_TRIGGER", "RIGHT_TRIGGER",
    "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT",
    "RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT",
}

# Buttons in the same group are directions: only one of each group is held at a time.
DIRECTION_GROUPS = {
    "DPAD": {"DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"},
    "LSTICK": {"LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT"},
    "RSTICK": {"RSTICK_UP", "RSTICK_DOWN", "RSTICK_LEFT", "RSTICK_RIGHT"},
}
DIRECTIONS = set().union(*DIRECTION_GROUPS.values())

# How a button acts when its word is said.
# Spoken numbers for "a four" / "four a" (how many presses, said live).
NUMBERS = {w: i for i, w in enumerate(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
                                        "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
                                        "eighteen", "nineteen", "twenty"], start=1)}
COUNT_ORDERS = {"off", "after", "before", "both"}
MODES = {"tap", "hold", "repeat"}
OLD_MODES = {"toggle": "hold"}      # Toggle was removed: a word that used it now holds until "stop"
CONSOLES = {"xbox", "playstation", "switch", "switch2", "gba", "gbc", "gbasp", "gamecube", "n64"}
OUTPUTS = {"virtual_xbox", "virtual_playstation", "keyboard", "keyboard_mouse", "dsu", "pico", "print"}


@dataclass(frozen=True)
class Phrase:
    """A word said with a button's word: "hold a", "a hold", or either way round."""
    way: str                    # hold, repeat or release
    order: str = "both"         # where it goes: before the button's word, after it, or both (either way round)
    button: str | None = None   # only with this button; None = with any


@dataclass(frozen=True)
class Step:
    buttons: tuple[str, ...]   # pressed together (empty = just wait)
    ms: int                    # how long they stay down, or how long to wait


@dataclass(frozen=True)
class Combo:
    """A custom command: one word presses several buttons together, or plays a sequence."""
    buttons: tuple[str, ...]
    mode: str = "tap"          # tap / hold (buttons together) or sequence (steps in order)
    steps: tuple[Step, ...] = ()
    group: str = ""
    own: bool = True           # False = one of the game's combos, unlocked by progress (progress/)


@dataclass(frozen=True)
class ButtonTiming:
    """How one button presses: a press lasts press_ms (0 = the usual length), `times` presses
    with gap_ms between them; a hold lasts hold_ms (0 = until "stop")."""
    press_ms: int = 0
    times: int = 1
    gap_ms: int = 200
    hold_ms: int = 0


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
    mouse: object = None                    # MouseSettings for keyboard_mouse output (pure Mac)
    walking: object = None                  # WalkSettings for keyboard_mouse output (pure Mac)
    dsu: object = None                      # DsuSettings for dsu output (Switch emulators on a Mac)
    modes: dict[str, str] = field(default_factory=dict)     # button -> tap/hold/repeat (set explicitly)
    repeat_opts: dict[str, tuple[int, int]] = field(default_factory=dict)  # repeat button -> (every_ms, times; 0 = until stop)
    timing: dict[str, ButtonTiming] = field(default_factory=dict)  # button -> how long a press / hold lasts
    word_modes: dict[str, str] = field(default_factory=dict)  # word -> tap/hold/repeat, over its button's mode
    combos: dict[str, Combo] = field(default_factory=dict)  # word -> several buttons at once
    app_word: str | None = "controller"      # switch to steering the app window by voice
    sleep_word: str | None = "sleep"         # stop acting on words (e.g. while chatting) ...
    alone_words: frozenset[str] = frozenset()  # button words that only count when nothing else is said ("home")
    wake_word: str | None = "wake"           # ... until this word is said
    assist_word: str | None = None           # opens AI Assist; only in games it supports
    assist_free: bool = False                # AI Assist walks and fights freely (assist/free_runner.py)
    console: str = "xbox"                    # which controller picture and button names to show
    output: str = "virtual_xbox"             # what the game sees
    labels: dict[str, str] = field(default_factory=dict)  # button -> what it does in this game ("Jump")
    groups: dict[str, str] = field(default_factory=dict)  # button -> the player's own group ("Combat")
    # Special: words that go before any button's word ("hold a", "repeat a", "release a").
    hold_prefix: str | None = "hold"
    repeat_prefix: str | None = "repeat"
    release_word: str | None = "release"
    phrases: dict[str, Phrase] = field(default_factory=dict)  # every word that goes before or after a button's word
    # A button with its own words for hold or repeat uses those instead: {"A": {"hold": {"keep": "before"}}}
    button_words: dict[str, dict[str, dict[str, str]]] = field(default_factory=dict)

    def phrase_for(self, word: str, button: str) -> tuple[str, str] | None:
        """What this word does when said with this button, and where it goes: ("hold", "before"). None = nothing."""
        own = self.button_words.get(button, {})
        for way, words in own.items():
            if word in words:
                return way, words[word]
        p = self.phrases.get(word)
        return (p.way, p.order) if p and p.button in (None, button) and p.way not in own else None

    def leads(self, word: str) -> str | None:
        """What this word does when it comes first, before a button's word (with at least one button)."""
        p = self.phrases.get(word)
        if p and p.order != "after":
            return p.way
        return next((way for own in self.button_words.values() for way, words in own.items()
                     if words.get(word, "after") != "after"), None)

    def is_phrase(self, word: str) -> bool:
        return word in self.phrases or any(word in words for own in self.button_words.values() for words in own.values())
    end_words: dict[str, str] = field(default_factory=dict)   # word -> button it lets go (that button only)
    count_order: str = "off"                 # say how many presses: "after" ("a four"), "before" ("four a"), "both" or "off"
    counts: dict[str, str] = field(default_factory=dict)      # button -> its own count order (wins over count_order)

    def count_for(self, button: str) -> str:
        return self.counts.get(button, self.count_order)

    def mode_for_word(self, word: str, button: str) -> str:
        """A word can press its button its own way ("charge" holds A while "a" presses it)."""
        return self.word_modes.get(word) or self.mode_for(button)

    def mode_for(self, button: str) -> str:
        if button in self.modes:
            return self.modes[button]
        if self.directions_walk and button in DIRECTIONS:
            return "hold"
        return "tap"


def assist_supported(data: dict) -> bool:
    """AI Assist's vision models have learned the look of these three games so far."""
    if walks_freely(data):
        return True
    name = re.sub(r"[^a-z]", "", str((data.get("game") or {}).get("name", "")).lower())
    return "firered" in name or "leafgreen" in name


def walks_freely(data: dict) -> bool:
    """Games where the hero moves pixel by pixel and fights as they come, not square by square."""
    return "minishcap" in re.sub(r"[^a-z]", "", str((data.get("game") or {}).get("name", "")).lower())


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

    listening = data.get("listening", {})
    sleep_word = listening.get("sleep_word", "sleep")
    sleep_word = str(sleep_word).lower() if sleep_word else None
    wake_word = listening.get("wake_word", "wake")
    wake_word = str(wake_word).lower() if wake_word else None
    app_word = listening.get("app_word", "controller")
    app_word = str(app_word).lower() if app_word else None
    alone_words = frozenset(str(w).lower() for w in listening.get("alone_words", []))
    assist_word = listening.get("assist_word", "assist")
    assist_word = str(assist_word).lower().strip() if assist_word else None
    if assist_word and " " in assist_word:
        raise ConfigError(f"Use one word to open AI Assist, not '{assist_word}'.")
    if not assist_supported(data):
        assist_word = None
    if bool(sleep_word) != bool(wake_word):
        raise ConfigError("Set both a sleep word and a wake word, or neither.")

    modes = {}
    for button, mode in data.get("modes", {}).items():
        button, mode = str(button).upper(), str(mode).lower()
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[modes] has unknown button '{button}'.")
        mode = OLD_MODES.get(mode, mode)
        if mode not in MODES:
            raise ConfigError(f"{button} has unknown mode '{mode}'. Use one of: {', '.join(sorted(MODES))}.")
        modes[button] = mode

    # [repeat_buttons] BUTTON = { every_ms = 300, times = 0 }: speed and count for one repeat button.
    repeat_opts = {}
    for button, spec in data.get("repeat_buttons", {}).items():
        button = str(button).upper()
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[repeat_buttons] has unknown button '{button}'.")
        if not isinstance(spec, dict):
            raise ConfigError(f"[repeat_buttons] {button} needs every_ms and times.")
        every, times = int(spec.get("every_ms", repeat_every_ms)), int(spec.get("times", 0))
        if not 100 <= every <= 5000:
            raise ConfigError(f"[repeat_buttons] {button}: every_ms must be between 100 and 5000.")
        if not 0 <= times <= 99:
            raise ConfigError(f"[repeat_buttons] {button}: times must be between 0 (until stop) and 99.")
        repeat_opts[button] = (every, times)

    # [word_modes] word = "hold": how this one word presses its button (the others keep the button's way).
    word_modes = {}
    for w, mode in data.get("word_modes", {}).items():
        w, mode = str(w).lower(), str(mode).lower()
        mode = OLD_MODES.get(mode, mode)
        if mode not in MODES:
            raise ConfigError(f"Word '{w}' has unknown mode '{mode}'. Use one of: {', '.join(sorted(MODES))}.")
        if w in buttons:   # a word that was since removed is simply ignored
            word_modes[w] = mode

    # [timing] BUTTON = { press_ms, times, gap_ms, hold_ms }: how long this button's press or hold lasts.
    timing = {}
    for button, spec in data.get("timing", {}).items():
        button = str(button).upper()
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[timing] has unknown button '{button}'.")
        if not isinstance(spec, dict):
            raise ConfigError(f"[timing] {button} needs press_ms, times, gap_ms or hold_ms.")
        t = ButtonTiming(int(spec.get("press_ms", 0)), int(spec.get("times", 1)),
                         int(spec.get("gap_ms", 200)), int(spec.get("hold_ms", 0)))
        if t.press_ms and not 20 <= t.press_ms <= 5000:
            raise ConfigError(f"[timing] {button}: press_ms must be between 20 and 5000.")
        if not 1 <= t.times <= 10:
            raise ConfigError(f"[timing] {button}: times must be between 1 and 10.")
        if not 30 <= t.gap_ms <= 5000:
            raise ConfigError(f"[timing] {button}: gap_ms must be between 30 and 5000.")
        if t.hold_ms and not 100 <= t.hold_ms <= 60000:
            raise ConfigError(f"[timing] {button}: hold_ms must be 0 (until stop) or between 100 and 60000.")
        timing[button] = t

    combos = {}
    for word, spec in data.get("combos", {}).items():
        word = str(word).lower()
        if " " in word or not word:
            raise ConfigError(f"Use single words only, not '{word}'.")
        if not isinstance(spec, dict):
            raise ConfigError(f"Custom command '{word}' needs buttons and a mode.")
        cmode = str(spec.get("mode", "tap")).lower()
        if cmode not in {"tap", "hold", "sequence"}:
            raise ConfigError(f"Custom command '{word}': mode must be tap, hold or sequence.")
        cbuttons = tuple(str(b).upper() for b in spec.get("buttons", []))
        steps: list[Step] = []
        if cmode == "sequence":
            raw_steps = spec.get("steps", [])
            if not raw_steps:
                raise ConfigError(f"Custom command '{word}' has no steps.")
            if len(raw_steps) > 30:
                raise ConfigError(f"Custom command '{word}' has more than 30 steps.")
            for st in raw_steps:
                sb = tuple(str(b).upper() for b in st.get("buttons", []))
                ms = int(st.get("ms", 120))
                if not 20 <= ms <= 5000:
                    raise ConfigError(f"Custom command '{word}': each step must last 20 to 5000 ms.")
                steps.append(Step(sb, ms))
            cbuttons = tuple(dict.fromkeys(b for st in steps for b in st.buttons))
        elif not cbuttons:
            raise ConfigError(f"Custom command '{word}' has no buttons.")
        for b in cbuttons:
            if b not in VALID_BUTTONS:
                raise ConfigError(f"Custom command '{word}' uses unknown button '{b}'.")
        combos[word] = Combo(cbuttons, cmode, tuple(steps), str(spec.get("group", ""))[:40],
                             own=not spec.get("unlocked"))

    labels = {}
    for button, text in data.get("labels", {}).items():
        button = str(button).upper()
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[labels] has unknown button '{button}'.")
        if str(text).strip():
            labels[button] = str(text).strip()[:30]
    groups = {}
    for button, name in data.get("groups", {}).items():
        button = str(button).upper()
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[groups] has unknown button '{button}'.")
        if str(name).strip():
            groups[button] = str(name).strip()[:40]

    output = data.get("output", {})
    console = str(output.get("console", "xbox")).lower()
    if console not in CONSOLES:
        raise ConfigError(f"Unknown console '{console}'.")
    out_kind = str(output.get("controller", "virtual_xbox")).lower()
    if "play_on" in data:       # Switch games: where the game is played decides, the rest of the profile is shared
        from .switch_games import output_for
        try:
            out_kind = output_for(data["play_on"])
        except ValueError as exc:
            raise ConfigError(str(exc)) from exc
    if out_kind not in OUTPUTS:
        raise ConfigError(f"Unknown output '{out_kind}'.")

    specials = [w for w in (hold_word, step_word, repeat_word, sleep_word, wake_word, app_word) if w] + sorted(stop_words)

    # [special] hold / repeat / release go before any button's word; count = how many presses.
    special = data.get("special", {})
    taken = set(buttons) | set(combos) | set(specials)

    def special_word(key: str, default: str) -> str | None:
        given = key in special
        w = special.get(key, default)
        w = str(w).lower().strip() if w else None
        if w and " " in w:
            raise ConfigError(f"[special] {key}: use one word, not '{w}'.")
        if w and w in taken:
            if given:
                raise ConfigError(f"These words are used twice: {w}.")
            return None   # an older profile already uses this word for something else: keep that
        if w:
            taken.add(w)
        return w

    hold_prefix = special_word("hold", "hold")
    repeat_prefix = special_word("repeat", "repeat")
    release_word = special_word("release", "release")
    count_order = str(special.get("count", "off")).lower()
    if count_order not in COUNT_ORDERS:
        raise ConfigError("[special] count must be off, after, before or both.")
    counts = {}
    for button, order in data.get("counts", {}).items():
        button, order = str(button).upper(), str(order).lower()
        if button not in VALID_BUTTONS:
            raise ConfigError(f"[counts] has unknown button '{button}'.")
        if order not in COUNT_ORDERS:
            raise ConfigError(f"[counts] {button} must be off, after, before or both.")
        counts[button] = order
    # [end_words] word = "A" (or { button = "A", way = "hold" }): saying it lets go of that button only.
    end_words = {}
    for w, spec in data.get("end_words", {}).items():
        w = str(w).lower()
        b = str(spec.get("button", "") if isinstance(spec, dict) else spec).upper()
        if " " in w or not w:
            raise ConfigError(f"Use single words only, not '{w}'.")
        if b not in VALID_BUTTONS:
            raise ConfigError(f"End word '{w}' points to unknown button '{b}'.")
        end_words[w] = b
    # [phrases] keep = { way = "hold", order = "after", button = "A" }: more words said before or after a button's
    # word, for one button or (without button) for all. An entry for one of the words above says where that word goes.
    phrases = {w: Phrase(way) for w, way in ((hold_word, "hold"), (hold_prefix, "hold"), (repeat_prefix, "repeat"), (release_word, "release")) if w}
    more = []
    for w, spec in data.get("phrases", {}).items():
        w, way, order = str(w).lower(), str(spec.get("way", "hold")).lower(), str(spec.get("order", "both")).lower()
        b = str(spec["button"]).upper() if spec.get("button") else None
        if " " in w or not w:
            raise ConfigError(f"Use single words only, not '{w}'.")
        if way not in ("hold", "repeat", "release") or order not in ("before", "after", "both"):
            raise ConfigError(f"[phrases] '{w}' needs way (hold, repeat or release) and order (before, after or both).")
        if b and b not in VALID_BUTTONS:
            raise ConfigError(f"[phrases] '{w}' points to unknown button '{b}'.")
        if w not in phrases or phrases[w].way != way or b:
            more.append(w)
        phrases[w] = Phrase(way, order, b)
    # [button_words.A] hold = { keep = "before" }: the words that hold or repeat this button, instead of the ones for
    # every button (none in the list = no word). Buttons can share a word, as long as it does the same everywhere.
    button_words, ways = {}, {w: p.way for w, p in phrases.items()}
    for b, own in data.get("button_words", {}).items():
        b = str(b).upper()
        if b not in VALID_BUTTONS:
            raise ConfigError(f"[button_words] has unknown button '{b}'.")
        for way, words in own.items():
            if way not in ("hold", "repeat"):
                raise ConfigError(f"[button_words.{b}] can only have hold and repeat, not '{way}'.")
            mine = button_words.setdefault(b, {}).setdefault(way, {})
            for w, order in words.items():
                w, order = str(w).lower(), str(order).lower()
                if " " in w or not w:
                    raise ConfigError(f"Use single words only, not '{w}'.")
                if order not in ("before", "after", "both"):
                    raise ConfigError(f"[button_words.{b}] '{w}' must be before, after or both.")
                if ways.get(w, way) != way:
                    raise ConfigError(f"'{w}' can't both {ways[w]} and {way}.")
                if w not in ways:
                    ways[w] = way
                    more.append(w)
                mine[w] = order
    specials += [w for w in (hold_prefix, repeat_prefix, release_word) if w]
    used = list(buttons) + list(combos) + specials + list(end_words) + more
    clashes = {w for w in used if used.count(w) > 1}
    if clashes:
        raise ConfigError(f"These words are used twice: {', '.join(sorted(clashes))}.")
    if assist_word in used:
        if "assist_word" in listening:
            raise ConfigError(f"These words are used twice: {assist_word}.")
        assist_word = None       # the profile already uses this word for something else: keep that
    numbers = []
    if count_order != "off" or any(o != "off" for o in counts.values()):
        numbers = [n for n in NUMBERS if n not in used]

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

    mouse_cfg, walk_cfg = _mouse_and_walking(data)

    vocabulary = sorted(set(buttons) | set(combos) | set(specials) | set(end_words) | set(ways) | set(numbers)
                        | ({Rare(assist_word)} if assist_word else set()))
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
        mouse=mouse_cfg,
        walking=walk_cfg,
        dsu=_dsu(data),
        modes=modes,
        repeat_opts=repeat_opts,
        timing=timing,
        word_modes=word_modes,
        combos=combos,
        sleep_word=sleep_word,
        app_word=app_word,
        alone_words=alone_words,
        assist_word=assist_word,
        assist_free=walks_freely(data),
        wake_word=wake_word,
        console=console,
        output=out_kind,
        labels=labels,
        groups=groups,
        hold_prefix=hold_prefix,
        repeat_prefix=repeat_prefix,
        release_word=release_word,
        phrases=phrases,
        button_words=button_words,
        end_words=end_words,
        count_order=count_order,
        counts=counts,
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


def load_config_data(path: str | Path, user_path: str | Path | None = None) -> dict:
    """The default file from the download, then the player's own settings file on top (raw dict)."""
    with open(path, "rb") as f:
        data = tomllib.load(f)
    if user_path is not None and Path(user_path).is_file():
        try:
            with open(user_path, "rb") as f:
                data = merge(data, tomllib.load(f))
        except tomllib.TOMLDecodeError as exc:
            raise ConfigError(f"Your settings file {user_path} has a mistake: {exc}") from exc
    return data


def load_config(path: str | Path, user_path: str | Path | None = None) -> Config:
    return parse_config(load_config_data(path, user_path))


def _dsu(data: dict):
    """[dsu]: Everplay as an emulator's controller (dsu output)."""
    from .dsu_output import DsuSettings

    d = data.get("dsu", {})
    try:
        out = DsuSettings(port=int(d.get("port", 26760)), face_buttons=str(d.get("face_buttons", "letters")).lower())
    except (TypeError, ValueError) as exc:
        raise ConfigError(f"[dsu] port isn't a number: {exc}") from exc
    if not 1024 <= out.port <= 65535:
        raise ConfigError("[dsu] port must be between 1024 and 65535.")
    if out.face_buttons not in ("letters", "positions"):
        raise ConfigError('[dsu] face_buttons must be "letters" or "positions".')
    return out


def _mouse_and_walking(data: dict):
    """[mouse] and [walking]: how head movement becomes mouse and walking keys (keyboard_mouse output)."""
    from .mac_output import MOUSE_BUTTONS, WALK_MODES, MouseSettings, WalkSettings
    from .pad import SPECIAL_KEYS

    m = data.get("mouse", {})
    try:
        mouse = MouseSettings(speed=float(m.get("speed", 900)), rate_hz=int(m.get("rate_hz", 120)),
                              invert_y=bool(m.get("invert_y", False)), dead_zone=float(m.get("dead_zone", 0.05)))
    except (TypeError, ValueError) as exc:
        raise ConfigError(f"[mouse] has a value that isn't a number: {exc}") from exc
    if not 50 <= mouse.speed <= 5000:
        raise ConfigError("[mouse] speed must be between 50 and 5000 pixels a second.")
    if not 30 <= mouse.rate_hz <= 500:
        raise ConfigError("[mouse] rate_hz must be between 30 and 500.")
    if not 0 <= mouse.dead_zone < 0.5:
        raise ConfigError("[mouse] dead_zone must be between 0 and 0.5.")

    w = data.get("walking", {})
    try:
        walk = WalkSettings(mode=str(w.get("mode", "walk_run")).lower(), dead_zone=float(w.get("dead_zone", 0.2)),
                            run_at=float(w.get("run_at", 0.7)), walk_key=str(w.get("walk_key", "")).lower(),
                            sprint_key=str(w.get("sprint_key", "")).lower(), pulse_hz=float(w.get("pulse_hz", 10)))
    except (TypeError, ValueError) as exc:
        raise ConfigError(f"[walking] has a value that isn't a number: {exc}") from exc
    if walk.mode not in WALK_MODES:
        raise ConfigError(f"[walking] mode must be one of {', '.join(sorted(WALK_MODES))}.")
    if not 0 <= walk.dead_zone < walk.run_at <= 1:
        raise ConfigError("[walking] needs 0 <= dead_zone < run_at <= 1.")
    if not 2 <= walk.pulse_hz <= 30:
        raise ConfigError("[walking] pulse_hz must be between 2 and 30.")
    for name, key in (("walk_key", walk.walk_key), ("sprint_key", walk.sprint_key)):
        if key and key not in SPECIAL_KEYS and len(key) != 1:
            raise ConfigError(f"[walking] {name} '{key}' isn't a key Everplay can press.")
        if key in MOUSE_BUTTONS:
            raise ConfigError(f"[walking] {name} can't be a mouse button.")
    return mouse, walk
