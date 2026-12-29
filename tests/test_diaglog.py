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


def test_face_stays_off_while_paused(tmp_path, monkeypatch):
    from voice_helper import face_input
    from voice_helper.engine import Engine
    monkeypatch.setattr(face_input, "PAUSED", True)   # the switch still works if face control is paused again
    store = ProfileStore(tmp_path, DEFAULT)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    try:
        engine.face.start()
        snap = engine.face.snapshot()
        assert snap["on"] is False and snap["running"] is False and snap["paused"] is True
    finally:
        engine.shutdown()


def test_report_says_where_each_press_was_lost(tmp_path):
    from voice_helper.diagreport import build_report
    logs = tmp_path / "logs"
    logs.mkdir()
    rows = [
        {"t": "2026-12-23 10:00:00.100", "kind": "focus", "window": "mGBA - POKEMON FIRE"},
        {"t": "2026-12-23 10:00:01.000", "kind": "heard", "type": "final", "text": "right"},
        {"t": "2026-12-23 10:00:01.050", "kind": "pad", "down": ["DPAD_RIGHT"], "held": []},
        {"t": "2026-12-23 10:00:01.070", "kind": "windows_pad", "slot": 0, "connected": True, "buttons": ["DPAD_RIGHT"]},
        {"t": "2026-12-23 10:00:03.000", "kind": "pad", "down": [], "held": []},
        {"t": "2026-12-23 10:00:03.020", "kind": "windows_pad", "slot": 0, "connected": True, "buttons": []},
        {"t": "2026-12-23 10:00:05.000", "kind": "heard", "type": "final", "text": "a"},
        {"t": "2026-12-23 10:00:05.050", "kind": "pad", "down": ["A"], "held": []},
        {"t": "2026-12-23 10:00:05.070", "kind": "windows_pad", "slot": 0, "connected": True, "buttons": ["A"]},
        {"t": "2026-12-23 10:00:05.170", "kind": "pad", "down": [], "held": []},
        {"t": "2026-12-23 10:00:08.000", "kind": "heard", "type": "final", "text": "b"},
        {"t": "2026-12-23 10:00:08.050", "kind": "pad", "down": ["B"], "held": []},
        {"t": "2026-12-23 10:00:08.170", "kind": "pad", "down": [], "held": []},
    ]
    (logs / "app-20261223-100000.log").write_text("\n".join(json.dumps(r) for r in rows))
    (logs / "game-20261223-100000.log").write_text(
        "2026-12-23 10:00:00 log started\n2026-12-23 10:00:01 frame 60 keys Right\n"
        "2026-12-23 10:00:03 frame 180 keys none\n2026-12-23 10:00:05 frame 300 keys Up\n"
        "2026-12-23 10:00:05 frame 306 keys none\n")
    text = build_report(logs).read_text()
    lines = [l for l in text.splitlines() if l.startswith("10:00")]
    assert "reached the game" in lines[0] and "DPAD_RIGHT" in lines[0]
    assert "between controller and game" in lines[1] and lines[1].split()[1] == "a"
    assert "the game got Up instead" in lines[1]
    assert "between app and Windows" in lines[2]
    assert "Reached the game: 1." in text


def test_game_log_script_works_without_script_dir(tmp_path):
    """mGBA 0.10 has no `script` table: the script must use the logs folder the app wrote into it."""
    lupa = __import__("pytest").importorskip("lupa")
    from voice_helper.diaglog import game_log_script
    logs = tmp_path / "my logs"
    logs.mkdir()
    lua = lupa.LuaRuntime()
    lua.execute("""
      local keys, i, n = {0, 1, 1, 16}, 0, 0
      emu = {getKeys = function() i = i + 1; return keys[math.min(i, 4)] end,
             currentFrame = function() n = n + 1; return n end,
             getGameTitle = function() return "POKEMON FIRE" end}
      cbs = {}
      callbacks = {add = function(_, name, f) cbs[name] = f end}
      console = {log = function() end}
    """)
    lua.execute(game_log_script(logs))
    for _ in range(4):
        lua.eval("cbs.frame")()
    text = next(logs.glob("game-*.log")).read_text()
    assert "game POKEMON FIRE" in text and "keys A" in text and "keys Right" in text
