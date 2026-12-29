"""Turn calibrated measurements into on/off gestures and a stick position. Pure logic."""

from __future__ import annotations

from dataclasses import dataclass

from .mapping import GestureBinding, HeadSettings
from .profile import GestureCalibration
from .signals import Frame


@dataclass
class _State:
    active: bool = False
    since: float | None = None  # when the level first crossed on_level


class GestureDetector:
    """One gesture: turns on above on_level for min_ms, turns off below off_level."""

    def __init__(self, binding: GestureBinding, cal: GestureCalibration):
        self.binding = binding
        self.cal = cal
        self._s = _State()

    @property
    def active(self) -> bool:
        return self._s.active

    def update(self, frame: Frame) -> bool | None:
        """Returns True when the gesture starts, False when it ends, None if no change."""
        level = self.cal.level(frame.value(self.cal.signal))
        s = self._s
        if not s.active:
            if level >= self.cal.on_level:
                if s.since is None:
                    s.since = frame.t
                if (frame.t - s.since) * 1000 >= self.binding.min_ms:
                    s.active, s.since = True, None
                    return True
            else:
                s.since = None
        elif level <= self.cal.off_level:
            s.active = False
            return False
        return None

    def reset(self) -> bool:
        """Forget the gesture (face lost, paused). True if it was on."""
        was = self._s.active
        self._s = _State()
        return was


class HeadStick:
    """Head turn and nod -> stick x, y in -1..1, relative to the player's resting head.
    With [head] roll = "camera", tilting the head also gives a camera turn in -1..1."""

    def __init__(self, settings: HeadSettings, neutral: tuple[float, float, float]):
        self.s = settings
        self.neutral_yaw, self.neutral_pitch = neutral[0], neutral[1]
        self.neutral_roll = neutral[2] if len(neutral) > 2 else 0.0
        self.x = 0.0
        self.y = 0.0
        self.turn = 0.0
        self._last: Frame | None = None

    def _axis(self, delta: float, deadzone: float, span: float) -> float:
        mag = abs(delta) - deadzone
        if mag <= 0:
            return 0.0
        v = min(1.0, mag / span) ** self.s.curve   # a curve gives small head moves fine control
        return v if delta > 0 else -v

    def update(self, frame: Frame) -> tuple[float, float]:
        self._last = frame
        tx = self._axis(frame.yaw - self.neutral_yaw, self.s.deadzone_deg, self.s.range_deg)
        ty = self._axis(frame.pitch - self.neutral_pitch, self.s.deadzone_deg, self.s.range_deg)
        if self.s.invert_x:
            tx = -tx
        if self.s.invert_y:
            ty = -ty
        a = self.s.smoothing
        self.x = a * self.x + (1 - a) * tx
        self.y = a * self.y + (1 - a) * ty
        if self.s.roll == "camera":
            tr = self._axis(frame.roll - self.neutral_roll, self.s.roll_deadzone_deg, self.s.roll_range_deg)
            self.turn = a * self.turn + (1 - a) * (-tr if self.s.invert_x else tr)
            if abs(self.turn) < 0.02:
                self.turn = 0.0
        # Snap tiny leftovers to zero so the character really stops.
        if abs(self.x) < 0.02:
            self.x = 0.0
        if abs(self.y) < 0.02:
            self.y = 0.0
        return self.x, self.y

    def recenter(self) -> bool:
        """The head's position now becomes its resting position (the player shifted in the chair)."""
        if self._last is None:
            return False
        self.neutral_yaw, self.neutral_pitch, self.neutral_roll = self._last.yaw, self._last.pitch, self._last.roll
        self.center()
        return True

    def center(self) -> None:
        self.x = self.y = self.turn = 0.0


def stick_to_dpad(x: float, y: float, level: float) -> str | None:
    """Quha/QuadStick-style 4-way: the stronger axis wins, once past `level`."""
    if max(abs(x), abs(y)) < level:
        return None
    if abs(x) >= abs(y):
        return "DPAD_RIGHT" if x > 0 else "DPAD_LEFT"
    return "DPAD_UP" if y > 0 else "DPAD_DOWN"
