import pytest
from voice_helper.config import ConfigError

from voice_helper.commands import CommandParser, Hold, ReleaseAll, Repeat, StopWalking, Tap, UtteranceTracker
from voice_helper.config import parse_config

CFG = parse_config({
    "buttons": {"up": "DPAD_UP", "left": "DPAD_LEFT", "a": "A", "b": "B"},
    "aliases": {"yes": "a"},
    "hold": {"word": "go", "stop_words": ["stop"]},
    "movement": {"directions_walk": False},  # tap mode; walk mode is tested below
})

WALK = parse_config({
    "buttons": {"up": "DPAD_UP", "left": "DPAD_LEFT", "a": "A", "b": "B"},
    "hold": {"word": "go", "stop_words": ["stop"]},
})


@pytest.fixture
def parser():
    return CommandParser(CFG)


def test_single_word_taps(parser):
    assert parser.feed("a") == [Tap("A")]
    assert parser.feed("YES") == [Tap("A")]


def test_go_then_direction_holds(parser):
    assert parser.feed("go") == []
    assert parser.feed("up") == [Hold("DPAD_UP")]
    assert parser.feed("up") == [Tap("DPAD_UP")]  # hold applies to one word only


def test_stop_releases(parser):
    assert parser.feed("stop") == [ReleaseAll()]


def test_unknown_words_ignored(parser):
    assert parser.feed("[unk]") == []
    assert parser.feed("banana") == []


def test_go_then_pause_is_forgotten(parser):
    t = UtteranceTracker(parser)
    assert t.final("go") == []
    assert t.final("up") == [Tap("DPAD_UP")]


def test_partials_act_once():
    t = UtteranceTracker(CommandParser(CFG))
    assert t.partial("up") == [Tap("DPAD_UP")]
    assert t.partial("up") == []                 # repeated partial: nothing new
    assert t.partial("up a") == [Tap("A")]
    assert t.final("up a") == []                 # already acted on
    assert t.final("b") == [Tap("B")]            # new utterance starts fresh


def test_partials_off_waits_for_final():
    t = UtteranceTracker(CommandParser(CFG), trigger_on_partial=False)
    assert t.partial("up") == []
    assert t.final("up") == [Tap("DPAD_UP")]


def test_unk_filtered_from_partials():
    t = UtteranceTracker(CommandParser(CFG))
    assert t.partial("[unk] go") == []
    assert t.partial("[unk] go left") == [Hold("DPAD_LEFT")]


def test_changing_first_guess_is_not_acted_on():
    # Vosk first guesses "a", then corrects to "up": only "up" should press.
    t = UtteranceTracker(CommandParser(CFG), confirm_partials=3)
    assert t.partial("a") == []
    assert t.partial("up") == []
    assert t.partial("up") == []
    assert t.partial("up") == [Tap("DPAD_UP")]
    assert t.partial("up") == []
    assert t.final("up") == []


def test_final_acts_on_unconfirmed_words():
    t = UtteranceTracker(CommandParser(CFG), confirm_partials=3)
    assert t.partial("left") == []
    assert t.final("left") == [Tap("DPAD_LEFT")]
    assert t.partial("b") == []                  # history resets per utterance


def test_confirmed_prefix_acts_while_last_word_settles():
    t = UtteranceTracker(CommandParser(CFG), confirm_partials=2)
    assert t.partial("go") == []
    assert t.partial("go up") == []              # "go" is confirmed, but holds nothing yet
    assert t.partial("go up") == [Hold("DPAD_UP")]


def test_walk_mode_direction_holds_and_switches():
    p = CommandParser(WALK)
    assert p.feed("up") == [Hold("DPAD_UP")]
    assert p.feed("left") == [Hold("DPAD_LEFT")]   # the pad releases "up" when "left" is held
    assert p.feed("a") == [Tap("A")]               # buttons still tap
    assert p.feed("stop") == [ReleaseAll()]


def test_step_is_a_single_press_in_walk_mode():
    p = CommandParser(WALK)
    assert p.feed("step") == [StopWalking()]
    assert p.feed("up") == [Tap("DPAD_UP")]
    assert p.feed("up") == [Hold("DPAD_UP")]


def test_skip_repeats_a():
    p = CommandParser(WALK)
    assert p.feed("skip") == [Repeat("A", 300)]
    assert p.feed("stop") == [ReleaseAll()]


def test_word_clash_with_skip_is_rejected():
    from voice_helper.config import ConfigError
    with pytest.raises(ConfigError):
        parse_config({"buttons": {"skip": "A"}})


def test_repeat_button_uses_its_own_speed_and_count():
    cfg = parse_config({"buttons": {"mash": "B", "talk": "A"}, "modes": {"B": "repeat", "A": "repeat"},
                        "repeat_buttons": {"B": {"every_ms": 150, "times": 5}}})
    p = CommandParser(cfg)
    assert p.feed("mash") == [Repeat("B", 150, 5)]
    assert p.feed("talk") == [Repeat("A", cfg.repeat_every_ms, 0)]


def test_repeat_buttons_are_checked():
    with pytest.raises(ConfigError):
        parse_config({"buttons": {"a": "A"}, "repeat_buttons": {"A": {"every_ms": 50}}})
    with pytest.raises(ConfigError):
        parse_config({"buttons": {"a": "A"}, "repeat_buttons": {"A": {"times": 500}}})
