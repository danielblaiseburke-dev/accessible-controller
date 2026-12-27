"""--check: confirm every part of the install loads, without a microphone or controller."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

from .config import ConfigError, load_config
from .wordlist import grammar


def run_check(config_path: str, model_path: str, user_path: str | None = None) -> int:
    failures = 0

    def report(name: str, ok: bool, detail: str = "") -> None:
        nonlocal failures
        failures += 0 if ok else 1
        print(f"[{'OK' if ok else 'FAIL'}] {name}" + (f": {detail}" if detail else ""), flush=True)

    vocabulary: list[str] = []
    try:
        cfg = load_config(config_path, user_path)
        vocabulary = cfg.vocabulary
        report("word list", True, f"{len(vocabulary)} words; your settings: {user_path or 'none'}")
    except (ConfigError, OSError) as exc:
        report("word list", False, str(exc))

    try:
        import sounddevice as sd
        devices = sd.query_devices()
        inputs = [d for d in devices if d.get("max_input_channels", 0) > 0]
        report("audio library", True, f"{len(inputs)} microphone(s) found")
    except Exception as exc:
        report("audio library", False, repr(exc))

    try:
        from vosk import KaldiRecognizer, Model, SetLogLevel
        SetLogLevel(-1)
        if not Path(model_path).is_dir():
            raise FileNotFoundError(f"no model folder at {model_path}")
        rec = KaldiRecognizer(Model(str(model_path)), 16000, grammar(vocabulary))
        report("speech model", rec is not None, model_path)
    except Exception as exc:
        report("speech model", False, repr(exc))

    if sys.platform == "win32":
        # Importing vgamepad connects to ViGEmBus, which may not be installed yet, so only
        # check that the library is bundled. A missing driver is reported when playing.
        spec = importlib.util.find_spec("vgamepad")
        report("controller library", spec is not None, "bundled" if spec else "vgamepad missing from the build")

    if getattr(sys, "frozen", False):
        # Reading game controls screens: picture tools and the Claude library must be bundled.
        try:
            import onnxruntime
            report("AI Assist vision", "CPUExecutionProvider" in onnxruntime.get_available_providers(), onnxruntime.__version__)
        except Exception as exc:
            report("AI Assist vision", False, repr(exc))
        try:
            import numpy as np
            from PIL import Image, ImageDraw
            from .progress.reader import Reader
            screen = Image.new("RGB", (240, 160), (20, 30, 90))
            ImageDraw.Draw(screen).text((20, 110), "You got the Gust Jar!", fill=(255, 255, 255), font_size=16)
            reader = Reader(Path(model_path).parent)
            try:
                read = " ".join(reader(np.asarray(screen)))
            finally:
                reader.close()
            report("reading the game's screen", "Gust" in read, read)
        except Exception as exc:
            report("reading the game's screen", False, repr(exc))
        try:
            import anthropic  # noqa: F401
            from PIL import Image, ImageGrab  # noqa: F401
            report("picture reading", True, f"anthropic {anthropic.__version__}")
        except Exception as exc:
            report("picture reading", False, repr(exc))

    # Face and head input: the tracking library and its model must be bundled.
    face_model = Path(model_path).parent / "face_landmarker.task"
    try:
        import mediapipe
        import numpy as np
        from face_helper.tracker import make_landmarker, result_to_frame
        if not face_model.is_file():
            raise FileNotFoundError(f"no face model at {face_model}")
        # Run the model once on a blank picture: proves its native parts load (no camera needed).
        lm = make_landmarker(face_model)
        try:
            res = lm.detect_for_video(mediapipe.Image(image_format=mediapipe.ImageFormat.SRGB,
                                                      data=np.zeros((480, 640, 3), np.uint8)), 0)
            result_to_frame(res, 0.0)
        finally:
            lm.close()
        import cv2
        ok_jpg = cv2.imencode(".jpg", np.zeros((48, 64, 3), np.uint8))[0]
        report("face tracking", bool(ok_jpg), f"mediapipe {mediapipe.__version__}, model runs, camera picture encoder OK")
    except Exception as exc:
        report("face tracking", False, repr(exc))

    print("All checks passed." if failures == 0 else f"{failures} check(s) failed.")
    return 0 if failures == 0 else 1
