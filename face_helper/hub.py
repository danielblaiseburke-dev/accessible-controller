"""One camera, many users: the app's play, calibration and recording all read the same feed.

The hub reads the camera in its own thread, keeps the newest picture (as JPEG, with
the face points drawn) for the browser, and hands each frame's measurements to
whoever is listening.
"""

from __future__ import annotations

import queue
import threading
import time


class CameraHub:
    def __init__(self, model: str, camera_settings, draw_points: bool = True):
        self.model = model
        self.camera = camera_settings
        self.draw_points = draw_points
        self.hooks: list = []            # called with (bgr, frame) for every picture, in the hub thread
        self._subs: list[queue.Queue] = []
        self._lock = threading.Lock()
        self._jpeg: bytes | None = None
        self._jpeg_seq = 0
        self._stop = threading.Event()
        self.error: str | None = None
        self.fps = 0.0
        self.face_seen = False
        self.highlight = ""              # short text drawn on the picture (e.g. the gesture that fired)
        self._thread = threading.Thread(target=self._run, daemon=True)

    def start(self) -> CameraHub:
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()

    def _run(self) -> None:
        from . import tracker

        last = time.monotonic()
        try:
            for now, frame in tracker.frames(self.model, self.camera, stop=self._stop.is_set, on_image=self._on_image):
                dt = now - last
                last = now
                if dt > 0:
                    self.fps = 0.9 * self.fps + 0.1 * (1 / dt)
                self.face_seen = frame is not None
                with self._lock:
                    subs = list(self._subs)
                for q in subs:
                    try:
                        q.put_nowait((now, frame))
                    except queue.Full:   # a slow reader only misses frames, never blocks the camera
                        pass
        except Exception as exc:
            self.error = str(exc)

    def _on_image(self, bgr, frame) -> None:
        for hook in list(self.hooks):
            try:
                hook(bgr, frame)
            except Exception as exc:  # a broken recorder must not stop the camera
                self.error = f"recording: {exc}"
        import cv2

        img = bgr.copy()
        if self.draw_points and frame is not None and frame.landmarks is not None:
            h, w = img.shape[:2]
            for x, y, _z in frame.landmarks[::2]:   # every other point keeps the picture readable
                cv2.circle(img, (int(x * w), int(y * h)), 1, (80, 255, 120), -1)
        if self.highlight:
            cv2.putText(img, self.highlight, (12, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 220, 255), 3)
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 70])
        if ok:
            with self._lock:
                self._jpeg = buf.tobytes()
                self._jpeg_seq += 1

    def latest_jpeg(self) -> tuple[int, bytes | None]:
        with self._lock:
            return self._jpeg_seq, self._jpeg

    def subscribe(self, maxsize: int = 120) -> HubCam:
        q: queue.Queue = queue.Queue(maxsize=maxsize)
        with self._lock:
            self._subs.append(q)
        return HubCam(self, q)

    def _unsubscribe(self, q) -> None:
        with self._lock:
            if q in self._subs:
                self._subs.remove(q)


class HubCam:
    """Looks like the command-line Camera (iterate, record, wait, hooks, label)."""

    def __init__(self, hub: CameraHub, q: queue.Queue):
        self.hub = hub
        self._q = q
        self.hooks = _HookList(hub)
        self.label = ""
        self.cancelled = threading.Event()

    def __iter__(self):
        while not self.cancelled.is_set():
            try:
                yield self._q.get(timeout=0.5)
            except queue.Empty:
                if self.hub.error:
                    raise RuntimeError(self.hub.error)
        raise _Cancelled()

    def record(self, seconds: float):
        end = time.monotonic() + seconds
        out = []
        for now, frame in self:
            if frame is not None:
                out.append(frame)
            if now >= end:
                break
        return out

    def wait(self, seconds: float) -> None:
        self.record(seconds)

    def close(self) -> None:
        self.cancelled.set()
        self.hooks.clear()
        self.hub._unsubscribe(self._q)


class _Cancelled(Exception):
    """Raised inside a running job when the app stops it."""


class _HookList(list):
    """Hooks added through a HubCam are attached to the hub, and removed when it closes."""

    def __init__(self, hub):
        super().__init__()
        self._hub = hub

    def append(self, hook) -> None:
        super().append(hook)
        self._hub.hooks.append(hook)

    def clear(self) -> None:
        for h in self:
            if h in self._hub.hooks:
                self._hub.hooks.remove(h)
        super().clear()
