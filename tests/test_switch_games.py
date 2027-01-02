"""One Echoes of Wisdom profile, played in an emulator or on the real Switch."""

import json
import time
from pathlib import Path

import pytest

from voice_helper import switch_games
from voice_helper.commands import CommandParser, Tap, UtteranceTracker
from voice_helper.config import ConfigError, parse_config
from voice_helper.games import builtin_choice
from voice_helper.pico_output import BITS, PicoPad, encode
from voice_helper.profiles import ProfileStore

CONFIG = Path(__file__).resolve().parent.parent / "config"


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr("sys.platform", "linux")      # a real Mac would add the profile in ensure()
    s = ProfileStore(tmp_path, CONFIG / "default.toml")
    s.ensure()
    return s


@pytest.fixture
def pid(store):
    return store.create_for_game("Echoes of Wisdom", *builtin_choice("builtin:echoes", 130, "switch_pro"))


def test_the_shared_file_becomes_the_profile(store, pid):
    data = store.get(pid)["config"]
    shared = json.loads((CONFIG / "switch_games.json").read_text(encoding="utf-8"))["echoes"]
    cfg = parse_config(data)
    assert cfg.buttons == shared["words"] and data["play_on"] == {"where": "emulated", "emulator": "astris"}
    assert set(data["face"]["gestures"]) == set(shared["face"]["gestures"])
    assert cfg.alone_words == {"home"}
    assert set(cfg.buttons.values()) - {"GUIDE"} <= set(cfg.keyboard)      # each has a Ryubing key
    assert len(set(cfg.keyboard.values())) == len(cfg.keyboard)


def test_play_on_changes_only_where_the_presses_go(store, pid):
    before = store.get(pid)["config"]
    outputs = []
    for pick in ({}, {"emulator": "ryubing"}, {"where": "official"}, {"where": "emulated"}):
        store.set_play_on(pid, **pick)
        outputs.append(parse_config(store.get(pid)["config"]).output)
    assert outputs == ["dsu", "keyboard", "pico", "keyboard"]      # the emulator is remembered
    after = store.get(pid)["config"]
    assert {k: v for k, v in after.items() if k != "play_on"} == {k: v for k, v in before.items() if k != "play_on"}
    assert next(p for p in store.list() if p["id"] == pid)["play_on"]["emulator"] == "ryubing"


def test_play_on_mistakes(store, pid):
    for bad in ({"where": "moon"}, {"emulator": "other"}):
        with pytest.raises(ConfigError):
            store.set_play_on(pid, **bad)
    other = next(p["id"] for p in store.list() if p["id"] != pid)
    with pytest.raises(ConfigError):
        store.set_play_on(other, "official")


def test_home_counts_only_when_said_alone(store, pid):
    cfg = parse_config(store.get(pid)["config"])

    def pressed(said):
        t = UtteranceTracker(CommandParser(cfg), cfg)
        return [a.button for a in t.final(said) if isinstance(a, Tap)]

    assert pressed("home") == ["GUIDE"]
    assert "GUIDE" not in pressed("a home")


def test_a_mac_gets_it_once(store):
    def made():
        return [p for p in store.list() if p["play_on"]]

    store._add_switch_games(platform="linux")
    assert not made()
    store._add_switch_games(platform="darwin")
    store._add_switch_games(platform="darwin")
    assert len(made()) == 1


def test_a_missing_file_is_no_crash(tmp_path):
    assert switch_games.presets(tmp_path / "none.json") == {}


def test_the_dongles_bytes():
    assert encode(set()) == bytes([0, 0, 8, 128, 128, 128, 128, 0])
    d = encode({"B", "LEFT_TRIGGER", "DPAD_UP", "DPAD_RIGHT"}, (1, 1), (-1, -1), 257)      # B = the Switch's A
    assert d == bytes([4 | 64, 0, 1, 255, 1, 1, 255, 1])
    assert encode({"GUIDE"})[1] == 16 and len(set(BITS.values())) == 13


class Radio:
    """A dongle in a Switch that is awake, without Bluetooth."""

    def __init__(self):
        self.connected, self.got, self.flags, self.there = False, [], 1, True

    async def connect(self, answer):
        if not self.there:
            return None
        self.answer, self.connected = answer, True
        return bytes([0, 200, self.flags, 2, 0])

    async def send(self, report):
        if not self.connected:
            raise OSError("gone")
        self.got.append((time.monotonic(), report))
        self.answer(bytes([report[7], report[7], self.flags, 2, 0]))

    async def close(self):
        self.connected = False


def wait(ok, s=3.0):
    end = time.monotonic() + s
    while not ok():
        assert time.monotonic() < end, "nothing happened in time"
        time.sleep(0.005)


@pytest.fixture
def pico():
    radio = Radio()
    pad = PicoPad(60, radio, again_s=0.02)
    wait(lambda: pad._on and pad.link == "")
    yield pad, radio
    pad.close()


def test_every_press_reaches_the_switch_in_order(pico):
    pad, radio = pico
    radio.got.clear()
    for b in ("B", "A", "X", "Y"):
        pad.hold(b)
        pad.release(b)
    wait(lambda: len([r for _, r in radio.got if r[0]]) >= 4 and radio.got[-1][1][0] == 0)
    pressed = []
    for _, r in radio.got:
        if r[0] and (not pressed or pressed[-1] != r[0]):
            pressed.append(r[0])
    assert pressed == [BITS[b] for b in ("B", "A", "X", "Y")]


def test_a_moving_stick_never_queues_up(pico):
    pad, radio = pico
    for i in range(200):
        pad.set_stick(i / 199, 0)
    assert len(pad._waiting) <= 1
    wait(lambda: radio.got[-1][1][3] == 255)


def test_it_keeps_talking_and_lets_go_after_a_lost_link(pico):
    pad, radio = pico
    pad.hold("LEFT_TRIGGER")
    wait(lambda: radio.got[-1][1][0] == 64)
    start = len(radio.got)
    time.sleep(0.45)
    times = [t for t, _ in radio.got[start - 1:]]
    assert max(b - a for a, b in zip(times, times[1:])) < 0.4       # the dongle lets go after 0.5 s
    radio.there = False
    radio.connected = False
    wait(lambda: pad.link.startswith("looking"))
    radio.there = True
    wait(lambda: pad.link == "")
    assert radio.got[-1][1][0] == 0


def test_it_says_what_is_missing(pico):
    pad, radio = pico
    told = []
    pad.on_link = lambda: told.append(pad.link)
    radio.flags = 0
    wait(lambda: "plugged" in pad.link)
    radio.flags = 3
    wait(lambda: "asleep" in pad.link)
    assert len(told) == 2
