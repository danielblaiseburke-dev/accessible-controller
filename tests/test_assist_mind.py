"""The better ear and the taught reader for AI Assist sentences: when they are used, trusted, and done without."""

import hashlib
import json
import sys
import threading
import types
import zipfile
from pathlib import Path

import pytest

from voice_helper.assist import files, taught
from voice_helper.assist.deeds import Deed
from voice_helper.assist.speech import Fight, Goal, likely_words, phrases, steps
from voice_helper.listener import SentenceEar


# ---- what the reader writes ----------------------------------------------------------------
@pytest.mark.parametrize("written, goals", [
    ("none", []),
    ("throw pot left -", [Deed("throw", "pot", ("left",))]),
    ("push statue any up ; enter door by_stairs -", [Deed("push", "block", way="up"), Deed("enter", "door", beside="stairs")]),
    ("light torch second -", [Deed("light", "torch", nth=2)]),
    ("talk person right -", [Goal(True, None, "right")]),
    ("approach person other -", [Goal(False, other=True)]),
    ("fight enemy up -", [Fight(side="up")]),
    ("equip gustjar b -", [Deed("equip", item="gust jar", button="B")]),
    ("shield none any -", [Deed("use", item="shield")]),
    ("backoff none any -", [Deed("back off")]),
    ("open chest upleft -", [Deed("open", "chest", ("up", "left"))]),
    ("open chest", None), ("cook chest any -", None), ("open lasagne any -", None), ("equip chest a -", None), ("", None),
])
def test_what_it_writes_becomes_goals(written, goals):
    assert taught.goals(written) == goals


def rules(text):
    return steps(f"assist {text}", f"assist {text}", "assist", True)


def test_trusted_when_it_is_sure_or_the_rules_agree():
    pot = [Deed("throw", "pot", ("left",))]
    text = "squash that thing on the left"
    assert rules(text) == ""
    assert taught.decide("", ("throw pot left -", 0.95), text) == pot
    assert taught.decide("", ("throw pot left -", 0.6), text) == ""              # neither sure nor confirmed: ask again
    text = "throw that pot on the left"
    assert taught.decide(rules(text), ("throw pot left -", 0.6), text) == rules(text) != ""
    assert taught.decide(rules(text), ("throw rock left -", 0.6), text) == ""
    assert taught.decide(rules(text), ("none", 0.95), text) == ""


def test_stop_and_a_missing_reader_leave_it_to_the_rules():
    assert taught.decide(None, ("throw pot left -", 1.0), "stop") is None
    assert taught.decide(rules("open the chest"), None, "open the chest") == rules("open the chest")
    assert taught.decide(rules("open the chest"), ("what", 1.0), "open the chest") == rules("open the chest")


@pytest.mark.parametrize("text", ["play the ocarina", "the one on the right"])
def test_what_it_was_never_taught_is_for_the_rules(text):
    assert isinstance(rules(text), list)
    assert taught.decide(rules(text), ("talk person any -", 1.0), text) == rules(text)


def test_adds_the_kind_of_person_and_the_combos():
    assert taught.decide("", ("talk person left -", 0.9), "go see what the lady on the left wants") == [Goal(True, "woman", "left")]
    assert taught.decide("", ("fight enemy any -", 0.9), "finish it with combo one and two") == [Fight((1, 2))]


@pytest.mark.parametrize("heard, opened, left", [
    ("ASSIST CUT THE GRASS", True, "cut the grass"), ("assess cut the grass", True, "cut the grass"),
    ("a sist cut the grass", True, "cut the grass"), ("cut the grass", False, "cut the grass"),
    ("cut the grass", True, "cut the grass"), ("assist", True, ""), ("", True, ""),
])
def test_leaves_out_the_opening_word(heard, opened, left):
    assert taught.after_word(heard, "assist", opened) == left


def test_the_ear_is_told_the_words_of_the_game():
    small, big = likely_words("helper", True), likely_words("helper", False)
    assert {"helper", "mole mitts", "torch", "on the left"} <= set(small) and "torch" not in big and {"helper", "nurse", "combo two"} - set(big) == {"nurse"}
    assert not any("/" in w for w in small + big)


# ---- listening ------------------------------------------------------------------------------
class Vosk:
    kind = "free"

    def __init__(self):
        self.fed = []

    def feed(self, data):
        self.fed.append(data)

    def finish(self):
        return "from vosk"


def test_the_whole_sentence_goes_to_the_better_ear():
    ear = SentenceEar(lambda sound: f"{len(sound)} bytes", Vosk)
    for piece in (b"ab", b"cd", None):
        ear.feed(piece)
    assert ear.finish() == "4 bytes" and ear.kind == "clear"


def test_vosk_hears_it_when_the_better_ear_is_gone():
    spare = Vosk()
    ear = SentenceEar(lambda sound: None, lambda: spare)
    ear.feed(b"ab")
    ear.feed(b"cd")
    assert ear.finish() == "from vosk" and spare.fed == [b"abcd"] and ear.kind == "free"


class Recogniser:
    """In place of Vosk's: the sound is the words."""

    def __init__(self, model, rate, grammar=None):
        self.said = ""

    def SetWords(self, on):
        pass

    def AcceptWaveform(self, data):
        self.said = data.decode().strip()
        return self.said.endswith(".")

    def Result(self):
        return json.dumps({"text": self.said.rstrip(".")})

    FinalResult = Result

    def PartialResult(self):
        return json.dumps({"partial": self.said})


def listen_to(monkeypatch, tmp_path, blocks, vocabulary, better_ear):
    from voice_helper.listener import listen
    left = threading.Event()

    class Stream:
        def __init__(self, callback, **k):
            self.callback = callback

        def __enter__(self):
            for b in blocks:
                self.callback(b, 0, None, None)

        def __exit__(self, *a):
            left.set()

    monkeypatch.setitem(sys.modules, "sounddevice", types.SimpleNamespace(RawInputStream=Stream))
    monkeypatch.setitem(sys.modules, "vosk", types.SimpleNamespace(KaldiRecognizer=Recogniser, Model=lambda p: None, SetLogLevel=lambda n: None))
    out, finals = [], sum(b.endswith(b".") for b in blocks)
    for kind, text in listen(tmp_path, ["up"], vocab_fn=lambda: vocabulary, better_ear=better_ear):
        if kind != "partial":
            out.append((kind, text))
        if sum(k == "final" for k, _ in out) == finals:
            return out


def test_only_assist_sentences_reach_the_better_ear(monkeypatch, tmp_path):
    asked = []

    def hear(sound):
        asked.append(sound)
        return "cut the grass"
    said = [b"assist cut", b"cut the grass."]
    assert listen_to(monkeypatch, tmp_path, said, phrases("assist", True), lambda: hear) == [
        ("reset", ""), ("clear", "cut the grass"), ("final", "cut the grass")]
    assert len(asked) == 1
    asked.clear()
    assert listen_to(monkeypatch, tmp_path, [b"up."], ["up"], lambda: hear) == [("final", "up")] and asked == []


def test_without_it_a_fixed_sentence_needs_no_second_hearing(monkeypatch, tmp_path):
    assert listen_to(monkeypatch, tmp_path, [b"talk to him."], phrases("assist", True), lambda: None) == [
        ("reset", ""), ("final", "talk to him")]


# ---- its files --------------------------------------------------------------------------------
def test_fetches_its_files_once_and_only_whole(tmp_path):
    packed = tmp_path / "set.zip"
    with zipfile.ZipFile(packed, "w") as z:
        z.writestr("tokens.txt", "x")
    good = hashlib.sha256(packed.read_bytes()).hexdigest()
    target = files.folder(tmp_path / "data" / "settings.toml")
    with pytest.raises(RuntimeError):
        files.fetch(target, url=packed.as_uri(), sha256="0" * 64)
    assert not target.exists() and list(target.parent.iterdir()) == []
    assert files.fetch(target, url=packed.as_uri(), sha256=good) and (target / "tokens.txt").read_text() == "x"
    assert files.fetch(target, url="file:///nowhere", sha256=good)
    assert [p.name for p in target.parent.iterdir()] == [target.name]


def test_never_downloads_by_itself_outside_the_windows_app():
    assert not files.wanted()


def test_a_helper_that_cannot_start_is_done_without(tmp_path):
    from voice_helper.assist.mind import HEARING, Mind
    for f in HEARING:
        (tmp_path / f).write_text("not a model")
    told = []
    mind = Mind(tmp_path, lambda kind, **k: told.append(k))
    mind._start(True)
    assert not mind.hears and not mind.reads and mind.hear(b"", 16000, []) is None and mind.read("x") is None
    assert "error" in told[0] and len(told) == 1
    mind.close()


@pytest.mark.skipif(not Path("models/assist-sentences-1").is_dir(), reason="its files aren't here")
def test_the_real_ones():
    from voice_helper.assist.mind import check
    assert check("models/assist-sentences-1", "models/assist-sentences-1/example.wav") == 0
