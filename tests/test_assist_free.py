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


def test_from_the_spoken_sentence_to_the_players_own_combos(tmp_path):
    from pathlib import Path
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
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


def test_a_game_with_its_own_vision_models(tmp_path, monkeypatch):
    import sys
    from types import SimpleNamespace
    from voice_helper.assist import brain
    rows = np.zeros((1, 4, 8), np.float32)
    rows[0, 0] = [.5, .5, .1, .15, .9, 0, 0, 0]         # Link
    rows[0, 1] = [.25, .5, .1, .15, 0, .8, 0, 0]        # somebody
    rows[0, 2] = [.75, .5, .1, .15, 0, 0, .7, 0]        # an enemy
    rows[0, 3] = [.5, .9, .1, .1, 0, 0, .3, 0]          # not sure enough
    ground = np.zeros((1, 4, 20, 30), np.float32)
    ground[0, 1, :, 15:] = 1

    class Session:
        def __init__(self, file, *a, **k):
            self.file = file

        def get_inputs(self):
            return [SimpleNamespace(name="x")]

        def run(self, _, given):
            return [rows] if self.file.endswith("people.onnx") else [ground, np.array([[0, 2, 1]])]

    monkeypatch.setitem(sys.modules, "onnxruntime", SimpleNamespace(
        SessionOptions=lambda: SimpleNamespace(add_session_config_entry=lambda *a: None), InferenceSession=Session))
    (tmp_path / "people.onnx").touch()
    assert not brain.ready(tmp_path, free=True)
    (tmp_path / "ground.onnx").touch()
    assert brain.ready(tmp_path, free=True) and not brain.ready(tmp_path)
    seen = brain.Models(tmp_path).look(np.zeros((160, 240, 3), np.uint8), True)
    assert seen["screen"] == "talk" and seen["ground"][3][14:16] == [0, 1]
    assert [b[0] for b in seen["people"]] == ["player", "person", "enemy"]
    assert [b[0] for b in seen["perhaps"]] == ["enemy"]
    rows[0, 0] = [.5, .5, 16 / 240, 16 / 160, 0, 0, 0, .9]      # tiny Link: his feet are under the bubble, not in it
    kind, x0, y0, x1, y1 = brain.Models(tmp_path).look(np.zeros((160, 240, 3), np.uint8), True)["people"][0]
    assert kind == "player" and y1 > 88 and 112 < (x0 + x1) / 2 < 128


def test_talks_to_a_woman_when_the_model_only_knows_people():
    from voice_helper.assist.free_eyes import Someone
    assert Someone(1, "person", 0, 0).is_kind("woman") and Someone(1, "man", 0, 0).is_kind(None)
    assert not Someone(1, "enemy", 0, 0).is_kind("woman") and not Someone(1, "man", 0, 0).is_kind("woman")


def test_doubtful_ground_is_only_used_when_there_is_no_other_way():
    from voice_helper.assist import free_route
    from voice_helper.assist.free_eyes import FreeState, Ground, Someone
    cells = {(x, y): "free" for x in range(24) for y in range(12)}
    cells.update({(x, y): "wall" for x in (10, 11) for y in range(12)})
    cells.update({(x, y): "maybe" for x in (10, 11) for y in range(4, 8)})
    g, who = Ground(cells), Someone(1, "person", 160, 48)
    s = FreeState(32, 48, True, "walk", 0, (who,))
    assert free_route.find(g, s, who, 17)
    cells.update({(x, y): "free" for x in (10, 11) for y in range(9, 12)})
    assert any(y >= 10 for _, y in free_route.find(g, s, who, 17))       # round the doubtful part
    g.closed |= {(10, y) for y in range(12)}
    assert free_route.find(g, s, who, 17) is None
    g.walked |= {(x, y) for x in (10, 11) for y in range(9, 12)}
    assert free_route.find(g, s, who, 17)                               # been there: it is free, whatever it looks like


def test_somebody_hardly_seen_counts_only_where_they_just_were():
    eyes = FreeEyes(None, None)
    eyes._screen = "walk"
    ground = np.zeros((20, 30), int).tolist()
    hero, enemy, other = ("player", 100, 60, 116, 80), ("enemy", 150, 60, 166, 80), ("enemy", 30, 100, 46, 120)
    eyes._learn({"screen": "walk", "ground": ground, "people": [hero, enemy]}, (0, 0), True)
    eyes._last_seen = {i: (p, t - 0.3) for i, (p, t) in eyes._last_seen.items()}
    eyes._learn({"screen": "walk", "ground": ground, "people": [hero], "perhaps": [enemy, other]}, (0, 0), True)
    now = time.monotonic()
    assert [round(p.x) for p, seen in eyes._last_seen.values() if now - seen < 0.2] == [158]
