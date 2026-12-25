"""Voice training as the app runs it: stopping by voice, stopping early, and silence."""
import json
import time
from pathlib import Path

from voice_helper import trainer
from voice_helper.engine import Engine
from voice_helper.profiles import ProfileStore
from voice_helper.trainer import Sample

DEFAULT = Path(__file__).resolve().parent.parent / "config" / "default.toml"


def _engine(tmp_path):
    store = ProfileStore(tmp_path / "data", DEFAULT)
    store.set_app(auto_listen=False)
    return Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")


def _run(engine, monkeypatch, heard, words, rounds=2):
    """heard(word, n) -> what the fake microphone 'hears' for each take."""
    events = []
    engine.bus.taps.append(lambda kind, data: kind == "train" and events.append(data))

    def fake(cfg, model, mic, rec_dir, words, rounds, on_prompt, on_result, should_stop, on_preview):
        for w in words:
            for n in range(1, rounds + 1):
                if should_stop():
                    return
                said = heard(w, n)
                on_result(Sample(w, said, said == w, said, 0), n)
    monkeypatch.setattr(trainer, "record_samples", fake)
    engine.start_training(words, rounds)
    for _ in range(100):
        if events and events[-1].get("step") == "done":
            break
        time.sleep(0.02)
    return events[-1]


def test_saying_the_app_word_stops_training_keeps_results_and_steers(tmp_path, monkeypatch):
    e = _engine(tmp_path)
    try:
        words = list(e.cfg.buttons)[:3]
        said = lambda w, n: "controller" if w == words[1] and n == 2 else w
        done = _run(e, monkeypatch, said, words)
        assert done["samples"] == 3 and done["left"] == words[1:]      # carry on from the half-done word
        assert e.app_mode and not e.training                              # steering the app now
        kept = json.loads((tmp_path / "data" / "training" / "summary.json").read_text())
        assert kept["left"] == words[1:]
        assert e.snapshot()["last_training"]["samples"] == 3            # shown again after a restart
    finally:
        e.shutdown()


def test_silence_gives_no_timing_advice(tmp_path, monkeypatch):
    e = _engine(tmp_path)
    try:
        done = _run(e, monkeypatch, lambda w, n: "", list(e.cfg.buttons)[:2])
        assert done["samples"] == 4 and done["confirm_ms"] is None and "left" not in done
    finally:
        e.shutdown()
