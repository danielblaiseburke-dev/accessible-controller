"""My Games from the player's ROM folder, and opening a game in mGBA."""
import os
import time
from pathlib import Path

from voice_helper import roms

SURFACE_FILES = {   # the files on the Surface (names only), with their codes
    "Pokemon - Fire Red Version (U) (V1.1).gba": ("gba", "POKEMON FIRE", "BPRE"),
    "Legend of Zelda, The - The Minish Cap (USA).gba": ("gba", "GBAZELDA MC", "BZME"),
    "Legend of Zelda, The - A Link to the Past & Four Swords (USA).gba": ("gba", "GBAZELDA", "AZLE"),
    "Kirby - Nightmare in Dream Land (USA).gba": ("gba", "KIRBY DREAML", "A7KE"),
    "Legend of Zelda, The - Oracle of Seasons (USA, Australia).gbc": ("gbc", "ZELDA DIN", "AZ7E"),
    "Pokemon - Leaf Green Version (U) (V1.1).gba": ("gba", "POKEMON LEAF", "BPGE"),
    "Super Mario Advance 2 - Super Mario World (USA, Australia).gba": ("gba", "SUPER MARIOC", "AA2E"),
}


def write_rom(path: Path, system: str, title: str, code: str) -> None:
    data = bytearray(0x200)
    if system == "gba":
        data[0xA0:0xA0 + len(title)] = title.encode()
        data[0xAC:0xB0] = code.encode()
    else:
        data[0x134:0x134 + len(title)] = title.encode()
        data[0x13F:0x143] = code.encode()
        data[0x143] = 0x80
    path.write_bytes(bytes(data))


def make_folder(tmp_path):
    folder = tmp_path / "ROM folder, with & and spaces"
    folder.mkdir()
    for name, (system, title, code) in SURFACE_FILES.items():
        write_rom(folder / name, system, title, code)
    return folder


def test_headers_give_title_and_code(tmp_path):
    folder = make_folder(tmp_path)
    by_file = {r["file"]: r for r in roms.scan(folder)}
    assert by_file["Pokemon - Fire Red Version (U) (V1.1).gba"]["code"] == "BPRE"
    gbc = by_file["Legend of Zelda, The - Oracle of Seasons (USA, Australia).gbc"]
    assert gbc["system"] == "gbc" and gbc["code"] == "AZ7E" and gbc["title"] == "ZELDA DIN"


def test_games_match_their_files_and_others_dont(tmp_path):
    found = roms.scan(make_folder(tmp_path))
    pairs = {
        "Pokémon FireRed Version": "Pokemon - Fire Red Version (U) (V1.1).gba",
        "The Legend of Zelda: The Minish Cap": "Legend of Zelda, The - The Minish Cap (USA).gba",
        "The Legend of Zelda: A Link to the Past & Four Swords": "Legend of Zelda, The - A Link to the Past & Four Swords (USA).gba",
        "Kirby: Nightmare in Dream Land": "Kirby - Nightmare in Dream Land (USA).gba",
        "The Legend of Zelda: Oracle of Seasons": "Legend of Zelda, The - Oracle of Seasons (USA, Australia).gbc",
    }
    for game, file in pairs.items():
        assert roms.match(game, found)["file"] == file, game
    for game in ("The Legend of Zelda: Tears of the Kingdom", "Ship of Harkinian", "Kirby & the Amazing Mirror",
                 "The Legend of Zelda: Oracle of Ages", "Pokémon Emerald Version"):
        assert roms.match(game, found) is None, game


def test_a_short_file_name_still_matches_by_its_game_code(tmp_path):
    write_rom(tmp_path / "bpre01.gba", "gba", "POKEMON FIRE", "BPRE")
    assert roms.match("Pokémon FireRed", roms.scan(tmp_path))["file"] == "bpre01.gba"


def test_a_file_linked_by_hand_wins(tmp_path):
    found = roms.scan(make_folder(tmp_path))
    links = {"Super Mario Advance 2 - Super Mario World (USA, Australia).gba": "Super Mario World"}
    assert roms.match("Super Mario World", found, links)["code"] == "AA2E"


def test_library_lists_games_with_files_and_files_without_games(tmp_path):
    folder = make_folder(tmp_path)
    fr = folder / "Pokemon - Fire Red Version (U) (V1.1).gba"
    for n, age in ((1, 300), (4, 10), (5, 100)):
        st = fr.with_suffix(f".ss{n}")
        st.write_bytes(b"x")
        t = time.time() - age
        os.utime(st, (t, t))
    lib = roms.library({"rom_folder": str(folder)}, ["Pokémon FireRed Version", "The Legend of Zelda: Tears of the Kingdom",
                                                     "The Legend of Zelda: The Minish Cap"])
    assert set(lib["games"]) == {"Pokémon FireRed Version", "The Legend of Zelda: The Minish Cap"}
    assert [s["slot"] for s in lib["games"]["Pokémon FireRed Version"]["states"]] == [4, 5, 1]   # newest first
    names = {u["name"] for u in lib["unmatched"]}
    assert "Pokemon: Leaf Green Version" in names and "Super Mario Advance 2: Super Mario World" in names
    assert lib["folder_ok"] and lib["count"] == 7


def test_new_and_removed_files_show_up(tmp_path):
    folder = make_folder(tmp_path)
    roms._cache["key"] = None
    assert roms.match("Pokémon FireRed Version", roms.cached_scan(str(folder), ttl=0))
    (folder / "Pokemon - Fire Red Version (U) (V1.1).gba").unlink()
    assert roms.match("Pokémon FireRed Version", roms.cached_scan(str(folder), ttl=0)) is None


def test_no_folder_means_no_games(tmp_path):
    assert roms.library({}, ["Pokémon FireRed Version"])["games"] == {}
    assert roms.library({"rom_folder": str(tmp_path / "gone")}, ["x"])["folder_ok"] is False


def test_launch_passes_paths_as_separate_arguments(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(roms.subprocess, "Popen", lambda args, **kw: calls.append(args))
    monkeypatch.setattr(roms, "mgba_windows", lambda: [])
    monkeypatch.setattr(roms, "_mgba_process_running", lambda: False)
    rom = {"file": "Legend of Zelda, The - A Link to the Past & Four Swords (USA).gba",
           "path": str(tmp_path / "a b, c & d" / "game.gba"), "title": "GBAZELDA"}
    assert roms.launch(rom, "/x/mGBA.exe", wait=0)["state"] == "launched"
    assert roms.launch(rom, "/x/mGBA.exe", state="/s/game.ss4", wait=0)["state"] == "launched"
    assert calls == [["/x/mGBA.exe", rom["path"]], ["/x/mGBA.exe", "-t", "/s/game.ss4", rom["path"]]]


def test_launch_never_opens_a_second_mgba_over_another_game(monkeypatch):
    calls, fronted = [], []
    monkeypatch.setattr(roms.subprocess, "Popen", lambda args, **kw: calls.append(args))
    monkeypatch.setattr(roms, "bring_to_front", lambda h: fronted.append(h))
    rom = {"file": "Pokemon - Fire Red Version (U) (V1.1).gba", "path": "p", "title": "POKEMON FIRE"}
    monkeypatch.setattr(roms, "mgba_windows", lambda: [(7, "mGBA - Legend of Zelda, The - The Minish Cap (USA)")])
    assert roms.launch(rom, "m", wait=0)["state"] == "other_game_open" and calls == []
    monkeypatch.setattr(roms, "mgba_windows", lambda: [(9, "mGBA - Pokemon - Fire Red Version (U) (V1.1) - 59.7 fps")])
    assert roms.launch(rom, "m", wait=0)["state"] == "already_open" and fronted == [9] and calls == []


def test_choosing_a_game_uses_its_profile_and_opens_it(tmp_path, monkeypatch):
    from voice_helper.app import App
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    default = Path(__file__).resolve().parent.parent / "config" / "default.toml"
    store = ProfileStore(tmp_path / "data", default)
    store.set_app(auto_listen=False)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    folder = make_folder(tmp_path)
    store.set_app(rom_folder=str(folder))
    roms._cache["key"] = None
    games = {p["game"]: p["id"] for p in store.list() if p.get("game")}
    minish = next(g for g in games if "Minish" in g)
    launched = []
    monkeypatch.setattr(roms, "find_mgba", lambda configured=None: "/x/mGBA.exe")
    monkeypatch.setattr(roms, "launch", lambda rom, mgba, state=None, wait=12, **kw: launched.append((rom["code"], state)) or {"state": "launched"})
    try:
        app = App(engine, tmp_path)
        r = app.handle_post("game/launch", {"game": minish, "start": "new"})
        assert r["ok"] and launched == [("BZME", None)]
        assert engine.profile["id"] == games[minish]
        lib = engine.snapshot()["library"]
        assert minish in lib["games"] and not any("Tears" in g for g in lib["games"])
    finally:
        engine.shutdown()



def test_mgba_window_titles_from_its_own_game_list_are_recognised():
    fr = {"file": "Pokemon - Fire Red Version (U) (V1.1).gba", "title": "POKEMON FIRE", "code": "BPRE"}
    lg = {"file": "Pokemon - Leaf Green Version (U) (V1.1).gba", "title": "POKEMON LEAF", "code": "BPGE"}
    title = "mGBA - Pokemon - FireRed Version (USA, Europe) (Rev 1) - 59.7 fps - 0.10.5"
    assert roms.window_shows(title, fr, "Pokémon FireRed Version")
    assert not roms.window_shows(title, lg, "Pokémon LeafGreen Version")
    assert roms.window_shows("mGBA - Pokemon - LeafGreen Version (USA, Europe) (Rev 1)", lg)
    mc = {"file": "Legend of Zelda, The - The Minish Cap (USA).gba", "title": "GBAZELDA MC", "code": "BZME"}
    assert not roms.window_shows(title, mc, "The Legend of Zelda: The Minish Cap")


def _app_with_firered(tmp_path, monkeypatch, windows):
    from voice_helper.app import App
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    default = Path(__file__).resolve().parent.parent / "config" / "default.toml"
    store = ProfileStore(tmp_path / "data", default)
    store.set_app(auto_listen=False, rom_folder=str(make_folder(tmp_path)))
    roms._cache["key"] = None
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    monkeypatch.setattr(roms, "find_mgba", lambda configured=None: "/x/mGBA.exe")
    monkeypatch.setattr(roms, "mgba_windows", lambda: windows)
    monkeypatch.setattr(roms, "_mgba_process_running", lambda: bool(windows))
    monkeypatch.setattr(roms, "bring_to_front", lambda h: None)
    monkeypatch.setattr(roms.subprocess, "Popen", lambda *a, **k: None)
    return App(engine, tmp_path), engine, store


def test_another_game_open_leaves_the_profile_alone(tmp_path, monkeypatch):
    app, engine, store = _app_with_firered(tmp_path, monkeypatch, [(5, "mGBA - Legend of Zelda, The - The Minish Cap (USA)")])
    try:
        fr = next(p["game"] for p in store.list() if p.get("game") and "FireRed" in p["game"])
        before = engine.profile["id"]
        r = app.handle_post("game/launch", {"game": fr, "start": "new"})
        assert r["state"] == "other_game_open" and not r["ok"]
        assert engine.profile["id"] == before
    finally:
        engine.shutdown()


def test_checking_first_says_what_would_happen_and_changes_nothing(tmp_path, monkeypatch):
    """The window asks before it plays the cartridge animation: no game, profile or save is touched."""
    windows = []
    app, engine, store = _app_with_firered(tmp_path, monkeypatch, windows)
    opened = []
    monkeypatch.setattr(roms.subprocess, "Popen", lambda *a, **k: opened.append(a))
    try:
        fr = next(p["game"] for p in store.list() if p.get("game") and "FireRed" in p["game"])
        other = next(p["id"] for p in store.list() if p.get("game") and p["game"] != fr)
        engine.load_profile(other)
        r = app.handle_post("game/launch", {"game": fr, "start": "new", "check": True})
        assert r["ok"] and not opened and engine.profile["id"] == other
        windows.append((5, "mGBA - Legend of Zelda, The - The Minish Cap (USA)"))
        r = app.handle_post("game/launch", {"game": fr, "start": "new", "check": True, "switch": True})
        assert r["state"] == "other_game_open" and not r["ok"]
        assert not opened and engine.profile["id"] == other
    finally:
        engine.shutdown()


def test_firered_already_open_comes_to_the_front_with_the_last_profile_used(tmp_path, monkeypatch):
    app, engine, store = _app_with_firered(tmp_path, monkeypatch,
                                           [(5, "mGBA - Pokemon - FireRed Version (USA, Europe) (Rev 1) - 59.7 fps")])
    try:
        fr = next(p for p in store.list() if p.get("game") and "FireRed" in p["game"])
        game = fr["game"]
        store.duplicate(fr["id"])
        ids = [p["id"] for p in store.list() if p.get("game") == game]
        assert len(ids) >= 2, ids
        engine.load_profile(ids[-1])                  # the player last used this one
        other = next(p["id"] for p in store.list() if p.get("game") and p.get("game") != game)
        engine.load_profile(other)                    # then played something else
        r = app.handle_post("game/launch", {"game": game, "start": "new"})
        assert r["state"] == "already_open" and r["ok"]
        assert engine.profile["id"] == ids[-1]
    finally:
        engine.shutdown()


# ---- save and switch ----------------------------------------------------------------------

FR = "Pokemon - Fire Red Version (U) (V1.1).gba"
FR_TITLE = "mGBA - Pokemon - FireRed Version (USA, Europe) (Rev 1) - 59.7 fps"


def test_switch_slot_never_takes_a_slot_the_player_uses(tmp_path):
    rom_path = tmp_path / FR
    rom_path.write_bytes(b"x")
    rom = {"file": FR, "path": str(rom_path)}
    for n in range(1, 7):                              # FireRed: the player uses slots 1 to 6
        rom_path.with_suffix(f".ss{n}").write_bytes(b"s")
    assert roms.switch_slot(rom) == 9
    rom_path.with_suffix(".ss9").write_bytes(b"s")      # someone else's 9 (not ours): skip it
    assert roms.switch_slot(rom) == 8
    t9 = rom_path.with_suffix(".ss9").stat().st_mtime
    assert roms.switch_slot(rom, ours=9, ours_time=t9) == 9   # our own save from last time: reuse it
    rom_path.with_suffix(".ss8").write_bytes(b"s")
    rom_path.with_suffix(".ss7").write_bytes(b"s")
    assert roms.switch_slot(rom) is None


class FakeMgba:
    """Stands in for mGBA's window: saving writes the state file (if `saves`), closing removes the window."""

    def __init__(self, monkeypatch, rom_path, saves=True, closes=True, front=True):
        self.open, self.keys = True, []
        monkeypatch.setattr(roms, "mgba_windows", lambda: [(42, FR_TITLE)] if self.open else [])
        monkeypatch.setattr(roms, "bring_to_front", lambda h: None)
        monkeypatch.setattr(roms, "_foreground", lambda: 42 if front else 7)
        monkeypatch.setattr(roms, "_mgba_process_running", lambda: self.open)

        def key(slot):
            self.keys.append(slot)
            if saves:
                rom_path.with_suffix(f".ss{slot}").write_bytes(b"state")
        monkeypatch.setattr(roms, "_press_save_key", key)

        def close(h):
            if closes:
                self.open = False
        monkeypatch.setattr(roms, "_ask_to_close", close)


def _switch_app(tmp_path, monkeypatch, **fake):
    from voice_helper.app import App
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    default = Path(__file__).resolve().parent.parent / "config" / "default.toml"
    folder = make_folder(tmp_path)
    for n in range(1, 7):
        (folder / FR).with_suffix(f".ss{n}").write_bytes(b"player's own")
    store = ProfileStore(tmp_path / "data", default)
    store.set_app(auto_listen=False, rom_folder=str(folder))
    roms._cache["key"] = None
    roms._launched.clear()
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    mgba = FakeMgba(monkeypatch, folder / FR, **fake)
    started = []
    monkeypatch.setattr(roms, "find_mgba", lambda configured=None: "/x/mGBA.exe")
    monkeypatch.setattr(roms.subprocess, "Popen", lambda args, **k: started.append(args))
    monkeypatch.setattr(roms.time, "sleep", lambda s: None)
    minish = next(p["game"] for p in store.list() if p.get("game") and "Minish" in p["game"])
    return App(engine, tmp_path), engine, store, mgba, started, minish, folder


def test_save_and_switch_saves_checks_closes_then_opens(tmp_path, monkeypatch):
    app, engine, store, mgba, started, minish, folder = _switch_app(tmp_path, monkeypatch)
    try:
        r = app.handle_post("game/launch", {"game": minish})
        assert r["state"] == "other_game_open" and r["can_switch"] and "FireRed" in r["open_game"]
        assert mgba.keys == [] and mgba.open                         # asking changes nothing
        r = app.handle_post("game/launch", {"game": minish, "switch": True})
        assert r["ok"] and mgba.keys == [9] and not mgba.open
        assert started and started[-1][-1].endswith("The Minish Cap (USA).gba")
        assert all((folder / FR).with_suffix(f".ss{n}").read_bytes() == b"player's own" for n in range(1, 7))
        mine = store.app()["switch_slots"][FR]
        assert mine["slot"] == 9 and mine["time"] == (folder / FR).with_suffix(".ss9").stat().st_mtime
    finally:
        engine.shutdown()


def test_if_mgba_doesnt_save_nothing_is_closed_or_changed(tmp_path, monkeypatch):
    app, engine, store, mgba, started, minish, folder = _switch_app(tmp_path, monkeypatch, saves=False)
    try:
        before = engine.profile["id"]
        monkeypatch.setattr(roms.time, "monotonic", iter(range(0, 10_000, 1)).__next__)
        r = app.handle_post("game/launch", {"game": minish, "switch": True})
        assert not r["ok"] and r["state"] == "switch_failed" and "didn't save" in r["message"]
        assert mgba.open and started == [] and engine.profile["id"] == before
    finally:
        engine.shutdown()


def test_if_mgba_cant_come_to_the_front_nothing_is_pressed(tmp_path, monkeypatch):
    app, engine, store, mgba, started, minish, folder = _switch_app(tmp_path, monkeypatch, front=False)
    try:
        r = app.handle_post("game/launch", {"game": minish, "switch": True})
        assert not r["ok"] and mgba.keys == [] and mgba.open and started == []
    finally:
        engine.shutdown()



def test_a_switch_slot_the_player_has_since_saved_in_is_not_reused(tmp_path):
    rom_path = tmp_path / FR
    rom_path.write_bytes(b"x")
    rom = {"file": FR, "path": str(rom_path)}
    st9 = rom_path.with_suffix(".ss9")
    st9.write_bytes(b"ours")
    os.utime(st9, (1000, 1000))
    assert roms.switch_slot(rom, ours=9, ours_time=1000) == 9         # still the app's own save
    os.utime(st9, (5000, 5000))                                       # the player saved there by hand
    assert roms.switch_slot(rom, ours=9, ours_time=1000) == 8
    assert roms.switch_slot(rom, ours=9, ours_time=None) == 8         # time unknown (older build): not trusted
    st9.unlink()
    assert roms.switch_slot(rom, ours=9, ours_time=1000) == 9         # gone: free again


def test_steering_hands_back_to_the_game_once_it_is_in_front(tmp_path, monkeypatch):
    app, engine, store, mgba, started, minish, folder = _switch_app(tmp_path, monkeypatch)
    try:
        engine.set_app_mode(True)                      # "controller": steering the app by voice
        r = app.handle_post("game/launch", {"game": minish})
        assert not r["ok"] and engine.app_mode         # another game open: stay on the app to hear why
        r = app.handle_post("game/launch", {"game": minish, "switch": True})
        assert r["ok"] and not engine.app_mode         # saved, switched, game in front: words play it
    finally:
        engine.shutdown()


def test_a_failed_save_keeps_steering_on(tmp_path, monkeypatch):
    app, engine, store, mgba, started, minish, folder = _switch_app(tmp_path, monkeypatch, front=False)
    try:
        engine.set_app_mode(True)
        r = app.handle_post("game/launch", {"game": minish, "switch": True})
        assert not r["ok"] and engine.app_mode
    finally:
        engine.shutdown()


def test_choosing_a_profile_keeps_steering_and_sleep_works_while_steering(tmp_path, monkeypatch):
    app, engine, store, mgba, started, minish, folder = _switch_app(tmp_path, monkeypatch)
    try:
        engine.set_app_mode(True)
        other = [p["id"] for p in store.list() if p["id"] != engine.profile["id"]][0]
        engine.load_profile(other)
        assert engine.app_mode                      # page names still work after a profile change
        assert engine.cfg.sleep_word in engine._vocab()
        engine.type_text(engine.cfg.sleep_word)
        assert not engine.app_mode and engine.asleep
    finally:
        engine.shutdown()


def test_all_seven_surface_games_are_ready_and_none_needs_adding(tmp_path):
    from voice_helper.profiles import ProfileStore
    default = Path(__file__).resolve().parent.parent / "config" / "default.toml"
    store = ProfileStore(tmp_path / "data", default)
    store.ensure()
    roms._cache["key"] = None
    lib = roms.library({"rom_folder": str(make_folder(tmp_path))}, [p.get("game") for p in store.list()])
    assert len(lib["games"]) == 7 and lib["unmatched"] == []
    files = {g["file"] for g in lib["games"].values()}
    assert files == set(SURFACE_FILES)          # each file belongs to exactly one game
    assert "Pokemon - Leaf Green Version (U) (V1.1).gba" == lib["games"]["Pokémon LeafGreen Version"]["file"]
