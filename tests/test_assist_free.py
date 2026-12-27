"""AI Assist where the hero walks freely and fights happen as they come (The Minish Cap)."""

import time

import pytest

np = pytest.importorskip("numpy")

from fake_free_game import FreeGame
from voice_helper.assist.free_eyes import FreeEyes, drift
from voice_helper.assist.free_runner import FreeRunner
from voice_helper.assist.speech import Fight, Goal
from voice_helper.pad import PrintPad

ROOM = ["####################",
        "#@.....#...........#",
        "#......#...........#",
        "#......#....####...#",
        "#..#####....#..#...#",
        "#...........#.a#...#",
        "#...........#..#...#",
        "#.....~~~......#...#",
        "#.....~~~..........#",
        "#..................#",
        "#..................#",
        "####################"]
FIELD = ["################", *["#..............#"] * 9, "################"]
SLASH = [(("B",), 80)]
STEP_SLASH = [(("DPAD_LEFT",), 60), (("DPAD_LEFT", "B"), 80), ((), 60), (("B",), 80)]


def field(**put):
    rows = [list(r) for r in FIELD]
    for name, (x, y) in put.items():
        rows[y][x] = "@" if name == "hero" else name
    return ["".join(r) for r in rows]


def go(world, goal, **kw):
    pad, said = PrintPad(30, quiet=True), []
    pad.listeners.append(world.pad_changed)
    world.run()
    eyes = FreeEyes(world.grab, world.look).start()
    r = FreeRunner(pad, eyes, goal, lambda s, t: said.append((s, t)), **kw)
    r.pad_used, r.said = pad, said
    r.start()
    return r


def finish(world, goal, limit=25, **kw):
    r = go(world, goal, **kw)
    r.thread.join(limit)
    world.on = False
    r.eyes.close()
    assert not r.thread.is_alive(), (world.x, world.y, r.eyes.state())
    assert r.pad_used.down == set()
    return r.said[-1]


def test_measures_slanting_walks():
    w = FreeGame(ROOM, [("a", "man")])
    w.x, w.y = 160.0, 96.0
    a = w.grab()
    w.x, w.y = 163.0, 94.0
    dx, dy, agree = drift(a, w.grab())
    assert (dx, dy) == (3, -2) and agree > 0.8


def test_walks_round_walls_and_water_and_talks():
    w = FreeGame(ROOM, [("a", "man")])
    assert finish(w, Goal(kind="man")) == ("done", "Talking") and w.talked == "a" and w.rolls == 0


def test_talks_to_somebody_who_walks_about():
    w = FreeGame(field(hero=(2, 2), a=(10, 7)), [("a", "woman")])
    a, ticks = w.bodies[0], [0]

    def wander(world):
        ticks[0] += 1
        if ticks[0] < 200:
            world.move(a, 0, -0.5)
    w.wander = wander
    assert finish(w, Goal()) == ("done", "Talking") and w.talked == "a"


def test_finds_a_way_round_something_it_did_not_see():
    rows = field(hero=(2, 4), a=(9, 4))
    rows[4] = rows[4][:5] + "?" + rows[4][6:]
    w = FreeGame(rows, [("a", "boy")])
    assert finish(w, Goal()) == ("done", "Talking")


def test_defeats_an_enemy_with_the_combos_in_turn():
    w = FreeGame(field(hero=(3, 5), e=(11, 3)), enemies=[("e", 4, 0.5)], miss=0.05)
    assert finish(w, Fight((1, 2)), combos=[SLASH, STEP_SLASH]) == ("done", "No enemies left here")
    assert not w.bodies and "DPAD_RIGHT" in w.pressed


def test_defeats_everybody_in_the_room():
    w = FreeGame(field(hero=(7, 5), e=(12, 2), f=(2, 8)), enemies=[("e", 2, 0.5), ("f", 2, 0.7)])
    assert finish(w, Fight(), combos=[SLASH]) == ("done", "No enemies left here") and not w.bodies


def test_says_what_is_wrong():
    assert finish(FreeGame(field(hero=(3, 3))), Fight(), combos=[SLASH]) == ("failed", "I can't see an enemy")
    w = FreeGame(field(hero=(3, 3), e=(9, 3)), enemies=[("e", 1, 0)])
    assert finish(w, Fight((3,)), combos=[SLASH]) == ("failed", "There's no combo 3")
    assert finish(FreeGame(field(hero=(3, 3))), Goal()) == ("failed", "I can't see anybody I can walk to")


def test_any_word_takes_over_in_the_middle_of_a_combo():
    w = FreeGame(field(hero=(4, 4), e=(6, 4)), enemies=[("e", 50, 0)])
    r = go(w, Fight(), combos=[[(("B",), 80), ((), 40)] * 20])
    end = time.monotonic() + 8
    while w.swings < 2 and time.monotonic() < end:
        time.sleep(0.005)
    assert w.swings >= 2 and r.cancel() and r.pad_used.down == set()
    pressed = len(w.pressed)
    time.sleep(0.4)
    assert len(w.pressed) == pressed and r.said[-1][0] == "working"
    w.on = False
    r.eyes.close()


def test_from_the_spoken_sentence_to_the_players_own_combos(tmp_path, monkeypatch):
    from pathlib import Path
    from voice_helper import config
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    monkeypatch.setattr(config, "assist_supported", lambda data: True)     # not switched on before the models are taught
    e = Engine(ProfileStore(tmp_path, Path("config/default.toml")), "models/none", tmp_path / "settings.toml")
    try:
        data = e.store.get("builtin-minish" if "builtin-minish" in str(e.store.list()) else
                           next(p["id"] for p in e.store.list() if "minish" in str(p).lower()))
        cfg = data["config"]
        cfg.setdefault("output", {})["controller"] = "print"
        cfg["combos"] = {"slash": {"buttons": ["B"], "mode": "tap"},
                         "dash": {"mode": "sequence", "steps": [{"buttons": ["DPAD_LEFT"], "ms": 60}, {"buttons": ["B"], "ms": 80}]}}
        e.store.save(data["id"], data["name"], cfg)
        e.load_profile(data["id"])
        assert e.cfg.assist_free and e.cfg.assist_word == "assist"
        w = FreeGame(field(hero=(3, 4), e=(9, 4)), enemies=[("e", 3, 0.3)])
        e.pad.listeners.append(w.pad_changed)
        e.assist._ready = lambda: (w.grab, w.look)
        w.run()
        e.type_text("assist defeat the enemy using combo one and two")
        end = time.monotonic() + 15
        while e.assist.snapshot()["state"] not in ("done", "failed", "stopped") and time.monotonic() < end:
            time.sleep(0.02)
        assert e.assist.snapshot()["text"] == "No enemies left here" and not w.bodies
        w.on = False
    finally:
        e.shutdown()
