import socket
import struct
import time
import zlib
from pathlib import Path

import pytest

from voice_helper.config import ConfigError, load_config, _dsu
from voice_helper.dsu_output import MSG_DATA, MSG_INFO, DsuPad, DsuSettings, packet, parse_request
from voice_helper.profiles import ProfileStore

CONFIG = Path(__file__).resolve().parents[1] / "config"


class Emulator:
    """Asks for the controller the way an emulator does."""

    def __init__(self, port):
        self.to = ("127.0.0.1", port)
        self.s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.s.settimeout(2)

    def ask(self, kind, body):
        raw = bytearray(packet(kind, body, 7))
        raw[:4] = b"DSUC"
        raw[8:12] = bytes(4)
        raw[8:12] = struct.pack("<I", zlib.crc32(bytes(raw)))
        self.s.sendto(bytes(raw), self.to)

    def read(self):
        d = self.s.recv(1024)
        crc = struct.unpack_from("<I", d, 8)[0]
        assert d[:4] == b"DSUS" and zlib.crc32(d[:8] + bytes(4) + d[12:]) == crc
        assert struct.unpack_from("<H", d, 6)[0] == len(d) - 16
        return d

    def until(self, check):
        end = time.time() + 2
        while time.time() < end:
            d = self.read()
            if check(d):
                return d
        raise AssertionError("never seen")


@pytest.fixture
def game():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    pad = DsuPad(60, DsuSettings(port=port))
    emu = Emulator(port)
    yield pad, emu
    pad.close()
    emu.s.close()


def test_info_says_one_controller(game):
    _, emu = game
    emu.ask(MSG_INFO, struct.pack("<i4B", 4, 0, 1, 2, 3))
    got = [emu.read() for _ in range(4)]
    assert all(len(d) == 32 for d in got)
    assert [d[21] for d in got] == [2, 0, 0, 0]


def test_buttons_and_smooth_sticks_arrive(game):
    pad, emu = game
    assert not pad.connected
    emu.ask(MSG_DATA, bytes(8))
    first = emu.read()
    assert len(first) == 100 and first[31] == 1 and list(first[40:44]) == [128] * 4
    assert pad.connected
    pad.set_stick(0.5, -1.0)
    pad.set_right_stick(0.25, 1.0)
    d = emu.until(lambda d: d[43] == 255)
    assert list(d[40:44]) == [192, 1, 160, 255]
    pad.hold("LEFT_TRIGGER")
    d = emu.until(lambda d: d[37])
    assert d[37] == 1 and d[55] == 255
    pad.tap("B")          # right button = Nintendo A, sent as the letter A (bottom)
    d = emu.until(lambda d: d[37] & 64)
    assert d[45 + 4] == 255
    emu.until(lambda d: d[37] == 1)
    pad.release_all()
    emu.until(lambda d: d[37] == 0 and list(d[40:44]) == [128] * 4)


def test_positions_keep_each_button_in_place(game):
    pad, emu = game
    pad.settings = DsuSettings(port=pad.settings.port, face_buttons="positions")
    emu.ask(MSG_DATA, bytes(8))
    pad.hold("B")
    assert emu.until(lambda d: d[37])[37] == 32


def test_damaged_requests_and_a_busy_port(game):
    pad, _ = game
    assert parse_request(b"DSUC" + bytes(30)) is None
    assert parse_request(b"") is None
    with pytest.raises(RuntimeError, match="in use"):
        DsuPad(60, pad.settings)


def test_bad_settings():
    for bad in ({"port": 5}, {"port": "x"}, {"face_buttons": "odd"}):
        with pytest.raises(ConfigError):
            _dsu({"dsu": bad})


def test_echoes_words():
    cfg = load_config(CONFIG / "default.toml", CONFIG / "mac_switch.toml")
    assert cfg.output == "dsu" and cfg.console == "switch"
    assert cfg.buttons["a"] == "B" and cfg.buttons["echo"] == "X" and cfg.buttons["menu"] == "START"
    # every button a word presses also has a key for Ryubing
    assert set(cfg.buttons.values()) <= set(cfg.keyboard)
    assert len(set(cfg.keyboard.values())) == len(cfg.keyboard)


def test_mac_gets_the_echoes_profiles_once(tmp_path, monkeypatch):
    monkeypatch.setattr("sys.platform", "linux")      # a real Mac would add them in ensure()
    store = ProfileStore(tmp_path, CONFIG / "default.toml")
    store.ensure()

    def made():
        return {p["name"]: store.get(p["id"])["config"]["output"]["controller"]
                for p in store.list() if p["name"].startswith("Echoes of Wisdom (")}

    store._add_mac_switch(platform="linux")
    assert made() == {}
    store._add_mac_switch(platform="darwin")
    store._add_mac_switch(platform="darwin")
    assert made() == {"Echoes of Wisdom (Astris)": "dsu", "Echoes of Wisdom (Ryubing)": "keyboard"}
