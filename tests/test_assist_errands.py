"""The small things AI Assist does in FireRed and LeafGreen: what is said, which one is meant, and doing it."""

import pytest

pytest.importorskip("numpy")

import numpy as np

from fake_errand_game import ErrandGame, Words
from fake_game import FakeBattle
from voice_helper.assist import errands, menus
from voice_helper.assist.errand_runner import ErrandRunner
from voice_helper.assist.errands import Errand, understand
from voice_helper.assist.eyes import Eyes
from voice_helper.assist.speech import Fight, Goal, likely_words, phrases, steps
from voice_helper.pad import PrintPad


def room(*things, hero=(7, 5), size=(15, 11)):
    rows = [["#" if x in (0, size[0] - 1) or y in (0, size[1] - 1) else "." for x in range(size[0])] for y in range(size[1])]
    rows[hero[1]][hero[0]] = "@"
    for c, x, y in things:
        rows[y][x] = c
    return ["".join(r) for r in rows]


def do(game, sentence, limit=40):
    goals = steps(sentence, sentence, "assist", False)
    assert isinstance(goals, list) and isinstance(goals[0], Errand), sentence
    pad, said = PrintPad(30, quiet=True), []
    pad.listeners.append(game.pad_changed)
    game.run()
    eyes = Eyes(game.grab, game.look).start()
    r = ErrandRunner(pad, eyes, goals[0], lambda s, t: said.append((s, t)), reader=Words(game))
    r.start()
    r.thread.join(limit)
    game.on = False
    eyes.close()
    assert not r.thread.is_alive() and pad.down == set()
    return said[-1]


# ---- understanding ---------------------------------------------------------------------------
def test_every_fixed_sentence_is_understood():
    for s in errands.sentences():
        assert isinstance(understand(s), Errand), s


@pytest.mark.parametrize("said, want", [
    ("go inside that house on the left", Errand("enter", "door", "left")),
    ("could you walk into the pokémon center", Errand("enter", "center")),
    ("get out of here", Errand("enter", "exit")),
    ("what does that sign say", Errand("read", "sign")),
    ("walk down two steps", Errand("walk", way="down", count=2)),
    ("push the boulder to the right", Errand("push", "boulder", None, "right")),
    ("i need ten great balls from the shop", Errand("buy", count=10, name="great ball")),
    ("use a potion on my second pokemon", Errand("item", name="potion", slot=2)),
    ("give snorlax a rare candy", Errand("item", name="rare candy", target="snorlax")),
    ("teach cut to bulbasaur", Errand("teach", name="cut", target="bulbasaur")),
    ("switch to snorlax", Errand("send", target="snorlax")),
    ("throw an ultra ball at it", Errand("catch", name="ultra ball")),
    ("use thunderbolt", Errand("move", name="thunderbolt")),
    ("what a lovely day", ""), ("never mind", None)])
def test_own_wording(said, want):
    assert understand(said) == want


def test_talks_and_fights_stay_what_they_were():
    def one(s):
        return steps(s, s, "assist", False)[0]
    assert one("talk to the woman on the left") == Goal(True, "woman", "left")
    assert one("fight using combo one and two") == Fight((1, 2))
    assert one("use my first move") == Fight((1,))


def test_several_errands_in_one_sentence():
    said = "go into the center then heal my pokemon and leave"
    assert [e.act for e in steps(said, said, "assist", False)] == ["enter", "nurse", "enter"]
    both = steps("swap raichu and onix", "swap raichu and onix", "assist", False)
    assert both == [Errand("order", name="raichu", target="onix")]


def test_the_speech_engines_know_the_words():
    assert "assist cut that tree" in phrases("assist")
    assert {"pikachu", "escape rope", "pokemon center"} <= set(likely_words("assist"))
    assert "pikachu" not in likely_words("assist", True)


# ---- names on the screen -----------------------------------------------------------------------
def test_a_name_is_found_in_spite_of_misread_letters():
    assert menus.best("mr mime", ["HR. HIHE", "ONIX"]) == 0
    assert menus.best("potion", ["SUPER POTION", "POTION"]) == 1
    assert menus.best("dig", ["No28 DIG", "1 CUT"]) == 0
    assert menus.best("pikachu", ["ONIX", "LAPRAS"]) is None
    assert menus.best("potion", ["SUPER POTION", "ANTIDOTE"]) == 0


def test_plain_pictures_are_no_menu():
    rng = np.random.default_rng(1)
    for picture in (rng.integers(0, 255, (160, 240, 3), np.uint8), np.full((160, 240, 3), 250, np.uint8)):
        assert menus.arrow(picture) is None and menus.marked(picture) is None


# ---- walking about -------------------------------------------------------------------------------
def test_goes_in_at_the_right_door():
    g = ErrandGame(room(("d", 4, 2), ("P", 10, 2)))
    assert do(g, "go into the pokemon center") == ("done", "You're there") and g.warped == "center"


def test_leaves_over_the_mat():
    g = ErrandGame(room(("x", 4, 9)))
    assert do(g, "go outside") == ("done", "You're outside") and g.warped == "exit"


@pytest.mark.parametrize("sentence, thing, done", [
    ("read the sign", "S", "read"), ("pick up that item", "b", "got"), ("cut that tree", "t", "tree"), ("smash that rock", "r", "rock")])
def test_uses_a_thing(sentence, thing, done):
    g = ErrandGame(room((thing, 11, 3)))
    assert do(g, sentence)[0] == "done" and g.done == [done] and not g.stack[1:]


def test_pushes_a_boulder_after_asking_for_strength():
    g = ErrandGame(room(("O", 9, 5)))
    assert do(g, "push the boulder right two steps") == ("done", "Pushed") and g.done == ["pushed", "pushed"]


def test_walks_so_many_steps_and_no_further():
    g = ErrandGame(room())
    assert do(g, "walk left three steps")[0] == "done" and (g.x, g.y) == (4, 5)


def test_says_what_it_cant_see():
    assert do(ErrandGame(room()), "read the sign on the left") == ("failed", "I can't see a sign on the left")


def test_the_nurse():
    g = ErrandGame(room(("N", 7, 2), ("C", 7, 3)), {"N": "nurse"})
    assert do(g, "heal my pokemon") == ("done", "Your Pokémon are healed") and g.done == ["healed"]


# ---- menus ------------------------------------------------------------------------------------------
def test_a_potion_on_a_pokemon():
    g = ErrandGame(room())
    assert do(g, "use a potion on onix") == ("done", "Used the potion") and g.done == ["POTION on ONIX"] and not g.stack


def test_a_key_item():
    g = ErrandGame(room())
    assert do(g, "ride the bike")[0] == "done" and g.done == ["used BICYCLE"]


def test_what_isnt_in_the_bag_closes_the_menus_again():
    g = ErrandGame(room())
    assert do(g, "use the escape rope") == ("failed", "There's no escape rope in your bag") and not g.stack and not g.done


def test_puts_a_pokemon_first():
    g = ErrandGame(room())
    assert do(g, "put lapras first")[0] == "done" and g.party == ["LAPRAS", "ONIX", "PIKACHU"]


def test_saves():
    g = ErrandGame(room())
    assert do(g, "save the game") == ("done", "Saved") and g.done == ["saved"]


def test_buys():
    g = ErrandGame(room(("K", 7, 2), ("C", 7, 3)), {"K": "clerk"})
    assert do(g, "buy three potions") == ("done", "Bought 3 Potion") and g.done == ["bought 3 POTION"] and not g.stack


def test_battle_errands_need_a_battle_and_the_others_need_none():
    assert do(ErrandGame(room()), "throw a ball") == ("failed", "There's no battle right now")
    g = ErrandGame(room(("S", 9, 5)))
    g.battle = FakeBattle(g)
    assert do(g, "read the sign") == ("failed", "You're in a battle")


# ---- with the rest of the app ------------------------------------------------------------------------
def test_from_the_spoken_sentence_and_then_the_other_one(tmp_path):
    import time
    from pathlib import Path
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    e = Engine(ProfileStore(tmp_path, Path("config/default.toml")), "models/none", tmp_path / "settings.toml")
    try:
        data = e.store.get(next(p["id"] for p in e.store.list() if "firered" in str(p).lower().replace(" ", "")))
        data["config"].setdefault("output", {})["controller"] = "print"
        e.store.save(data["id"], data["name"], data["config"])
        e.load_profile(data["id"])
        g = ErrandGame(room(("b", 5, 5), ("b", 12, 3), ("b", 12, 8)))
        e.pad.listeners.append(g.pad_changed)
        e.assist._ready = lambda: (g.grab, g.look)
        g.run()

        def say(text):
            e.assist._status = {"state": "idle", "text": ""}
            e.type_text(text)
            end = time.monotonic() + 15
            while e.assist.snapshot()["state"] not in ("done", "failed", "stopped") and time.monotonic() < end:
                time.sleep(0.02)
            return e.assist.snapshot()
        assert say("assist pick up that item")["state"] == "done" and g.done == ["got"]
        time.sleep(0.5)
        assert say("assist save the game")["text"].startswith("The files for reading")      # and nothing is pressed blindly
        assert g.done == ["got"] and not g.stack
        g.on = False
    finally:
        e.shutdown()


def test_any_word_takes_over_in_the_middle_of_a_menu():
    import time
    g = ErrandGame(room())
    pad, said = PrintPad(30, quiet=True), []
    pad.listeners.append(g.pad_changed)
    g.run()
    eyes = Eyes(g.grab, g.look).start()
    r = ErrandRunner(pad, eyes, understand("use a potion on onix"), lambda s, t: said.append(s), reader=Words(g))
    r.start()
    while not g.stack:
        time.sleep(0.005)
    r.cancel()
    before = len(g.pressed)
    time.sleep(0.6)
    g.on = False
    eyes.close()
    assert len(g.pressed) == before and not g.done and said == ["working"]


def test_reads_what_the_things_model_says_about_squares():
    from voice_helper.assist import brain, scene
    scores = np.zeros((len(scene.THINGS), 11, 15), np.float32)
    scores[0] = 6
    scores[scene.THINGS.index("sign"), 2, 3] = 12
    scores[scene.THINGS.index("door"), 4, 4] = 6.1         # not sure enough
    assert brain._on_squares(scores) == [(3, 2, "sign")]
