"""Run the face helper.

    python -m face_helper preview                      # live view of what the camera measures
    python -m face_helper discover                     # make any movement; see which signal tracks it best
    python -m face_helper calibrate --player NAME      # 1 minute: learn this player's movements
    python -m face_helper run --player NAME            # play: face + head -> virtual Xbox pad
    python -m face_helper run --player NAME --voice    # face + head + Stage 1 voice words, one controller
    python -m face_helper run --player NAME --dry-run  # print presses instead
"""

from __future__ import annotations

import argparse
import re
import sys
import threading
import time
from pathlib import Path

from .mapping import FaceMapping, MappingError, load_mapping
from .profile import CalibrationError, Profile, calibrate_signal, head_neutral, rank_signals
from .signals import Frame


def _base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).parent
    return Path(__file__).resolve().parent.parent


def _profile_path(base: Path, player: str) -> Path:
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", player).strip("_") or "player"
    return base / "profiles" / f"{safe}.json"


# --- recording helpers -----------------------------------------------------------------

class Camera:
    """Keeps one camera + model open and hands out recent frames."""

    def __init__(self, model: str, mapping: FaceMapping, show: bool = False):
        from . import tracker

        self._show = show
        self._it = tracker.frames(model, mapping.camera, on_image=self._draw if show else None)

    def _draw(self, bgr, frame):
        import cv2

        label = "face OK" if frame else "NO FACE - move into view"
        cv2.putText(bgr, label, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 0) if frame else (0, 0, 255), 2)
        cv2.imshow("Face helper (camera view)", bgr)
        cv2.waitKey(1)

    def __iter__(self):
        return self._it

    def record(self, seconds: float) -> list[Frame]:
        end = time.monotonic() + seconds
        out = []
        for now, frame in self._it:
            if frame is not None:
                out.append(frame)
            if now >= end:
                break
        return out

    def wait(self, seconds: float) -> None:
        self.record(seconds)  # keep reading so the next recording starts fresh


def _countdown(cam: Camera, text: str, seconds: int = 3) -> None:
    print(f"\n{text}")
    for i in range(seconds, 0, -1):
        print(f"  {i}...", flush=True)
        cam.wait(1)


# --- commands --------------------------------------------------------------------------

def cmd_preview(cam: Camera, top: int) -> int:
    print("Showing the signals that move most. Ctrl+C to stop.")
    rest = cam.record(1.5)
    if not rest:
        print("No face seen. Check the camera and light.")
        return 4
    base = {k: v for k, v in rest[-1].scores.items()}
    last = 0.0
    for now, frame in cam:
        if now - last < 0.2:
            continue
        last = now
        if frame is None:
            print("  (no face)")
            continue
        moved = sorted(frame.scores.items(), key=lambda kv: abs(kv[1] - base.get(kv[0], 0)), reverse=True)[:top]
        bars = "  ".join(f"{k}={v:.2f}" for k, v in moved)
        print(f"yaw={frame.yaw:+5.1f} pitch={frame.pitch:+5.1f} roll={frame.roll:+5.1f} | {bars}", flush=True)
    return 0


def cmd_discover(cam: Camera) -> int:
    _countdown(cam, "Relax and look at the screen. Recording your resting face.")
    rest = cam.record(3)
    _countdown(cam, "Now make the movement you want to use, and hold it. Repeat it 2 or 3 times.")
    active = cam.record(4)
    ranked = rank_signals(rest, active)
    if not ranked:
        print("Nothing changed enough. Try a bigger movement, or move closer to the camera.")
        return 1
    print("\nBest signals for that movement (higher = clearer):")
    for signal, score in ranked:
        print(f"  {signal:20s} {score}")
    print("\nPut the top one as signal = \"...\" for a gesture in config/face.toml, then calibrate.")
    return 0


def cmd_calibrate(cam: Camera, mapping: FaceMapping, player: str, path: Path) -> int:
    print(f"Calibrating '{player}'. Sit as you will when playing, face the camera.")
    _countdown(cam, "Relax your face and look at the middle of the screen. Keep still for 4 seconds.")
    rest = cam.record(4)
    try:
        profile = Profile(player=player, head_neutral=head_neutral(rest))
    except CalibrationError as exc:
        print(exc)
        return 1
    used: set[str] = set()
    # Signals other gestures are set to use: never borrow those as a fallback.
    reserved = {b.signal for b in mapping.gestures.values()}
    for name, binding in mapping.gestures.items():
        for attempt in (1, 2):
            _countdown(cam, f"[{name}] {binding.prompt}. Do it now and hold it, relax, then do it again.")
            active = cam.record(4)
            try:
                cal = calibrate_signal(binding.signal, rest, active)
            except CalibrationError as exc:
                # Maybe this player's version of the movement shows up in a different signal
                # (e.g. left/right mirrored). Use the clearest one that is not taken.
                ranked = [s for s, _ in rank_signals(rest, active) if not s.startswith("head_")]
                pick = next((s for s in ranked if s not in used and s not in reserved), None)
                cal = None
                if ranked and ranked[0] in reserved and ranked[0] != binding.signal:
                    print(f"  That moved '{ranked[0]}' most, which another gesture uses. If left and right "
                          "look swapped, swap the two signals in config/face.toml.")
                if pick:
                    try:
                        cal = calibrate_signal(pick, rest, active)
                        print(f"  '{binding.signal}' did not move much, but '{pick}' did; using that.")
                    except CalibrationError:
                        cal = None
                if cal is None:
                    print(f"  {exc}")
                    if attempt == 1:
                        print("  Let's try once more, a little bigger.")
                    continue
            if cal.signal in used:
                print(f"  '{cal.signal}' is already used by another gesture; pick a different movement.")
                continue
            profile.gestures[name] = cal
            used.add(cal.signal)
            print(f"  Got it: {cal.signal} rest {cal.neutral:.2f}, full {cal.peak:.2f}, triggers at {cal.on_level:.0%}.")
            break
        else:
            print(f"  Skipped '{name}'. Change its signal in config/face.toml (try 'discover'), then calibrate again.")
    if len(profile.gestures) < len(mapping.gestures):
        print("\nSome gestures were skipped, so the profile was NOT saved.")
        return 1
    profile.save(path)
    print(f'\nSaved {path}. Start playing with: run --player "{player}"')
    return 0


def cmd_run(cam: Camera, mapping: FaceMapping, profile: Profile, args, base: Path) -> int:
    from voice_helper.pad import BasePad, PrintPad

    from .controller import FaceController, MissingCalibration

    try:
        if args.dry_run:
            pad: BasePad = PrintPad()
        elif args.keyboard:
            from voice_helper.config import load_config
            from voice_helper.pad import KeyboardPad
            pad = KeyboardPad(load_config(args.voice_config).keyboard)
        else:
            from voice_helper.pad import XboxPad
            pad = XboxPad()
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 3

    try:
        face = FaceController(mapping, profile, pad, log=lambda m: print("  " + m, flush=True))
    except MissingCalibration as exc:
        print(exc, file=sys.stderr)
        return 2

    stop = threading.Event()
    if args.voice:
        t = threading.Thread(target=_voice_loop, args=(args, pad, face, mapping, stop), daemon=True)
        t.start()

    print("Face control on. Ctrl+C to quit." + (" Say 'stop' to let go of everything." if args.voice else ""))
    try:
        for now, frame in cam:
            face.step(frame, now)
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        pad.release_all()
    print("Stopped. All buttons released.")
    return 0


def _voice_loop(args, pad, face, mapping: FaceMapping, stop: threading.Event) -> None:
    """Stage 1 voice words, sharing the same controller, plus the face pause/resume words."""
    from voice_helper.commands import CommandParser, UtteranceTracker
    from voice_helper.config import load_config
    from voice_helper.listener import listen

    cfg = load_config(args.voice_config)
    extra = set(mapping.pause_words) | set(mapping.resume_words)
    vocabulary = sorted(set(cfg.vocabulary) | extra)
    tracker = UtteranceTracker(CommandParser(cfg), cfg.trigger_on_partial)
    seen = 0
    mic = int(args.mic) if args.mic and args.mic.isdigit() else args.mic
    print("Voice on. Words: " + ", ".join(vocabulary), flush=True)
    try:
        for kind, text in listen(args.voice_model, vocabulary, cfg.sample_rate, mic, stop=stop.is_set):
            words = [w for w in text.split() if w != "[unk]"]
            if words:
                face.notice_speech(time.monotonic())
            for w in words[seen:]:
                face.handle_word(w)
            seen = 0 if kind == "final" else max(seen, len(words))
            actions = tracker.partial(text) if kind == "partial" else tracker.final(text)
            for action in actions:
                pad.apply(action)
    except Exception as exc:  # keep face control running if the microphone fails
        print(f"Voice stopped: {exc}", file=sys.stderr, flush=True)


def main(argv: list[str] | None = None) -> int:
    base = _base_dir()
    p = argparse.ArgumentParser(prog="face-helper", description="Play games with face and head movements.")
    p.add_argument("command", choices=["preview", "discover", "calibrate", "run"])
    p.add_argument("--player", default="player1", help="whose calibration to use or create")
    p.add_argument("--config", default=str(base / "config" / "face.toml"), help="face gestures file")
    p.add_argument("--model", default=str(base / "models" / "face_landmarker.task"), help="MediaPipe face model")
    p.add_argument("--camera", type=int, default=None, help="camera number (overrides the config)")
    p.add_argument("--show", action="store_true", help="show the camera picture in a window")
    p.add_argument("--dry-run", action="store_true", help="print presses instead of using the virtual pad")
    p.add_argument("--keyboard", action="store_true", help="press keyboard keys instead of a virtual pad")
    p.add_argument("--voice", action="store_true", help="also listen for the Stage 1 voice words")
    p.add_argument("--voice-config", default=str(base / "config" / "default.toml"))
    p.add_argument("--voice-model", default=str(base / "models" / "vosk-model-small-en-us-0.15"))
    p.add_argument("--mic", default=None, help="microphone number or name, with --voice")
    p.add_argument("--top", type=int, default=6, help="preview: how many signals to show")
    args = p.parse_args(argv)

    try:
        mapping = load_mapping(args.config)
    except (MappingError, OSError) as exc:
        print(f"Problem with {args.config}: {exc}", file=sys.stderr)
        return 2
    if args.camera is not None:
        from dataclasses import replace
        mapping = replace(mapping, camera=replace(mapping.camera, index=args.camera))

    path = _profile_path(base, args.player)
    profile = None
    if args.command == "run":
        if not path.is_file():
            print(f"No calibration for '{args.player}' yet. Run: calibrate --player {args.player}", file=sys.stderr)
            return 2
        profile = Profile.load(path)

    try:
        cam = Camera(args.model, mapping, show=args.show)
        if args.command == "preview":
            return cmd_preview(cam, args.top)
        if args.command == "discover":
            return cmd_discover(cam)
        if args.command == "calibrate":
            return cmd_calibrate(cam, mapping, args.player, path)
        return cmd_run(cam, mapping, profile, args, base)
    except KeyboardInterrupt:
        return 0
    except (FileNotFoundError, RuntimeError) as exc:
        print(exc, file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
