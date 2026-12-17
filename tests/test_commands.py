import pytest

from voice_helper.commands import CommandParser, Hold, ReleaseAll, Tap, UtteranceTracker
from voice_helper.config import parse_config

CFG = parse_config({
    "buttons": {"up": "DPAD_UP", "left": "DPAD_LEFT", "a": "A", "b": "B"},
    "aliases": {"yes": "a"},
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
