"""Game library: game -> its platforms -> real controllers, and the daily IGDB catalog."""

import gzip
import io
import json
import threading
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from voice_helper.config import ConfigError
from voice_helper.games import GameLibrary, _fold, builtin_choice, platform_entry
from voice_helper.profiles import ProfileStore

DEFAULT = Path(__file__).resolve().parents[1] / "config" / "default.toml"

CATALOG = {
    "v": 1, "updated": "2026-12-20T06:17:00Z", "source": "IGDB.com",
    "platforms": {"4": ["Nintendo 64", "N64"], "37": ["Nintendo 3DS", "3DS"], "6": ["PC (Microsoft Windows)", "PC"],
                  "130": ["Nintendo Switch", "Switch"], "167": ["PlayStation 5", "PS5"], "999": ["Odd Console", "ODD"]},
    "games": [
        [1029, "The Legend of Zelda: Ocarina of Time", 1998, [4], "co3nnx", 1500],
        [1030, "The Legend of Zelda: Ocarina of Time 3D", 2011, [37], None, 400],
        [5, "Pokémon FireRed Version", 2004, [24], None, 900],
        [7, "Strange Game", 2020, [999], None, 1],
        [8, "Multi Game", 2021, [6, 130, 167], None, 50],
    ],
}


def _lib(tmp_path, payload=CATALOG):
    raw = gzip.compress(json.dumps(payload).encode())

    def opener(req, timeout=0):
        return io.BytesIO(raw)

    lib = GameLibrary(tmp_path, "owner/repo", opener=opener)
    assert lib.refresh(force=True)
    return lib


def test_platform_controllers_are_real():
    sw = platform_entry(130, "Nintendo Switch", "Switch")
    assert [c["id"] for c in sw["controllers"]] == ["switch_pro", "joycon_grip"]
    assert sw["reach"] == "console"
    ps5 = platform_entry(167, "PlayStation 5")
    assert [c["id"] for c in ps5["controllers"]] == ["dualsense"]
    assert platform_entry(24, "Game Boy Advance")["reach"] == "emulator"
    odd = platform_entry(999, "Odd Console")
    assert not odd["supported"] and odd["controllers"] == []
    # Unknown id, known name still works.
    assert platform_entry(123456, "Nintendo Switch 3")["family"] == "switch"


def test_switch_2_gets_its_own_controllers_and_picture():
    sw2 = platform_entry(508, "Nintendo Switch 2", "Switch 2")
    assert sw2["family"] == "switch2"
    assert [c["id"] for c in sw2["controllers"]] == ["joycon2_grip", "switch2_pro"]
    assert all(c["console"] == "switch2" for c in sw2["controllers"])
    assert platform_entry(None, "Nintendo Switch 2")["family"] == "switch2"


def test_fold_ignores_accents_and_punctuation():
    assert _fold("Pokémon: FireRed!") == "pokemon firered"


def test_builtin_list_until_catalog(tmp_path):
    def offline(req, timeout=0):
        raise urllib.error.URLError("no network")
    lib = GameLibrary(tmp_path, "owner/repo", opener=offline)
    assert not lib.refresh(force=True)
    r = lib.search("zelda")
    assert r["source"] == "builtin" and len(r["results"]) >= 3
    assert lib.status()["ready"] is False and "download" in lib.status()["error"].lower()


def test_catalog_search_and_ranking(tmp_path):
    lib = _lib(tmp_path)
    r = lib.search("ocarina of time")
    assert r["source"] == "igdb" and r["games"] == 5
    assert [g["id"] for g in r["results"]] == [1029, 1030]
    assert r["results"][0]["cover"].endswith("/co3nnx.jpg")
    assert lib.search("pokemon")["results"][0]["name"] == "Pokémon FireRed Version"
    multi = lib.search("multi")["results"][0]
    assert [p["short"] for p in multi["platforms"]] == ["PC", "Switch", "PS5"]
    # Fresh catalog is not downloaded again.
    assert lib.refresh() is False
    # A second library reads the saved file without the network.
    again = GameLibrary(tmp_path, "owner/repo", opener=lambda *a, **k: (_ for _ in ()).throw(AssertionError))
    assert again.search("strange")["results"][0]["platforms"][0]["supported"] is False


def test_bad_catalog_is_ignored(tmp_path):
    raw = gzip.compress(b'{"hello": 1}')
    lib = GameLibrary(tmp_path, "o/r", opener=lambda *a, **k: io.BytesIO(raw))
    assert lib.refresh(force=True) is False
    assert not (tmp_path / "catalog" / "games.json.gz").exists()


def test_choice_must_match(tmp_path):
    lib = _lib(tmp_path)
    lib.check_choice(8, 130, "switch_pro")
    with pytest.raises(ConfigError):
        lib.check_choice(8, 130, "dualsense")        # no DualSense on a Switch
    with pytest.raises(ConfigError):
        lib.check_choice(1029, 130, "switch_pro")   # Ocarina (N64) isn't on Switch here
    with pytest.raises(ConfigError):
        lib.check_choice(7, 999, "pc_xbox")         # unsupported platform


def test_profile_for_game_locks_controller(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    names = {p["name"]: p for p in store.list()}
    assert names["FireRed (mGBA)"]["platform"] == "GBA"
    assert names["Tears of the Kingdom"]["controller"] == "Switch Pro Controller"
    lib = _lib(tmp_path)
    pid = store.create_for_game("Multi", *lib.check_choice(8, 167, "dualsense"))
    cfg = store.get(pid)["config"]
    assert cfg["output"] == {**cfg["output"], "console": "playstation", "controller": "virtual_playstation"}
    # Saving a mismatched console is corrected back to the game's controller.
    cfg["output"]["console"] = "switch"
    cfg["output"]["controller"] = "keyboard"
    store.save(pid, "Multi", cfg)
    out = store.get(pid)["config"]["output"]
    assert out["console"] == "playstation" and out["controller"] == "virtual_playstation"
    # "Show presses only" stays allowed for testing.
    cfg["output"]["controller"] = "print"
    store.save(pid, "Multi", cfg)
    assert store.get(pid)["config"]["output"]["controller"] == "print"
    # Only controllers made for the platform can be swapped in.
    pc = store.create_for_game("PC", *lib.check_choice(8, 6, "pc_xbox"))
    store.set_controller(pc, "keyboard")
    assert store.get(pc)["config"]["output"]["controller"] == "keyboard"
    with pytest.raises(ConfigError):
        store.set_controller(pc, "dualsense")
    # Linking an old profile keeps its words.
    store.set_game(pc, *builtin_choice("builtin:totk", 130, "joycon_grip"))
    p = store.get(pc)
    assert p["config"]["game"]["name"].endswith("Tears of the Kingdom") and p["config"]["output"]["console"] == "switch"


def test_app_routes(tmp_path):
    from voice_helper.app import run_app
    from voice_helper.engine import Engine

    store = ProfileStore(tmp_path, DEFAULT)
    store.set_app(auto_listen=False)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    ready = threading.Event()
    threading.Thread(target=run_app, args=(engine, tmp_path), kwargs={"open_ui": False, "port": 0, "ready": ready},
                     daemon=True).start()
    assert ready.wait(10)
    ready.app.games = _lib(tmp_path)
    url = f"http://127.0.0.1:{ready.port}"
    hdr = {"X-Token": ready.token, "Content-Type": "application/json"}

    def post(path, body):
        req = urllib.request.Request(f"{url}/api/{path}", data=json.dumps(body).encode(), headers=hdr, method="POST")
        return json.load(urllib.request.urlopen(req, timeout=5))

    def get(path):
        return json.load(urllib.request.urlopen(urllib.request.Request(f"{url}/api/{path}", headers=hdr), timeout=5))

    try:
        r = get("games/search?q=multi")
        assert r["results"][0]["id"] == 8
        pid = post("profile/create_for_game", {"game_id": 8, "platform_id": 130, "controller": "joycon_grip"})["id"]
        st = get("state")
        assert st["profile"]["id"] == pid and st["profile"]["config"]["output"]["console"] == "switch"
        assert st["profile"]["name"] == "Multi Game"
        req = urllib.request.Request(f"{url}/api/profile/create_for_game", headers=hdr, method="POST",
                                     data=json.dumps({"game_id": 8, "platform_id": 130, "controller": "dualsense"}).encode())
        with pytest.raises(urllib.error.HTTPError):
            urllib.request.urlopen(req, timeout=5)
        post("profile/set_controller", {"id": pid, "controller": "switch_pro"})
        assert get("state")["profile"]["config"]["game"]["controller"] == "switch_pro"
    finally:
        ready.app.stop()


def test_old_firered_profile_gets_linked(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.dir.mkdir(parents=True)
    pid = store.save(None, "FireRed (mGBA)", store.base_data())
    store.ensure()
    g = store.get(pid)["config"]["game"]
    assert g["reach"] == "emulator" and g["controller"] == "gba_buttons"


def test_mgba_pack(tmp_path):
    from voice_helper.config import parse_config
    from voice_helper.profiles import MGBA_PACK
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    by_name = {p["name"]: p for p in store.list()}
    for gid, name, plat, words, labels, _ in MGBA_PACK:
        p = by_name[name]
        cfg = store.get(p["id"])["config"]
        parse_config(cfg)
        assert cfg["game"]["reach"] == "emulator" and cfg["output"]["controller"] == "virtual_xbox"
        assert cfg["game"]["platform_id"] == plat
        for w, b in words.items():
            assert cfg["buttons"][w] == b
        assert cfg["buttons"]["a"] == "A"          # the standard words stay
    assert by_name["Zelda: Oracle of Ages"]["platform"] == "GBC"
    # Deleting one is respected: it doesn't come back.
    store.delete(by_name["Shrek 2 (placeholder)"]["id"])
    store.ensure()
    assert "Shrek 2 (placeholder)" not in [p["name"] for p in store.list()]


def test_pack_added_once_after_update(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.dir.mkdir(parents=True)
    store.save(None, "Mine", store.base_data())
    store.set_app(stage2_game_added=True)
    store.ensure()
    assert len(store.list()) == 15     # Mine + 13 mGBA pack (with SMA2) + LeafGreen


def test_switch_2_face_gestures_follow_nintendo_layout():
    from voice_helper.face_input import face_section
    for console in ("switch", "switch2"):
        g = face_section({"output": {"console": console}})["gestures"]
        assert g["smile_left"]["button"] == "B" and g["smile_right"]["button"] == "A"


def test_handhelds_show_their_own_buttons(tmp_path):
    from voice_helper.games import builtin_choice, platform_list
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    pid = store.create_for_game("Minish", *builtin_choice("builtin:minish", 24, "gba_buttons"))
    cfg = store.get(pid)["config"]
    assert cfg["output"]["console"] == "gba"
    real = {"A", "B", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER", "START", "BACK"}
    assert set(cfg["buttons"].values()) <= real
    plats = {p["id"]: p for p in platform_list()}
    assert [c["id"] for c in plats[24]["controllers"]][0] == "gba_buttons"
    assert [c["id"] for c in plats[22]["controllers"]][0] == "gbc_buttons"


def test_old_gba_profile_moves_to_gba_picture(tmp_path):
    from voice_helper.games import builtin_choice
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    pid = store.save(None, "Old", store.base_data())
    p = store.get(pid)
    g, pl, _ = builtin_choice("builtin:minish", 24, "gba_buttons")
    p["config"]["game"] = {"id": "builtin:minish", "name": g["name"], "platform_id": 24, "platform": "Game Boy Advance",
                           "platform_short": "GBA", "reach": "emulator", "controller": "pc_xbox", "controller_name": "Xbox controller", "controllers": []}
    store.save(pid, "Old", p["config"])
    store.set_app(handheld_controllers=False)
    store.ensure()
    cfg = store.get(pid)["config"]
    assert cfg["output"]["console"] == "gba" and cfg["game"]["controller"] == "gba_buttons"


def test_search_by_platform(tmp_path):
    from voice_helper.games import GameLibrary
    lib = GameLibrary(tmp_path, "x/y")
    res = lib.search("", platform=22)["results"]
    assert res and all(any(p["id"] == 22 for p in r["platforms"]) for r in res)
    assert not lib.search("minish", platform=130)["results"]


def test_retro_nintendo_platforms_get_their_own_controllers():
    gba = platform_entry(24, "Game Boy Advance", "GBA")
    assert gba["family"] == "gba" and gba["reach"] == "emulator"
    assert [c["id"] for c in gba["controllers"]][:2] == ["gba_buttons", "gba_sp"]
    assert [c["console"] for c in gba["controllers"]][:2] == ["gba", "gbasp"]
    gc = platform_entry(21, "Nintendo GameCube", "NGC")
    assert gc["family"] == "gamecube" and gc["controllers"][0]["console"] == "gamecube"
    n64 = platform_entry(4, "Nintendo 64", "N64")
    assert n64["family"] == "n64" and n64["controllers"][0]["console"] == "n64"
    # By name too.
    assert platform_entry(None, "Game Boy Advance")["family"] == "gba"
    assert platform_entry(None, "Nintendo GameCube")["family"] == "gamecube"
    assert platform_entry(None, "Nintendo 64")["family"] == "n64"


def test_n64_face_gestures_use_n64_b():
    from voice_helper.face_input import face_section
    g = face_section({"output": {"console": "n64"}})["gestures"]
    assert g["smile_left"]["button"] == "A" and g["smile_right"]["button"] == "X"


def test_search_can_follow_one_controller(tmp_path):
    lib = GameLibrary(tmp_path, "owner/repo")
    gba = lib.search("", console="gba")["results"]
    assert gba and all(any(p.get("family") == "gba" for p in g["platforms"]) for g in gba)
    switch = lib.search("", console="switch")["results"]
    assert switch and all(any(p.get("family") == "switch" for p in g["platforms"]) for g in switch)


def test_a_console_finds_its_own_best_known_games(tmp_path):
    """Daniel 27 Dec: choosing a console filters which new games Play offers, before anything is typed."""
    import gzip, json
    lib = GameLibrary(tmp_path, "owner/repo")
    lib.dir.mkdir(parents=True)
    lib.file.write_bytes(gzip.compress(json.dumps({"v": 1, "platforms": {"167": ["PlayStation 5", "PS5"]}, "games": [
        [1, "%", 2025, [167], None, 0], [2, "Big PC Game", 2020, [6], None, 900], [3, "Small Five", 2021, [167], None, 5],
        [4, "Big Five", 2022, [6, 167], None, 500], [5, "Four Only", 2018, [48], None, 800]]}).encode()))
    names = lambda **kw: [g["name"] for g in lib.search(**kw)["results"]]
    assert names(query="", console="playstation") == ["Big Five", "Small Five", "%"]
    assert names(query="four", console="playstation") == []                # nor a PS4-only one
    assert names(query="big", console="playstation") == ["Big Five"]        # never a PC-only game
    assert names(query="", console="xbox") == []


def test_my_games_go_by_the_games_console_not_its_controller(tmp_path):
    """Daniel 27 Dec: no other console's games under the console he picked."""
    from voice_helper.games import consoles_for, platform_entry
    assert consoles_for(130, "switch") == ["switch"]              # a Switch 2 plays it, but it is a Switch game
    assert consoles_for(22, "gbc") == ["gbc"] and consoles_for(24, "xbox") == ["gba", "gbasp"]
    assert consoles_for(19, "xbox") == [] and consoles_for(6, "xbox") == []      # SNES and PC games on an Xbox pad
    assert consoles_for(None, "xbox") == ["xbox"]
    store = ProfileStore(tmp_path, DEFAULT)
    plat = platform_entry(19, "Super Nintendo (SNES)", "SNES")
    pid = store.create_for_game("Old Game", {"id": 1, "name": "Old Game"}, plat, plat["controllers"][0])
    row = next(p for p in store.list() if p["id"] == pid)
    assert row["console"] == "xbox" and row["consoles"] == []


def test_pending_games_added_once_leafgreen_copies_firered_words(tmp_path):
    """Daniel 25 Dec: LeafGreen and Super Mario Advance 2 get profiles; nothing existing changes."""
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    store.set_app(rom_games_added=False)
    profiles = store.list()
    for name in ("Pokémon LeafGreen Version", "Super Mario World: Super Mario Advance 2"):   # as on the Surface: none yet
        for p in [p for p in profiles if p.get("game") == name]:
            store.delete(p["id"])
    fr = next(p for p in store.list() if p.get("game") == "Pokémon FireRed Version")
    cfg = store.get(fr["id"])["config"]
    cfg["buttons"]["zoom"] = "A"                       # his own word
    store.save(fr["id"], fr["name"], cfg)
    before = {p["id"]: store.get(p["id"])["config"] for p in store.list()}
    store.ensure()
    after = store.list()
    lg = next(p for p in after if p.get("game") == "Pokémon LeafGreen Version")
    sma = next(p for p in after if p.get("game") == "Super Mario World: Super Mario Advance 2")
    assert store.get(lg["id"])["config"]["buttons"]["zoom"] == "A"
    sc = store.get(sma["id"])["config"]
    assert sc["buttons"]["jump"] == "A" and sc["buttons"]["spin"] == "RIGHT_SHOULDER" and sc["output"]["console"] == "gba"
    assert all(store.get(pid)["config"] == c for pid, c in before.items())   # existing profiles untouched
    store.delete(lg["id"])
    store.ensure()
    assert not any(p.get("game") == "Pokémon LeafGreen Version" for p in store.list())   # a deletion is respected


def test_sma2_run_holds_b_and_reaches_profiles_made_before(tmp_path):
    from voice_helper.config import parse_config
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    sma = next(p for p in store.list() if p.get("game") == "Super Mario World: Super Mario Advance 2")
    cfg = store.get(sma["id"])["config"]
    pc = parse_config(cfg)
    assert pc.mode_for_word("run", "B") == "hold" and pc.mode_for_word("fire", "B") == "tap"
    # As on the Surface: a profile made by build 290 (run taps B), and one where the player changed "run".
    for pid, run in ((sma["id"], "B"), (store.duplicate(sma["id"]), "A")):
        c = store.get(pid)["config"]
        c.pop("word_modes", None)
        c["buttons"]["run"] = run
        store.save(pid, store.get(pid)["name"], c)
    store.set_app(sma2_run_hold=False)
    store.ensure()
    profiles = [p for p in store.list() if p.get("game") == "Super Mario World: Super Mario Advance 2"]
    by_run = {store.get(p["id"])["config"]["buttons"]["run"]: store.get(p["id"])["config"] for p in profiles}
    assert by_run["B"]["word_modes"] == {"run": "hold"}
    assert "run" not in (by_run.get("A", {}).get("word_modes") or {})     # his own change is left alone


def test_a_new_profile_gets_the_name_it_is_given(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    pid = store.list()[0]["id"]
    assert store.get(store.duplicate(pid, "Mom"))["name"] == "Mom"
    assert store.get(store.duplicate(pid))["name"].endswith(" copy")
    with pytest.raises(ConfigError):
        store.duplicate(pid, "  ")
