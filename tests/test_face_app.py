"""Face and head as an input of the one app: pad analog stick, profile face settings, SoH preset."""

import json
from pathlib import Path

import pytest

from voice_helper.commands import Hold
from voice_helper.face_input import FACE_DEFAULT, FaceInput, face_section
from voice_helper.pad import BasePad
from voice_helper.profiles import ProfileStore

ROOT = Path(__file__).resolve().parent.parent


class RecordingPad(BasePad):
    def __init__(self):
        super().__init__(tap_ms=20)
        self.state: dict[str, bool] = {}

    def _set(self, button, down):
        self.state[button] = down


def test_head_stick_presses_strongest_direction_on_digital_pads():
    pad = RecordingPad()
    pad.set_stick(0.2, 0.1)
    assert not any(pad.state.values())
    pad.set_stick(0.9, 0.3)
    assert pad.state["LSTICK_RIGHT"] is True
    pad.set_stick(0.1, -0.8)
    assert pad.state["LSTICK_RIGHT"] is False and pad.state["LSTICK_DOWN"] is True
    assert pad.stick == (0.1, -0.8)
    pad.release_all()
    assert pad.stick == (0.0, 0.0) and not any(pad.state.values())


def test_head_stick_does_not_release_a_spoken_hold():
    pad = RecordingPad()
    pad.apply(Hold("LSTICK_UP"))
    pad.set_stick(0.0, 0.9)
    pad.set_stick(0.0, 0.0)
    assert pad.state["LSTICK_UP"] is True


def test_spoken_direction_wins_over_head_on_analog_output():
    pad = RecordingPad()
    pad.set_stick(0.4, 0.0)
    assert pad._left_xy() == (0.4, 0.0)
    pad.apply(Hold("LSTICK_UP"))
    assert pad._left_xy() == (0.0, 1.0)


def test_release_lets_go_of_one_button():
    pad = RecordingPad()
    pad._press("A", True)
    pad.release("A")
    assert pad.state["A"] is False


def test_face_section_fills_defaults_and_keeps_profile_gestures():
    assert face_section({}) == FACE_DEFAULT
    sec = face_section({"face": {"head": {"mode": "dpad"}, "gestures": {"g": {"signal": "jawOpen", "button": "A"}}}})
    assert sec["head"]["mode"] == "dpad" and sec["head"]["deadzone_deg"] == FACE_DEFAULT["head"]["deadzone_deg"]
    assert list(sec["gestures"]) == ["g"]


class FakeEngine:
    def __init__(self, root: Path):
        self.store = ProfileStore(root, ROOT / "config" / "default.toml")
        self.store.ensure()
        self.pad = RecordingPad()
        self.saved = None
        self._load(self.store.app()["active_profile"])

    def _load(self, pid):
        self.profile = {"id": pid, **self.store.get(pid)}

    def save_profile(self, pid, name, config):
        self.saved = config
        self.store.save(pid, name, config)
        self._load(pid)


def test_face_input_settings_mapping_and_saving(tmp_path):
    pytest.importorskip("numpy")
    eng = FakeEngine(tmp_path)
    face = FaceInput(eng, tmp_path / "missing.task")
    assert face.settings() == {"on": False, "camera": 0}
    face.set_settings(camera="http://192.168.1.5:4747/video", junk=1)
    assert json.loads((tmp_path / "face" / "face.json").read_text()) == {"on": False, "camera": "http://192.168.1.5:4747/video"}
    m = face.mapping()
    assert m.camera.url.startswith("http://") and m.head.mode == "stick"

    cfg = face_section({})
    cfg["head"]["mode"] = "dpad"
    face.save_face_config(cfg)
    assert eng.store.get(eng.profile["id"])["config"]["face"]["head"]["mode"] == "dpad"
    with pytest.raises(Exception):
        face.save_face_config({"head": {"mode": "fly"}, "gestures": {}})

    snap = face.snapshot()
    assert snap["available"] is False and snap["calibrated"] is False and snap["running"] is False


def test_ship_of_harkinian_profile_has_face_and_voice(tmp_path):
    store = ProfileStore(tmp_path, ROOT / "config" / "default.toml")
    store.ensure()
    soh = next(p for p in store.list() if p["name"] == "Ship of Harkinian")
    cfg = store.get(soh["id"])["config"]
    assert cfg["buttons"]["target"] == "LEFT_TRIGGER" and "up" not in cfg["buttons"]
    g = cfg["face"]["gestures"]
    assert g["brows_up"]["button"] == "LEFT_TRIGGER" and g["brows_up"]["mode"] == "hold"
    assert g["pucker"]["button"] == "RIGHT_TRIGGER"
    assert cfg["output"]["controller"] == "virtual_xbox"


def test_existing_install_gets_ship_of_harkinian_once(tmp_path):
    store = ProfileStore(tmp_path, ROOT / "config" / "default.toml")
    store.create("Old", "xbox")
    store.ensure()
    soh = [p for p in store.list() if p["name"] == "Ship of Harkinian"]
    assert len(soh) == 1
    store.delete(soh[0]["id"])
    store.ensure()
    assert not any(p["name"] == "Ship of Harkinian" for p in store.list())


class ScriptCam:
    """Fake camera: the first recording is the relaxed face, then one per movement asked for."""

    def __init__(self, moves):
        self.queue = [{}] + [{m: 0.8} for m in moves]

    def wait(self, s):
        pass

    def record(self, s):
        from face_helper.signals import Frame
        boost = self.queue.pop(0) if self.queue else {}
        return [Frame(t=i / 30, scores={"mouthSmileLeft": 0.05 + 0.002 * (i % 3), "mouthPucker": 0.04 + 0.002 * (i % 3),
                                         "browInnerUp": 0.03 + 0.002 * (i % 3), **boost}) for i in range(30)]


def test_calibrating_only_new_movements_keeps_the_others(tmp_path):
    from face_helper.__main__ import cmd_calibrate
    from face_helper.mapping import parse_mapping
    from face_helper.profile import Profile
    path = tmp_path / "cal.json"
    one = parse_mapping({"gestures": {"smile_left": {"signal": "mouthSmileLeft", "button": "A"}}})
    assert cmd_calibrate(ScriptCam(["mouthSmileLeft"]), one, "p", path, say=lambda m: None, app=True) == 0
    two = parse_mapping({"gestures": {"smile_left": {"signal": "mouthSmileLeft", "button": "A"},
                                      "pucker": {"signal": "mouthPucker", "button": "RIGHT_TRIGGER"}}})
    rc = cmd_calibrate(ScriptCam(["mouthPucker"]), two, "p", path, say=lambda m: None,
                       keep=Profile.load(path), only={"pucker"}, app=True)
    assert rc == 0 and set(Profile.load(path).gestures) == {"smile_left", "pucker"}


def test_app_calibration_saves_what_was_clear(tmp_path):
    from face_helper.__main__ import cmd_calibrate
    from face_helper.mapping import parse_mapping
    from face_helper.profile import Profile
    path = tmp_path / "cal.json"
    m = parse_mapping({"gestures": {"smile_left": {"signal": "mouthSmileLeft", "button": "A"},
                                    "brows_up": {"signal": "browInnerUp", "button": "LEFT_TRIGGER"}}})
    # smile is clear; the eyebrows don't move (twice)
    rc = cmd_calibrate(ScriptCam(["mouthSmileLeft", "none", "none"]), m, "p", path, say=lambda x: None, app=True)
    assert rc == 2 and set(Profile.load(path).gestures) == {"smile_left"}
