import configparser

from voice_helper import emulators

EXISTING = """[ports.qt]
volume=100
[gba.input.SDLB]
keyA=13
keyB=12
axisLeftAxis=-0
[gba.input-profile.78696e70757401000000000000000000]
keyA=9
keyStart=3
[gba.input-profile.030000004c050000c405000000000000]
keyA=1
"""


def read(path):
    cp = configparser.RawConfigParser(interpolation=None)
    cp.optionxform = str
    cp.read(path)
    return cp


def test_writes_virtual_xbox_mapping_and_keeps_the_rest(tmp_path):
    ini = tmp_path / "config.ini"
    ini.write_text(EXISTING)
    assert not emulators.is_set_up(ini)
    r = emulators.write_mapping(ini)
    cp = read(ini)
    assert cp.get("ports.qt", "volume") == "100"
    assert cp.get("gba.input.SDLB", "axisLeftAxis") == "-0"
    assert cp.get("gba.input.SDLB", "keyA") == "0" and cp.get("gba.input.SDLB", "keyStart") == "7"
    assert cp.get("gba.input.SDLB", "hat0Up") == "6"
    assert cp.get("gba.input.SDLC", "keyL") == "9" and cp.get("gba.input.SDLC", "keyUp") == "11"
    # The Xbox-style pad's saved profile is brought in line; a PlayStation pad's is left alone.
    assert cp.get("gba.input-profile.78696e70757401000000000000000000", "keyA") == "0"
    assert cp.get("gb.input.SDLB", "keyA") == "0" and not cp.has_option("gb.input.SDLB", "keyL")
    assert cp.get("gba.input-profile.030000004c050000c405000000000000", "keyA") == "1"
    assert r["profiles"] == ["78696e70757401000000000000000000"]
    assert emulators.is_set_up(ini)
    assert (tmp_path / "config.ini.before-accessible-controller").read_text() == EXISTING
    assert "keyA=0" in ini.read_text()  # no spaces, like mGBA writes it


def test_creates_config_when_missing(tmp_path):
    ini = tmp_path / "mGBA" / "config.ini"
    emulators.write_mapping(ini)
    assert emulators.is_set_up(ini)


def test_finds_appdata_and_portable(tmp_path, monkeypatch):
    monkeypatch.setenv("APPDATA", str(tmp_path / "Roaming"))
    assert emulators.find_config() is None
    portable = tmp_path / "mGBA-0.10.5-win64"
    portable.mkdir()
    (portable / "portable.ini").write_text("")
    assert emulators.find_config([portable]) == portable / "config.ini"
    (tmp_path / "Roaming" / "mGBA").mkdir(parents=True)
    (tmp_path / "Roaming" / "mGBA" / "config.ini").write_text("[ports.qt]\n")
    assert emulators.find_config() == tmp_path / "Roaming" / "mGBA" / "config.ini"
    st = emulators.set_up()
    assert st["done"] and st["found"]
