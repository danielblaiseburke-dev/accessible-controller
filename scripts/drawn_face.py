"""A drawn face that can turn, smile on one side, pucker and raise its eyebrows, for tests without a person.

It is drawn from MediaPipe's own neutral face shape (canonical_face_model.obj, a generic mesh), so nobody's
picture is used. Good enough for the face model to find it and to see which way it moves; it says nothing
about how well a real face is tracked in real light.
"""

from __future__ import annotations

import math
from pathlib import Path

import cv2
import numpy as np

LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
EYES = ([33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
        [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249])
BROWS = ([70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276])
SKIN = np.array([150, 178, 222.0])      # blue, green, red


class DrawnFace:
    def __init__(self, mesh: str | Path, width: int = 640, height: int = 480):
        lines = Path(mesh).read_text().splitlines()
        self.points = np.array([[float(x) for x in s.split()[1:4]] for s in lines if s.startswith("v ")])
        self.faces = np.array([[int(p.split("/")[0]) - 1 for p in s.split()[1:4]] for s in lines if s.startswith("f ")])
        self.w, self.h = width, height

    def _near(self, at: int, size: float) -> np.ndarray:
        d = np.linalg.norm(self.points - self.points[at], axis=1)
        return np.exp(-(d / size) ** 2)[:, None]

    def _shape(self, smile_left: float, smile_right: float, brows: float, pucker: float) -> np.ndarray:
        p = self.points.copy()
        for corner, side, much in ((291, 1, smile_left), (61, -1, smile_right)):    # 291: the person's own left
            p += much * self._near(corner, 1.6) * np.array([0.9 * side, 1.1, -0.3])
        if brows:
            near = np.maximum.reduce([self._near(i, 1.3) for brow in BROWS for i in brow] + [self._near(9, 1.5)])
            p += brows * near * np.array([0, 1.1, 0])
        if pucker:
            mid = (self.points[13] + self.points[14]) / 2
            near = np.exp(-(np.linalg.norm((self.points - mid) * [0.7, 1, 0.6], axis=1) / 2.2) ** 2)[:, None]
            p += pucker * near * ((mid - self.points) * [0.6, -0.15, 0] + [0, 0, 0.9])
        return p

    def draw(self, yaw: float = 0, pitch: float = 0, smile_left: float = 0, smile_right: float = 0,
             brows: float = 0, pucker: float = 0) -> np.ndarray:
        """One picture. yaw > 0: the person turns to their own left; pitch > 0: up. Degrees; the rest 0..1."""
        y, x = math.radians(yaw), math.radians(-pitch)
        turn = (np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
                @ np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]]))
        p = self._shape(smile_left, smile_right, brows, pucker) @ turn.T
        far = 45.0
        scale = self.h * 1.15 / (1 - p[:, 2] / far) / far
        px = np.stack([self.w / 2 + p[:, 0] * scale, self.h * 0.52 - p[:, 1] * scale], axis=1)

        img = np.full((self.h, self.w, 3), (205, 200, 190), np.uint8)
        c = (int(px[:, 0].mean()), int(px[:, 1].mean()))
        r = self.h * 0.21
        cv2.ellipse(img, (self.w // 2, self.h + 40), (int(r * 1.9), int(r * 0.95)), 0, 0, 360, (120, 80, 60), -1)
        cv2.rectangle(img, (self.w // 2 - int(r * .45), c[1]), (self.w // 2 + int(r * .45), self.h - 20), (130, 156, 198), -1)
        cv2.ellipse(img, (c[0], c[1] - int(r * .25)), (int(r * 1.05), int(r * 1.35)), 0, 0, 360, (35, 45, 60), -1)

        a, b, d = (p[self.faces[:, i]] for i in range(3))
        n = np.cross(b - a, d - a)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        light = 0.62 + 0.38 * np.clip(n @ np.array([0.25, 0.45, 0.86]), 0, 1)
        for i in np.argsort((a + b + d)[:, 2]):
            if n[i, 2] > 0:
                cv2.fillConvexPoly(img, np.int32(px[self.faces[i]] * 16), (SKIN * light[i]).tolist(), cv2.LINE_AA, 4)
        img = cv2.GaussianBlur(img, (7, 7), 0)

        def fill(ids, colour):
            cv2.fillPoly(img, [np.int32(px[ids] * 16)], colour, cv2.LINE_AA, 4)

        fill(LIPS, (105, 100, 190))
        cv2.polylines(img, [np.int32(px[INNER[:11]] * 16)], False, (50, 40, 90), 2, cv2.LINE_AA, 4)
        for eye, brow in zip(EYES, BROWS):
            fill(brow, (40, 50, 70))
            fill(eye, (240, 240, 240))
            mid, size = px[eye].mean(axis=0), np.ptp(px[eye][:, 0])
            cv2.circle(img, np.int32(mid), max(2, int(size * .2)), (60, 80, 100), -1, cv2.LINE_AA)
            cv2.circle(img, np.int32(mid), max(1, int(size * .09)), (10, 10, 10), -1, cv2.LINE_AA)
            cv2.polylines(img, [np.int32(px[eye] * 16)], True, (50, 50, 70), 1, cv2.LINE_AA, 4)
        nose = np.int32(px[[98, 327]])
        for q in nose:
            cv2.ellipse(img, q, (4, 2), 0, 0, 360, (70, 85, 130), -1, cv2.LINE_AA)
        return cv2.GaussianBlur(img, (3, 3), 0)
