import time

from voice_helper.commands import Hold, ReleaseAll, Repeat, Tap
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


class FakeKeyboard:
    def __init__(self):
        self.log = []

    def press(self, key):
        self.log.append(("press", key))

    def release(self, key):
        self.log.append(("release", key))


def test_keyboard_pad_presses_mapped_keys():
    from voice_helper.pad import KeyboardPad
    kb = FakeKeyboard()
    pad = KeyboardPad({"A": "x", "DPAD_UP": "up"}, tap_ms=20, controller=kb)
    pad.apply(Hold("DPAD_UP"))
    pad.apply(Tap("A"))
    pad.apply(Tap("B"))  # not mapped: ignored
    time.sleep(0.08)
    pad.apply(ReleaseAll())
    assert kb.log == [("press", "up"), ("press", "x"), ("release", "x"), ("release", "up")]


def test_repeat_taps_until_release_all():
    presses = []

    class CountingPad(RecordingPad):
        def _set(self, button, down):
            super()._set(button, down)
            if down:
                presses.append(button)

    pad = CountingPad()
    pad.apply(Hold("DPAD_UP"))
    pad.apply(Repeat("A", 100))
    time.sleep(0.35)
    assert pad.state["DPAD_UP"] is True            # skipping doesn't stop walking
    pad.apply(ReleaseAll())
    count = presses.count("A")
    time.sleep(0.25)
    assert count >= 3 and presses.count("A") == count
    assert pad.state["A"] is False and pad.state["DPAD_UP"] is False


def test_repeat_stops_after_its_count():
    presses = []

    class CountingPad(RecordingPad):
        def _set(self, button, down):
            super()._set(button, down)
            if down:
                presses.append(button)

    pad = CountingPad()
    pad.apply(Repeat("A", 100, 3))
    time.sleep(0.6)
    assert presses == ["A", "A", "A"]
    assert pad.repeating is None


def test_sequence_with_the_same_button_twice_presses_twice():
    presses = []

    class CountingPad(RecordingPad):
        def _set(self, button, down):
            super()._set(button, down)
            if down:
                presses.append(button)

    pad = CountingPad()
    pad.sequence([(("A",), 40), (("A",), 40)])
    time.sleep(0.3)
    assert presses == ["A", "A"]
    assert pad.state["A"] is False
