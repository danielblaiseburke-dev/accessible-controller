import time

from voice_helper.commands import Hold, ReleaseAll, Tap
from voice_helper.pad import BasePad


class RecordingPad(BasePad):
    def __init__(self):
        super().__init__(tap_ms=20)
        self.state: dict[str, bool] = {}

    def _set(self, button, down):
        self.state[button] = down


def test_tap_presses_then_releases():
    pad = RecordingPad()
    pad.apply(Tap("A"))
    assert pad.state["A"] is True
    time.sleep(0.08)
    assert pad.state["A"] is False


def test_holding_a_new_direction_releases_the_old_one():
    pad = RecordingPad()
    pad.apply(Hold("DPAD_UP"))
    pad.apply(Hold("DPAD_LEFT"))
    assert pad.state == {"DPAD_UP": False, "DPAD_LEFT": True}


def test_tap_does_not_cancel_a_hold_on_the_same_button():
    pad = RecordingPad()
    pad.apply(Hold("DPAD_UP"))
    pad.apply(Tap("DPAD_UP"))
    time.sleep(0.08)
    assert pad.state["DPAD_UP"] is True


def test_release_all():
    pad = RecordingPad()
    pad.apply(Hold("DPAD_UP"))
    pad.apply(ReleaseAll())
    assert pad.state["DPAD_UP"] is False


def test_tapping_another_direction_stops_walking():
    pad = RecordingPad()
    pad.apply(Hold("DPAD_UP"))
    pad.apply(Tap("DPAD_LEFT"))
    assert pad.state["DPAD_UP"] is False
