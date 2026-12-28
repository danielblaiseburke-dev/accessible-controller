import json
import threading
import time
import urllib.error
import urllib.request

import pytest

from voice_helper import game_insights as gi
from voice_helper.admin import AdminGate
from voice_helper.config import ConfigError, parse_config
from voice_helper.controls_reader import KeyStore
from voice_helper.profiles import ProfileStore, normalise
from test_app_features import DEFAULT

CFG = {
    "buttons": {"jump": "A", "sword": "B"},
    "labels": {"A": "Jump", "B": "Sword"},
    "combos": {"spin": {"buttons": ["B", "RIGHT_SHOULDER"], "mode": "tap"}},
    "learned": {"controls": [
        {"button": "LEFT_TRIGGER", "with_buttons": ["B"], "action": "Charged shot", "context": "Combat", "how": "hold"},
        {"button": "RIGHT_SHOULDER", "with_buttons": [], "action": "Shield", "context": "Combat", "how": "hold"},
        {"button": "A", "with_buttons": [], "action": "Mash free", "context": "General", "how": "repeat"},
    ]},
}


def test_player_setup_voice_only_and_face():
    s = gi.player_setup(CFG)
    assert s["inputs"] == "voice only" and s["face_movements"] == {}
    face = {"on": True, "sensitivity": {"smile_left": 0.6},
            "config": {"head": {"mode": "stick"}, "gestures": {
                "smile_left": {"button": "A", "mode": "tap"}, "brows_up": {"button": "START", "mode": "tap"}}}}
    s2 = gi.player_setup(CFG, face)
    assert s2["inputs"] == "voice and face"
    assert list(s2["face_movements"]) == ["smile_left"]       # only calibrated movements count
    assert gi.setup_fingerprint(s) != gi.setup_fingerprint(s2)
    assert "smile left -> A" in gi._setup_text(s2, {"A": "A"})


def test_basic_insights_from_learned_controls():
    out = gi.basic_insights(CFG, None, gi.player_setup(CFG))
    recs = out["recommendations"]
    assert recs[0]["buttons"] == ["LEFT_TRIGGER", "B"] and recs[0]["mode"] == "hold"
    assert recs[0]["word"] == "charged"
    titles = [c["title"] for c in out["challenges"]]
    assert "Buttons you have to keep held" in titles and "Fast repeated presses" in titles


def test_clean_insights_drops_bad_and_duplicate_combos():
    raw = {"summary": "s", "challenges": [{"title": "Aim", "why": "w", "tip": "t", "context": "Combat"}, {"title": ""}],
           "recommendations": [
               {"word": "spin", "does": "x", "mode": "tap", "buttons": ["A", "B"], "steps": []},          # word taken
               {"word": "whirl", "does": "x", "mode": "tap", "buttons": ["RIGHT_SHOULDER", "B"], "steps": []},  # same combo
               {"word": "dash", "does": "Dash attack", "mode": "tap", "buttons": ["A", "X"], "steps": [], "why": "y"},
               {"word": "guard", "does": "Hold shield", "mode": "hold", "buttons": ["RIGHT_SHOULDER"], "steps": []},
               {"word": "flurry", "does": "Three hits", "mode": "sequence", "buttons": [],
                "steps": [{"buttons": ["B"], "ms": 5}, {"buttons": ["B"], "ms": 9999}, {"buttons": ["NOPE"], "ms": 100}]},
               {"word": "two words", "does": "x", "mode": "tap", "buttons": ["A", "X"], "steps": []},
           ], "sources": ["https://example.org"]}
    out = gi.clean_insights(raw, CFG)
    words = [r["word"] for r in out["recommendations"]]
    assert words == ["dash", "guard", "flurry"]
    flurry = out["recommendations"][2]
    assert [s["ms"] for s in flurry["steps"]] == [40, 1500] and flurry["buttons"] == ["B"]
    assert len(out["challenges"]) == 1


def test_recommendations_keep_the_words_to_search_a_video():
    out = gi.clean_insights({"recommendations": [
        {"word": "dash", "does": "Dash attack", "mode": "tap", "buttons": ["A", "X"], "video": "  dash \n attack "},
        {"word": "guard", "does": "Hold shield", "mode": "hold", "buttons": ["LEFT_TRIGGER"]}]}, CFG)
    assert out["recommendations"][0]["video"] == "dash attack"
    assert "video" not in out["recommendations"][1]
    # a combo saved with them is still a valid profile
    parse_config(normalise({"buttons": {"jump": "A"}, "combos": {"dash": {"mode": "tap", "buttons": ["A", "X"], "video": "dash attack"}}}))


def test_only_real_videos_about_the_game_are_kept():
    url = "https://www.tiktok.com/@some.one/video/7278702903982951685"
    recs = gi.clean_insights({"recommendations": [
        {"word": w, "does": "Shield parry", "mode": "tap", "buttons": bs, "video": "shield parry", "clip": clip}
        for w, bs, clip in (("bash", ["A", "X"], url), ("guard", ["A", "Y"], url.replace("685", "111")), ("gone", ["X", "Y"], url.replace("685", "222")),
                            ("fake", ["B", "Y"], "https://example.org/@a/video/7278702903982951685"))]}, CFG)["recommendations"]
    assert [r.get("clip") for r in recs] == ["@some.one/7278702903982951685", "@some.one/7278702903982951111", "@some.one/7278702903982951222", None]

    class Block:
        def __init__(self, **kw): self.__dict__.update(kw)

    def hit(number, title):
        return Block(type="web_search_result", url=f"https://www.tiktok.com/@some.one/video/{number}?lang=en", title=title)

    found = gi.found_videos([
        Block(type="text", text="x"), Block(type="web_search_tool_result", content=Block(type="web_search_tool_result_error")),
        Block(type="web_search_tool_result", content=[hit("7278702903982951685", "SHIELD tips #totk"), hit("7278702903982951111", "My cat"),
                                                      Block(type="web_search_result", url="https://example.org", title="Shield")])])
    assert found == {"7278702903982951685": "SHIELD tips #totk", "7278702903982951111": "My cat"}
    gi.check_clips(recs, "The Legend of Zelda: Tears of the Kingdom", found)      # not about it, and made up: both gone
    assert [r.get("clip") for r in recs] == ["@some.one/7278702903982951685", None, None, None]


def test_group_names_for_the_game_are_kept():
    out = gi.clean_insights({"groups": ["Ashes of War", " Spells ", "Spells", "", 3, "x" * 40]}, CFG)
    assert out["groups"] == ["Ashes of War", "Spells", "x" * 24]


def test_added_recommendation_is_a_valid_combo():
    out = gi.clean_insights({"recommendations": [
        {"word": "flurry", "does": "Three hits", "mode": "sequence", "buttons": [], "context": "Combat",
         "steps": [{"buttons": ["B"], "ms": 80}, {"buttons": ["B"], "ms": 80}]}]}, CFG)
    cfg = gi.add_recommendation(CFG, out["recommendations"][0])
    assert cfg["combos"]["flurry"]["group"] == "Combat"
    parse_config(normalise({"buttons": cfg["buttons"], "combos": cfg["combos"]}))
    with pytest.raises(ConfigError):
        gi.add_recommendation(cfg, out["recommendations"][0])


class FakeKeys:
    def __init__(self, provider="groq", key="gsk_test"):
        self._p, self._k = provider, key

    def provider(self):
        return self._p

    def get(self, provider=None):
        return self._k


def test_research_with_groq_merges_confirmed_combos(monkeypatch):
    sent = {}

    class Resp:
        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return self.body

    def opener(req, timeout):
        sent["body"] = json.loads(req.data)
        answer = {"summary": "Action game", "challenges": [], "sources": ["model knowledge"],
                  "recommendations": [{"word": "dash", "does": "Dash", "mode": "tap", "buttons": ["A", "X"], "steps": []}]}
        return Resp(json.dumps({"choices": [{"message": {"content": json.dumps(answer)}}]}).encode())

    out = gi.research({"name": "Test Game", "platform": "GBA"}, {"A": "A"}, CFG, gi.player_setup(CFG), None,
                      FakeKeys(), opener=opener)
    assert out["provider"] == "groq"
    assert [r["word"] for r in out["recommendations"]] == ["charged", "dash"]
    prompt = sent["body"]["messages"][1]["content"]
    assert "Test Game" in prompt and "Charged shot" in prompt and "voice only" in prompt


def test_research_without_key_is_basic(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    out = gi.research({"name": "G"}, {}, CFG, gi.player_setup(CFG), None, FakeKeys(key=None))
    assert out["provider"] == "basic" and out["recommendations"]


def test_research_with_claude_uses_web_search():
    calls = []

    class Block:
        def __init__(self, t, text=""):
            self.type, self.text = t, text

    class Msgs:
        def create(self, **kw):
            calls.append(kw)
            if len(calls) == 1:
                return type("R", (), {"stop_reason": "pause_turn", "content": [Block("server_tool_use")]})()
            body = json.dumps({"summary": "s", "challenges": [], "recommendations": [], "sources": ["https://x"]})
            return type("R", (), {"stop_reason": "end_turn", "content": [Block("text", body)]})()

    client = type("C", (), {"beta": type("B", (), {"messages": Msgs()})()})()
    out = gi.research({"name": "G"}, {}, CFG, gi.player_setup(CFG), None, FakeKeys("anthropic", "sk-ant-x"), client=client)
    assert out["provider"] == "anthropic" and out["sources"] == ["https://x"]
    assert calls[0]["tools"][0]["type"] == "web_search_20260318" and calls[0]["model"] == "claude-opus-5-5"
    assert len(calls) == 2 and calls[1]["messages"][1]["role"] == "assistant"


def test_admin_gate_pin(tmp_path):
    g = AdminGate(tmp_path)
    with pytest.raises(ConfigError):
        g.check("vision/key")
    g.check("listen")
    assert g.unlock()["admin"] is True            # no PIN yet: opens straight away
    g.set_pin("1234")
    g.lock()
    with pytest.raises(ConfigError):
        g.unlock("0000")
    assert g.unlock("1234")["admin"]
    assert "1234" not in (tmp_path / "admin.json").read_text()
    with pytest.raises(ConfigError):
        g.set_pin("12")
    g.set_pin("")
    assert not g.has_pin()


def test_app_research_job_and_admin_routes(tmp_path, monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    from voice_helper.app import run_app
    from voice_helper.engine import Engine

    store = ProfileStore(tmp_path, DEFAULT)
    store.set_app(auto_listen=False)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    ready = threading.Event()
    threading.Thread(target=run_app, args=(engine, tmp_path), kwargs={"open_ui": False, "port": 0, "ready": ready},
                     daemon=True).start()
    assert ready.wait(10)
    url = f"http://127.0.0.1:{ready.port}"
    hdr = {"X-Token": ready.token, "Content-Type": "application/json"}

    def post(path, body):
        req = urllib.request.Request(f"{url}/api/{path}", data=json.dumps(body).encode(), headers=hdr, method="POST")
        return json.load(urllib.request.urlopen(req, timeout=5))

    def get(path):
        return json.load(urllib.request.urlopen(urllib.request.Request(f"{url}/api/{path}", headers=hdr), timeout=5))

    try:
        # The player can't change keys; the admin can.
        with pytest.raises(urllib.error.HTTPError) as err:
            post("vision/key", {"key": "gsk_abcdefghijklmnop", "provider": "groq"})
        assert err.value.code == 400
        assert "hint" not in json.dumps(get("vision/status"))
        assert post("admin/unlock", {})["admin"] is True
        post("vision/forget", {"provider": "groq"})
        post("admin/lock", {})
        pid = engine.profile["id"]
        p = store.get(pid)
        base = {k: v for k, v in p["config"].items() if k != "game"}   # an Xbox profile: every button exists
        store.save(pid, p["name"], {**base, "learned": CFG["learned"], "output": {**base["output"], "console": "xbox"}})
        post("insights/refresh", {"id": pid})
        for _ in range(50):
            r = get(f"insights?id={pid}")
            if not r["running"] and r["result"]:
                break
            time.sleep(0.1)
        assert r["result"]["provider"] == "basic"
        assert r["result"]["recommendations"][0]["buttons"] == ["LEFT_TRIGGER", "B"]
    finally:
        ready.app.stop()


def test_recommendations_fit_the_controller():
    from voice_helper.game_insights import clean_insights
    cfg = {"output": {"console": "gba"}, "buttons": {}, "combos": {}}
    raw = {"recommendations": [
        {"word": "guard", "does": "Shield", "mode": "hold", "buttons": ["LEFT_TRIGGER"]},
        {"word": "dash", "does": "Run", "mode": "tap", "buttons": ["B", "DPAD_UP"]},
        {"word": "spin", "does": "Spin", "mode": "sequence", "steps": [{"buttons": ["DPAD_LEFT"]}, {"buttons": ["X"]}]}]}
    words = [r["word"] for r in clean_insights(raw, cfg)["recommendations"]]
    assert words == ["dash"]
