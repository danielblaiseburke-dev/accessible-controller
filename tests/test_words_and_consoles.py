"""New words are checked before they are used, and a console's name opens it on the home screen."""

import tomllib
from pathlib import Path

import pytest

from voice_helper import listener
from voice_helper.commands import NAV_WORDS, console_named
from voice_helper.config import parse_config
from voice_helper.engine import Engine
from voice_helper.profiles import MGBA_PACK, normalise, starter_data
from voice_helper.wordlist import TALK, everyday


DEFAULT = tomllib.loads((Path(__file__).resolve().parent.parent / "config" / "default.toml").read_text(encoding="utf-8"))


@pytest.mark.parametrize("console", ["playstation", "xbox"])
def test_big_consoles_walk_with_the_stick_and_have_words_for_every_shoulder(console):
    cfg = parse_config(normalise(starter_data(DEFAULT, console)))
    assert [cfg.buttons[w] for w in ("up", "down", "left", "right")] == [f"LSTICK_{d}" for d in ("UP", "DOWN", "LEFT", "RIGHT")]
    assert {"LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER"} <= set(cfg.buttons.values())


def test_handhelds_keep_the_d_pad():
    assert starter_data(DEFAULT, "gba")["buttons"]["up"] == "DPAD_UP"


def test_one_name_for_the_movement_group():
    assert all("Moving" not in groups.values() for *_, groups in MGBA_PACK)


def test_everyday_words():
    assert everyday("the") and everyday("and")
    assert not any(everyday(w) for w in ("jump", "sword", "look", "up", "a", "no", "stop", *NAV_WORDS))


def test_words_the_model_knows(tmp_path, monkeypatch):
    assert listener.can_hear(tmp_path / "missing", "jump") is None

    class Model:
        def vosk_model_find_word(self, word):
            return {"jump": 7}.get(word, -1)
    monkeypatch.setattr(listener, "load_model", lambda path: Model())
    assert listener.can_hear(tmp_path, "jump") is True
    assert listener.can_hear(tmp_path, "xqzzt") is False


def test_console_names():
    assert console_named("playstation five") == "playstation"
    assert console_named("nintendo sixty four") == "n64"
    assert console_named("nintendo switch") == "switch"
    assert console_named("game cube") == "gamecube" and console_named("game boy") == "gameboy"
    assert console_named("game") is None and console_named("up") is None


def test_saying_a_console_never_leaves_the_app():
    class Bus:
        sent = []

        def publish(self, kind, data):
            self.sent.append((kind, data))
    e = Engine.__new__(Engine)
    e.cfg, e.bus = None, Bus()
    e.set_app_mode = lambda on: e.bus.publish("mode", on)
    e._nav("game cube")
    assert e.bus.sent == [("nav", {"cmd": "console", "shape": "gamecube"})]
    e.bus.sent.clear()
    e._nav(f"{TALK} switch {TALK}")
    assert e.bus.sent == []
    e._nav("game")
    assert e.bus.sent[0] == ("mode", False)
