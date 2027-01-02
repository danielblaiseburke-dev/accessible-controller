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
    end = time.monotonic() + 2      # normally 20 ms, but a busy computer can be late
    while pad.state["A"] and time.monotonic() < end:
        time.sleep(0.005)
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


def _timeline_pad():
    events = []

    class TimelinePad(RecordingPad):
        def _set(self, button, down):
            super()._set(button, down)
            events.append((button, down))
    return TimelinePad(), events


def test_sequence_keeps_walking_into_a_step_that_adds_a_button():
    # Walk right, then right + R (roll): right must not be let go in between, or the walk stops.
    pad, events = _timeline_pad()
    pad.sequence([(("DPAD_RIGHT",), 60), (("DPAD_RIGHT", "RIGHT_SHOULDER"), 60)])
    time.sleep(0.4)
    assert events == [("DPAD_RIGHT", True), ("RIGHT_SHOULDER", True), ("DPAD_RIGHT", False), ("RIGHT_SHOULDER", False)]
    assert not any(pad.state.values())


def test_sequence_same_direction_alone_twice_still_presses_twice():
    pad, events = _timeline_pad()
    pad.sequence([(("DPAD_UP",), 40), (("DPAD_UP",), 40)])
    time.sleep(0.3)
    assert [e for e in events if e[1]] == [("DPAD_UP", True), ("DPAD_UP", True)]


def test_sequence_other_buttons_still_let_go_between_steps():
    pad, events = _timeline_pad()
    pad.sequence([(("A", "DPAD_LEFT"), 40), (("A", "DPAD_LEFT", "B"), 40)])
    time.sleep(0.3)
    downs = [e for e in events if e == ("A", True)]
    assert len(downs) == 2                                    # A pressed twice, as before
    assert [e for e in events if e[0] == "DPAD_LEFT"] == [("DPAD_LEFT", True), ("DPAD_LEFT", False)]


def test_stop_during_a_carried_direction_lets_everything_go():
    pad, events = _timeline_pad()
    pad.sequence([(("DPAD_RIGHT",), 60), (("DPAD_RIGHT", "RIGHT_SHOULDER"), 300)])
    time.sleep(0.12)
    pad.release_all()
    after = len(events)
    time.sleep(0.4)
    assert not any(pad.state.values())
    assert not [e for e in events[after:] if e[1]]          # nothing pressed again after "stop"
