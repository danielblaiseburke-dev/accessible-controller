"""Webcam -> MediaPipe Face Landmarker -> Frame (blendshapes + head angles).

Runs on the CPU at 640x480; MediaPipe's face model is small (about 4 MB) and fast
enough for older laptops. Only this file touches the camera and MediaPipe.
"""

from __future__ import annotations

import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path

from .headpose import matrix_to_angles
from .mapping import CameraSettings
from .signals import Frame

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/"
    "face_landmarker/float16/1/face_landmarker.task"
)


def open_camera(cam: CameraSettings):
    import cv2

    if cam.url:
        # A phone app over Wi-Fi (e.g. DroidCam's http://<phone-ip>:4747/video). Adds some delay.
        cap = cv2.VideoCapture(cam.url)
        if not cap.isOpened():
            raise RuntimeError(f"Could not open the camera at {cam.url}. Is the phone app running on the same Wi-Fi?")
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        return cap
    backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY  # DirectShow opens fast on Windows
    cap = cv2.VideoCapture(cam.index, backend)
    if not cap.isOpened():
        raise RuntimeError(f"Could not open camera {cam.index}. Pick another camera, close other apps using it "
                           "(Camera app, Teams, DroidCam's own preview), and check Windows Settings > Privacy & "
                           "security > Camera: 'Let desktop apps access your camera' must be On.")
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, cam.width)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, cam.height)
    cap.set(cv2.CAP_PROP_FPS, cam.fps)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # always the newest frame: less lag
    return cap


def make_landmarker(model_path: str | Path):
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import FaceLandmarker, FaceLandmarkerOptions, RunningMode

    if not Path(model_path).is_file():
        raise FileNotFoundError(
            f"Face model not found at '{model_path}'. Download face_landmarker.task from\n  {MODEL_URL}\n"
            "into the models folder (see docs/STAGE2_SETUP.md)."
        )
    opts = FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        running_mode=RunningMode.VIDEO,
        num_faces=1,
        output_face_blendshapes=True,
        output_facial_transformation_matrixes=True,
    )
    return FaceLandmarker.create_from_options(opts)


def result_to_frame(result, t: float) -> Frame | None:
    if not result.face_blendshapes:
        return None
    scores = {c.category_name: float(c.score) for c in result.face_blendshapes[0]}
    yaw = pitch = roll = 0.0
    if result.facial_transformation_matrixes:
        yaw, pitch, roll = matrix_to_angles(result.facial_transformation_matrixes[0])
    landmarks = None
    if result.face_landmarks:
        import numpy as np
        landmarks = np.array([(p.x, p.y, p.z) for p in result.face_landmarks[0]], dtype=np.float32)
    return Frame(t=t, scores=scores, yaw=yaw, pitch=pitch, roll=roll, landmarks=landmarks)


def frames(
    model_path: str | Path,
    cam: CameraSettings,
    stop: Callable[[], bool] = lambda: False,
    on_image: Callable | None = None,
) -> Iterator[tuple[float, Frame | None]]:
    """Yields (time, Frame) per camera frame; Frame is None when no face is in view."""
    import cv2
    import mediapipe as mp

    landmarker = make_landmarker(model_path)
    try:
        cap = open_camera(cam)
    except Exception:
        landmarker.close()
        raise
    start = time.monotonic()
    last_ms = -1
    try:
        while not stop():
            ok, bgr = cap.read()
            now = time.monotonic()
            if not ok:
                time.sleep(0.01)
                continue
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            ts_ms = max(last_ms + 1, int((now - start) * 1000))  # must always increase
            last_ms = ts_ms
            result = landmarker.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ts_ms)
            frame = result_to_frame(result, now)
            if on_image is not None:
                on_image(bgr, frame)
            yield now, frame
    finally:
        cap.release()
        landmarker.close()


def list_cameras(max_index: int = 6) -> list[tuple[int, int, int]]:
    """(index, width, height) of every camera that opens. A phone used as a webcam shows up here too."""
    try:
        import cv2
    except ImportError:   # no camera library (a source run without it): no cameras, not an error
        return []

    found = []
    backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY
    for i in range(max_index):
        cap = cv2.VideoCapture(i, backend)
        if cap.isOpened():
            ok, img = cap.read()
            if ok and img is not None:
                found.append((i, img.shape[1], img.shape[0]))
        cap.release()
    return found
