import pytest

from voice_helper.config import ConfigError, _mouse_and_walking
from voice_helper.mac_output import KeysMousePad, MouseSettings, WalkSettings


class FakeKeyboard:
    def __init__(self):
        self.down: set = set()
        self.log: list = []

    def press(self, key):
        self.down.add(key)
        self.log.append(("press", key))

    def release(self, key):
        self.down.discard(key)
        self.log.append(("release", key))


class FakeMouse:
    def __init__(self):
        self.moves: list = []
        self._down: set = set()

    def move(self, dx, dy):
        self.moves.append((dx, dy))

    def button(self, which, down):
        (self._down.add if down else self._down.discard)(which)


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


KEYS = {"LSTICK_UP": "w", "LSTICK_DOWN": "s", "LSTICK_LEFT": "a", "LSTICK_RIGHT": "d",
        "A": "space", "RT": "mouse_left", "LT": "mouse_right"}


def make(walk=None, mouse=None):
    kb, ms, clock = FakeKeyboard(), FakeMouse(), Clock()
    pad = KeysMousePad(KEYS, tap_ms=20, mouse=mouse or MouseSettings(speed=1000), walk=walk or WalkSettings(),
                       controller=kb, mouse_backend=ms, clock=clock, start_thread=False)
    return pad, kb, ms, clock


def test_head_turn_moves_the_mouse_smoothly():
    pad, _, ms, _ = make()
    pad.set_right_stick(0.5, 0.0)
    for _ in range(10):
        pad.tick(0.01)          # 10 ms steps at half turn, 1000 px/s -> 5 px a step
    assert sum(dx for dx, _ in ms.moves) == 50
    assert all(dy == 0 for _, dy in ms.moves)


def test_small_moves_add_up_instead_of_being_lost():
    pad, _, ms, _ = make()
    pad.set_right_stick(0.1, 0.0)   # 1 px per 10 ms step
    for _ in range(25):
        pad.tick(0.004)             # 0.4 px a step
    assert sum(dx for dx, _ in ms.moves) == 10


def test_looking_up_moves_the_mouse_up_unless_inverted():
    pad, _, ms, _ = make()
    pad.set_right_stick(0.0, 1.0)
    pad.tick(0.01)
    assert ms.moves[-1][1] < 0
    pad2, _, ms2, _ = make(mouse=MouseSettings(speed=1000, invert_y=True))
    pad2.set_right_stick(0.0, 1.0)
    pad2.tick(0.01)
    assert ms2.moves[-1][1] > 0


def test_tiny_head_turn_is_ignored():
    pad, _, ms, _ = make()
    pad.set_right_stick(0.02, 0.0)
    pad.tick(0.1)
    assert ms.moves == []


def test_right_stick_never_presses_keys():
    pad, kb, _, _ = make()
    pad.set_right_stick(1.0, 0.0)
    pad.tick(0.01)
    assert kb.down == set()


def test_walk_run_small_lean_walks_with_walk_key_big_lean_runs():
    pad, kb, _, _ = make(WalkSettings(mode="walk_run", walk_key="ctrl", run_at=0.7))
    pad.set_stick(0.0, 0.4)
    pad.tick(0.01)
    assert kb.down == {"w", "ctrl"}
    pad.set_stick(0.0, 0.9)
    pad.tick(0.01)
    assert kb.down == {"w"}
    pad.set_stick(0.0, 0.05)
    pad.tick(0.01)
    assert kb.down == set()


def test_walk_run_sprint_key_when_running():
    pad, kb, _, _ = make(WalkSettings(mode="walk_run", sprint_key="shift"))
    pad.set_stick(-1.0, 0.0)
    pad.tick(0.01)
    assert kb.down == {"a", "shift"}


def test_pulse_half_lean_presses_about_half_the_time():
    pad, kb, _, clock = make(WalkSettings(mode="pulse", dead_zone=0.2, pulse_hz=10))
    pad.set_stick(0.0, 0.6)          # duty = (0.6-0.2)/0.8 = 0.5
    on = 0
    for i in range(1000):
        clock.t = i * 0.001
        pad.tick(0.001)
        on += "w" in kb.down
    assert 450 <= on <= 550


def test_pulse_full_lean_holds_the_key():
    pad, kb, _, clock = make(WalkSettings(mode="pulse"))
    pad.set_stick(0.0, 1.0)
    for i in range(200):
        clock.t = i * 0.001
        pad.tick(0.001)
        assert "w" in kb.down


def test_on_off_mode_uses_the_direction_key():
    pad, kb, _, _ = make(WalkSettings(mode="on_off"))
    pad.set_stick(0.9, 0.0)
    assert "d" in kb.down
    pad.set_stick(0.1, 0.0)
    assert "d" not in kb.down


def test_mouse_buttons_from_keyboard_section():
    pad, kb, ms, _ = make()
    pad.hold("RT")
    assert ms._down == {"mouse_left"}
    pad.release("RT")
    assert ms._down == set()


def test_stop_lets_go_of_walking_and_mouse():
    pad, kb, ms, _ = make(WalkSettings(mode="walk_run", walk_key="ctrl"))
    pad.set_stick(0.0, 0.4)
    pad.tick(0.01)
    pad.hold("RT")
    pad.release_all()
    assert kb.down == set() and ms._down == set()
    pad.tick(0.01)
    assert kb.down == set()


def test_config_defaults_and_checks():
    mouse, walk = _mouse_and_walking({})
    assert mouse.speed == 900 and walk.mode == "walk_run"
    mouse, walk = _mouse_and_walking({"mouse": {"speed": 1500}, "walking": {"mode": "pulse", "pulse_hz": 12}})
    assert mouse.speed == 1500 and walk.mode == "pulse" and walk.pulse_hz == 12
    with pytest.raises(ConfigError):
        _mouse_and_walking({"walking": {"mode": "jog"}})
    with pytest.raises(ConfigError):
        _mouse_and_walking({"walking": {"walk_key": "mouse_left"}})
    with pytest.raises(ConfigError):
        _mouse_and_walking({"mouse": {"speed": 5}})


def test_mac_gets_a_steam_profile_once(tmp_path):
    from pathlib import Path
    from voice_helper.profiles import ProfileStore
    base = Path(__file__).resolve().parents[1] / "config" / "default.toml"
    store = ProfileStore(tmp_path, base)
    store.ensure()
    before = [p["name"] for p in store.list()]
    store._add_mac_steam(platform="linux")
    assert [p["name"] for p in store.list()] == before
    store._add_mac_steam(platform="darwin")
    mac = [p for p in store.list() if p["name"] == "Steam game (Mac)"]
    assert len(mac) == 1
    cfg = store.get(mac[0]["id"])["config"]
    assert cfg["output"]["controller"] == "keyboard_mouse"
    assert cfg["walking"]["mode"] == "walk_run"
    store._add_mac_steam(platform="darwin")
    assert len([p for p in store.list() if p["name"] == "Steam game (Mac)"]) == 1
