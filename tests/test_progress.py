"""Combos by game progress: what the game's messages unlock, and what the player can then say."""

import threading
import time
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")

from voice_helper import progress
from voice_helper.commands import NAV_WORDS, Hold, Sequence, UtteranceTracker
from voice_helper.config import VALID_BUTTONS, ConfigError, parse_config
from voice_helper.engine import Engine
from voice_helper.games import HANDHELD_BUTTONS
from voice_helper.pad import BasePad
from voice_helper.progress.watcher import Watcher

DEFAULT = Path(__file__).resolve().parent.parent / "config" / "default.toml"
CAT = next(iter(progress.CATALOGUES.values()))


class Pad(BasePad):
    def _set(self, button, down):
        pass


@pytest.fixture
def engine(tmp_path, monkeypatch):
    monkeypatch.setattr("voice_helper.engine.make_pad", lambda *a, **k: Pad())
    from voice_helper.profiles import ProfileStore
    e = Engine(ProfileStore(tmp_path / "data", DEFAULT), tmp_path / "models" / "none", tmp_path / "settings.toml")
    e.load_profile(next(p["id"] for p in e.store.list() if "Minish" in p["name"]))
    yield e
    e.shutdown()


def on(engine):
    return {c["id"] for c in engine.snapshot()["progress"]["combos"] if c["unlocked"]}


def test_the_list_is_sound():
    assert len(CAT.combos) == 31 and len({c.id for c in CAT.combos}) == 31
    staged = {u.rstrip("?") for stage in progress.minish_cap.STAGES for u in stage}
    assert staged == set(CAT.unlocks) == set(CAT.earlier)
    words = [c.how["word"] for c in CAT.combos if "word" in c.how]
    assert len(words) == len(set(words)) and not set(words) & set(NAV_WORDS)
    for c in CAT.combos:
        assert set(c.needs) <= set(CAT.unlocks)
        buttons = [b for s in c.how.get("combo", {}).get("steps", [c.how.get("combo", {})]) for b in s.get("buttons", [])]
        assert set(buttons) <= set(HANDHELD_BUTTONS["gba"]) <= VALID_BUTTONS


def test_everything_unlocked_still_makes_a_valid_word_list(engine):
    config = {**engine.profile["config"], "progress": {"have": {"scroll_great_spin": "ticked", "four_sword": "ticked", "boomerang": "ticked"}}}
    assert progress.have(CAT, config["progress"]) == set(CAT.unlocks)
    assert all(r["unlocked"] and r["word"] and not r["clash"] for r in progress.combos(CAT, config))
    cfg = parse_config(progress.with_combos(config))
    assert {c.how["word"] for c in CAT.combos if "word" in c.how} <= set(cfg.vocabulary)


@pytest.mark.parametrize("lines, found", [
    (["You got the Gust Jar! Hold the", "button to draw things in"], {"gust_jar"}),
    (["Youlearnedthe secret", "Rock Ereaher fghting"], {"scroll_rock_breaker"}),
    (["You learned the secret Great", "Spin Attack fighting technique!"], {"scroll_great_spin"}),
    (["You learned the secret Spin", "Attack fighting technique!"], {"scroll_spin_attack"}),
    (["You got a bow! Now you can", "take out enemies"], {"bow"}),
    (["You got a Bomb Bag!"], {"bomb_bag"}),
    (["You got the Water Element!"], {"water_element"}),
    (["The power of the Water Element", "has infused your blade!"], {"white_sword_3"}),
    (["The power of the wind Element", "has infused your blade!"], {"wind_element"}),
    (["ITEMS", "SAVE", "Bow"], {"bow"}), (["ITEMS", "LSAVE", "Bombs"], {"bomb_bag"}),
    (["Bow"], set()), (["You got 5 bombs! Store them in your", "bomb bag"], set()),
    (["The powers of the Earth and Fire", "Elements have infused your blade!"], {"white_sword_2"}),
    (["Spin Attack", "Hold the sword button"], {"scroll_spin_attack"}),
    (["Flame Lantern"], {"flame_lantern"}),
    # not found:
    (["You got an empty bottle!"], set()), (["You got a Piece of Heart!"], set()), (["You got 20 Rupees!"], set()),
    (["You got a red Kinstone!"], set()), (["You got a bottle"], set()), (["You got a bomb!"], set()),
    (["They say a Gust Jar is hidden", "in the shrine"], set()), (["Bring me the Mole Mitts!"], set()),
    (["My brother can teach you the", "Roll Attack"], set()), ([], set()),
])
def test_what_the_screen_says(lines, found):
    assert progress.spotted(CAT, lines) == found


def test_a_find_tells_about_the_story_before_it():
    has = progress.have(CAT, {"have": {"cane_of_pacci": "seen"}})
    assert {"smiths_sword", "gust_jar", "scroll_spin_attack", "grip_ring"} <= has
    assert not {"fire_element", "white_sword_2", "boomerang", "pegasus_boots"} & has
    assert "scroll_roll_attack" not in progress.have(CAT, {"have": {"four_sword": "seen"}})    # optional: may be missed


def test_unticking_sticks_until_the_game_shows_it_again():
    p = progress.mark(CAT, {"have": {"bow": "seen"}}, "gust_jar", False, "ticked")
    assert "gust_jar" not in progress.have(CAT, p) and "bow" in progress.have(CAT, p)
    assert "gust_jar" not in progress.have(CAT, progress.mark(CAT, p, "mole_mitts", True, "seen"))
    assert "gust_jar" in progress.have(CAT, progress.mark(CAT, p, "gust_jar", True, "seen"))


def test_only_unlocked_words_are_listened_for(engine):
    assert on(engine) == {"roll", "mushroom"}
    assert "grab" in engine.cfg.vocabulary and "spin" not in engine.cfg.vocabulary
    q = engine.bus.subscribe()
    engine.found(engine.profile["id"], {"scroll_spin_attack"})
    assert {"spin", "vacuum", "shield"} <= set(engine.cfg.vocabulary) and "tornado" not in engine.cfg.vocabulary
    assert engine.tracker.final("spin") == [Sequence("spin", ((("B",), 1500),))]
    assert engine.tracker.final("shield") == [Hold("A")]
    events = [q.get_nowait() for _ in range(q.qsize())]
    assert [d["items"] for k, d in events if k == "unlocked"] == [["Spin Attack"]]
    before = q.qsize()
    engine.found(engine.profile["id"], {"scroll_spin_attack"})      # seen again: nothing new
    assert q.qsize() == before
    engine.load_profile(engine.profile["id"])
    assert "spin" in engine.cfg.vocabulary                          # and it is remembered
    engine.reset_progress(engine.profile["id"])
    assert on(engine) == {"roll", "mushroom"} and "spin" not in engine.cfg.vocabulary


def test_finding_something_does_not_interrupt_play(engine):
    engine._apply(engine.tracker.final("up"), "voice")
    tracker, thread = engine.tracker, engine._thread
    engine.found(engine.profile["id"], {"gust_jar"})
    assert engine.pad.down == {"DPAD_UP"}                            # still walking
    assert engine.tracker is tracker and engine._thread is thread
    assert isinstance(tracker, UtteranceTracker) and tracker.parser.config is engine.cfg


def test_the_window_cannot_overwrite_what_was_found(engine):
    pid, old = engine.profile["id"], engine.store.get(engine.profile["id"])
    engine.found(pid, {"bow"})
    engine.save_profile(pid, old["name"], {**old["config"], "progress": {"have": {"four_sword": "ticked"}}})
    assert engine.store.get(pid)["config"]["progress"]["have"] == {"bow": "seen"}


def test_the_players_own_words_win(engine):
    pid, p = engine.profile["id"], engine.store.get(engine.profile["id"])
    p["config"]["buttons"]["spin"] = "A"
    engine.save_profile(pid, p["name"], p["config"])
    engine.found(pid, {"scroll_spin_attack"})
    row = next(c for c in engine.snapshot()["progress"]["combos"] if c["id"] == "spin_attack")
    assert row["unlocked"] and row["clash"] and not row["on"]
    assert engine.cfg.buttons["spin"] == "A" and "spin" not in engine.cfg.combos
    # Their own version, under another word, takes the listed one's place.
    p = engine.store.get(pid)
    p["config"].setdefault("combos", {})["whirl"] = {"mode": "sequence", "steps": [{"buttons": ["B"], "ms": 900}],
                                                     "source": "official", "from": "spin_attack"}
    engine.save_profile(pid, p["name"], p["config"])
    assert "whirl" in engine.cfg.vocabulary
    assert not any(c["id"] == "spin_attack" for c in engine.snapshot()["progress"]["combos"])


def test_other_games_are_untouched(engine):
    engine.load_profile(next(p["id"] for p in engine.store.list() if "FireRed" in p["name"]))
    config = engine.profile["config"]
    assert engine.snapshot()["progress"] is None and progress.with_combos(config) is config
    with pytest.raises(ConfigError):
        engine.set_progress(engine.profile["id"], "bow", True)


def test_when_the_screen_is_read(engine, tmp_path):
    w = Watcher(engine, tmp_path)
    reads = []
    w._reader = type("R", (), {"__call__": lambda s, p: reads.append(1) or ["You got the Gust Jar!"], "close": lambda s: None})()
    rng = np.random.default_rng(0)
    noise = lambda: rng.integers(0, 255, (160, 240, 3), np.uint8)
    for t in range(20):
        w.look(noise(), 100 + t)                # walking: never still
    assert not reads
    still = noise()
    for t in range(20):
        w.look(still, 200 + t)
    assert len(reads) == 1                      # the same picture is read once
    assert "bubble" in on(engine)
    message = still.copy()
    message[110:120, 20:60] = 0
    w.look(message, 300)
    assert len(reads) == 2                      # a few new letters: read again
    for t in range(10):                         # a message box: read at every look while it is typed
        message = message.copy()
        message[110:150, 10:230] = 0
        message[115:125, 15:40 + 15 * t] = 255
        w.look(message, 301 + t / 5)
    assert len(reads) >= 10


def test_the_watcher_survives_a_missing_game(engine, tmp_path):
    (tmp_path / "text_find.onnx").touch()
    (tmp_path / "text_read.onnx").touch()
    w = Watcher(engine, tmp_path)
    called = threading.Event()
    def connect():
        called.set()
        raise OSError("no window")
    w.connect = connect
    w.start()
    assert called.wait(3)
    began = time.monotonic()
    w.close()
    assert time.monotonic() - began < 1


def test_reading_a_drawn_message():
    """With the real reading models, where they are on this computer (they come with the built app)."""
    from voice_helper.progress.reader import Reader, ready
    folder = Path(__file__).resolve().parent.parent / "models"
    if not ready(folder):
        pytest.skip("reading models not downloaded")
    from PIL import Image, ImageDraw
    picture = Image.new("RGB", (240, 160), (90, 140, 60))
    draw = ImageDraw.Draw(picture)
    draw.rectangle((12, 104, 228, 150), (20, 30, 90))
    draw.text((20, 108), "You got the Cane of", fill=(255, 255, 255), font_size=16)
    draw.text((20, 127), "Pacci! Try it out", fill=(255, 255, 255), font_size=16)
    reader = Reader(folder)
    try:
        assert progress.spotted(CAT, reader(np.asarray(picture))) == {"cane_of_pacci"}
    finally:
        reader.close()


def test_unlocked_combos_dont_renumber_the_players_own(engine):
    """AI Assist's "combo 1" is the first one the player made, whatever the game has unlocked."""
    from voice_helper.assist.free_runner import saved_combos
    config = {**engine.profile["config"], "combos": {"zap": {"buttons": ["RIGHT_SHOULDER"], "mode": "tap"}},
              "progress": {"have": {"four_sword": "ticked"}}}
    cfg = parse_config(progress.with_combos(config))
    assert len(cfg.combos) > 1 and [steps[0][0] for steps in saved_combos(cfg)] == [("RIGHT_SHOULDER",)]
    none = parse_config(progress.with_combos({**config, "combos": {}}))
    assert none.combos and saved_combos(none)[0][0][0] == ("B",)


def test_closing_while_the_watcher_starts(engine, tmp_path, monkeypatch):
    from voice_helper.progress import watcher
    monkeypatch.setattr(watcher, "ready", lambda folder: True)
    w = Watcher(engine, tmp_path)

    class Closed(threading.Thread):
        def start(self):
            w.close()               # the app quits just before the thread runs
            super().start()
    monkeypatch.setattr(watcher.threading, "Thread", Closed)
    w.start()
    w._thread.join(2)
    assert not w._thread.is_alive()
