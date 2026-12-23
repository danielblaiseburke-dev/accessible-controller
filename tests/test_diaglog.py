"""The diagnostic log: what was heard, what was pressed, and what the pad sent, in logs/."""
import json
import time
from pathlib import Path

from voice_helper.profiles import ProfileStore

DEFAULT = Path(__file__).resolve().parent.parent / "config" / "default.toml"


def _lines(engine):
    return [json.loads(l) for l in engine.diag.path.read_text(encoding="utf-8").splitlines()]


def test_log_records_words_presses_and_pad(tmp_path):
    from voice_helper.engine import Engine
    store = ProfileStore(tmp_path, DEFAULT)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    try:
        engine.type_text("a")
        time.sleep(0.4)
        kinds = [l["kind"] for l in _lines(engine)]
        assert "profile" in kinds and "pad_made" in kinds
        heard = [l for l in _lines(engine) if l["kind"] == "heard"]
        assert heard and heard[0]["text"] == "a"
        pads = [l for l in _lines(engine) if l["kind"] == "pad"]
        assert any("A" in p["down"] for p in pads) and pads[-1]["down"] == []
        assert all("stick" in p for p in pads)
        assert (tmp_path / "logs" / "mgba-game-log.lua").read_text().count("emu:getKeys()") == 1
    finally:
        engine.shutdown()


def test_face_stays_off_while_paused(tmp_path):
    from voice_helper import face_input
    from voice_helper.engine import Engine
    assert face_input.PAUSED
    store = ProfileStore(tmp_path, DEFAULT)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    try:
        engine.face.start()
        snap = engine.face.snapshot()
        assert snap["on"] is False and snap["running"] is False and snap["paused"] is True
    finally:
        engine.shutdown()
