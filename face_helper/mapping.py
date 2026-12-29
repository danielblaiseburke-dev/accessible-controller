"""Load and check config/face.toml: which movement presses which button."""

from __future__ import annotations

import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from voice_helper.config import VALID_BUTTONS

from .signals import moves_when_talking, valid_signal


class MappingError(ValueError):
    """config/face.toml has a mistake to fix."""


# Buttons only a face gesture can press. They steer the head, not the game.
HEAD_LOOK = "HEAD_LOOK"        # hold: while held, the head steers the camera (right stick) instead
HEAD_CENTER = "HEAD_CENTER"    # tap: the head's position right now becomes its new resting position
FACE_BUTTONS = {HEAD_LOOK, HEAD_CENTER}
HEAD_MODES = {"stick", "camera", "dpad", "off"}
ROLL_MODES = {"off", "camera"}


@dataclass(frozen=True)
class GestureBinding:
    name: str
    signal: str
    button: str
    mode: str = "tap"            # tap: one press per movement; hold: held while the movement lasts
    prompt: str = ""             # what calibration asks the player to do
    min_ms: int = 80             # movement must last this long (ignores twitches and blinks)
    mute_while_talking: bool = False


@dataclass(frozen=True)
class CameraSettings:
    index: int = 0
    url: str = ""                # a network camera instead, e.g. a phone app's video address
    width: int = 640
    height: int = 480
    fps: int = 30


@dataclass(frozen=True)
class HeadSettings:
    mode: str = "stick"          # stick: left analog stick; camera: right analog stick; dpad; off
    deadzone_deg: float = 5.0    # head movement smaller than this does nothing
    range_deg: float = 15.0      # turning this far past the dead zone = full stick
    smoothing: float = 0.5       # 0 = raw, 0.9 = very smooth but slower
    invert_x: bool = False
    invert_y: bool = False
    dpad_level: float = 0.6      # dpad mode: how far (0..1) before a direction is pressed
    curve: float = 1.0           # 1 = straight; higher = finer control near the middle (3D games)
    roll: str = "off"            # camera: tilting the head (ear to shoulder) turns the camera
    roll_deadzone_deg: float = 6.0
    roll_range_deg: float = 15.0


@dataclass(frozen=True)
class FaceMapping:
    camera: CameraSettings = CameraSettings()
    head: HeadSettings = HeadSettings()
    gestures: dict[str, GestureBinding] = field(default_factory=dict)
    talk_mute_ms: int = 600
    lost_face_ms: int = 300
    pause_words: tuple[str, ...] = ("freeze",)
    resume_words: tuple[str, ...] = ("unfreeze",)


def parse_mapping(data: dict) -> FaceMapping:
    cam = data.get("camera", {})
    camera = CameraSettings(
        index=int(cam.get("index", 0)),
        url=str(cam.get("url", "")),
        width=int(cam.get("width", 640)),
        height=int(cam.get("height", 480)),
        fps=int(cam.get("fps", 30)),
    )
    h = data.get("head", {})
    head = HeadSettings(
        mode=str(h.get("mode", "stick")).lower(),
        deadzone_deg=float(h.get("deadzone_deg", 5.0)),
        range_deg=float(h.get("range_deg", 15.0)),
        smoothing=float(h.get("smoothing", 0.5)),
        invert_x=bool(h.get("invert_x", False)),
        invert_y=bool(h.get("invert_y", False)),
        dpad_level=float(h.get("dpad_level", 0.6)),
        curve=float(h.get("curve", 1.0)),
        roll=str(h.get("roll", "off")).lower(),
        roll_deadzone_deg=float(h.get("roll_deadzone_deg", 6.0)),
        roll_range_deg=float(h.get("roll_range_deg", 15.0)),
    )
    _check_head(head)

    gestures: dict[str, GestureBinding] = {}
    buttons_used: dict[str, str] = {}
    for name, g in data.get("gestures", {}).items():
        signal = str(g.get("signal", ""))
        if not valid_signal(signal):
            raise MappingError(f"Gesture '{name}' uses unknown signal '{signal}'.")
        button = str(g.get("button", "")).upper()
        if button not in VALID_BUTTONS and button not in FACE_BUTTONS:
            raise MappingError(f"Gesture '{name}' presses unknown button '{button}'.")
        mode = str(g.get("mode", "tap")).lower()
        if mode not in {"tap", "hold"}:
            raise MappingError(f"Gesture '{name}': mode must be tap or hold.")
        if button == HEAD_LOOK:
            mode = "hold"            # looking around lasts as long as the movement
        if button == HEAD_CENTER:
            mode = "tap"
        if signal == "head_roll" and head.roll != "off":
            raise MappingError(
                f"Gesture '{name}' uses head_roll, which [head] roll already uses for the camera. "
                "Set [head] roll = \"off\" to use head tilts as buttons."
            )
        if signal in ("head_yaw", "head_pitch") and head.mode != "off":
            raise MappingError(
                f"Gesture '{name}' uses {signal}, which [head] already uses for the stick. "
                "Set [head] mode = \"off\" to use head turns as buttons."
            )
        if button in buttons_used:
            raise MappingError(f"Gestures '{buttons_used[button]}' and '{name}' press the same button.")
        buttons_used[button] = name
        gestures[name] = GestureBinding(
            name=name,
            signal=signal,
            button=button,
            mode=mode,
            prompt=str(g.get("prompt", name.replace("_", " "))),
            min_ms=int(g.get("min_ms", 80)),
            mute_while_talking=bool(g.get("mute_while_talking", moves_when_talking(signal))),
        )

    safety = data.get("safety", {})
    return FaceMapping(
        camera=camera,
        head=head,
        gestures=gestures,
        talk_mute_ms=int(safety.get("talk_mute_ms", 600)),
        lost_face_ms=int(safety.get("lost_face_ms", 300)),
        pause_words=tuple(str(w).lower() for w in safety.get("pause_words", ["freeze"])),
        resume_words=tuple(str(w).lower() for w in safety.get("resume_words", ["unfreeze"])),
    )


def _check_head(head: HeadSettings) -> None:
    if head.mode not in HEAD_MODES:
        raise MappingError("[head] mode must be stick, camera, dpad or off.")
    if head.range_deg <= 0 or head.deadzone_deg < 0:
        raise MappingError("[head] range_deg must be above 0 and deadzone_deg 0 or more.")
    if not 0 <= head.smoothing < 1:
        raise MappingError("[head] smoothing must be from 0 up to (not including) 1.")
    if not 1 <= head.curve <= 3:
        raise MappingError("[head] curve must be from 1 (straight) to 3.")
    if head.roll not in ROLL_MODES:
        raise MappingError("[head] roll must be off or camera.")
    if head.roll_range_deg <= 0 or head.roll_deadzone_deg < 0:
        raise MappingError("[head] roll_range_deg must be above 0 and roll_deadzone_deg 0 or more.")


def load_mapping(path: str | Path) -> FaceMapping:
    with open(path, "rb") as f:
        return parse_mapping(tomllib.load(f))


HEAD_TUNABLE = {"mode": str, "deadzone_deg": float, "range_deg": float, "smoothing": float,
                "invert_x": bool, "invert_y": bool, "dpad_level": float, "curve": float, "roll": str,
                "roll_deadzone_deg": float, "roll_range_deg": float}


def apply_settings(mapping: FaceMapping, settings: dict) -> FaceMapping:
    """A player's saved tuning (from the app) on top of config/face.toml."""
    from dataclasses import replace

    head = settings.get("head", {})
    changes = {k: HEAD_TUNABLE[k](v) for k, v in head.items() if k in HEAD_TUNABLE}
    new_head = replace(mapping.head, **changes)
    try:
        _check_head(new_head)
    except MappingError as exc:
        raise MappingError("Saved head settings are out of range.") from exc
    gestures = dict(mapping.gestures)
    for name, ms in settings.get("min_ms", {}).items():
        if name in gestures:
            gestures[name] = replace(gestures[name], min_ms=max(0, int(ms)))
    return replace(mapping, head=new_head, gestures=gestures)
