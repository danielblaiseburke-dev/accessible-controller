"""Reading a game's controls screen into button -> action pairs, and saving what was picked."""

import io
import json
import types
from pathlib import Path

import pytest

from voice_helper import controls_reader as cr
from voice_helper.config import ConfigError, parse_config
from voice_helper.controls_library import ControlsLibrary
from voice_helper.profiles import ProfileStore

DEFAULT = Path(__file__).resolve().parents[1] / "config" / "default.toml"

READING = {
    "readable": True, "summary": "Tears of the Kingdom controls, on foot.",
    "controls": [
        {"button": "X", "shown_as": "X", "action": "Jump", "context": "On foot", "how": "press", "with_buttons": [], "word": "jump"},
        {"button": "LEFT_TRIGGER", "shown_as": "ZL", "action": "Shield", "context": "Combat", "how": "hold", "with_buttons": [], "word": "shield"},
        {"button": "RIGHT_SHOULDER", "shown_as": "R", "action": "Throw", "context": "Combat", "how": "hold", "with_buttons": [], "word": "jump"},
        {"button": "LEFT_TRIGGER", "shown_as": "ZL + R", "action": "Shield throw", "context": "Combat", "how": "press", "with_buttons": ["RIGHT_SHOULDER"], "word": "bash"},
        {"button": "BOGUS", "shown_as": "?", "action": "Mystery", "context": "", "how": "nope", "with_buttons": [], "word": "Two words"},
        {"button": "A", "shown_as": "", "action": "", "context": "", "how": "press", "with_buttons": [], "word": "x"},
    ],
    "combos": [
        {"word": "bash", "does": "Shield then throw", "buttons": ["LEFT_TRIGGER", "RIGHT_SHOULDER"], "mode": "tap", "context": "Combat"},
        {"word": "solo", "does": "one button only", "buttons": ["A"], "mode": "tap", "context": "General"},
    ],
}


def test_clean_reading():
    r = cr.clean_reading(READING)
    assert [c["action"] for c in r["controls"]] == ["Jump", "Shield", "Throw", "Shield throw", "Mystery"]
    assert r["controls"][2]["word"] == ""            # "jump" taken already
    assert r["controls"][4]["button"] == "UNKNOWN" and r["controls"][4]["context"] == "General"
    assert r["controls"][4]["how"] == "press" and r["controls"][4]["word"] == ""
    assert [c["word"] for c in r["combos"]] == []     # "bash" used by a control; single-button combo dropped


def test_keystore(tmp_path):
    k = cr.KeyStore(tmp_path)
    assert k.provider() == "groq" and not k.status()["ready"]
    with pytest.raises(ConfigError):
        k.set("nope", "groq")
    k.set("gsk_" + "a" * 40, "groq")
    st = k.status()
    assert st["ready"] and st["provider"] == "groq" and st["providers"][0]["hint"].startswith("gsk_")
    assert "a" * 40 not in json.dumps(st)            # the key itself never goes to the page
    k.set("sk-ant-" + "b" * 40, "anthropic")
    assert k.provider() == "anthropic"
    k.use("groq")
    assert k.get() == "gsk_" + "a" * 40
    k.forget("groq")
    assert not k.status()["ready"]


def test_groq_request_and_answer(tmp_path):
    k = cr.KeyStore(tmp_path)
    k.set("gsk_" + "a" * 40, "groq")
    seen = {}

    def opener(req, timeout=0):
        seen["url"] = req.full_url
        seen["auth"] = req.get_header("Authorization")
        seen["body"] = json.loads(req.data)
        answer = "<think>looking</think>```json\n" + json.dumps(READING) + "\n```"
        return io.BytesIO(json.dumps({"choices": [{"message": {"content": answer}}]}).encode())

    r = cr.read_controls(b"img", "image/jpeg", "Zelda", "Switch Pro Controller", {"A": "B", "B": "A"}, k, opener=opener)
    assert seen["url"].startswith("https://api.groq.com/") and seen["auth"] == "Bearer gsk_" + "a" * 40
    body = seen["body"]
    assert body["model"] == "qwen/qwen3.8-27b" and body["response_format"] == {"type": "json_object"}
    assert body["messages"][1]["content"][1]["image_url"]["url"].startswith("data:image/jpeg;base64,")
    assert 'B: labelled "A"' in body["messages"][1]["content"][0]["text"]
    assert r["controls"][0]["action"] == "Jump"


def test_claude_request(tmp_path):
    calls = {}

    class Msgs:
        def create(self, **kw):
            calls.update(kw)
            return types.SimpleNamespace(stop_reason="end_turn",
                                         content=[types.SimpleNamespace(type="text", text=json.dumps(READING))])

    client = types.SimpleNamespace(beta=types.SimpleNamespace(messages=Msgs()))
    r = cr.read_controls(b"img", "image/png", "Zelda", "Pro", {"A": "B"}, cr.KeyStore(tmp_path), client=client,
                         provider="anthropic")
    assert calls["model"] == "claude-opus-5-5" and calls["output_config"]["format"]["type"] == "json_schema"
    assert calls["fallbacks"] == "default" and calls["messages"][0]["content"][0]["type"] == "image"
    assert len(r["controls"]) == 5


def test_apply_and_library(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    pid = next(p["id"] for p in store.list() if p["name"] == "Tears of the Kingdom")
    cfg = store.get(pid)["config"]
    r = cr.clean_reading(READING)
    picks = {"controls": r["controls"][:4], "combos": [{"word": "bash", "does": "Shield then throw",
                                                         "buttons": ["LEFT_TRIGGER", "RIGHT_SHOULDER"], "mode": "tap", "context": "Combat"}]}
    res = cr.apply_reading(cfg, picks, {"file": "references/x.jpg"})
    new = res["config"]
    parse_config(new)  # still a valid profile
    assert new["buttons"]["jump"] == "X" and new["labels"]["X"] == "Jump"
    assert new["groups"]["LEFT_TRIGGER"] == "Combat" and new["modes"]["LEFT_TRIGGER"] == "hold"
    assert new["combos"]["bash"]["does"] == "Shield then throw"
    assert "Shield throw" in [c["action"] for c in new["learned"]["controls"]]   # multi-button kept as knowledge
    assert res["words"] == ["jump"] or "jump" in res["words"]
    store.save(pid, "Tears of the Kingdom", new)
    # Shared library for the same game and platform.
    lib = ControlsLibrary(tmp_path)
    game = new["game"]
    lib.add(game, picks["controls"], picks["combos"], {"file": "references/x.jpg"})
    lib.add(game, picks["controls"][:1], [], None)  # no duplicates
    got = lib.get(game)
    assert len(got["controls"]) == 4 and len(got["combos"]) == 1 and len(got["references"]) == 1
    assert lib.get({"id": "other", "platform_id": 1})["controls"] == []
