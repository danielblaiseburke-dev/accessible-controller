"""Per-player calibration: what this player's face looks like at rest and at full movement.

Pure math on recorded samples; no camera here, so it is easy to test.
"""

from __future__ import annotations

import json
import statistics
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .signals import ALL_SIGNALS, HEAD_SIGNALS, Frame

# Smallest difference between rest and movement that we trust.
MIN_SEPARATION = {"blendshape": 0.08, "head": 4.0}


class CalibrationError(ValueError):
    """The movement was too small or too close to resting noise to use reliably."""


@dataclass
class GestureCalibration:
    signal: str
    neutral: float      # typical value at rest
    peak: float         # typical value when the player makes the movement
    on_level: float     # 0..1 of the way from neutral to peak that turns the gesture on
    off_level: float    # lower level that turns it off again (stops flicker)

    def level(self, value: float) -> float:
        """0 at rest, 1 at the player's own full movement. Works in either direction."""
        span = self.peak - self.neutral
        return (value - self.neutral) / span if span else 0.0


@dataclass
class Profile:
    player: str
    gestures: dict[str, GestureCalibration] = field(default_factory=dict)
    head_neutral: tuple[float, float, float] = (0.0, 0.0, 0.0)  # yaw, pitch, roll at rest
    version: int = 1
    settings: dict = field(default_factory=dict)  # this player's tuning from the app: {"head": {...}, "min_ms": {...}}

    def save(self, path: str | Path) -> None:
        data = asdict(self)
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_text(json.dumps(data, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: str | Path) -> Profile:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        gestures = {name: GestureCalibration(**g) for name, g in data.get("gestures", {}).items()}
        return cls(
            player=data["player"],
            gestures=gestures,
            head_neutral=tuple(data.get("head_neutral", (0.0, 0.0, 0.0))),
            version=int(data.get("version", 1)),
            settings=dict(data.get("settings", {})),
        )


def _percentile(values: list[float], q: float) -> float:
    s = sorted(values)
    if not s:
        raise CalibrationError("No camera frames were recorded. Is the face in view?")
    k = (len(s) - 1) * q
    lo, hi = int(k), min(int(k) + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (k - lo)


def calibrate_signal(signal: str, rest: list[Frame], active: list[Frame]) -> GestureCalibration:
    """Works out neutral, peak and trigger levels for one signal from two short recordings."""
    if signal not in ALL_SIGNALS:
        raise CalibrationError(f"Unknown signal '{signal}'.")
    rest_v = [f.value(signal) for f in rest]
    act_v = [f.value(signal) for f in active]
    if len(rest_v) < 5 or len(act_v) < 5:
        raise CalibrationError("Too few frames with a face in view. Check the camera and light.")
    neutral = statistics.median(rest_v)
    # Direction: whichever way the movement went on average.
    up = statistics.median(act_v) >= neutral
    peak = _percentile(act_v, 0.85 if up else 0.15)
    span = peak - neutral
    kind = "head" if signal in HEAD_SIGNALS else "blendshape"
    if abs(span) < MIN_SEPARATION[kind]:
        raise CalibrationError(
            f"The movement barely changed '{signal}'. Try a bigger movement, or pick another one."
        )
    # How far resting wobble reaches, as a share of the full movement.
    noise = _percentile(rest_v, 0.95 if up else 0.05)
    noise_level = (noise - neutral) / span
    on_level = min(0.8, max(0.45, noise_level + 0.25))
    if noise_level > 0.6:
        raise CalibrationError(
            f"'{signal}' wobbles almost as much at rest as when moving. Pick another movement."
        )
    off_level = max(noise_level + 0.05, on_level - 0.2)
    return GestureCalibration(signal, round(neutral, 4), round(peak, 4), round(on_level, 3), round(off_level, 3))


def head_neutral(rest: list[Frame]) -> tuple[float, float, float]:
    if not rest:
        raise CalibrationError("No camera frames were recorded. Is the face in view?")
    return (
        round(statistics.median(f.yaw for f in rest), 2),
        round(statistics.median(f.pitch for f in rest), 2),
        round(statistics.median(f.roll for f in rest), 2),
    )


def rank_signals(rest: list[Frame], active: list[Frame], top: int = 5) -> list[tuple[str, float]]:
    """Which signals the player's own movement changed most, relative to resting wobble.

    Used by 'discover': the player makes any movement they can do comfortably,
    and we suggest which measured signal tracks it best.
    """
    scored = []
    for signal in sorted(ALL_SIGNALS):
        rest_v = [f.value(signal) for f in rest]
        act_v = [f.value(signal) for f in active]
        if len(rest_v) < 2 or not act_v:
            continue
        neutral = statistics.median(rest_v)
        spread = statistics.pstdev(rest_v)
        change = abs(statistics.median(act_v) - neutral)
        kind = "head" if signal in HEAD_SIGNALS else "blendshape"
        if change < MIN_SEPARATION[kind]:
            continue
        floor = 1.0 if kind == "head" else 0.01   # don't divide by a near-zero wobble
        scored.append((signal, round(change / max(spread, floor), 2)))
    scored.sort(key=lambda s: s[1], reverse=True)
    return scored[:top]
