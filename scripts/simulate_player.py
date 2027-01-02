"""Play the controller check without a person: spoken audio and a drawn face go through the real Everplay.

    python scripts/simulate_player.py path/to/canonical_face_model.obj

Only the two devices are replaced: the microphone hears words spoken by the computer's own voice, the
camera sees scripts/drawn_face.py. Everything after them is the real thing: the speech model, the face
model, calibration, the Echoes of Wisdom profile, and the controller read the way an emulator reads it.
It can't show: a real microphone or room, a real face or camera, macOS's permission questions, a game.
"""

from __future__ import annotations

import argparse
import queue
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

import numpy as np  # noqa: E402

RATE = 16000
SPELL = {"a": "A.", "b": "B."}      # said as letters


def speak(word: str, folder: Path, voice: str) -> bytes:
    """A word spoken by the computer, as the microphone would deliver it."""
    wav = folder / f"{voice}-{word}.wav"
    if not wav.is_file():
        text = SPELL.get(word, word)
        if shutil.which("say"):
            subprocess.run(["say", "-v", voice, "-o", str(wav), f"--data-format=LEI16@{RATE}", text], check=True)
        else:
            subprocess.run(["espeak-ng", "-v", "en-us", "-s", "140", "-w", str(wav), text], check=True)
    with wave.open(str(wav)) as w:
        sound, rate = np.frombuffer(w.readframes(w.getnframes()), np.int16), w.getframerate()
    if rate != RATE:
        sound = np.interp(np.arange(0, len(sound), rate / RATE), np.arange(len(sound)), sound).astype(np.int16)
    return sound.tobytes()


class Microphone:
    """Stands in for sounddevice.RawInputStream: quiet room noise, and what say() gives it, in real time."""
    sound: queue.Queue = queue.Queue()

    def __init__(self, samplerate, blocksize, callback, **_):
        self.block, self.callback, self.every = blocksize, callback, blocksize / samplerate
        self.on = threading.Event()

    def __enter__(self):
        self.on.set()
        threading.Thread(target=self._run, daemon=True).start()
        return self

    def __exit__(self, *_):
        self.on.clear()

    def _run(self):
        noise, left, at = np.random.default_rng(1), b"", time.monotonic()
        while self.on.is_set():
            if not left and not self.sound.empty():
                left = self.sound.get()
            piece, left = left[:self.block * 2], left[self.block * 2:]
            heard = np.frombuffer(piece.ljust(self.block * 2, b"\0"), np.int16) + noise.normal(0, 25, self.block)
            self.callback(np.clip(heard, -32768, 32767).astype(np.int16).tobytes(), self.block, None, None)
            at += self.every
            time.sleep(max(0, at - time.monotonic()))


class Camera:
    """Stands in for cv2.VideoCapture: the drawn face, moving the way a face does (not in one jump)."""
    face = None
    want: dict = {}
    now: dict = {}

    def __init__(self, *_):
        self.at = time.monotonic()

    def isOpened(self):
        return True

    def set(self, *_):
        return True

    def release(self):
        pass

    def read(self):
        self.at = max(self.at + 1 / 30, time.monotonic() - 1 / 30)
        time.sleep(max(0, self.at - time.monotonic()))
        cls = type(self)
        cls.now = {k: cls.now.get(k, 0) + 0.3 * (cls.want.get(k, 0) - cls.now.get(k, 0)) for k in {*cls.now, *cls.want}}
        return True, cls.face.draw(**cls.now)


MOVES = {"smile_left": {"smile_left": 1}, "smile_right": {"smile_right": 1}, "brows_up": {"brows": 1}, "pucker": {"pucker": 1}}


def calibrate(engine) -> None:
    """The app's own calibration, with the face doing what each line asks."""
    tell = engine.face._say

    def listen(msg) -> None:
        cue = str(msg).strip()
        if cue and not cue.endswith("..."):
            print("    " + cue)
        if "Relax your face" in cue or "Got it" in cue:
            Camera.want = {}
        for name, move in MOVES.items():
            if f"[{name}]" in cue:
                Camera.want = move
        tell(msg)

    engine.face._say = listen
    engine.face.start_job("calibrate")
    end = time.monotonic() + 120
    while engine.face.job and time.monotonic() < end:
        time.sleep(0.05)
    engine.face._say = tell
    Camera.want = {}


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("mesh")
    p.add_argument("--voice", default="Samantha")
    p.add_argument("--model", default=str(ROOT / "models" / "vosk-model-small-en-us-0.15"))
    p.add_argument("--face-only", action="store_true")
    args = p.parse_args()

    import cv2
    import sounddevice
    from drawn_face import DrawnFace

    from voice_helper import pad_check
    from voice_helper.engine import Engine
    from voice_helper.face_input import FaceInput
    from voice_helper.profiles import ProfileStore

    Camera.face, cv2.VideoCapture, sounddevice.RawInputStream = DrawnFace(args.mesh), Camera, Microphone
    tmp = Path(tempfile.mkdtemp())
    store = ProfileStore(tmp / "data", ROOT / "config" / "default.toml")
    store.ensure()
    store._add_switch_games(platform="darwin")
    engine = Engine(store, Path(args.model), tmp / "settings.toml")
    if getattr(engine, "face", None) is None:
        engine.face = FaceInput(engine, ROOT / "models" / "face_landmarker.task")
    engine.load_profile(next(x["id"] for x in store.list() if x["play_on"]))
    reader = pad_check.Reader()

    def say(word: str) -> None:
        Microphone.sound.put(speak(word, tmp, args.voice))

    missed = []
    try:
        if not args.face_only:
            engine.start_listening()
            time.sleep(4)       # the speech model loads
            assert not engine.listen_error, engine.listen_error
            print("Every word of the profile, spoken once:")
            held, press = pad_check.NINTENDO, engine.cfg.buttons
            for word, button in press.items():
                axis = {"LSTICK_UP": (1, 1), "LSTICK_DOWN": (1, -1), "LSTICK_LEFT": (0, -1), "LSTICK_RIGHT": (0, 1)}.get(button)
                say(word)
                ok, saw, end = False, set(), time.monotonic() + 3
                while not ok and time.monotonic() < end:
                    s = reader.read()
                    if s is not None:
                        saw |= s.buttons
                        ok = s.left[axis[0]] * axis[1] > 0.95 if axis else held[button] in s.buttons
                print(f"  [{'OK' if ok else 'not heard'}] {word}" + (f" (the controller showed {', '.join(sorted(saw))})" if not ok and saw else ""))
                missed += [] if ok else [word]
                say("stop")
                time.sleep(1.2)
            print(f"{len(press) - len(missed)} of {len(press)} words pressed the right button.\n")

        reader.close()          # what it read so far must not count later
        print("Calibrating the face:")
        calibrate(engine)
        engine.face.start()
        time.sleep(1.5)
        assert not engine.face.error, engine.face.error
        print(f"Face speed: {engine.face.hub.fps:.0f} pictures a second. {engine.face.notice or ''}\n")

        reader = pad_check.Reader()

        def player(line: str) -> None:
            print(line)
            if " of " not in line:
                if line.strip().startswith("["):
                    Camera.want = {}
                    time.sleep(0.8)
                return
            if "Say" in line:
                say(line.split('"')[1])
            elif "Pucker" in line:
                Camera.want = {"pucker": 1}
                threading.Timer(1, lambda: Camera.want.update(yaw=14)).start()
            elif "Turn" in line:
                Camera.want = {"yaw": 14}
            elif "LEFT corner" in line:
                Camera.want = {"smile_left": 1}
            elif "RIGHT corner" in line:
                Camera.want = {"smile_right": 1}
            elif "eyebrows" in line:
                Camera.want = {"brows": 1}

        more = [pad_check.Step("Pull the RIGHT corner of your mouth up", "Face: half smile presses B", lambda s: "B" in s.buttons, True),
                pad_check.Step("Raise your eyebrows", "Face: eyebrows hold ZL", lambda s: "ZL" in s.buttons, True)]
        steps = [s for s in pad_check.STEPS + more if s.face or not args.face_only]
        results = pad_check.run(reader, steps, wait=8, out=player, find=5) or []
    finally:
        reader.close()
        engine.face.stop_all()
        engine.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
    good = sum(ok for _, ok in results)
    print(f"Controller check: {good} of {len(steps)} arrived.")
    return 0 if results and good == len(results) and len(missed) <= 3 else 1


if __name__ == "__main__":
    sys.exit(main())
