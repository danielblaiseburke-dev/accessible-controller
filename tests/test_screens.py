"""Saving the game's pictures while it is played."""

import csv
import time

import pytest

np = pytest.importorskip("numpy")
Image = pytest.importorskip("PIL.Image")

from voice_helper import screens
from voice_helper.assist.capture import NoPicture


class Engine:
    class pad:
        down = {"DPAD_LEFT"}

    class store:
        on = True

        @classmethod
        def app(cls):
            return {"save_screens": cls.on}

    class diag:
        @staticmethod
        def event(*a, **k):
            raise AssertionError((a, k))

    profile = {"config": {"game": {"name": "The Legend of Zelda: The Minish Cap"}}}


def run(tmp_path, monkeypatch, grab, seconds=0.4, **on):
    monkeypatch.setattr(screens, "EVERY_S", 0.02)
    monkeypatch.setattr(screens, "AWAY_S", 0.02)
    monkeypatch.setattr(screens, "APART_S", 0.01)
    e = Engine()
    e.store = type("store", (Engine.store,), on)
    r = screens.Recorder(e, tmp_path)
    r.connect = lambda: grab
    r.start()
    time.sleep(seconds)
    r.close()
    return r


def moving():
    n = [0]

    def grab():
        n[0] += 1
        return np.full((160, 240, 3), n[0] % 250, np.uint8)
    return grab


def test_saves_pictures_with_the_buttons_held(tmp_path, monkeypatch):
    r = run(tmp_path, monkeypatch, moving())
    files = sorted(tmp_path.glob("minishcap/*/*.png"))
    assert len(files) == r.count >= 4 and r.snapshot()["mb"] >= 0
    rows = list(csv.reader(open(files[0].parent / "buttons.csv")))
    assert sorted(x[0] for x in rows) == [f.name for f in files] and {x[1] for x in rows} == {"DPAD_LEFT"}
    assert Image.open(files[0]).size == (240, 160)


def test_when_it_saves_nothing(tmp_path, monkeypatch):
    assert run(tmp_path, monkeypatch, moving(), save_screens=False, on=False).count == 0

    def away():
        raise NoPicture
    assert run(tmp_path, monkeypatch, away).count == 0
    still = np.zeros((160, 240, 3), np.uint8)
    assert run(tmp_path / "still", monkeypatch, lambda: still).count == 2      # once, not over and over
    monkeypatch.setattr(screens, "FULL_MB", 0)
    assert run(tmp_path / "full", monkeypatch, moving()).count == 0
    assert screens.learning({"game": {"name": "Pokemon FireRed"}}) is None and screens.learning(None) is None


def test_closing_while_it_starts(tmp_path, monkeypatch):
    r = screens.Recorder(Engine(), tmp_path)
    r.connect = lambda: moving()

    class Closed(screens.threading.Thread):
        def start(self):
            r.close()               # the app quits just before the thread runs
            super().start()
    monkeypatch.setattr(screens.threading, "Thread", Closed)
    r.start()
    r._thread.join(2)
    assert not r._thread.is_alive() and r.count == 0
