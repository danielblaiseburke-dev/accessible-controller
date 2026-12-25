"""Super Mario Advance 2 by voice: "run" holds B, a direction joins it, "fire" taps, "stop" lets go."""
from pathlib import Path

from voice_helper.engine import Engine
from voice_helper.profiles import ProfileStore

DEFAULT = Path(__file__).resolve().parent.parent / "config" / "default.toml"


def test_run_then_right_runs_and_stop_releases(tmp_path):
    store = ProfileStore(tmp_path / "data", DEFAULT)
    store.set_app(auto_listen=False)
    e = Engine(store, tmp_path / "no-model", tmp_path / "settings.toml")
    try:
        sma = next(p for p in store.list() if p.get("game") == "Super Mario World: Super Mario Advance 2")
        e.load_profile(sma["id"])
        e.type_text("run")
        assert "B" in e.pad.held
        e.type_text("right")
        assert "B" in e.pad.held                       # still running while moving
        seen = []
        e.pad.listeners.append(lambda down, held: seen.append("B" in down))
        e.type_text("fire")
        import time
        time.sleep(0.4)
        assert False in seen and seen[-1] and "B" in e.pad.held   # let go briefly (a new press: fireball), then running again
        e.type_text("stop")
        assert not e.pad.held and not e.pad.down
    finally:
        e.shutdown()
