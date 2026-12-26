import time

import pytest

from fake_firered import FakeFireRed
from voice_helper.assist import route, runner
from voice_helper.assist.speech import SENTENCES, Goal, phrases, understand
from voice_helper.commands import Assist, Hold, UtteranceTracker
from voice_helper.config import ConfigError, parse_config
from voice_helper.pad import PrintPad
from voice_helper.wordlist import Phrases

ROOM = ["##########",
        "#@...#...#",
        "#.##.#.a.#",
        "#.#..#...#",
        "#.#.##.###",
        "#........#",
        "##########"]


@pytest.fixture(autouse=True)
def quick(monkeypatch):
    monkeypatch.setattr(runner, "LOOK_EVERY_S", 0.003)
    monkeypatch.setattr(runner, "TALK_WAIT_S", 0.3)
    monkeypatch.setattr(runner, "NO_PROGRESS_S", 1.5)


def go(world, goal=Goal(), start=True, **kw):
    pad = PrintPad(30, quiet=True)
    pad.listeners.append(world.pad_changed)
    said = []
    r = runner.Runner(pad, world.game(), goal, lambda s, t: said.append((s, t)), **kw)
    r.pad_used, r.said = pad, said
    if start:
        world.run()
        r.start()
    return r


def finish(world, goal=Goal(), **kw):
    r = go(world, goal, **kw)
    r.thread.join(15)
    world.on = False
    assert not r.thread.is_alive() and r.pad_used.down <= {"A"}
    return r.said[-1]


# ---- sentences ---------------------------------------------------------------------------
def test_sentences():
    assert understand("assist go talk to that person", "assist") == Goal()
    assert understand("go talk to the nurse", "assist") == Goal(kind="nurse")
    assert understand("up assist talk to the person on the left", "assist") == Goal(side="left")
    assert understand("assist walk to that man", "assist") == Goal(talk=False, kind="man")
    assert understand("assist the other one", "assist") == Goal(other=True)
    assert understand("assist stop", "assist") is None
    assert understand("assist", "assist") == "" and understand("assist talk to [unk]", "assist") == ""
    assert isinstance(phrases("assist"), Phrases) and len(SENTENCES) == len(set(SENTENCES))


FIRERED = {"game": {"name": "Pokémon FireRed"}, "buttons": {"up": "DPAD_UP", "a": "A", "person": "B"}}


def test_assist_word_only_in_games_it_knows():
    assert parse_config(FIRERED).assist_word == "assist" and "assist" in parse_config(FIRERED).vocabulary
    other = parse_config({**FIRERED, "game": {"name": "The Minish Cap"}})
    assert other.assist_word is None and "assist" not in other.vocabulary
    assert parse_config({**FIRERED, "listening": {"assist_word": ""}}).assist_word is None
    assert parse_config({**FIRERED, "buttons": {"assist": "A"}}).assist_word is None    # her own word stays
    with pytest.raises(ConfigError):
        parse_config({**FIRERED, "listening": {"assist_word": "up"}})


def test_words_after_assist_never_press_buttons():
    t = UtteranceTracker.for_config(parse_config(FIRERED))
    out = []
    for text in ["up"] * 5 + ["up assist"] * 3 + ["up assist up a"] * 6:
        out += t.partial(text)
        if any(isinstance(a, Assist) for a in out):
            break
    assert out == [Hold("DPAD_UP"), Assist()]
    t = UtteranceTracker.for_config(parse_config(FIRERED))
    assert t.final("assist up a") == [Assist()]
    t.parser.asleep = True
    assert t.final("assist up a") == []


# ---- finding the way ---------------------------------------------------------------------
def test_walks_round_the_walls_and_talks():
    w = FakeFireRed(ROOM, [("a", 25)])
    assert finish(w) == ("done", "Talking") and w.talked == "a"
    assert w.steps <= 14


def test_talks_across_a_counter():
    w = FakeFireRed(["#######", "#..a..#", "#CCCCC#", "#.....#", "#@....#", "#######"], [("a", 64)])
    assert finish(w, Goal(kind="nurse")) == ("done", "Talking") and w.talked == "a"


def test_ledges_grass_heights_and_doors():
    # Down over the ledge is allowed, up is not.
    w = FakeFireRed(["#####", "#.@.#", "#vvv#", "#...#", "#.a.#", "#####"], [("a", 25)])
    s, m = w.game().state(), w.game().map()
    assert route.choose(m, s)[1].steps == (1,)
    w = FakeFireRed(["#####", "#.a.#", "#vvv#", "#...#", "#.@.#", "#####"], [("a", 25)])
    assert route.choose(w.game().map(), w.game().state()) is None
    # Round the grass when that is not much further.
    w = FakeFireRed(["#######", "#@gg.a#", "#.....#", "#######"], [("a", 25)])
    path = route.choose(w.game().map(), w.game().state())[1].steps
    assert path == (1, 4, 4, 4, 2) or path == (1, 4, 4, 4, 4)
    # Not over a door, the water, a spinner, or up a height without stairs.
    for c in "D~sh":
        w = FakeFireRed(["#####", "#@" + c + "a#", "#####"], [("a", 25)])
        assert route.choose(w.game().map(), w.game().state()) is None, c


def test_other_level_needs_the_stairs():
    w = FakeFireRed(["########", "#@..hha#", "#.##h#h#", "#..=hhh#", "########"], [("a", 25)])
    w.objects[1]["z"] = 4
    w.write()
    assert finish(w) == ("done", "Talking")
    assert (10, 10) in w.log        # the "=" square


def test_who_is_that_person():
    rows = ["#########", "#a..@..b#", "#...c...#", "#########"]
    looks = [("a", 25), ("b", 28), ("c", 92)]       # c is an item on the floor, not a person
    for facing, side, kind, want in ((3, None, None, "a"), (4, None, None, "b"), (3, "right", None, "b"),
                                     (4, None, "man", "a"), (1, None, "woman", "b")):
        w = FakeFireRed(rows, looks, facing=facing)
        p, _ = route.choose(w.game().map(), w.game().state(), kind, side)
        assert w.objects[p.slot]["name"] == want
    w = FakeFireRed(rows, looks, facing=3)
    p, _ = route.choose(w.game().map(), w.game().state(), skip=frozenset({1}))
    assert w.objects[p.slot]["name"] == "b"


def test_follows_somebody_who_walks_away():
    w = FakeFireRed(["############", "#@..a......#", "#..........#", "############"], [("a", 25)])
    ticks = [0]

    def wander(world):
        ticks[0] += 1
        o = world.objects[1]
        if ticks[0] % 40 == 0 and o["x"] < 15 and ticks[0] < 200 and not world.talked:
            o.update(px=o["x"], py=o["y"], x=o["x"] + 1)
        elif ticks[0] % 40 == 16:
            o.update(px=o["x"], py=o["y"])
    w.wander = wander
    assert finish(w) == ("done", "Talking")


def walk_two(w):
    end = time.monotonic() + 5
    while w.steps < 2:
        assert time.monotonic() < end, "never started walking"
        time.sleep(0.002)


# ---- giving way --------------------------------------------------------------------------
def test_cancel_lets_go_and_nothing_follows():
    w = FakeFireRed(["#########", "#@.....a#", "#########"], [("a", 25)], facing=4)
    r = go(w)
    walk_two(w)
    assert r.pad_used.down == {"DPAD_RIGHT"}
    began = time.perf_counter()
    assert r.cancel()
    assert time.perf_counter() - began < 0.01
    presses = []
    r.pad_used.listeners.append(lambda down, held: presses.append(down))
    time.sleep(0.3)
    w.on = False
    assert r.pad_used.down == set() and presses == [] and not r.active
    assert r.said == [("working", "Talking to that person")]


def test_a_battle_or_an_event_stops_it():
    w = FakeFireRed(["#########", "#@.....a#", "#########"], [("a", 25)], facing=4)
    r = go(w)
    walk_two(w)
    w.battle = True
    r.thread.join(3)
    w.on = False
    assert r.said[-1] == ("stopped", "A battle started") and r.pad_used.down == set()


def test_reports_what_is_wrong():
    w = FakeFireRed(["####", "#@.#", "####"])
    assert finish(w) == ("failed", "I can't see anybody I can walk to")
    w = FakeFireRed(["#####", "#@.a#", "#####"], [("a", 25)])
    r = go(w, start=False)              # the game stands still: mGBA isn't getting the buttons
    r.start()
    r.thread.join(5)
    assert r.said[-1][0] == "failed" and "mGBA" in r.said[-1][1] and r.pad_used.down == set()


def test_wrong_memory_is_not_trusted():
    w = FakeFireRed(ROOM, [("a", 25)])
    assert w.game().valid()
    w.put(0x02036DFC, bytes(28))
    assert not w.game().valid()


# ---- in the app --------------------------------------------------------------------------
def test_from_the_typed_sentence_to_the_talk_and_back(tmp_path):
    from pathlib import Path
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    store = ProfileStore(tmp_path, Path("config/default.toml"))
    e = Engine(store, "models/none", tmp_path / "settings.toml")
    try:
        assert e.cfg.assist_word == "assist" and e.snapshot()["assist"]["word"] == "assist"
        w = FakeFireRed(["#########", "#@.....a#", "#########"], [("a", 25)], facing=4)
        e.pad.listeners.append(w.pad_changed)
        e.assist.connect = w.game
        w.run()

        def until(test, limit=5.0):
            end = time.monotonic() + limit
            while not test() and time.monotonic() < end:
                time.sleep(0.005)
            assert test(), e.assist.snapshot()

        e.type_text("assist go talk to that person")
        until(lambda: w.steps >= 2)
        e.type_text("left")                                  # her own word wins
        assert e.pad.down == {"DPAD_LEFT"} and e.assist.snapshot()["state"] == "stopped"
        e.type_text("stop")
        assert e.pad.down == set()
        e.type_text("assist go talk to that person")
        until(lambda: e.assist.snapshot()["state"] == "done")
        assert w.talked == "a"
        w.on = False
        # A sentence nobody understands gives the buttons straight back.
        e.type_text("assist")
        assert e.assist.listening and isinstance(e._vocab(), Phrases)
        e.assist.heard("final", "[unk]")
        assert e.assist.listening
        e.assist._since -= 10
        e.assist.heard("partial", "")
        assert not e.assist.listening and e._vocab() == e.cfg.vocabulary
    finally:
        e.shutdown()
