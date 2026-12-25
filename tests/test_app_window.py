"""Opening, reopening and restarting the app: its port, its window, and no cameras while face control is off."""

import json
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from voice_helper import app as app_module
from voice_helper import face_input
from voice_helper.engine import Engine
from voice_helper.profiles import ProfileStore

DEFAULT = Path(__file__).resolve().parent.parent / "config" / "default.toml"


def start(tmp_path, name, port=0, **kwargs):
    root = tmp_path / name
    root.mkdir()
    store = ProfileStore(root, DEFAULT)
    store.set_app(auto_listen=False)
    engine = Engine(store, root / "no-model", root / "settings.toml")
    ready = threading.Event()
    thread = threading.Thread(target=app_module.run_app, args=(engine, root), daemon=True,
                              kwargs={"open_ui": False, "port": port, "ready": ready, **kwargs})
    thread.start()
    return ready, thread


def test_two_copies_cannot_share_a_port(tmp_path):
    ready, thread = start(tmp_path, "one")
    assert ready.wait(10)
    try:
        with pytest.raises(OSError):
            app_module._bind(ready.app, ready.port)
    finally:
        ready.app.stop()
        thread.join(10)


def test_restart_after_an_update_waits_for_the_old_copy(tmp_path):
    old, old_thread = start(tmp_path, "old")
    assert old.wait(10)
    new, new_thread = start(tmp_path, "new", port=old.port, after_update=True)
    try:
        assert not new.wait(1)      # the old copy still has the port
        old.app.stop()
        assert new.wait(10)
        assert new.port == old.port
        page = urllib.request.urlopen(f"http://127.0.0.1:{new.port}/", timeout=5).read().decode()
        assert new.token in page and old.token not in page
        # A page from the old copy is refused, which is what makes it reload itself.
        with pytest.raises(urllib.error.HTTPError) as err:
            urllib.request.urlopen(f"http://127.0.0.1:{new.port}/api/events?token={old.token}", timeout=5)
        assert err.value.code == 403
        assert json.load(urllib.request.urlopen(f"http://127.0.0.1:{new.port}/api/ping", timeout=5))["app"] == app_module.APP_ID
    finally:
        old.app.stop()
        if new.is_set():
            new.app.stop()
        old_thread.join(10)
        new_thread.join(10)


def test_window_after_an_update_opens_only_if_none_reconnects(tmp_path, monkeypatch):
    opened = []
    monkeypatch.setattr(app_module, "open_window", lambda url, root: opened.append(url))
    ready, thread = start(tmp_path, "app")
    assert ready.wait(10)
    try:
        q = ready.app.engine.bus.subscribe()
        app_module._window_after_update(ready.app, "http://x/", wait=0.5)
        assert opened == []
        ready.app.engine.bus.unsubscribe(q)
        begin = time.monotonic()
        app_module._window_after_update(ready.app, "http://x/", wait=0.5)
        assert opened == ["http://x/"] and time.monotonic() - begin >= 0.5
    finally:
        ready.app.stop()
        thread.join(10)


def test_no_camera_is_opened_while_face_control_is_off(tmp_path, monkeypatch):
    from face_helper import tracker
    monkeypatch.setattr(tracker, "list_cameras", lambda *a: pytest.fail("opened the cameras"))
    monkeypatch.setattr(face_input, "PAUSED", True)
    store = ProfileStore(tmp_path, DEFAULT)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    try:
        assert engine.face.cameras() == []
    finally:
        engine.shutdown()


def test_starting_again_shows_the_open_window_instead_of_a_second_one(tmp_path, monkeypatch):
    opened, shown = [], []
    monkeypatch.setattr(app_module, "open_window", lambda url, root: opened.append(url))
    monkeypatch.setattr(app_module, "_existing_instance", lambda: {"app": app_module.APP_ID, "windows": 1})
    monkeypatch.setattr(app_module, "_show_existing_window", lambda: shown.append(1) or True)
    monkeypatch.setattr(app_module, "_bind", lambda *a, **k: (_ for _ in ()).throw(OSError("port in use")))
    store = ProfileStore(tmp_path, DEFAULT)
    engine = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    try:
        assert app_module.run_app(engine, tmp_path, open_ui=True) == 0
        assert shown == [1] and opened == []
        # No window open (closed, app still running): open one.
        monkeypatch.setattr(app_module, "_existing_instance", lambda: {"app": app_module.APP_ID, "windows": 0})
        assert app_module.run_app(engine, tmp_path, open_ui=True) == 0
        assert len(opened) == 1 and shown == [1]
    finally:
        engine.shutdown()
