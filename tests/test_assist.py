import time
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")

from fake_game import FakeBattle, FakeGame
from voice_helper.assist import battle, runner
from voice_helper.assist.capture import NoPicture, find_picture, shrink
from voice_helper.assist.eyes import Eyes, scroll
from voice_helper.assist.speech import SENTENCES, Fight, Goal, interpret, phrases, understand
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
CORRIDOR = ["#########", "#@.....a#", "#########"]


@pytest.fixture(autouse=True)
def quick(monkeypatch):
    monkeypatch.setattr(runner, "TALK_WAIT_S", 0.5)
    monkeypatch.setattr(runner, "NO_PROGRESS_S", 2.5)
    monkeypatch.setattr(battle, "NEXT_TEXT_S", 0.3)
    monkeypatch.setattr(battle, "OVER_S", 0.4)


def go(world, goal=Goal(), **kw):
    pad = PrintPad(30, quiet=True)
    pad.listeners.append(world.pad_changed)
    said = []
    world.run()
    eyes = Eyes(world.grab, world.look).start()
    r = runner.Runner(pad, eyes, goal, lambda s, t: said.append((s, t)), **kw)
    r.pad_used, r.said = pad, said
    r.start()
    return r


def finish(world, goal=Goal(), **kw):
    r = go(world, goal, **kw)
    r.thread.join(25)
    world.on = False
    r.eyes.close()
    assert not r.thread.is_alive() and r.pad_used.down <= {"A", "B"}
    return r.said[-1]


def until(test, limit=6.0, what=lambda: ""):
    end = time.monotonic() + limit
    while not test():
        assert time.monotonic() < end, what()
        time.sleep(0.004)


# ---- sentences ---------------------------------------------------------------------------
def test_sentences():
    assert understand("assist go talk to that person", "assist") == Goal()
    assert understand("go talk to the nurse", "assist") == Goal(kind="nurse")
    assert understand("up assist talk to the person on the left", "assist") == Goal(side="left")
    assert understand("assist walk to that man", "assist") == Goal(talk=False, kind="man")
    assert understand("assist the other one", "assist") == Goal(other=True)
    assert understand("assist defeat the enemy using combo one and two", "assist") == Fight((1, 2))
    assert understand("assist stop", "assist") is None
    assert understand("assist", "assist") == "" and understand("assist talk to [unk]", "assist") == ""
    assert isinstance(phrases("assist"), Phrases)


@pytest.mark.parametrize("said, meant", [
    ("could you please have a word with the lady on my left", Goal(kind="woman", side="left")),
    ("go say hello to that old man over there", Goal(kind="man")),
    ("walk up to the girl", Goal(talk=False, kind="girl")),
    ("take me to the nurse so she can heal my pokemon", Goal(kind="nurse")),
    ("not that one the other person", Goal(other=True)),
    ("not the man somebody else", Goal(other=True)),
    ("talk to the person right there", Goal()),
    ("defeat it with my first two moves", Fight((1, 2))),
    ("use combo two then combo one to win", Fight((2, 1))),
    ("defeat the enemy using combo one and to", Fight((1, 2))),
    ("fight this pokemon for me whatever happens", Fight((), True)),
    ("move over to her and whisper something", Goal()),
    ("beat it with move two and move four", Fight((2, 4))),
    ("never mind", None), ("don't do anything", None),
    ("what time is it", ""), ("the dinner is ready", ""), ("go left", ""), ("throw a pokeball", ""), ("", ""),
])
def test_own_words(said, meant):
    assert interpret("assist " + said, "assist") == meant


def test_every_fixed_sentence_means_the_same_in_own_words():
    for text, goal in SENTENCES.items():
        assert interpret(text, "assist") == goal, text


FIRERED = {"game": {"name": "Pokémon FireRed"}, "buttons": {"up": "DPAD_UP", "a": "A", "person": "B"}}


def test_assist_word_only_in_games_it_knows():
    assert parse_config(FIRERED).assist_word == "assist" and "assist" in parse_config(FIRERED).vocabulary
    other = parse_config({**FIRERED, "game": {"name": "Kirby: Nightmare in Dream Land"}})
    assert other.assist_word is None and "assist" not in other.vocabulary
    assert parse_config({**FIRERED, "listening": {"assist_word": ""}}).assist_word is None
    assert parse_config({**FIRERED, "buttons": {"assist": "A"}}).assist_word is None    # their own word stays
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


# ---- seeing ------------------------------------------------------------------------------
def test_finds_the_picture_in_the_window():
    art = np.random.default_rng(1).integers(0, 256, (160, 240, 3), np.uint8)
    for scale, bar, dx, dy in ((1, 21, 0, 0), (2, 30, 0, 0), (3, 0, 0, 0), (4, 41, 57, 0), (3, 21, 0, 40), (4, 22, 0, 19)):
        window = np.zeros((bar + 160 * scale + 2 * dy, 240 * scale + 2 * dx, 3), np.uint8)
        window[:bar] = 240
        window[bar // 2, 5:60] = 20                     # the words in the menu bar
        window[bar + dy:bar + dy + 160 * scale, dx:dx + 240 * scale] = art.repeat(scale, 0).repeat(scale, 1)
        assert (shrink(window, find_picture(window)) == art).mean() > 0.99, (scale, bar, dx, dy)


def test_measures_the_walking():
    w = FakeGame(ROOM, [("a", "man")])
    before = w.grab()
    for dx, dy in ((0, 0), (1, 0), (-3, 0), (0, 7), (0, -12), (-1, 1), (3, 5), (-4, -8)):     # the last ones: round a corner
        w.px, w.py = 16 + dx, 16 + dy
        assert scroll(before, w.grab())[:2] == (dx, dy)
    FakeBattle(w)
    assert scroll(before, w.grab())[2] < 0.35


# ---- walking -----------------------------------------------------------------------------
def test_walks_round_the_walls_and_talks():
    w = FakeGame(ROOM, [("a", "man")])
    assert finish(w) == ("done", "Talking") and w.talked == "a"
    assert w.steps <= 14


def test_only_goes_there_when_asked():
    w = FakeGame(ROOM, [("a", "man")])
    assert finish(w, Goal(talk=False)) == ("done", "Here they are") and w.talked is None and "A" not in w.pressed


def test_talks_across_a_counter():
    w = FakeGame(["#######", "#..a..#", "#CCCCC#", "#.....#", "#@....#", "#######"], [("a", "nurse")])
    assert finish(w, Goal(kind="nurse")) == ("done", "Talking") and w.talked == "a"


def test_ledges_and_ways_out():
    w = FakeGame(["#####", "#.@.#", "#vvv#", "#...#", "#...#", "#.a.#", "#####"], [("a", "man")])
    assert finish(w) == ("done", "Talking")
    w = FakeGame(["#####", "#.a.#", "#...#", "#vvv#", "#...#", "#.@.#", "#####"], [("a", "man")])
    assert finish(w) == ("failed", "I can't see anybody I can walk to") and w.steps == 0
    for c in "D~s":
        w = FakeGame(["######", "#@" + c + ".a#", "######"], [("a", "man")])
        assert finish(w)[0] == "failed" and w.steps == 0, c
    w = FakeGame(["########", "#@.gg.a#", "#......#", "########"], [("a", "man")])      # round the grass
    assert finish(w) == ("done", "Talking") and not {(3, 1), (4, 1)} & set(w.log)


def test_tries_an_unsure_square_only_when_there_is_no_other_way():
    w = FakeGame(["######", "#@?.a#", "######"], [("a", "man")])
    assert finish(w) == ("done", "Talking")
    w = FakeGame(["#######", "#@.?.a#", "#.....#", "#######"], [("a", "man")])
    assert finish(w) == ("done", "Talking") and (3, 1) not in w.log


def test_finds_a_way_round_something_it_did_not_see():
    w = FakeGame(["#########", "#@.....a#", "#.......#", "#########"], [("a", "man")], facing=4, hidden=[(4, 1)])
    assert finish(w) == ("done", "Talking")


def test_who_is_that_person():
    rows = ["#########", "#a..@..b#", "#...c...#", "#########"]
    looks = [("a", "man"), ("b", "woman"), ("c", "other")]       # c is a thing, not a person
    for facing, goal, want in ((3, Goal(), "a"), (4, Goal(), "b"), (3, Goal(side="right"), "b"),
                               (4, Goal(kind="man"), "a"), (1, Goal(kind="woman"), "b")):
        w = FakeGame(rows, looks, facing=facing)
        assert finish(w, goal) == ("done", "Talking") and w.talked == want


def test_tries_the_next_one_when_nobody_answers(monkeypatch):
    monkeypatch.setattr(runner, "TALK_WAIT_S", 0.2)
    w = FakeGame(["########", "#a@...b#", "########"], [("a", "man"), ("b", "man")], facing=3)
    w.people[0]["x"], w.people[0]["name"] = 1, None         # looks like a person, but never answers
    press = w.press
    w.press = lambda b: None if w.facing == 3 else press(b)
    assert finish(w) == ("done", "Talking") and w.talked == "b"


def test_follows_somebody_who_walks_away():
    w = FakeGame(["############", "#@..a......#", "#..........#", "############"], [("a", "man")])
    ticks = [0]

    def wander(world):
        ticks[0] += 1
        if ticks[0] % 40 == 0 and world.people[0]["x"] < 8 and not world.talked:
            world.people[0]["x"] += 1
    w.wander = wander
    assert finish(w) == ("done", "Talking")


# ---- giving way --------------------------------------------------------------------------
def test_cancel_lets_go_and_nothing_follows():
    w = FakeGame(CORRIDOR, [("a", "man")], facing=4)
    r = go(w)
    until(lambda: w.steps >= 2)
    assert r.pad_used.down == {"DPAD_RIGHT"}
    began = time.perf_counter()
    assert r.cancel()
    assert time.perf_counter() - began < 0.01
    presses = []
    r.pad_used.listeners.append(lambda down, held: presses.append(down))
    time.sleep(0.3)
    w.on = False
    r.eyes.close()
    assert r.pad_used.down == set() and presses == [] and not r.active
    assert r.said == [("working", "Talking to that person")]


def test_a_battle_stops_the_walk():
    w = FakeGame(CORRIDOR, [("a", "man")], facing=4)
    r = go(w)
    until(lambda: w.steps >= 2)
    FakeBattle(w)
    r.thread.join(3)
    w.on = False
    r.eyes.close()
    assert r.said[-1] == ("stopped", "A battle started") and r.pad_used.down == set() and "A" not in w.pressed


def test_reports_what_is_wrong():
    assert finish(FakeGame(["####", "#@.#", "####"])) == ("failed", "I can't see anybody I can walk to")
    assert finish(FakeGame(ROOM, [("a", "man")]), Fight((1,))) == ("failed", "There's no battle right now")
    w = FakeGame(ROOM, [("a", "man")])
    w.screen = "talk"
    assert finish(w) == ("failed", "Finish the talk or menu first")
    w = FakeGame(CORRIDOR, [("a", "man")])
    w.step = lambda d: None             # mGBA isn't getting the buttons
    assert finish(w)[0] == "failed" and w.talked is None

    def closed():
        raise NoPicture("mGBA was closed")
    with pytest.raises(NoPicture):
        Eyes(closed, w.look).start()


# ---- battles -----------------------------------------------------------------------------
def fight(goal, look_s=0.02, **kw):
    w = FakeGame(ROOM, [("a", "man")])
    w.look_s = look_s
    b = FakeBattle(w, **kw)
    return finish(w, goal), b


def test_wins_with_the_moves_asked_for():
    said, b = fight(Fight((1, 2)))
    assert said == ("done", "The battle is over") and b.used == [1, 2, 1]
    said, b = fight(Fight((4,)), hits=2, look_s=0.2)        # slow vision
    assert said == ("done", "The battle is over") and b.used == [4, 4]


def test_hands_back_when_it_should():
    said, b = fight(Fight((1,)), hits=9, hurt=0.45)
    assert said == ("stopped", "Health is low. Over to you") and b.used == [1, 1]
    said, b = fight(Fight((1,), keep_going=True), hits=3, hurt=0.45)
    assert said == ("done", "The battle is over") and b.used == [1, 1, 1]
    said, b = fight(Fight((3,)), moves=2)
    assert said == ("failed", "There's no move 3") and b.used == []
    said, b = fight(Fight((1, 2)), empty={0})
    assert said == ("done", "The battle is over") and b.used == [2, 2, 2]
    said, b = fight(Fight((1,)), empty={0})
    assert said == ("stopped", "Those moves can't be used any more")
    said, b = fight(Fight((1,)), hits=1, ends="prompt")
    assert said == ("stopped", "The game is asking you something")


# ---- in the app --------------------------------------------------------------------------
def test_from_the_typed_sentence_to_the_talk_and_back(tmp_path):
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    e = Engine(ProfileStore(tmp_path, Path("config/default.toml")), "models/none", tmp_path / "settings.toml")
    state = lambda: e.assist.snapshot()["state"]
    try:
        assert e.cfg.assist_word == "assist" and e.snapshot()["assist"]["word"] == "assist"
        w = FakeGame(["#########", "#@.....a#", "#.......#", "#b......#", "#########"], [("a", "man"), ("b", "boy")], facing=4)
        e.pad.listeners.append(w.pad_changed)
        e.assist._ready = lambda: (w.grab, w.look)
        w.run()
        e.type_text("assist go talk to that person")
        until(lambda: w.steps >= 2, what=e.assist.snapshot)
        e.type_text("left")                                  # the player's own word wins
        assert e.pad.down == {"DPAD_LEFT"} and state() == "stopped"
        e.type_text("stop")
        assert e.pad.down == set()
        e.type_text("assist could you have a word with that guy")
        until(lambda: state() == "done", 10, what=e.assist.snapshot)
        assert w.talked == "a"
        until(lambda: e.assist._met)
        w.screen, w.talked = "walk", None
        e.type_text("assist somebody else")
        until(lambda: state() == "done" and w.talked, 12, what=e.assist.snapshot)
        assert w.talked == "b"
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
