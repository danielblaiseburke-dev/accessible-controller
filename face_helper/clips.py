"""Record labelled training clips: video with sound, plus the face data for every frame.

Each session folder (sessions/<player>/<date-time>/) holds, per clip:
  clip_001.mp4        video + microphone sound (for the coach to watch and hear)
  clip_001.npz        per frame: time, 52 blendshapes, head angles, 478 landmarks
and manifest.json, which says which movement each clip asked for and when.
"""

from __future__ import annotations

import json
import subprocess
import threading
import time
import wave
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .features import BLEND_NAMES, CLIP_SCHEDULE, NUM_LANDMARKS, clip_length, cue_windows


@dataclass
class Movement:
    name: str
    prompt: str


@dataclass
class _Clip:
    index: int
    movement: Movement
    t0: float
    video_tmp: Path
    writer: object = None
    frames: int = 0
    t: list = field(default_factory=list)
    blend: list = field(default_factory=list)
    head: list = field(default_factory=list)
    lm: list = field(default_factory=list)
    face: list = field(default_factory=list)


class AudioRecorder:
    """Microphone -> WAV file in the background."""

    def __init__(self, path: Path, device=None, rate: int = 16000):
        self.path, self.device, self.rate = path, device, rate
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.error: Exception | None = None

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _run(self) -> None:
        try:
            import sounddevice as sd
            with wave.open(str(self.path), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(self.rate)
                with sd.RawInputStream(samplerate=self.rate, channels=1, dtype="int16",
                                       device=self.device, blocksize=self.rate // 10) as stream:
                    while not self._stop.is_set():
                        data, _ = stream.read(self.rate // 10)
                        wf.writeframes(bytes(data))
        except Exception as exc:  # no microphone: keep the video, note the problem
            self.error = exc

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2)


def ffmpeg_exe() -> str:
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def mux(video: Path, audio: Path | None, out: Path, speed: float) -> None:
    """Combine video and sound into a small H.264/AAC MP4. `speed` corrects the frame timing."""
    cmd = [ffmpeg_exe(), "-y", "-loglevel", "error", "-itsscale", f"{speed:.5f}", "-i", str(video)]
    if audio is not None and audio.is_file() and audio.stat().st_size > 1000:
        cmd += ["-i", str(audio), "-c:a", "aac", "-b:a", "64k", "-shortest"]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", str(out)]
    subprocess.run(cmd, check=True)


class SessionRecorder:
    """Feeds camera images and face data into the current clip."""

    def __init__(self, folder: Path, player: str, fps: int):
        self.folder = folder
        self.player = player
        self.fps = fps
        self.clip: _Clip | None = None
        self.manifest = {"player": player, "created": time.strftime("%Y-%m-%d %H:%M:%S"),
                         "schedule": [list(s) for s in CLIP_SCHEDULE], "clips": []}
        folder.mkdir(parents=True, exist_ok=True)

    # called by the tracker for every camera image
    def on_image(self, bgr, frame) -> None:
        c = self.clip
        if c is None:
            return
        import cv2
        if c.writer is None:
            h, w = bgr.shape[:2]
            c.writer = cv2.VideoWriter(str(c.video_tmp), cv2.VideoWriter_fourcc(*"MJPG"), self.fps, (w, h))
        c.writer.write(bgr)
        c.frames += 1
        now = time.monotonic()
        c.t.append(now - c.t0)
        if frame is None:
            c.blend.append(np.zeros(len(BLEND_NAMES), np.float32))
            c.head.append(np.zeros(3, np.float32))
            c.lm.append(np.zeros((NUM_LANDMARKS, 3), np.float16))
            c.face.append(False)
        else:
            c.blend.append(np.array([frame.scores.get(n, 0.0) for n in BLEND_NAMES], np.float32))
            c.head.append(np.array([frame.yaw, frame.pitch, frame.roll], np.float32))
            lm = frame.landmarks if frame.landmarks is not None else np.zeros((NUM_LANDMARKS, 3))
            c.lm.append(np.asarray(lm, np.float16))
            c.face.append(frame.landmarks is not None)

    def start_clip(self, movement: Movement) -> None:
        index = len(self.manifest["clips"]) + 1
        self.clip = _Clip(index, movement, time.monotonic(), self.folder / f"clip_{index:03d}.tmp.avi")

    def finish_clip(self, audio: Path | None) -> dict:
        c, self.clip = self.clip, None
        if c is None:
            raise RuntimeError("No clip is being recorded.")
        if c.writer is not None:
            c.writer.release()
        name = f"clip_{c.index:03d}"
        np.savez_compressed(self.folder / f"{name}.npz", t=np.array(c.t, np.float32),
                            blend=np.array(c.blend, np.float32).reshape(-1, len(BLEND_NAMES)),
                            head=np.array(c.head, np.float32).reshape(-1, 3),
                            landmarks=np.array(c.lm, np.float16).reshape(-1, NUM_LANDMARKS, 3),
                            face=np.array(c.face, bool))
        duration = c.t[-1] if c.t else 0.0
        measured_fps = c.frames / duration if duration else self.fps
        if c.frames:
            mux(c.video_tmp, audio, self.folder / f"{name}.mp4", speed=self.fps / measured_fps)
        c.video_tmp.unlink(missing_ok=True)
        if audio is not None:
            audio.unlink(missing_ok=True)
        entry = {
            "video": f"{name}.mp4",
            "features": f"{name}.npz",
            "movement": c.movement.name,
            "prompt": c.movement.prompt,
            "cues": [list(w) for w in cue_windows()],
            "duration_s": round(duration, 2),
            "face_seen": round(float(np.mean(c.face)) if c.face else 0.0, 2),
            "fps": round(measured_fps, 1),
        }
        self.manifest["clips"].append(entry)
        (self.folder / "manifest.json").write_text(json.dumps(self.manifest, indent=2), encoding="utf-8")
        return entry


def record_session(cam_iter, recorder: SessionRecorder, movements: list[Movement], clips_each: int,
                   mic=None, say=print) -> list[dict]:
    """Guides the player through clips_each clips per movement, in rotation (less tiring)."""
    entries = []
    order = [m for _ in range(clips_each) for m in movements]
    for n, movement in enumerate(order, 1):
        say(f"\nClip {n} of {len(order)}: {movement.prompt}")
        say("  Get ready... (relax and look at the screen)")
        _drain(cam_iter, 2.0)
        audio = recorder.folder / f"clip_{n:03d}.wav"
        rec = AudioRecorder(audio, device=mic)
        rec.start()
        recorder.start_clip(movement)
        boundary = recorder.clip.t0   # follow the schedule by the clock, so cues match the labels
        for kind, length in CLIP_SCHEDULE:
            say("  >>> NOW: " + movement.prompt.upper() if kind == "move" else "  ... relax")
            boundary += length
            _drain_until(cam_iter, boundary)
        rec.stop()
        entry = recorder.finish_clip(audio if rec.error is None else None)
        if rec.error is not None:
            say(f"  (no sound recorded: {rec.error})")
        if entry["face_seen"] < 0.8:
            say(f"  Face only seen in {entry['face_seen']:.0%} of this clip; it will count for less.")
        entries.append(entry)
    say(f"\nRecorded {len(entries)} clips in {recorder.folder}")
    return entries


def _drain(cam_iter, seconds: float) -> None:
    _drain_until(cam_iter, time.monotonic() + seconds)


def _drain_until(cam_iter, end: float) -> None:
    for now, _frame in cam_iter:
        if now >= end:
            break


__all__ = ["Movement", "SessionRecorder", "record_session", "clip_length"]
