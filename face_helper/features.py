"""Per-frame feature vectors and training labels for the player's own movement model.

numpy only. Landmarks are normalised so the model learns face shape changes,
not where the face is in the picture or how far away it is.
"""

from __future__ import annotations

import numpy as np

from .signals import BLENDSHAPES

BLEND_NAMES = BLENDSHAPES[1:]            # 51 names (all but _neutral), fixed order
LEFT_EYE_OUTER, RIGHT_EYE_OUTER = 33, 263
NUM_LANDMARKS = 478

# One clip: rest, then the movement twice, with rests between (seconds).
CLIP_SCHEDULE = (("rest", 2.0), ("move", 1.5), ("rest", 2.0), ("move", 1.5), ("rest", 2.0))
REACTION_S = 0.35   # people start a movement a moment after the cue
GUARD_S = 0.25      # frames this close to a change are left out of training


def cue_windows(schedule=CLIP_SCHEDULE) -> list[tuple[float, float]]:
    """[(start, end)] of each 'move' part of a clip, in seconds from the clip start."""
    t, out = 0.0, []
    for kind, length in schedule:
        if kind == "move":
            out.append((t, t + length))
        t += length
    return out


def clip_length(schedule=CLIP_SCHEDULE) -> float:
    return sum(length for _, length in schedule)


def normalise_landmarks(lm: np.ndarray) -> np.ndarray:
    """478 x 3 -> 478 x 2: centred, eye distance = 1, head roll removed."""
    xy = np.asarray(lm, dtype=np.float32)[:, :2]
    left, right = xy[LEFT_EYE_OUTER], xy[RIGHT_EYE_OUTER]
    d = right - left
    scale = float(np.hypot(*d)) or 1.0
    angle = float(np.arctan2(d[1], d[0]))
    c, s = np.cos(-angle), np.sin(-angle)
    rot = np.array([[c, -s], [s, c]], dtype=np.float32)
    centred = (xy - (left + right) / 2) / scale
    return centred @ rot.T


def frame_vector(blend: np.ndarray, head: np.ndarray, lm: np.ndarray | None) -> np.ndarray:
    """51 blendshapes (all but _neutral) + 3 head angles (scaled) + 956 normalised landmark coordinates."""
    lm_part = normalise_landmarks(lm).ravel() if lm is not None else np.zeros(NUM_LANDMARKS * 2, np.float32)
    return np.concatenate([np.asarray(blend, np.float32), np.asarray(head, np.float32) / 30.0, lm_part])


def frame_to_arrays(frame) -> tuple[np.ndarray, np.ndarray, np.ndarray | None]:
    blend = np.array([frame.scores.get(n, 0.0) for n in BLEND_NAMES], dtype=np.float32)
    head = np.array([frame.yaw, frame.pitch, frame.roll], dtype=np.float32)
    return blend, head, frame.landmarks


def labels_for_clip(
    t: np.ndarray,
    windows: list[tuple[float, float]],
    movement: str,
    reaction_s: float = REACTION_S,
    guard_s: float = GUARD_S,
) -> list[str | None]:
    """Label each frame time: the movement, 'rest', or None (unsure, left out).

    `windows` are when the movement was asked for (then shifted by reaction time),
    or when the coach saw it actually happen (then pass reaction_s=0).
    """
    shifted = [(a + reaction_s, b + reaction_s) for a, b in windows]
    out: list[str | None] = []
    for ti in t:
        label: str | None = "rest"
        for a, b in shifted:
            if a + guard_s <= ti <= b - guard_s:
                label = movement
                break
            if a - guard_s < ti < b + guard_s:
                label = None
                break
        out.append(label)
    return out
