"""Talk in the room must not press buttons, pause the app or take it out of the game."""

import json

from voice_helper.commands import AppMode, CommandParser, Hold, Release, ReleaseAll, Sleep, Tap, UtteranceTracker, Wake
from voice_helper.config import parse_config
from voice_helper.listener import BLOCK_MS
from voice_helper.wordlist import TALK, everyday_words, grammar, mark_talk

CFG = parse_config({"buttons": {"up": "DPAD_UP", "left": "DPAD_LEFT", "a": "A", "b": "B"}})


def tracker(**kw):
    return UtteranceTracker(CommandParser(CFG), **kw)


def test_quick_guess_never_pauses_or_leaves_the_game():
    for word in ("sleep", "controller"):
        t = tracker()
        assert t.partial(word) == t.partial(word) == []
        assert t.final("left") == [Hold("DPAD_LEFT")]     # what was really said


def test_pause_and_app_words_work_when_said_alone():
    assert tracker().final("sleep") == [ReleaseAll(), Sleep()]
    assert tracker().final("[unk] controller") == [ReleaseAll(), AppMode()]
    assert tracker().final("stop sleep") == [ReleaseAll(), ReleaseAll(), Sleep()]


def test_pause_and_app_words_are_ignored_inside_other_speech():
    for text in ("sleep a", "a sleep", f"{TALK} [unk] sleep", f"controller {TALK}"):
        assert not any(isinstance(x, (Sleep, AppMode)) for x in tracker().final(text)), text


def test_wake_up_wakes_without_walking():
    t = tracker()
    t.final("sleep")
    assert t.partial("wake up") == []
    assert t.final("wake up") == [Wake()]
    assert t.final("up") == [Hold("DPAD_UP")]


def test_command_beside_everyday_words_is_ignored():
    assert tracker().final(f"{TALK} left {TALK}") == []
    assert tracker().final(f"a {TALK}") == []
    assert tracker().final(f"up {TALK} b left") == [Hold("DPAD_LEFT")]


def test_stop_always_lets_go():
    assert tracker().final(f"{TALK} stop {TALK}") == [ReleaseAll()]
    t = tracker(confirm_partials=9)
    assert t.partial("stop") == t.partial("stop") == []
    assert t.partial("stop") == [ReleaseAll()]      # sooner than other words


def test_wrong_quick_guess_is_corrected():
    t = tracker()
    assert t.partial("a") == [Tap("A")]
    assert t.final("up") == [Hold("DPAD_UP")]
    assert t.final("up") == [Hold("DPAD_UP")]


def blocks_until_it_acts(word, cfg=CFG):
    t = UtteranceTracker.for_config(cfg)
    n = 0
    while not t.partial(word):
        n += 1
    return n


def test_wait_setting_is_counted_in_audio_blocks():
    assert blocks_until_it_acts("a") * BLOCK_MS == 200


def test_directions_act_sooner_than_other_words():
    for word in ("up", "left"):
        assert blocks_until_it_acts(word) * BLOCK_MS == 100
    for word in ("a", "b", "skip"):
        assert blocks_until_it_acts(word) * BLOCK_MS == 200
    assert blocks_until_it_acts("stop") * BLOCK_MS == 100


def test_directions_never_wait_longer_than_other_words():
    cfg = parse_config({"settings": {"confirm_ms": 50}, "buttons": {"up": "DPAD_UP"}})
    assert blocks_until_it_acts("up", cfg) * BLOCK_MS == 50


def test_player_words_win_over_everyday_words():
    assert "water" in everyday_words(["up"])
    extra = everyday_words(["water", "sword"])
    assert "water" not in extra
    assert "word" not in extra
    words = json.loads(grammar(["water"]))
    assert words.count("water") > 1 and words[-1] == "[unk]"
    assert mark_talk("water dinner [unk]", {"water"}) == f"water {TALK} [unk]"


def test_engine_hides_talk_and_steering_ignores_it(tmp_path):
    from pathlib import Path

    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    store = ProfileStore(tmp_path, Path(__file__).parents[1] / "config" / "default.toml")
    e = Engine(store, tmp_path / "model", tmp_path / "settings.toml")
    try:
        seen = []
        e.bus.taps.append(lambda kind, data: seen.append((kind, data)))
        e._heard("final", f"{TALK} up")
        assert seen == [("heard", {"kind": "final", "text": "[unk] up"})]
        e.set_app_mode(True)
        seen.clear()
        e._nav(f"play {TALK}")
        assert not [k for k, _ in seen if k == "nav"] and e.app_mode
        e._nav(f"{TALK} game")
        assert not e.app_mode
    finally:
        e.shutdown()


def early(first, then, final=None):
    """`first` is guessed just long enough to act early, then the guess changes to `then`."""
    t = UtteranceTracker.for_config(CFG)
    out = [t.partial(first) for _ in range(1 + 100 // BLOCK_MS)][-1]
    for _ in range(6):
        out = out + t.partial(then)
    return out + t.final(then if final is None else final)


def test_early_direction_is_let_go_when_the_word_was_stop():
    assert early("up", "stop") == [Hold("DPAD_UP"), Release("DPAD_UP"), ReleaseAll()]


def test_early_direction_gives_way_to_another_word():
    assert early("up", "a") == [Hold("DPAD_UP"), Release("DPAD_UP"), Tap("A")]
    assert early("up", "", "left") == [Hold("DPAD_UP"), Release("DPAD_UP"), Hold("DPAD_LEFT")]


def test_early_direction_is_let_go_when_nothing_was_said():
    assert early("up", "") == [Hold("DPAD_UP"), Release("DPAD_UP")]


def test_right_early_direction_acts_once():
    assert early("up", "up") == [Hold("DPAD_UP")]
    assert early("up", "up left") == [Hold("DPAD_UP"), Hold("DPAD_LEFT")]


def test_early_direction_keeps_walking_when_the_words_before_it_change():
    t = UtteranceTracker.for_config(CFG)
    for _ in range(5):
        t.partial("a")
    for _ in range(3):
        t.partial("a up")
    assert Release("DPAD_UP") not in t.final("up")
