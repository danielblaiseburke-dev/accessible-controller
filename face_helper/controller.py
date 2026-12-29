"""Glue: each camera frame -> gestures and head stick -> the shared controller.

The same pad object can also receive voice commands, so the game sees one controller.
"""

from __future__ import annotations

import threading

from voice_helper.commands import Hold, Tap
from voice_helper.pad import BasePad

from .gestures import GestureDetector, HeadStick, stick_to_dpad
from .mapping import FACE_BUTTONS, HEAD_CENTER, HEAD_LOOK, FaceMapping
from .profile import Profile
from .signals import Frame, moves_when_talking


class MissingCalibration(ValueError):
    pass


class FaceController:
    def __init__(self, mapping: FaceMapping, profile: Profile, pad: BasePad, log=None):
        missing = [n for n in mapping.gestures if n not in profile.gestures]
        if missing:
            raise MissingCalibration(
                f"Player '{profile.player}' has not calibrated: {', '.join(missing)}. Run calibrate first."
            )
        self.mapping = mapping
        self.pad = pad
        self.log = log or (lambda msg: None)
        self.detectors = {
            n: GestureDetector(b, profile.gestures[n]) for n, b in mapping.gestures.items()
        }
        # Calibration may have picked a different signal than the config named; mute by the real one.
        self._mute = {
            n: (b.mute_while_talking if profile.gestures[n].signal == b.signal
                else moves_when_talking(profile.gestures[n].signal))
            for n, b in mapping.gestures.items()
        }
        self.head = HeadStick(mapping.head, profile.head_neutral) if mapping.head.mode != "off" else None
        self._lock = threading.Lock()
        self._paused = False
        self._talk_until = 0.0
        self._last_face = None
        self._dpad: str | None = None
        self._looking = False      # a HEAD_LOOK gesture is held: the head steers the camera
        self._right = hasattr(pad, "set_right_stick")

    # --- called from the voice thread -------------------------------------------------
    def notice_speech(self, now: float) -> None:
        """Voice is hearing speech: ignore mouth movements for a moment."""
        with self._lock:
            self._talk_until = now + self.mapping.talk_mute_ms / 1000

    def handle_word(self, word: str) -> bool:
        """Pause/resume words. Returns True if the word was one of them."""
        word = word.lower()
        with self._lock:
            if word in self.mapping.pause_words:
                self._paused = True
                self._release_face_inputs()
                self.log("Face control paused. Say '" + self.mapping.resume_words[0] + "' to resume.")
                return True
            if word in self.mapping.resume_words:
                self._paused = False
                self.log("Face control on.")
                return True
        return False

    @property
    def paused(self) -> bool:
        return self._paused

    # --- called for every camera frame ------------------------------------------------
    def step(self, frame: Frame | None, now: float) -> None:
        with self._lock:
            if self._paused:
                return
            if frame is None:
                if self._last_face is not None and (now - self._last_face) * 1000 >= self.mapping.lost_face_ms:
                    self._release_face_inputs()
                    self._last_face = None
                    self.log("Face lost: let go of face buttons and centred the stick.")
                return
            self._last_face = now
            talking = now < self._talk_until
            for name, det in self.detectors.items():
                b = det.binding
                if talking and self._mute[name]:
                    if det.reset() and b.mode == "hold":
                        self.pad.release(b.button)
                    continue
                change = det.update(frame)
                if b.button in FACE_BUTTONS:
                    self._face_button(name, b.button, change)
                    continue
                if change is True:
                    self.log(f"{name} -> {b.button}")
                    self.pad.apply(Hold(b.button) if b.mode == "hold" else Tap(b.button))
                elif change is False and b.mode == "hold":
                    self.pad.release(b.button)
            if self.head is not None:
                self._steer(*self.head.update(frame))

    def _face_button(self, name: str, button: str, change: bool | None) -> None:
        if button == HEAD_LOOK and change is not None:
            self._looking = change
            self.log(f"{name} -> {'look around' if change else 'walk'}")
        elif button == HEAD_CENTER and change is True and self.head is not None:
            if self.head.recenter():
                self.log(f"{name} -> head re-centred")

    def _steer(self, x: float, y: float) -> None:
        """Send the head to the stick it steers now. In 3D games: left stick walks, right stick is the camera."""
        mode = self.mapping.head.mode
        to_camera = (mode == "camera") != self._looking
        if mode == "dpad" and not self._looking:
            self._set_dpad(stick_to_dpad(x, y, self.mapping.head.dpad_level))
            right = (self.head.turn, 0.0)
        elif to_camera:
            if mode == "dpad":
                self._set_dpad(None)
            else:
                self.pad.set_stick(0.0, 0.0)
            right = (x, y)
        else:
            self.pad.set_stick(x, y)
            right = (self.head.turn, 0.0)
        if self._right:
            self.pad.set_right_stick(*right)

    def _set_dpad(self, direction: str | None) -> None:
        if direction == self._dpad:
            return
        if self._dpad:
            self.pad.release(self._dpad)
        if direction:
            self.pad.apply(Hold(direction))
        self._dpad = direction

    def _release_face_inputs(self) -> None:
        for det in self.detectors.values():
            if det.reset() and det.binding.mode == "hold":
                self.pad.release(det.binding.button)
        self._looking = False
        if self.head is not None:
            self.head.center()
            if self.mapping.head.mode == "dpad":
                self._set_dpad(None)
            else:
                self.pad.set_stick(0.0, 0.0)
            if self._right:
                self.pad.set_right_stick(0.0, 0.0)
