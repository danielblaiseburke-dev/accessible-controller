"""Run the face helper.

    python -m face_helper preview                      # live view of what the camera measures
    python -m face_helper discover                     # make any movement; see which signal tracks it best
    python -m face_helper calibrate --player NAME      # 1 minute: learn this player's movements
    python -m face_helper run --player NAME            # play: face + head -> virtual Xbox pad
    python -m face_helper run --player NAME --voice    # face + head + Stage 1 voice words, one controller
    python -m face_helper run --player NAME --dry-run  # print presses instead

Training add-on (the player's own movement model):
    python -m face_helper record --player NAME --clips 5   # labelled clips with video, sound, face data
    python -m face_helper coach --player NAME              # optional: GPT-6.3 Astra reviews the clips
    python -m face_helper train --player NAME              # train her model on all her clips, locally

Studio (all of the above in a browser window, with live meters and tuning):
    python -m face_helper studio --player NAME [--voice] [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import threading
import time
from pathlib import Path

from .mapping import FaceMapping, MappingError, load_mapping
from .profile import CalibrationError, GestureCalibration, Profile, calibrate_signal, head_neutral, rank_signals
from .signals import LEARNED_PREFIX, Frame


def _base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).parent
    return Path(__file__).resolve().parent.parent


def _safe(player: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "_", player).strip("_") or "player"


def _profile_path(base: Path, player: str) -> Path:
    return base / "profiles" / f"{_safe(player)}.json"


def _model_path(base: Path, player: str) -> Path:
    return base / "profiles" / f"{_safe(player)}.model.npz"


def _sessions(base: Path, player: str) -> list[Path]:
    root = base / "sessions" / _safe(player)
    return sorted(d for d in root.glob("*") if (d / "manifest.json").is_file()) if root.is_dir() else []


# --- recording helpers -----------------------------------------------------------------

class Camera:
    """Keeps one camera + model open and hands out recent frames."""

    def __init__(self, model: str, mapping: FaceMapping, show: bool = False):
        from . import tracker

        self._show = show
        self.hooks = []          # extra per-image callbacks (recording)
        self.label = ""          # shown in the camera window (recording cues)
        self._it = tracker.frames(model, mapping.camera, on_image=self._on_image)

    def _on_image(self, bgr, frame):
        for hook in self.hooks:
            hook(bgr, frame)
        if self._show:
            self._draw(bgr.copy(), frame)

    def _draw(self, bgr, frame):
        import cv2
        if self.label:
            cv2.putText(bgr, self.label, (10, bgr.shape[0] - 20), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 255, 255), 2)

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


def _countdown(cam, text: str, seconds: int = 3, say=print) -> None:
    say(f"\n{text}")
    for i in range(seconds, 0, -1):
        say(f"  {i}...")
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


def cmd_calibrate(cam, mapping: FaceMapping, player: str, path: Path, say=print) -> int:
    say(f"Calibrating '{player}'. Sit as you will when playing, face the camera.")
    _countdown(cam, "Relax your face and look at the middle of the screen. Keep still for 4 seconds.", say=say)
    rest = cam.record(4)
    try:
        profile = Profile(player=player, head_neutral=head_neutral(rest))
    except CalibrationError as exc:
        say(exc)
        return 1
    used: set[str] = set()
    # Signals other gestures are set to use: never borrow those as a fallback.
    reserved = {b.signal for b in mapping.gestures.values()}
    for name, binding in mapping.gestures.items():
        if binding.signal.startswith(LEARNED_PREFIX):
            continue  # comes from the trained model, no calibration needed
        for attempt in (1, 2):
            _countdown(cam, f"[{name}] {binding.prompt}. Do it now and hold it, relax, then do it again.", say=say)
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
                    say(f"  That moved '{ranked[0]}' most, which another gesture uses. If left and right "
                          "look swapped, swap the two signals in config/face.toml.")
                if pick:
                    try:
                        cal = calibrate_signal(pick, rest, active)
                        say(f"  '{binding.signal}' did not move much, but '{pick}' did; using that.")
                    except CalibrationError:
                        cal = None
                if cal is None:
                    say(f"  {exc}")
                    if attempt == 1:
                        say("  Let's try once more, a little bigger.")
                    continue
            if cal.signal in used:
                say(f"  '{cal.signal}' is already used by another gesture; pick a different movement.")
                continue
            profile.gestures[name] = cal
            used.add(cal.signal)
            say(f"  Got it: {cal.signal} rest {cal.neutral:.2f}, full {cal.peak:.2f}, triggers at {cal.on_level:.0%}.")
            break
        else:
            say(f"  Skipped '{name}'. Change its signal in config/face.toml (try 'discover'), then calibrate again.")
    if len(profile.gestures) < sum(not b.signal.startswith(LEARNED_PREFIX) for b in mapping.gestures.values()):
        say("\nSome gestures were skipped, so the profile was NOT saved.")
        return 1
    profile.save(path)
    say(f'\nSaved {path}. Start playing with: run --player "{player}"')
    return 0


def _movements(mapping: FaceMapping, extra: list[str]):
    """Movements to record: every gesture in face.toml, plus --movement name="what to do"."""
    from .clips import Movement
    from .signals import LEARNED_PREFIX as LP

    moves: dict[str, Movement] = {}
    for name, b in mapping.gestures.items():
        key = b.signal[len(LP):] if b.signal.startswith(LP) else name
        moves[key] = Movement(key, b.prompt)
    for item in extra:
        name, _, prompt = item.partition("=")
        name = re.sub(r"[^A-Za-z0-9_]+", "_", name.strip()).strip("_")
        if not name:
            raise SystemExit(f"--movement needs a name, like --movement cheek_twitch=\"Twitch your left cheek\"")
        moves[name] = Movement(name, prompt.strip().strip('"') or name.replace("_", " "))
    return list(moves.values())


def cmd_record(cam: Camera, mapping: FaceMapping, args, base: Path) -> int:
    from .clips import SessionRecorder, clip_length, record_session

    moves = _movements(mapping, args.movement)
    if args.only:
        wanted = set(args.only.split(","))
        moves = [m for m in moves if m.name in wanted]
    if not moves:
        print("No movements to record.", file=sys.stderr)
        return 2
    folder = base / "sessions" / _safe(args.player) / time.strftime("%Y%m%d-%H%M%S")
    rec = SessionRecorder(folder, args.player, mapping.camera.fps)
    cam.hooks.append(rec.on_image)
    total = len(moves) * args.clips
    print(f"Recording {args.clips} clips of each of: {', '.join(m.name for m in moves)}")
    print(f"That's {total} clips of {clip_length():.0f} s, about {total * (clip_length() + 3) / 60:.0f} minutes. "
          "Take a break whenever needed: Ctrl+C stops, and finished clips are kept.")

    def say(msg: str) -> None:
        print(msg, flush=True)
        cam.label = msg.strip().lstrip(">. ").strip()[:40]

    mic = int(args.mic) if args.mic and args.mic.isdigit() else args.mic
    try:
        record_session(cam, rec, moves, args.clips, mic=mic, say=say)
    except KeyboardInterrupt:
        print(f"\nStopped. {len(rec.manifest['clips'])} finished clips kept in {folder}")
    return 0


def cmd_coach(args, base: Path) -> int:
    from . import coach

    sessions = _sessions(base, args.player)
    if args.session:
        sessions = [s for s in sessions if s.name == args.session]
    if not sessions:
        print(f"No recorded sessions for '{args.player}'. Run record first.", file=sys.stderr)
        return 2
    clips = sum(len(json.loads((s / "manifest.json").read_text(encoding="utf-8"))["clips"]) for s in sessions)
    print(f"This sends {clips} recorded clips (video of {args.player}'s face, with sound) to OpenAI "
          f"({args.coach_model}) for review. Each file is deleted from OpenAI after its review. "
          "Live play is never sent.")
    if not args.yes and input("Type yes to continue: ").strip().lower() != "yes":
        print("Nothing sent.")
        return 1
    try:
        client = coach.make_client()
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 3
    for s in sessions:
        print(f"Session {s.name}:")
        report = coach.coach_session(s, client, args.coach_model, redo=args.redo)
        print(f"  Report: {report}")
    print("Next: train --player " + f'"{args.player}"' + " (uses the coach's timings to label the clips).")
    return 0


def cmd_train(args, base: Path) -> int:
    from .learn import train_from_sessions

    sessions = _sessions(base, args.player)
    if not sessions:
        print(f"No recorded sessions for '{args.player}'. Run record first.", file=sys.stderr)
        return 2
    try:
        model, report = train_from_sessions(sessions)
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 1
    path = _model_path(base, args.player)
    model.save(path)
    (path.with_suffix(".report.json")).write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Trained on {report['clips']} clips from {len(sessions)} sessions. Saved {path}")
    if report["movements"]:
        print("\nHow well it works on clips it didn't train on:")
        for move, r in sorted(report["movements"].items()):
            delay = f", about {r['median_delay_s']:.1f} s after the cue" if r["median_delay_s"] is not None else ""
            print(f"  {move:20s} caught {r['hits']} of {r['cues']} ({r['hit_rate']:.0%}){delay}")
        ft = report["false_triggers_per_min"]
        if ft is not None:
            print(f"  False triggers while resting: {ft} per minute")
    else:
        print("(Record at least 4 clips to see how well it works.)")
    print('\nUse a movement in config/face.toml with signal = "learned:<movement name>".')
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

    for name, b in mapping.gestures.items():   # learned movements need no calibration: 0..1 already
        if b.signal.startswith(LEARNED_PREFIX) and name not in profile.gestures:
            profile.gestures[name] = GestureCalibration(b.signal, 0.0, 1.0, 0.6, 0.4)
    try:
        face = FaceController(mapping, profile, pad, log=lambda m: print("  " + m, flush=True))
    except MissingCalibration as exc:
        print(exc, file=sys.stderr)
        return 2

    learned = None
    mpath = _model_path(base, profile.player)
    if any(b.signal.startswith(LEARNED_PREFIX) for b in mapping.gestures.values()):
        from .learn import MovementModel
        if not mpath.is_file():
            print(f"config/face.toml uses learned movements, but there is no trained model at {mpath}. "
                  "Run record and train first.", file=sys.stderr)
            return 2
        learned = MovementModel.load(mpath)

    stop = threading.Event()
    if args.voice:
        t = threading.Thread(target=_voice_loop, args=(args, pad, face, mapping, stop), daemon=True)
        t.start()

    print("Face control on. Ctrl+C to quit." + (" Say 'stop' to let go of everything." if args.voice else ""))
    try:
        for now, frame in cam:
            if learned is not None and frame is not None:
                frame.scores.update(learned.scores_for(frame))
            face.step(frame, now)
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        pad.release_all()
    print("Stopped. All buttons released.")
    return 0


def cmd_studio(args, base: Path, mapping: FaceMapping) -> int:
    from voice_helper.pad import BasePad, PrintPad

    from .studio import Studio, serve, voice_thread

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
    if not Path(args.model).is_file():
        print(f"Face model not found at {args.model}. See docs/STAGE2_SETUP.md.", file=sys.stderr)
        return 4
    studio = Studio(base, mapping, args.model, args.player, pad, args)
    if args.voice:
        threading.Thread(target=voice_thread, args=(studio, args), daemon=True).start()
    serve(studio, args.port, open_browser=not args.no_browser)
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
    p.add_argument("command", choices=["preview", "discover", "calibrate", "run", "record", "coach", "train", "studio", "cameras"])
    p.add_argument("--player", default="player1", help="whose calibration to use or create")
    p.add_argument("--config", default=str(base / "config" / "face.toml"), help="face gestures file")
    p.add_argument("--model", default=str(base / "models" / "face_landmarker.task"), help="MediaPipe face model")
    p.add_argument("--camera", default=None,
                   help="camera number, or a phone app's video address like http://192.168.1.20:4747/video")
    p.add_argument("--show", action="store_true", help="show the camera picture in a window")
    p.add_argument("--dry-run", action="store_true", help="print presses instead of using the virtual pad")
    p.add_argument("--keyboard", action="store_true", help="press keyboard keys instead of a virtual pad")
    p.add_argument("--voice", action="store_true", help="also listen for the Stage 1 voice words")
    p.add_argument("--voice-config", default=str(base / "config" / "default.toml"))
    p.add_argument("--voice-model", default=str(base / "models" / "vosk-model-small-en-us-0.15"))
    p.add_argument("--mic", default=None, help="microphone number or name, with --voice")
    p.add_argument("--top", type=int, default=6, help="preview: how many signals to show")
    p.add_argument("--clips", type=int, default=5, help="record: clips per movement")
    p.add_argument("--movement", action="append", default=[],
                   help='record: extra movement, e.g. --movement cheek_twitch="Twitch your left cheek"')
    p.add_argument("--only", default="", help="record: only these movement names, comma separated")
    p.add_argument("--session", default="", help="coach: only this session folder name")
    p.add_argument("--coach-model", default="gpt-6.3-astra", help="coach: OpenAI model")
    p.add_argument("--yes", action="store_true", help="coach: don't ask before uploading")
    p.add_argument("--redo", action="store_true", help="coach: review clips again even if already reviewed")
    p.add_argument("--port", type=int, default=8765, help="studio: web port on this computer")
    p.add_argument("--no-browser", action="store_true", help="studio: don't open the browser")
    args = p.parse_args(argv)

    try:
        mapping = load_mapping(args.config)
    except (MappingError, OSError) as exc:
        print(f"Problem with {args.config}: {exc}", file=sys.stderr)
        return 2
    if args.command == "cameras":
        from .tracker import list_cameras
        cams = list_cameras()
        if not cams:
            print("No cameras found. Plug in the webcam (or the phone in webcam mode) and try again.")
        for i, w, h in cams:
            print(f"  camera {i}: {w}x{h}")
        print("Use one with --camera <number>, or set [camera] index in the config.")
        return 0
    if args.camera is not None:
        from dataclasses import replace
        cam = str(args.camera)
        new_cam = replace(mapping.camera, url=cam, index=0) if "://" in cam else replace(mapping.camera, index=int(cam), url="")
        mapping = replace(mapping, camera=new_cam)

    if args.command == "coach":
        return cmd_coach(args, base)
    if args.command == "train":
        return cmd_train(args, base)

    if args.command == "studio":
        return cmd_studio(args, base, mapping)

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
        if args.command == "record":
            return cmd_record(cam, mapping, args, base)
        return cmd_run(cam, mapping, profile, args, base)
    except KeyboardInterrupt:
        return 0
    except (FileNotFoundError, RuntimeError) as exc:
        print(exc, file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
