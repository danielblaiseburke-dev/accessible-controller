import json
import time
import urllib.request
import threading

import pytest

from voice_helper.commands import CommandParser, Hold, ReleaseAll, Repeat, Sleep, Tap, Toggle, Wake
from voice_helper.config import ConfigError, parse_config
from voice_helper.pad import BasePad, stick_xy
from voice_helper.profiles import ProfileStore, normalise
from voice_helper import updater
from pathlib import Path

DEFAULT = Path(__file__).resolve().parent.parent / "config" / "default.toml"


def cfg(**extra):
    data = {"buttons": {"up": "DPAD_UP", "left": "DPAD_LEFT", "a": "A", "b": "B", "shield": "LEFT_TRIGGER",
                        "walk": "LSTICK_UP"}}
    data.update(extra)
    return parse_config(data)


def test_modes_pick_the_action():
    p = CommandParser(cfg(modes={"A": "repeat", "LEFT_TRIGGER": "toggle", "B": "hold"}))
    assert p.feed("a") == [Repeat("A", 300)]
    assert p.feed("shield") == [Toggle("LEFT_TRIGGER")]
    assert p.feed("b") == [Hold("B")]
    assert p.feed("walk") == [Hold("LSTICK_UP")]  # stick directions walk like the d-pad


def test_unknown_mode_is_refused():
    with pytest.raises(ConfigError):
        cfg(modes={"A": "wiggle"})


def test_combo_presses_buttons_together():
    p = CommandParser(cfg(combos={"dash": {"buttons": ["B", "LSTICK_UP"], "mode": "hold"}}))
    assert p.feed("dash") == [Hold("B"), Hold("LSTICK_UP")]


def test_combo_word_cannot_clash():
    with pytest.raises(ConfigError):
        cfg(combos={"a": {"buttons": ["B"]}})


def test_sleep_ignores_everything_until_wake():
    p = CommandParser(cfg())
    assert p.feed("sleep") == [ReleaseAll(), Sleep()]
    assert p.feed("a") == []
    assert p.feed("stop") == []
    assert p.feed("wake") == [Wake()]
    assert p.feed("a") == [Tap("A")]


class RecordingPad(BasePad):
    def __init__(self):
        super().__init__(tap_ms=20)
        self.state = {}

    def _set(self, button, down):
        self.state[button] = down


def test_toggle_twice_releases():
    pad = RecordingPad()
    seen = []
    pad.listeners.append(lambda down, held: seen.append(sorted(down)))
    pad.apply(Toggle("LEFT_TRIGGER"))
    assert pad.down == {"LEFT_TRIGGER"}
    pad.apply(Toggle("LEFT_TRIGGER"))
    assert pad.down == set()
    assert seen == [["LEFT_TRIGGER"], []]


def test_one_direction_per_stick():
    pad = RecordingPad()
    pad.apply(Hold("LSTICK_UP"))
    pad.apply(Hold("LSTICK_LEFT"))
    pad.apply(Hold("DPAD_UP"))  # another group is independent
    assert pad.down == {"LSTICK_LEFT", "DPAD_UP"}
    assert stick_xy(pad.down, "LSTICK") == (-1.0, 0.0)


def test_profiles_first_run_and_edit(tmp_path):
    legacy = tmp_path / "settings.toml"
    legacy.write_text('[settings]\nconfirm_ms = 300\n[aliases]\npress = "a"\n')
    store = ProfileStore(tmp_path, DEFAULT, legacy)
    store.ensure()
    names = [p["name"] for p in store.list()]
    assert "FireRed (mGBA)" in names and "Ship of Harkinian" in names and len(names) == 4 + 12  # + mGBA pack
    active = store.get(store.app()["active_profile"])
    assert active["config"]["settings"]["confirm_ms"] == 300  # the player's own settings carried over
    assert active["config"]["buttons"]["press"] == "A"        # aliases folded into buttons
    conf = active["config"]
    conf["buttons"]["jump"] = "Y"
    store.save(active["id"], "FireRed (mGBA)", conf)
    assert store.get(active["id"])["config"]["buttons"]["jump"] == "Y"
    with pytest.raises(ConfigError):
        bad = dict(conf, buttons={**conf["buttons"], "x": "NOPE"})
        store.save(active["id"], "FireRed (mGBA)", bad)


def test_switch_template_uses_nintendo_letters(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    pid = store.create("Zelda", "switch")
    c = parse_config(store.get(pid)["config"])
    assert c.console == "switch"
    assert c.buttons["a"] == "B"  # Nintendo A is the right-hand button
    assert c.buttons["up"] == "LSTICK_UP"


def test_switch2_template_matches_switch_with_its_own_picture(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    c = parse_config(store.get(store.create("Zelda 2", "switch2"))["config"])
    assert c.console == "switch2"
    assert c.buttons["a"] == "B"
    assert parse_config(store.get(store.create("Zelda", "switch"))["config"]).console == "switch"


def test_profile_import_export_roundtrip(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    p = store.get(store.list()[0]["id"])
    pid = store.import_json(json.dumps({"name": "Copy", "config": p["config"]}))
    assert store.get(pid)["name"] == "Copy"
    with pytest.raises(ConfigError):
        store.import_json("not json")


def test_normalise_keeps_existing_words():
    c = normalise({"buttons": {"a": "A"}, "aliases": {"press": "a", "a": "a"}})
    assert c["buttons"] == {"a": "A", "press": "A"} and "aliases" not in c


def test_updater_picks_newest_build():
    rels = [
        {"tag_name": "app-v1.0.0-b9", "assets": [{"name": updater.ASSET, "browser_download_url": "u9"}]},
        {"tag_name": "app-v1.0.0-b12", "assets": [{"name": updater.ASSET, "browser_download_url": "u12"}]},
        {"tag_name": "app-v1.0.0-b20", "assets": []},  # no zip: skipped
        {"tag_name": "app-v1.0.0-b30", "draft": True, "assets": [{"name": updater.ASSET, "browser_download_url": "x"}]},
        {"tag_name": "v0.1.0", "assets": [{"name": updater.ASSET, "browser_download_url": "old"}]},
    ]
    best = updater.pick_latest(rels)
    assert best["tag"] == "app-v1.0.0-b12" and best["url"] == "u12"
    assert updater.parse_tag("app-v1.2.3-b4") == (1, 2, 3, 4)
    assert updater.parse_tag("nope") is None


def test_install_zip_refuses_escaping_paths(tmp_path, monkeypatch):
    import zipfile
    monkeypatch.setattr(updater, "install_root", lambda: tmp_path)
    z = tmp_path / "bad.zip"
    with zipfile.ZipFile(z, "w") as f:
        f.writestr("../evil.txt", "x")
    with pytest.raises(RuntimeError):
        updater.install_zip(z, "app-v1.0.0-b2")
    good = tmp_path / "good.zip"
    with zipfile.ZipFile(good, "w") as f:
        f.writestr(updater.EXE, "exe")
    exe = updater.install_zip(good, "app-v1.0.0-b3")
    assert exe.read_text() == "exe"
    assert (tmp_path / "current.txt").read_text() == "app-v1.0.0-b3"


def test_app_server_end_to_end(tmp_path):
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

    try:
        # Without the token, nothing happens (other web pages can't drive the controller).
        with pytest.raises(urllib.error.HTTPError):
            urllib.request.urlopen(urllib.request.Request(f"{url}/api/state"), timeout=5)
        post("type", {"text": "up"})
        time.sleep(0.05)
        assert "DPAD_UP" in engine.pad.held
        post("type", {"text": "stop"})
        assert engine.pad.down == set()
        pid = post("profile/create", {"name": "Zelda", "console": "switch"})["id"]
        state = json.load(urllib.request.urlopen(urllib.request.Request(f"{url}/api/state", headers=hdr), timeout=5))
        assert state["profile"]["id"] == pid and state["profile"]["config"]["output"]["console"] == "switch"
        req = urllib.request.Request(f"{url}/api/profile/save", headers=hdr, method="POST",
                                     data=json.dumps({"id": pid, "name": "Zelda", "config": {"buttons": {}}}).encode())
        with pytest.raises(urllib.error.HTTPError) as err:
            urllib.request.urlopen(req, timeout=5)
        assert err.value.code == 400
    finally:
        ready.app.stop()


def test_sequence_command_plays_steps_in_order():
    from voice_helper.commands import Sequence
    c = cfg(combos={"spin": {"mode": "sequence", "group": "Combat",
                             "steps": [{"buttons": ["DPAD_LEFT"], "ms": 30}, {"buttons": [], "ms": 20},
                                       {"buttons": ["A", "B"], "ms": 30}]}},
            labels={"A": "Jump"}, groups={"A": "Moves"})
    assert c.labels == {"A": "Jump"} and c.groups == {"A": "Moves"} and c.combos["spin"].group == "Combat"
    actions = CommandParser(c).feed("spin")
    assert actions == [Sequence("spin", ((("DPAD_LEFT",), 30), ((), 20), (("A", "B"), 30)))]
    pad = RecordingPad()
    seen = []
    pad.listeners.append(lambda down, held: seen.append(sorted(down)))
    pad.apply(actions[0])
    time.sleep(0.3)
    assert seen == [["DPAD_LEFT"], [], ["A", "B"], []]


def test_sequence_needs_steps():
    with pytest.raises(ConfigError):
        cfg(combos={"spin": {"mode": "sequence", "steps": []}})


def test_app_word_switches_to_steering_and_game_switches_back(tmp_path):
    from voice_helper.engine import Engine
    store = ProfileStore(tmp_path, DEFAULT)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    q = engine.bus.subscribe()
    engine.type_text("up")
    engine.type_text("controller")
    assert engine.app_mode and engine.pad.down == set()  # walking stops when steering the app
    assert "select" in engine._vocab() and "a" not in engine._vocab()
    engine.type_text("down select")
    engine.type_text("a")  # game words do nothing while steering
    assert engine.pad.down == set()
    engine.type_text("game")
    assert not engine.app_mode
    navs = []
    while not q.empty():
        kind, data = q.get_nowait()
        if kind == "nav":
            navs.append(data["cmd"])
    assert navs == ["down", "select"]


def test_3d_controller_files_are_served(tmp_path):
    """The 3D controller view and its bundled three.js load from the app itself (works offline)."""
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
    try:
        page = urllib.request.urlopen(f"{url}/", timeout=5).read().decode()
        for ref in ("/static/controllers3d.css", "/static/controllers3d.js", "/static/controller3d.js",
                    "/static/controller-photos.js"):
            assert ref in page
        for path in ("controllers3d.js", "controller3d.js", "lib/three/three.module.min.js", "lib/three/three.core.min.js"):
            r = urllib.request.urlopen(f"{url}/static/{path}", timeout=5)
            assert r.headers["Content-Type"].startswith("text/javascript")  # modules refuse any other type
            assert len(r.read()) > 1000
        code = urllib.request.urlopen(f"{url}/static/controller3d.js", timeout=5).read().decode()
        for console in ("playstation", "xbox", "switch", "switch2"):
            shell = json.load(urllib.request.urlopen(f"{url}/static/shapes/{console}.json", timeout=10))
            assert shell["count"] > 1000 and "png" in shell["mask"]
            assert f'"shapes/{console}.json"' in code
        photos = json.load(urllib.request.urlopen(f"{url}/static/photos/photos.json", timeout=5))
        assert isinstance(photos, dict)
        for console, entry in photos.items():
            assert console in ("xbox", "playstation", "switch", "switch2")
            for frame in entry["frames"]:
                assert urllib.request.urlopen(f"{url}/static/photos/{entry['folder']}/{frame}", timeout=5).status == 200
        # Nothing outside the web folder is reachable through the static path.
        with pytest.raises(urllib.error.HTTPError):
            urllib.request.urlopen(f"{url}/static/../app.py", timeout=5)
    finally:
        ready.app.stop()
