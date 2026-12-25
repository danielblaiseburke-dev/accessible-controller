"""The app quits when its window is gone, even if the window's connection was left half-open (sleep)."""
import socket
import time

from voice_helper.engine import EventBus


def test_a_window_that_stops_taking_updates_stops_counting(monkeypatch):
    bus = EventBus()
    live, dead = bus.subscribe(), bus.subscribe()
    assert bus.count == 2
    now = time.monotonic()
    monkeypatch.setattr(time, "monotonic", lambda: now + EventBus.STALE_S + 1)
    bus.delivered(live)
    assert bus.count == 1          # the one left over from before the sleep no longer keeps the app open


def test_events_connection_that_never_reads_is_dropped(tmp_path, monkeypatch):
    import threading
    from voice_helper import app as appmod
    from voice_helper.engine import Engine
    from voice_helper.profiles import ProfileStore
    from pathlib import Path
    default = Path(__file__).resolve().parent.parent / "config" / "default.toml"
    store = ProfileStore(tmp_path / "data", default)
    store.set_app(auto_listen=False)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    ready = threading.Event()
    t = threading.Thread(target=appmod.run_app, args=(engine, tmp_path), kwargs={"open_ui": False, "port": 0, "ready": ready}, daemon=True)
    t.start()
    assert ready.wait(10)
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 2048)
    s.connect(("127.0.0.1", ready.port))
    s.sendall(f"GET /api/events?token={ready.token} HTTP/1.1\r\nHost: x\r\n\r\n".encode())
    time.sleep(0.5)
    assert engine.bus.count == 1
    big = {"blob": "x" * 50000}
    for _ in range(400):                  # a window that is asleep: nothing is read, the send buffer fills
        engine.bus.publish("state", big)
    monkeypatch.setattr(type(engine.bus), "STALE_S", 1.0)
    time.sleep(3)
    assert engine.bus.count == 0          # the app would now quit after its grace time
    ready.app.stop()
    s.close()
