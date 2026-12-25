"""Head angles from MediaPipe's facial transformation matrix. Pure math, no camera."""

from __future__ import annotations

import math
from collections.abc import Sequence


def matrix_to_angles(m: Sequence[Sequence[float]]) -> tuple[float, float, float]:
    """Returns (yaw, pitch, roll) in degrees from a 4x4 (or 3x3) rotation matrix.

    yaw: turning the head left/right, pitch: nodding up/down, roll: tilting ear to shoulder.
    Signs depend on the camera; calibration records the player's own neutral and
    direction, so the helper never relies on a sign being "right".
    """
    r00, r10, r20 = m[0][0], m[1][0], m[2][0]
    r21, r22 = m[2][1], m[2][2]
    pitch = math.degrees(math.atan2(r21, r22))
    yaw = math.degrees(math.asin(max(-1.0, min(1.0, -r20))))
    roll = math.degrees(math.atan2(r10, r00))
    return yaw, pitch, roll
