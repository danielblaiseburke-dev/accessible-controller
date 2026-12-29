import json
import time
import urllib.request
import threading

import pytest

from voice_helper.commands import CommandParser, Hold, ReleaseAll, Repeat, Sleep, Tap, Wake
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
    assert p.feed("shield") == [Hold("LEFT_TRIGGER")]            # Toggle was removed: older profiles hold instead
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
    assert "FireRed (mGBA)" in names and "Ship of Harkinian" in names and len(names) == 4 + 13 + 1  # + mGBA pack (with SMA2) + LeafGreen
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


def test_app_server_end_to_end(tmp_path, monkeypatch):
    from voice_helper import app as app_module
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
        # A video of a move: only search words are taken, so the page can't send the browser anywhere else.
        opened = []
        monkeypatch.setattr(app_module.webbrowser, "open", opened.append)
        post("video/open", {"q": "Zelda  shield parry&x=1"})
        assert opened == ["https://www.tiktok.com/search?q=Zelda%20shield%20parry%26x%3D1"]
        post("video/open", {"id": "7278702903982951685", "by": "some.one"})
        assert opened[1:] == ["https://www.tiktok.com/@some.one/video/7278702903982951685"]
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


@pytest.mark.parametrize("console,a,b", [("gba", "A", "B"), ("gbasp", "A", "B"), ("gamecube", "A", "B"), ("n64", "A", "X")])
def test_retro_templates_follow_the_emulator_mapping(tmp_path, console, a, b):
    store = ProfileStore(tmp_path, DEFAULT)
    c = parse_config(store.get(store.create("Retro", console))["config"])
    assert c.console == console
    assert c.buttons["a"] == a and c.buttons["b"] == b


def test_retro_pictures_draw_only_real_buttons():
    """Each picture has every button its pad really has, and no others (needs Node)."""
    import shutil
    import subprocess
    node = shutil.which("node")
    if not node:
        pytest.skip("Node isn't installed")
    js = Path(__file__).resolve().parents[1] / "voice_helper" / "web" / "controllers.js"
    script = f"""
      const C = require({json.dumps(str(js))});
      const out = {{}};
      for (const id of C.CONSOLE_ORDER) {{
        const svg = C.renderController(id);
        const drawn = [...new Set([...svg.matchAll(/class="btn[^"]*" data-btn="(\\w+)"/g)].map((m) => m[1]))];
        out[id] = {{ drawn: drawn.sort(), want: C.buttonsFor(id).slice().sort(), caps: (svg.match(/stick-cap/g) || []).length,
                    groups: C.buttonGroups(id).map(([g]) => g) }};
      }}
      console.log(JSON.stringify(out));
    """
    res = json.loads(subprocess.run([node, "-e", script], capture_output=True, text=True, check=True).stdout)
    for console, r in res.items():
        assert r["drawn"] == r["want"], console
    assert "LEFT_THUMB" not in res["gamecube"]["drawn"] and "GUIDE" not in res["n64"]["drawn"]
    assert res["gamecube"]["caps"] >= 2 and res["n64"]["caps"] >= 1  # sticks still move when tilted
    assert "C buttons" in res["n64"]["groups"] and "C-stick" in res["gamecube"]["groups"]
    assert len(res["xbox"]["drawn"]) == 25


# Every controller's starting words follow the letters printed on it (Daniel, 22 Dec: a GameCube
# "Y" must not need "x"). Positions are Xbox style inside the app; LABELS is what each pad shows.
LETTERS = {
    "xbox": {"A": "a", "B": "b", "X": "x", "Y": "y"},
    "switch": {"A": "b", "B": "a", "X": "y", "Y": "x"},
    "switch2": {"A": "b", "B": "a", "X": "y", "Y": "x"},
    "gamecube": {"A": "a", "B": "b", "X": "x", "Y": "y"},
    "n64": {"A": "a", "X": "b"},
    "gba": {"A": "a", "B": "b"}, "gbasp": {"A": "a", "B": "b"}, "gbc": {"A": "a", "B": "b"},
    "playstation": {"A": "cross", "B": "circle", "X": "square", "Y": "triangle"},
}


def test_starting_words_match_each_controllers_labels(tmp_path):
    from voice_helper.profiles import ProfileStore
    store = ProfileStore(tmp_path, DEFAULT)
    for console, letters in LETTERS.items():
        words = store.get(store.create(f"t {console}", console))["config"]["buttons"]
        for button, word in letters.items():
            assert words.get(word) == button, (console, word, words.get(word), button)


def test_moving_to_another_controller_relabels_starting_words(tmp_path):
    from voice_helper.profiles import ProfileStore
    from voice_helper.games import builtin_choice
    store = ProfileStore(tmp_path, DEFAULT)
    pid = store.create("Moved", "switch")
    cfg = store.get(pid)["config"]
    cfg["buttons"]["jump"] = "B"
    store.save(pid, "Moved", cfg)
    store.set_game(pid, *builtin_choice("builtin:oot", 21, "gamecube_pad"))
    words = store.get(pid)["config"]["buttons"]
    assert (words["a"], words["b"], words["x"], words["y"]) == ("A", "B", "X", "Y")
    assert words["jump"] == "B"  # the player's own word is kept


def test_old_profiles_get_their_letters_fixed_once(tmp_path):
    from voice_helper.profiles import ProfileStore
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    pid = store.create("Cube", "gamecube")
    cfg = store.get(pid)["config"]
    cfg["buttons"].update({"a": "B", "b": "A", "x": "Y", "y": "X"})
    store.save(pid, "Cube", cfg)
    store.set_app(letter_words_fixed=False)
    store.ensure()
    words = store.get(pid)["config"]["buttons"]
    assert (words["a"], words["b"], words["x"], words["y"]) == ("A", "B", "X", "Y")


def test_button_timing_press_length_count_and_hold_length():
    from voice_helper.commands import CommandParser, Hold, Tap
    cfg = parse_config({"buttons": {"jump": "A", "guard": "LEFT_TRIGGER"}, "modes": {"LEFT_TRIGGER": "hold"},
                        "timing": {"A": {"press_ms": 400, "times": 3, "gap_ms": 250}, "LEFT_TRIGGER": {"hold_ms": 2000}}})
    p = CommandParser(cfg)
    assert p.feed("jump") == [Tap("A", 400, 3, 250)]
    assert p.feed("guard") == [Hold("LEFT_TRIGGER", 2000)]
    with pytest.raises(ConfigError):
        parse_config({"buttons": {"jump": "A"}, "timing": {"A": {"times": 50}}})


def test_timed_hold_lets_go_by_itself_and_presses_repeat():
    from voice_helper.commands import Hold, Tap
    events = []

    class Rec(BasePad):
        def _set(self, button, down):
            events.append((button, down))

        def _commit(self):
            pass

    pad = Rec(tap_ms=30)
    pad.apply(Hold("B", 120))
    assert "B" in pad.held
    time.sleep(0.3)
    assert "B" not in pad.held
    events.clear()
    pad.apply(Tap("A", 30, 3, 40))
    time.sleep(0.5)
    assert events.count(("A", True)) == 3


def test_each_word_can_press_its_button_its_own_way():
    from voice_helper.commands import CommandParser, Hold, Repeat, Tap
    cfg = parse_config({"buttons": {"a": "A", "charge": "A", "mash": "A"},
                        "word_modes": {"charge": "hold", "mash": "repeat", "gone": "hold"}})
    p = CommandParser(cfg)
    assert p.feed("a") == [Tap("A")]
    assert p.feed("charge") == [Hold("A")]
    assert isinstance(p.feed("mash")[0], Repeat)
    assert "gone" not in cfg.word_modes   # a word that no longer exists is ignored
    with pytest.raises(ConfigError):
        parse_config({"buttons": {"a": "A"}, "word_modes": {"a": "spin"}})


def test_a_buttons_own_lengths_count_after_hold_and_step_too():
    from voice_helper.commands import CommandParser, Hold, Tap
    p = CommandParser(parse_config({"buttons": {"a": "A", "up": "DPAD_UP"},
                                    "timing": {"A": {"hold_ms": 2000}, "DPAD_UP": {"press_ms": 300}}}))
    assert p.feed("hold") == [] and p.feed("a") == [Hold("A", 2000)]
    assert p.feed("go") == [] and p.feed("a") == [Hold("A", 2000)]
    assert p.feed("step") == [] and p.feed("up") == [Tap("DPAD_UP", 300, 1, 200)]


def test_old_profiles_keep_their_button_modes():
    from voice_helper.commands import CommandParser, Hold
    cfg = parse_config({"buttons": {"guard": "LEFT_TRIGGER", "block": "LEFT_TRIGGER"}, "modes": {"LEFT_TRIGGER": "hold"}})
    p = CommandParser(cfg)
    assert p.feed("guard") == [Hold("LEFT_TRIGGER")] and p.feed("block") == [Hold("LEFT_TRIGGER")]


def test_special_words_go_before_any_button():
    from voice_helper.commands import Release
    p = CommandParser(cfg())
    assert p.feed("hold") == [] and p.feed("a") == [Hold("A")]
    assert p.feed("go") == [] and p.feed("b") == [Hold("B")]          # older profiles' "go" still holds
    assert p.feed("repeat") == [] and p.feed("a") == [Repeat("A", 300)]
    assert "toggle" not in p.config.vocabulary                          # removed on 28 December 2026
    assert p.feed("release") == [] and p.feed("a") == [Release("A")]
    assert p.feed("stop") == [ReleaseAll()]                             # stop always lets go of everything


def test_special_words_step_aside_for_an_older_profiles_own_words():
    c = parse_config({"buttons": {"hold": "A", "b": "B"}})
    assert c.hold_prefix is None and c.buttons["hold"] == "A"
    with pytest.raises(ConfigError):
        parse_config({"buttons": {"hold": "A"}, "special": {"hold": "hold"}})


def test_a_buttons_own_end_word_lets_go_of_only_that_button():
    from voice_helper.commands import Release
    p = CommandParser(cfg(end_words={"drop": "A", "ease": {"button": "B", "way": "repeat"}}))
    assert p.feed("drop") == [Release("A")] and p.feed("ease") == [Release("B")]
    pad = RecordingPad()
    pad.apply(Hold("A")); pad.apply(Hold("B"))
    pad.apply(Release("A"))
    assert pad.held == {"B"}


def test_say_how_many_presses_live():
    p = CommandParser(cfg(counts={"A": "after", "B": "before"}))
    assert p.feed("a") == [Tap("A")]
    assert p.feed("four") == [Repeat("A", 300, 3)]      # "a four" = four presses in all
    p.end_of_utterance()
    assert p.feed("four") == [] and p.feed("b") == [Repeat("B", 300, 4)]   # "four b"
    p.end_of_utterance()
    assert p.feed("four") == []                                             # a number on its own does nothing
    p.end_of_utterance()
    assert p.feed("b") == [Tap("B")]
    c = cfg(special={"count": "after"})
    assert "four" in c.vocabulary and "twenty" in c.vocabulary
    assert "four" not in cfg().vocabulary      # numbers only listened for when counting is on


def test_a_four_gives_four_separate_presses_on_the_pad():
    pad = RecordingPad()
    presses = []
    pad._set = lambda b, d: presses.append(d) if b == "A" and d else None
    pad.apply(Tap("A"))
    pad.apply(Repeat("A", 100, 3))
    time.sleep(0.6)
    assert len(presses) == 4


def test_words_go_before_or_after_the_button():
    from voice_helper.commands import CommandParser, Hold, Release, Repeat, Tap
    p = CommandParser(cfg())

    def say(text):
        p.end_of_utterance()
        return [a for w in text.split() for a in p.feed(w)]
    assert say("repeat a") == [Repeat("A", 300, 0)]
    assert say("a repeat") == [Tap("A"), Repeat("A", 300, 0)]
    assert say("a hold") == [Tap("A"), Hold("A")]
    assert say("a release") == [Tap("A"), Release("A")]
    assert say("a") + say("hold") == [Tap("A")]                              # only in one breath
    # "a hold b" in one go is a, then "hold b", and a isn't left down
    assert say("a hold b") == [Tap("A"), Hold("A"), Release("A"), Hold("B")]
    assert say("up hold b") == [Hold("DPAD_UP"), Hold("DPAD_UP"), Hold("B")]   # walking goes on
    assert say("hold a go b") == [Hold("A"), Hold("B")]


def test_each_word_has_its_own_place_and_can_belong_to_one_button():
    from voice_helper.commands import CommandParser, Hold, Repeat, Tap
    p = CommandParser(cfg(phrases={"hold": {"way": "hold", "order": "before"}, "keep": {"way": "hold", "order": "after"},
                                   "mash": {"way": "repeat", "order": "both", "button": "A"}}))
    assert "keep" in p.config.vocabulary

    def say(text):
        p.end_of_utterance()
        return [a for w in text.split() for a in p.feed(w)]
    assert say("a hold") == [Tap("A")] and say("hold a") == [Hold("A")]
    assert say("keep a") == [Tap("A")] and say("a keep") == [Tap("A"), Hold("A")]
    assert say("a keep b") == [Tap("A"), Hold("A"), Tap("B")]                 # "after" only: never the next button's
    assert say("mash a") == [Repeat("A", 300, 0)] and say("a mash") == [Tap("A"), Repeat("A", 300, 0)]
    assert say("mash b") == [Tap("B")] and say("b mash") == [Tap("B")]
    for bad in ({"up": {"way": "hold"}}, {"keep": {"way": "jump"}}, {"keep": {"way": "hold", "order": "middle"}}, {"stop": {"way": "hold"}}):
        with pytest.raises(ConfigError):
            cfg(phrases=bad)


def test_the_number_goes_on_either_side():
    from voice_helper.commands import CommandParser, Repeat, Tap
    p = CommandParser(cfg(special={"count": "both"}))

    def say(text):
        p.end_of_utterance()
        return [a for w in text.split() for a in p.feed(w)]
    assert say("four a") == [Repeat("A", 300, 4)]
    assert say("a four") == [Tap("A"), Repeat("A", 300, 3)]
    assert say("a repeat four") == [Tap("A"), Repeat("A", 300, 0), Repeat("A", 300, 4)]


def test_a_button_can_have_its_own_hold_and_repeat_words():
    from voice_helper.commands import CommandParser, Hold, Release, Repeat, Tap
    p = CommandParser(cfg(button_words={"A": {"hold": {"keep": "before", "hold": "after"}, "repeat": {}},
                                        "B": {"hold": {"keep": "both"}}}))
    assert "keep" in p.config.vocabulary

    def say(text):
        p.end_of_utterance()
        return [a for w in text.split() for a in p.feed(w)]
    assert say("keep a") == [Hold("A")] and say("a keep") == [Tap("A")]
    assert say("a hold") == [Tap("A"), Hold("A")] and say("hold a") == [Tap("A")]
    assert say("repeat a") == [Tap("A")] and say("a repeat") == [Tap("A")]      # an empty list: no word
    assert say("b keep") == [Tap("B"), Hold("B")] and say("hold b") == [Tap("B")]
    assert say("repeat b") == [Repeat("B", 300, 0)]                             # what isn't set follows every button
    assert say("hold up") == [Hold("DPAD_UP")] and say("keep up") == [Hold("DPAD_UP")]      # up walks by itself
    assert say("b keep a") == [Tap("B"), Hold("B"), Release("B"), Hold("A")]
    assert say("a hold b") == [Tap("A"), Hold("A"), Tap("B")]
    for bad in ({"A": {"hold": {"up": "both"}}}, {"A": {"hold": {"repeat": "both"}}}, {"A": {"release": {"drop": "both"}}},
                {"A": {"hold": {"keep": "middle"}}}, {"A": {"hold": {"keep": "both"}}, "B": {"repeat": {"keep": "both"}}}, {"Q": {}}):
        with pytest.raises(ConfigError):
            cfg(button_words=bad)


def test_profile_list_counts_words_and_combos_and_the_voice_page_has_a_word(tmp_path):
    from voice_helper.commands import NAV_PAGES, NAV_WORDS
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    active = store.list()[0]
    assert active["combos"] <= active["words"]
    assert {"voice", "calibrate"} <= NAV_PAGES and NAV_PAGES <= set(NAV_WORDS)
