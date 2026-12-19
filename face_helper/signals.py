"""What the camera measures each frame, and the names of every signal a gesture can use."""

from __future__ import annotations

from dataclasses import dataclass, field

# The 52 face blendshapes MediaPipe Face Landmarker reports, each 0..1.
BLENDSHAPES = (
    "_neutral",
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
    "cheekPuff", "cheekSquintLeft", "cheekSquintRight",
    "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight",
    "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight",
    "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight",
    "eyeWideLeft", "eyeWideRight",
    "jawForward", "jawLeft", "jawOpen", "jawRight",
    "mouthClose", "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight",
    "mouthFunnel", "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight",
    "mouthPressLeft", "mouthPressRight", "mouthPucker", "mouthRight",
    "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper",
    "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight",
    "mouthUpperUpLeft", "mouthUpperUpRight",
    "noseSneerLeft", "noseSneerRight",
)

# Head angles in degrees, from the head pose.
HEAD_SIGNALS = ("head_yaw", "head_pitch", "head_roll")

ALL_SIGNALS = frozenset(BLENDSHAPES[1:]) | frozenset(HEAD_SIGNALS)

# A movement the player's own trained model recognises (see face_helper/learn.py).
LEARNED_PREFIX = "learned:"


def is_learned(signal: str) -> bool:
    return signal.startswith(LEARNED_PREFIX) and len(signal) > len(LEARNED_PREFIX)


def valid_signal(signal: str) -> bool:
    return signal in ALL_SIGNALS or is_learned(signal)

# Signals that move when the player talks; muted briefly while voice hears speech.
TALKING_PREFIXES = ("mouth", "jaw", "cheekPuff")


def moves_when_talking(signal: str) -> bool:
    return signal.startswith(TALKING_PREFIXES)


@dataclass
class Frame:
    """One camera frame's measurements. Head angles in degrees."""

    t: float                                   # seconds, monotonic
    scores: dict[str, float] = field(default_factory=dict)
    yaw: float = 0.0
    pitch: float = 0.0
    roll: float = 0.0
    landmarks: object = None                   # 478 x 3 array (x, y in 0..1 of the image), or None

    def value(self, signal: str) -> float:
        if signal == "head_yaw":
            return self.yaw
        if signal == "head_pitch":
            return self.pitch
        if signal == "head_roll":
            return self.roll
        return self.scores.get(signal, 0.0)
