"""Run the voice helper.

    python -m voice_helper                 # listen and drive the virtual Xbox pad
    python -m voice_helper --dry-run       # listen, but only print the presses
    python -m voice_helper --type          # no microphone: type words to test the mapping
    python -m voice_helper --list-mics     # show microphones and their numbers
    python -m voice_helper --check         # check the install without a mic or controller
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from .commands import CommandParser, UtteranceTracker
from .config import ConfigError, load_config
from .pad import BasePad, PrintPad


def _base_dir() -> Path:
    # Next to the .exe when packaged, else the repo root.
    if getattr(sys, "frozen", False):
        return Path(sys.executable).parent
    return Path(__file__).resolve().parent.parent


def main(argv: list[str] | None = None) -> int:
    base = _base_dir()
    p = argparse.ArgumentParser(prog="voice-helper", description="Play games with spoken words.")
    p.add_argument("--config", default=str(base / "config" / "default.toml"), help="word-to-button file")
    p.add_argument("--model", default=str(base / "models" / "vosk-model-small-en-us-0.15"), help="Vosk model folder")
    p.add_argument("--mic", default=None, help="microphone number or name (see --list-mics)")
    p.add_argument("--dry-run", action="store_true", help="print presses instead of using the virtual pad")
    p.add_argument("--type", action="store_true", help="type words instead of speaking (implies --dry-run unless --pad)")
    p.add_argument("--pad", action="store_true", help="with --type, still drive the virtual pad")
    p.add_argument("--keyboard", action="store_true", help="press keyboard keys instead of a virtual Xbox pad (macOS)")
    p.add_argument("--list-mics", action="store_true", help="list microphones and exit")
    p.add_argument("--check", action="store_true", help="check the install (model, audio, controller library) and exit")
    args = p.parse_args(argv)

    if args.check:
        from .selfcheck import run_check
        return run_check(args.config, args.model)

    if args.list_mics:
        from .listener import list_microphones
        print(list_microphones())
        return 0

    try:
        cfg = load_config(args.config)
    except (ConfigError, OSError) as exc:
        print(f"Problem with the mapping file {args.config}: {exc}", file=sys.stderr)
        return 2

    use_print = args.dry_run or (args.type and not args.pad)
    try:
        if use_print:
            pad: BasePad = PrintPad(cfg.tap_ms)
        elif args.keyboard:
            from .pad import KeyboardPad
            pad = KeyboardPad(cfg.keyboard, cfg.tap_ms)
        else:
            from .pad import XboxPad
            pad = XboxPad(cfg.tap_ms)
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 3

    tracker = UtteranceTracker(CommandParser(cfg), cfg.trigger_on_partial, 1 + cfg.confirm_ms // 100)
    print("Words: " + ", ".join(cfg.vocabulary))
    mode = "Printing presses only." if use_print else ("Pressing keyboard keys: keep the game window in front." if args.keyboard else "Virtual Xbox controller connected.")
    print(mode + " Ctrl+C to quit.")

    try:
        if args.type:
            print("Type words and press Enter (e.g. 'go up', 'stop', 'a').")
            for line in sys.stdin:
                for action in tracker.final(line):
                    pad.apply(action)
                time.sleep(cfg.tap_ms / 1000 + 0.05)
        else:
            from .listener import listen
            mic = int(args.mic) if args.mic and args.mic.isdigit() else args.mic
            print("Listening...")
            for kind, text in listen(args.model, cfg.vocabulary, cfg.sample_rate, mic):
                actions = tracker.partial(text) if kind == "partial" else tracker.final(text)
                if kind == "final" and text:
                    print(f"heard: {text}", flush=True)
                for action in actions:
                    pad.apply(action)
    except KeyboardInterrupt:
        pass
    except FileNotFoundError as exc:
        print(exc, file=sys.stderr)
        return 4
    finally:
        pad.release_all()
    print("Stopped. All buttons released.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
