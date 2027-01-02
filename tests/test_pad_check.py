"""The controller check, with the real app engine on the other side and typed words instead of a voice."""

import socket
import threading
import time
from pathlib import Path

from voice_helper.dsu_output import DsuSettings
from voice_helper.engine import Engine
from voice_helper.pad_check import STEPS, Reader, Seen, main, parse_state, run
from voice_helper.profiles import ProfileStore

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_every_step_arrives_from_the_app(tmp_path):
    store = ProfileStore(tmp_path / "data", ROOT / "config" / "default.toml")
    store.ensure()
    store.set_app(auto_listen=False)
    store._add_mac_switch(platform="darwin")
    pid = next(p["id"] for p in store.list() if p["name"] == "Echoes of Wisdom (Astris)")
    prof = store.get(pid)
    port = free_port()
    prof["config"]["dsu"]["port"] = port
    store.save(pid, prof["name"], prof["config"])
    e = Engine(store, tmp_path / "models" / "none", tmp_path / "settings.toml")
    e.load_profile(pid)
    assert e.pad_error is None

    def player(line):       # does what each step asks
        for ask, do in {
            '"a"': lambda: e.type_text("a"), '"jump"': lambda: e.type_text("jump"), '"up"': lambda: e.type_text("up"),
            '"stop"': lambda: e.type_text("stop"), '"target"': lambda: e.type_text("target"),
            "Turn or nod": lambda: e.pad.set_stick(0.4, 0.2), "Tilt your head": lambda: e.pad.set_right_stick(-0.5, 0),
            "half smile": lambda: e.pad.tap("B"),
        }.items():
            if ask in line:
                threading.Timer(0.05, do).start()

    reader = Reader(DsuSettings(port))
    try:
        results = run(reader, STEPS, wait=3, out=player, find=5)
    finally:
        reader.close()
        e.shutdown()
    assert results == [(s.name, True) for s in STEPS]


def test_says_when_everplay_is_not_there(capsys):
    assert main(["--port", str(free_port()), "--find", "0.5"]) == 2
    assert "isn't there" in capsys.readouterr().out


def test_ignores_other_packets_and_tells_head_from_words():
    assert parse_state(b"x" * 100) is None
    head, tilt = STEPS[6].ok, STEPS[7].ok
    assert head(Seen(left=(0.3, 0.0))) and not head(Seen(left=(0.0, 1.0)))
    assert tilt(Seen(right=(0.3, 0.0))) and not tilt(Seen())


def test_the_app_starts_without_looking_up_the_network_name(monkeypatch):
    from voice_helper.app import AppServer

    def slow(*_):
        raise AssertionError("slow on a Mac")

    monkeypatch.setattr(socket, "getfqdn", slow)
    server = AppServer(("127.0.0.1", 0), None)
    assert server.server_port
    server.server_close()
