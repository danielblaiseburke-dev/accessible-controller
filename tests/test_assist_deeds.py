"""The small things AI Assist does in The Minish Cap: what is said, which one is meant, and doing it."""

import time

import pytest

pytest.importorskip("numpy")

from fake_deed_game import DeedGame
from test_assist_free import field
from voice_helper.assist.deed_runner import DeedRunner
from voice_helper.assist.deeds import ACTS, NAMES, Deed, sentences, understand
from voice_helper.assist.free_eyes import FreeEyes
from voice_helper.pad import PrintPad

ALL = ("sword", "shield", "gust jar", "cane", "mitts", "lantern", "bombs", "boots", "cape", "ocarina", "bow", "bottle")


def room(*things, hero=(7, 5)):
    """things: (letter, x, y)"""
    rows = [list(r) for r in field(hero=hero)]
    for c, x, y in things:
        rows[y][x] = c
    return ["".join(r) for r in rows]


def do(sentence, *things, hero=(7, 5), limit=30, **kw):
    world = DeedGame(room(*things, hero=hero), **kw)
    deed = understand(sentence)
    assert isinstance(deed, Deed), sentence
    pad, said = PrintPad(30, quiet=True), []
    pad.listeners.append(world.pad_changed)
    world.run()
    eyes = FreeEyes(world.grab, world.look).start()
    r = DeedRunner(pad, eyes, deed, lambda s, t: said.append((s, t)))
    r.start()
    r.thread.join(limit)
    world.on = False
    eyes.close()
    assert not r.thread.is_alive() and pad.down == set()
    world.said = said[-1]
    return world


# ---- understanding ---------------------------------------------------------------------------
def test_every_fixed_sentence_is_understood():
    for s in sentences():
        assert isinstance(understand(s), Deed), s
    for name, act in ACTS.items():
        for verb in act.say:
            for kind in act.things if name != "approach" else ():
                if kind != "person" or name == "fuse":
                    d = understand(f"{verb} that {NAMES[kind][0]}")
                    assert (d.act, d.thing) == (name, kind), (verb, kind, d)


@pytest.mark.parametrize("said, deed", [
    ("bomb that wall on the right", Deed("bomb", "cracked", ("right",), item="bombs")),
    ("open the chest above me", Deed("open", "chest", ("up",))),
    ("push that block to the right", Deed("push", "block", way="right")),
    ("push the block on the left up", Deed("push", "block", ("left",), "up")),
    ("throw the pot at the bottom left to the right", Deed("throw", "pot", ("down", "left"), "right")),
    ("put the bow on a", Deed("equip", item="bow", button="A")),
    ("could you please open that box over there", Deed("open", "chest")),
    ("light the second torch from the left", Deed("light", "torch", item="lantern", nth=2, count_from="left")),
    ("step on the switch next to the door", Deed("step", "switch", beside="door")),
    ("use the gust jar on that enemy", Deed("suck", "enemy", item="gust jar")),
    ("go up the stairs", Deed("enter", "stairs")),
    ("go to the left", Deed("walk", way="left")),
    ("climb up", Deed("walk", way="up")),
    ("roll the barrel to the left", Deed("tread", way="left")),
    ("fill the bottle", Deed("fill", item="bottle")),
    ("slash to the left", Deed("slash", way="left", item="sword")),
    ("use the gust jar on the boss", Deed("suck", "boss", item="gust jar")),
    ("the other door", Deed("again", "door", other=True)),
    ("the one on the right", Deed("again", None, ("right",))),
])
def test_says_which_one(said, deed):
    assert understand(said) == deed


def test_not_a_deed():
    assert understand("never mind") is None
    for s in ("what is that", "talk to that person", "defeat the enemy using combo one and two"):
        assert understand(s) == "", s


# ---- doing ------------------------------------------------------------------------------------
@pytest.mark.parametrize("sentence, things, kw, done", [
    ("lift the pot on the left", [("p", 3, 5), ("p", 12, 4)], {}, "lifted 3,5"),
    ("lift the pot on the right", [("p", 3, 5), ("p", 12, 4)], {}, "lifted 12,4"),
    ("lift the right pot", [("p", 2, 5), ("p", 5, 8)], {}, "lifted 5,8"),
    ("pick up the pot above me", [("p", 7, 2), ("p", 9, 5)], {}, "lifted 7,2"),
    ("lift the second pot from the left", [("p", 2, 3), ("p", 5, 8), ("p", 12, 3)], {}, "lifted 5,8"),
    ("lift the pot next to the sign", [("p", 5, 5), ("p", 12, 2), ("S", 13, 3)], {}, "lifted 12,2"),
    ("throw that pot left", [("p", 10, 5)], {}, "threw left"),
    ("open the chest above me", [("C", 9, 2), ("C", 7, 8)], {}, "open 9,2"),
    ("read the sign", [("S", 4, 3)], {}, "speak 4,3"),
    ("push that block to the right", [("B", 9, 7)], {}, "pushed to 10,7"),
    ("push the block on the left up", [("B", 4, 6), ("B", 12, 6)], {}, "pushed to 4,5"),
    ("pull that lever to the left", [("L", 10, 5)], {}, "pulled 10"),
    ("go through the door on the left", [("d", 3, 1), ("d", 12, 1)], {}, "door 3"),
    ("go through the door on the right", [("d", 3, 1), ("d", 12, 1)], {}, "door 12"),
    ("shrink", [("o", 3, 7)], {}, "shrink"),
    ("hit the crystal", [("O", 11, 3)], {}, "hit O"),
    ("shoot the crystal above me", [("O", 9, 1)], {"on": ("bow", "sword")}, "shot O"),
    ("hit the boss", [("G", 11, 3)], {}, "hit G"),
    ("shoot left", [], {"on": ("bow", "sword")}, "shot left"),
    ("light the torch on the right", [("T", 3, 3), ("T", 12, 3)], {"on": ("lantern", "sword")}, "lit 12"),
    ("clear that dust", [("m", 10, 5)], {"on": ("gust jar", "sword")}, "sucked"),
    ("dig right", [("u", 9, 5)], {"on": ("mitts", "sword")}, "dug"),
    ("throw a bomb left", [], {"on": ("bombs", "sword")}, "threw left"),
    ("use the ocarina", [], {"on": ("ocarina", "sword")}, "ocarina"),
])
def test_does_it(sentence, things, kw, done):
    w = do(sentence, *things, **kw)
    assert done in w.done and w.said[0] == "done", (w.done, w.said)


def test_a_busy_computer_does_not_lose_the_turn():
    """A short press turns the hero even when the made-up game's thread gets no frame in while it lasts."""
    world = DeedGame(room(("T", 8, 5)), on=("lantern", "sword"))       # beside the hero, who looks down
    for down in ({"DPAD_RIGHT"}, set(), {"A"}, set()):
        world.pad_changed(down, set())
    assert world.done == ["lit 8"]


def test_steps_on_the_switch_and_picks_things_up():
    w = do("step on the switch on the right", ("s", 3, 5), ("s", 12, 7))
    assert w.said[0] == "done" and [t[1] for t in w.done] == [12 * 16]
    assert do("get the heart", ("k", 11, 8)).done


def test_bombs_the_wall_after_putting_the_bombs_on_a_button_and_steps_back():
    w = do("bomb that wall on the right", ("W", 15, 5), ("W", 0, 5), items=ALL)
    assert w.done == ["bombs for shield", "blew up 15,5"] and w.said[0] == "done" and w.on_b == "sword"


def test_a_crack_the_vision_does_not_see():
    """The side was given, so whatever stops the hero there is meant."""
    w = do("bomb that wall on the right", ("W", 15, 5), items=ALL, blind="W", on=("bombs", "sword"))
    assert w.done == ["blew up 15,5"]


def test_puts_items_on_buttons():
    w = do("put the bow on b", items=ALL)
    assert (w.on_a, w.on_b, w.said) == ("shield", "bow", ("done", "The bow is on B")) and not w.menu
    w = do("get out the bottle", items=ALL, on=("lantern", "sword"))
    assert w.on_a == "bottle"


def test_fuses_and_goes_for_the_one_that_was_named():
    w = do("fuse with the man on the left", ("a", 3, 4), ("b", 12, 4), people=[("a", "man"), ("b", "man")])
    assert w.done == ["fused a"]


def test_from_the_spoken_sentence_and_then_the_other_one(tmp_path):
    from pathlib import Path
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    e = Engine(ProfileStore(tmp_path, Path("config/default.toml")), "models/none", tmp_path / "settings.toml")
    try:
        data = e.store.get(next(p["id"] for p in e.store.list() if "minish" in str(p).lower()))
        data["config"].setdefault("output", {})["controller"] = "print"
        e.store.save(data["id"], data["name"], data["config"])
        e.load_profile(data["id"])
        w = DeedGame(room(("p", 5, 5), ("p", 12, 4)))
        e.pad.listeners.append(w.pad_changed)
        e.assist._ready = lambda: (w.grab, w.look)
        w.run()

        def say(text):
            e.type_text(text)
            end = time.monotonic() + 15
            while e.assist.snapshot()["state"] not in ("done", "failed", "stopped") and time.monotonic() < end:
                time.sleep(0.02)
            return e.assist.snapshot()["state"]
        assert say("assist lift that pot") == "done" and w.done == ["lifted 5,5"]
        w.carrying = None
        e.assist._status = {}
        assert say("assist the other one") == "done" and w.done[1:] == ["lifted 12,4"]
        w.on = False
    finally:
        e.shutdown()


def test_the_enemy_on_one_side_only():
    from fake_free_game import FreeGame
    from test_assist_free import SLASH, finish
    from voice_helper.assist.speech import best_deed
    goal = best_deed("assist defeat the enemy [unk]", "assist defeat the enemy on the left", "assist")
    assert goal.side == "left"
    w = FreeGame(field(hero=(7, 5), e=(3, 3), f=(11, 3)), enemies=[("e", 2, 0), ("f", 2, 0)])
    assert finish(w, goal, combos=[SLASH]) == ("done", "That one is beaten") and [b.name for b in w.bodies] == ["f"]


def test_a_boss_takes_one_step_at_a_time():
    from test_assist_free import SLASH, finish
    from voice_helper.assist.speech import Fight
    assert finish(DeedGame(room(("G", 11, 3))), Fight(), combos=[SLASH])[1].startswith("A boss takes one step at a time")


def test_says_what_is_missing():
    assert do("lift that pot").said == ("failed", "I can't see a pot")
    assert do("open the chest above me", ("C", 7, 8)).said == ("failed", "I can't see a chest above you")
    w = do("shoot that crystal", ("O", 9, 3))
    assert w.said == ("failed", "You don't have the bow yet") and not w.menu
    assert do("shoot that crystal", ("O", 9, 3), hud=False).said == ("failed", "I can't read the item buttons on this computer yet")


def test_reads_what_the_things_model_says():
    import numpy as np
    from voice_helper.assist import brain
    heat, where = np.zeros((len(brain.THING_KINDS), 20, 30), np.float32), np.zeros((4, 20, 30), np.float32)
    pot, chest = brain.THING_KINDS.index("pot"), brain.THING_KINDS.index("chest")
    heat[pot, 5, 10], heat[chest, 5, 11], heat[pot, 12, 3] = .9, .5, .2
    where[:, 5, 10] = where[:, 5, 11] = (.5, .5, np.log(2), np.log(2))
    where[0, 5, 11] = -.5                       # on the very same spot as the pot, but less sure
    found = brain._things(heat, where)
    assert [f[0] for f in found] == ["pot"] and np.allclose(found[0][1:], (76, 36, 92, 52))
    assert set(brain.THING_KINDS) <= set(NAMES) | {"person"}


def test_a_thing_keeps_its_number_until_it_is_really_gone():
    import numpy as np
    eyes = FreeEyes(None, None)
    eyes._screen = "walk"
    look = {"screen": "walk", "ground": np.zeros((20, 30), int).tolist(), "people": [("player", 100, 60, 116, 80)], "hud": {"r": "lift"}}
    pot = ("pot", 60.0, 60.0, 76.0, 76.0)
    eyes._learn({**look, "things": [pot]}, (0, 0), True)
    eyes._learn({**look, "things": [("pot", 50.0, 60.0, 66.0, 76.0)]}, (10, 0), True)       # the view moved on
    (t,), hud = eyes.state().things, eyes.state().hud
    assert (t.x0, t.x1, hud) == (60, 76, {"r": "lift"})
    eyes._learn({**look, "things": []}, (10, 0), True)
    assert eyes.state().things == (t,)                      # overlooked once
    eyes._things = {i: (o, seen - 1) for i, (o, seen) in eyes._things.items()}
    eyes._learn({**look, "things": []}, (200, 0), True)
    assert eyes.state().things == (t,)                      # out of view
    eyes._learn({**look, "things": []}, (10, 0), True)
    assert eyes.state().things == ()


def test_walks_round_a_pot_on_ground_that_looks_free():
    from voice_helper.assist import free_route
    from voice_helper.assist.free_eyes import FreeState, Ground, Thing
    g = Ground({(x, y): "free" for x in range(30) for y in range(20)})
    s = FreeState(32, 80, True, "walk", 0, (), (Thing(1, "pot", 72, 72, 88, 88),))
    path = free_route.walk(g, s, {(16, 10)})
    assert path and not any(67 < x * 8 < 93 and 68 < y * 8 < 92 for x, y in path)
