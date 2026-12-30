"""AI Assist's Python on the phone (android/app/src/main/python), with the phone's Java side played by the test."""

import importlib.util
import sys
import time
from pathlib import Path

import numpy as np
import pytest

from fake_game import FakeGame

CODE = Path(__file__).resolve().parents[1] / "android/app/src/main/python"


def _load(name):
    spec = importlib.util.spec_from_file_location(name, CODE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def phone(monkeypatch):
    monkeypatch.setitem(sys.modules, "onnxruntime", _load("onnxruntime"))
    return _load("phone_assist")


class Guest:
    """Pad.Guest: worth nothing once the player has taken over."""

    def __init__(self, game):
        self.game, self.on, self.pages, self.down = game, True, False, set()

    def _now(self, down):
        if self.on:
            self.down = down
            self.game.pad_changed(down, set())

    def hold(self, b):
        self._now({b})

    def release(self, b):
        self._now(self.down - {b})

    def tap(self, b, ms):
        self._now(self.down | {b})
        time.sleep(0.03)
        self._now(self.down - {b})

    def reading(self, on):
        self.pages = on


class Host:
    def __init__(self, game):
        self.game, self.said, self.g = game, [], None

    def guest(self):
        self.g = Guest(self.game)
        return self.g

    def tapMs(self):
        return 60

    def combos(self):
        return "[]"

    def picture(self):
        return None if self.game is None else self.game.grab().tobytes()

    def say(self, state, text):
        self.said.append((state, text))

    def log(self, what, detail):
        pass

    def wait(self, *states):
        until = time.monotonic() + 15
        while time.monotonic() < until and not (self.said and self.said[-1][0] in states):
            time.sleep(0.01)
        return self.said[-1]


def _session(phone, game, tmp_path):
    host = Host(game)
    s = phone.start(host, str(tmp_path), "pokemon", "assist")
    if game:
        class Eyes:
            alive = True
            look = staticmethod(game.look)

            def close(self):
                pass
        s._brain = Eyes()
        game.run()
    return host, s


def test_a_sentence_becomes_presses_and_only_from_the_picture(phone, tmp_path):
    game = FakeGame(["#######", "#@...n#", "#######"], [("n", "man")])
    host, s = _session(phone, game, tmp_path)
    try:
        s.listen()
        assert host.said[-1] == ("listening", "What should I do?")
        s.sentence("talk to the man", "")
        assert host.wait("done", "failed")[0] == "done"
        assert game.talked == "n"
    finally:
        game.on = False


def test_the_player_takes_over_and_nothing_is_pressed_after_that(phone, tmp_path):
    game = FakeGame(["##########", "#@......n#", "##########"], [("n", "man")])
    host, s = _session(phone, game, tmp_path)
    try:
        s.listen()
        s.sentence("talk to the man", "")
        host.wait("working")
        time.sleep(0.3)
        host.g.on = False                   # the pad let go by itself, as in core/Pad.java
        game.pad_changed(set(), set())
        s.cancel()
        assert host.wait("stopped") == ("stopped", "You took over")
        time.sleep(0.5)
        x = game.x
        time.sleep(0.5)
        assert game.x == x and game.talked is None
    finally:
        game.on = False


def test_combos_from_the_controls_page(phone):
    from voice_helper.assist.free_runner import saved_combos
    made = phone._combos('[{"hold": false, "steps": [[["B"], 90], [["DPAD_UP", "B"], 200]]}, {"hold": true, "steps": [[["B"], 120]]},'
                         ' {"hold": false, "steps": [[["A", "B", "START", "BACK"], 100]]}]')
    assert saved_combos(phone.SimpleNamespace(combos=made, tap_ms=120)) == [[(("B",), 90), (("DPAD_UP", "B"), 200)], [(("B",), 1000)]]


def test_without_a_picture_or_the_models_it_says_so(phone, tmp_path):
    host, s = _session(phone, None, tmp_path)
    s.listen()
    s.sentence("talk to the man", "")
    assert host.wait("failed") == ("failed", "This app doesn't have AI Assist's picture files yet")
    s._brain = object()
    with pytest.raises(phone.NoPicture):
        s.grab()


def test_only_the_code_the_app_copies_is_needed(tmp_path):
    """app/build.gradle copies a few files of voice_helper: nothing else may be imported on the way in."""
    import re
    import shutil
    import subprocess
    root = CODE.parents[4]
    names = re.search(r"include (.*?)\n\s*into 'voice_helper'", (root / "android/app/build.gradle").read_text().split("'assistCode'")[1], re.S)[1]
    for pattern in re.findall(r"'([^']+)'", names):
        for f in (root / "voice_helper").glob(pattern):
            to = tmp_path / "voice_helper" / f.relative_to(root / "voice_helper")
            to.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, to)
    for f in CODE.glob("*.py"):
        shutil.copyfile(f, tmp_path / f.name)
    check = ("import sys; sys.modules['PIL'] = sys.modules['vosk'] = sys.modules['sounddevice'] = None\n"
             "import phone_assist as p; print(len(p.sentences('minish', 'assist').split('\\n')))")
    out = subprocess.run([sys.executable, "-c", check], cwd=tmp_path, capture_output=True, text=True, env={"PATH": "/usr/bin:/bin"})
    assert out.returncode == 0, out.stderr
    assert int(out.stdout) > 1000


def test_what_is_written_in_a_model_file_is_read_letter_for_letter(phone, tmp_path):
    def part(field, data):
        size = len(data)
        head = bytes([field << 3 | 2]) + (bytes([size]) if size < 128 else bytes([size & 127 | 128, size >> 7]))
        return head + data
    words = "a\n𣇉\né" + "b" * 200
    f = tmp_path / "m.onnx"
    f.write_bytes(b"\x08\x07" + part(7, b"graph") + part(14, part(1, b"character") + part(2, words.encode())))
    assert sys.modules["onnxruntime"]._notes(f) == {"character": words}


def test_lines_are_stretched_as_before():
    Image = pytest.importorskip("PIL.Image")
    from voice_helper.progress.reader import _stretched
    a = np.random.default_rng(0).integers(0, 256, (14, 77, 3), np.uint8)
    want = np.asarray(Image.fromarray(a).resize((264, 48), Image.BILINEAR), float)
    assert abs(_stretched(_stretched(a, 264, 1), 48, 0) - want).max() <= 1
