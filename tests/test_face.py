import math

import pytest

from face_helper.controller import FaceController, MissingCalibration
from face_helper.gestures import GestureDetector, HeadStick, stick_to_dpad
from face_helper.headpose import matrix_to_angles
from face_helper.mapping import GestureBinding, HeadSettings, MappingError, parse_mapping
from face_helper.profile import (
    CalibrationError, GestureCalibration, Profile, calibrate_signal, head_neutral, rank_signals,
)
from face_helper.signals import Frame
from voice_helper.pad import BasePad


class RecordingPad(BasePad):
    def __init__(self):
        super().__init__(tap_ms=20)
        self.state = {}
        self.log = []

    def _set(self, button, down):
        self.state[button] = down
        self.log.append((button, down))


def frames(signal, values, t0=0.0, dt=1 / 30):
    return [Frame(t=t0 + i * dt, scores={signal: v}) for i, v in enumerate(values)]


# --- head pose ------------------------------------------------------------------------

def rot_y(deg):
    a = math.radians(deg)
    return [[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]]


def rot_x(deg):
    a = math.radians(deg)
    return [[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]]


def test_matrix_to_angles():
    assert matrix_to_angles(rot_y(20))[0] == pytest.approx(20)
    assert matrix_to_angles(rot_x(-10))[1] == pytest.approx(-10)
    assert matrix_to_angles([[1, 0, 0], [0, 1, 0], [0, 0, 1]]) == pytest.approx((0, 0, 0))


# --- calibration ----------------------------------------------------------------------

REST = [0.02, 0.03, 0.01, 0.04, 0.02, 0.03, 0.02, 0.05, 0.02, 0.03]


def test_calibrate_small_movement():
    active = [0.03, 0.15, 0.25, 0.30, 0.28, 0.30, 0.05, 0.27, 0.31, 0.29]
    cal = calibrate_signal("mouthSmileLeft", frames("mouthSmileLeft", REST), frames("mouthSmileLeft", active))
    assert cal.neutral == pytest.approx(0.025, abs=0.01)
    assert 0.25 < cal.peak < 0.32
    assert 0.45 <= cal.on_level <= 0.8
    assert cal.off_level < cal.on_level


def test_calibrate_works_for_a_decreasing_signal():
    rest = [0.6] * 10
    active = [0.6, 0.3, 0.2, 0.2, 0.25, 0.2, 0.2, 0.2]
    cal = calibrate_signal("mouthClose", frames("mouthClose", rest), frames("mouthClose", active))
    assert cal.peak < cal.neutral
    assert cal.level(0.2) == pytest.approx(1.0, abs=0.15)


def test_calibrate_rejects_tiny_movement():
    with pytest.raises(CalibrationError):
        calibrate_signal("browInnerUp", frames("browInnerUp", REST), frames("browInnerUp", [0.05] * 10))


def test_calibrate_rejects_unknown_signal():
    with pytest.raises(CalibrationError):
        calibrate_signal("nope", frames("nope", REST), frames("nope", REST))


def test_rank_signals_finds_the_moving_one():
    rest = [Frame(t=i, scores={"browInnerUp": 0.05 + 0.01 * (i % 2), "jawOpen": 0.02}) for i in range(10)]
    active = [Frame(t=i, scores={"browInnerUp": 0.05, "jawOpen": 0.4}) for i in range(10)]
    assert rank_signals(rest, active)[0][0] == "jawOpen"


def test_profile_round_trip(tmp_path):
    p = Profile("Player One", {"a": GestureCalibration("jawOpen", 0.0, 0.5, 0.5, 0.3)}, (1.0, 2.0, 3.0))
    p.save(tmp_path / "p.json")
    q = Profile.load(tmp_path / "p.json")
    assert q == p


def test_head_neutral():
    rest = [Frame(t=i, yaw=10 + (i % 3), pitch=-5) for i in range(9)]
    assert head_neutral(rest)[:2] == (11.0, -5.0)


# --- gestures -------------------------------------------------------------------------

CAL = GestureCalibration("jawOpen", neutral=0.0, peak=0.4, on_level=0.5, off_level=0.3)


def test_gesture_needs_min_ms_then_turns_off_with_hysteresis():
    det = GestureDetector(GestureBinding("x", "jawOpen", "A", min_ms=60), CAL)
    seq = [0.0, 0.25, 0.25, 0.25, 0.15, 0.15, 0.1]
    out = [det.update(f) for f in frames("jawOpen", seq, dt=0.04)]
    assert out == [None, None, None, True, None, None, False]


def test_short_twitch_is_ignored():
    det = GestureDetector(GestureBinding("x", "jawOpen", "A", min_ms=100), CAL)
    out = [det.update(f) for f in frames("jawOpen", [0.3, 0.0, 0.3, 0.0], dt=0.04)]
    assert True not in out


def test_head_stick_dead_zone_and_range():
    hs = HeadStick(HeadSettings(deadzone_deg=5, range_deg=10, smoothing=0), (2.0, 0.0, 0.0))
    assert hs.update(Frame(t=0, yaw=6)) == (0.0, 0.0)         # 4 deg from neutral: inside dead zone
    assert hs.update(Frame(t=0, yaw=12))[0] == pytest.approx(0.5)
    assert hs.update(Frame(t=0, yaw=-30, pitch=40)) == (-1.0, 1.0)


def test_stick_to_dpad():
    assert stick_to_dpad(0.1, 0.2, 0.6) is None
    assert stick_to_dpad(0.9, 0.3, 0.6) == "DPAD_RIGHT"
    assert stick_to_dpad(0.2, -0.8, 0.6) == "DPAD_DOWN"


# --- mapping file ---------------------------------------------------------------------

def test_default_face_config_loads():
    from face_helper.mapping import load_mapping
    m = load_mapping("config/face.toml")
    assert m.head.mode == "stick"
    assert m.gestures["smile_left"].button == "A"
    assert m.gestures["smile_left"].mute_while_talking is True
    assert m.gestures["brows_up"].mute_while_talking is False


@pytest.mark.parametrize("data", [
    {"gestures": {"g": {"signal": "notAThing", "button": "A"}}},
    {"gestures": {"g": {"signal": "jawOpen", "button": "Z"}}},
    {"gestures": {"g": {"signal": "jawOpen", "button": "A", "mode": "toggle"}}},
    {"gestures": {"g": {"signal": "jawOpen", "button": "A"}, "h": {"signal": "browInnerUp", "button": "A"}}},
    {"gestures": {"g": {"signal": "head_yaw", "button": "A"}}},  # head already drives the stick
    {"head": {"mode": "mouse"}},
])
def test_bad_mapping_is_rejected(data):
    with pytest.raises(MappingError):
        parse_mapping(data)


# --- controller -----------------------------------------------------------------------

def make_controller(head_mode="stick", mode="tap"):
    mapping = parse_mapping({
        "head": {"mode": head_mode, "deadzone_deg": 5, "range_deg": 10, "smoothing": 0},
        "gestures": {"jaw": {"signal": "jawOpen", "button": "A", "mode": mode, "min_ms": 0}},
        "safety": {"talk_mute_ms": 500, "lost_face_ms": 300},
    })
    profile = Profile("p", {"jaw": CAL})
    pad = RecordingPad()
    return FaceController(mapping, profile, pad), pad


def test_controller_needs_calibration():
    mapping = parse_mapping({"gestures": {"jaw": {"signal": "jawOpen", "button": "A"}}})
    with pytest.raises(MissingCalibration):
        FaceController(mapping, Profile("p"), RecordingPad())


def test_gesture_taps_button_and_head_moves_stick():
    face, pad = make_controller()
    face.step(Frame(t=0.0, scores={"jawOpen": 0.4}, yaw=25), 0.0)
    assert pad.log[0] == ("A", True)
    assert pad.stick == (1.0, 0.0)


def test_hold_mode_releases_when_movement_ends():
    face, pad = make_controller(mode="hold")
    face.step(Frame(t=0.0, scores={"jawOpen": 0.4}), 0.0)
    face.step(Frame(t=0.1, scores={"jawOpen": 0.0}), 0.1)
    assert pad.state["A"] is False and pad.log[0] == ("A", True)


def test_mouth_gestures_are_muted_while_talking():
    face, pad = make_controller()
    face.notice_speech(0.0)
    face.step(Frame(t=0.1, scores={"jawOpen": 0.4}), 0.1)
    assert pad.log == []
    face.step(Frame(t=0.7, scores={"jawOpen": 0.4}), 0.7)
    assert pad.log[0] == ("A", True)


def test_losing_the_face_centres_stick_and_lets_go():
    face, pad = make_controller(mode="hold")
    face.step(Frame(t=0.0, scores={"jawOpen": 0.4}, yaw=25), 0.0)
    face.step(None, 0.1)
    assert pad.stick == (1.0, 0.0)  # brief dropout: keep going
    face.step(None, 0.4)
    assert pad.stick == (0.0, 0.0) and pad.state["A"] is False


def test_pause_and_resume_words():
    face, pad = make_controller()
    assert face.handle_word("freeze")
    face.step(Frame(t=0.0, scores={"jawOpen": 0.4}, yaw=25), 0.0)
    assert pad.log == [] and pad.stick == (0.0, 0.0)
    assert face.handle_word("unfreeze")
    assert not face.handle_word("up")
    face.step(Frame(t=0.1, scores={"jawOpen": 0.4}), 0.1)
    assert pad.log[0] == ("A", True)


def test_dpad_head_mode_holds_one_direction():
    face, pad = make_controller(head_mode="dpad")
    face.step(Frame(t=0.0, yaw=25), 0.0)
    face.step(Frame(t=0.1, pitch=-25), 0.1)
    face.step(Frame(t=0.2), 0.2)
    assert ("DPAD_RIGHT", True) in pad.log
    assert pad.state == {"DPAD_RIGHT": False, "DPAD_DOWN": False}


def test_release_all_centres_stick():
    pad = RecordingPad()
    pad.set_stick(0.5, -0.5)
    pad.release_all()
    assert pad.stick == (0.0, 0.0)


def test_mute_follows_the_signal_calibration_chose():
    mapping = parse_mapping({
        "head": {"mode": "off"},
        "gestures": {"brows": {"signal": "browInnerUp", "button": "START", "min_ms": 0}},
    })
    profile = Profile("p", {"brows": CAL})  # calibration chose jawOpen for this player
    pad = RecordingPad()
    face = FaceController(mapping, profile, pad)
    face.notice_speech(0.0)
    face.step(Frame(t=0.1, scores={"jawOpen": 0.4}), 0.1)
    assert pad.log == []


def test_soh_profiles_load():
    from face_helper.mapping import load_mapping
    from voice_helper.config import load_config
    m = load_mapping("config/games/soh_face.toml")
    assert m.gestures["target"].button == "LEFT_TRIGGER" and m.gestures["target"].mode == "hold"
    v = load_config("config/games/soh_voice.toml")
    assert v.buttons["item"] == "RSTICK_DOWN" and v.buttons["talk"] == "A"


def test_apply_settings_overrides_head_and_min_ms():
    from face_helper.mapping import apply_settings, load_mapping
    m = apply_settings(load_mapping("config/face.toml"),
                       {"head": {"deadzone_deg": 8, "mode": "dpad"}, "min_ms": {"brows_up": 300, "nope": 5}})
    assert m.head.deadzone_deg == 8.0 and m.head.mode == "dpad"
    assert m.gestures["brows_up"].min_ms == 300
    with pytest.raises(MappingError):
        apply_settings(m, {"head": {"range_deg": 0}})


def test_profile_keeps_settings(tmp_path):
    p = Profile("p", settings={"head": {"range_deg": 12}})
    p.save(tmp_path / "p.json")
    assert Profile.load(tmp_path / "p.json").settings == {"head": {"range_deg": 12}}


def test_camera_url_in_config():
    m = parse_mapping({"camera": {"url": "http://192.168.1.20:4747/video"}})
    assert m.camera.url.endswith("/video")
