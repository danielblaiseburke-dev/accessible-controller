"""Run the Accessible Controller.

    AccessibleController.exe               # open the app window (same as --app)
    python -m voice_helper --app           # open the app window from source
    python -m voice_helper --app --no-window   # just the server; open the printed address yourself

The command-line voice helper is still here for testing:

    python -m voice_helper                 # listen and drive the virtual Xbox pad
    python -m voice_helper --dry-run       # listen, but only print the presses
    python -m voice_helper --type          # no microphone: type words to test the mapping
    python -m voice_helper --list-mics     # show microphones and their numbers
    python -m voice_helper --check         # check the install without a mic or controller
    python -m voice_helper --train         # say each word a few times; tunes the helper to your voice
    python -m voice_helper --settings      # open your own settings file (kept between downloads)
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from .commands import CommandParser, UtteranceTracker
from .config import ConfigError, load_config
from .pad import BasePad, PrintPad
from .settings import ensure_settings_file, open_in_editor, settings_path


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
    p.add_argument("--mac", action="store_true", help="pure Mac: keyboard keys plus head-to-mouse camera and walking modes")
    p.add_argument("--list-mics", action="store_true", help="list microphones and exit")
    p.add_argument("--check", action="store_true", help="check the install (model, audio, controller library) and exit")
    p.add_argument("--settings", action="store_true", help="open your own settings file in a text editor and exit")
    p.add_argument("--settings-file", default=None, help="use this settings file instead of the usual one")
    p.add_argument("--train", action="store_true", help="say each word a few times to tune the helper to your voice")
    p.add_argument("--rounds", type=int, default=5, help="with --train: how many times to say each word")
    p.add_argument("--words", default=None, help="with --train: only these words, comma-separated (e.g. up,a)")
    p.add_argument("--app", action="store_true", help="open the app window (the default with no options)")
    p.add_argument("--no-window", action="store_true", help="with --app: don't open a window")
    p.add_argument("--port", type=int, default=None, help="with --app: web port (default 8766)")
    p.add_argument("--after-update", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--serve-check", action="store_true", help="start the app without a window, load it once, quit")
    if argv is None:
        argv = sys.argv[1:]
    if argv[:1] == ["--ai-eyes"]:       # AI Assist's vision models, started by the app itself (assist/brain.py)
        from .assist.brain import serve
        serve(argv[1])
        return 0
    if argv[:1] in (["--ai-ear"], ["--ai-reader"]):     # hears and reads AI Assist sentences (assist/mind.py)
        from .assist import mind
        (mind.serve_ear if argv[0] == mind.EAR else mind.serve_reader)(argv[1])
        return 0
    if argv[:1] == ["--ai-sentence"]:   # tries both on one recording, for checking an install
        from .assist import mind
        return mind.check(*argv[1:3])
    if argv[:1] == ["--read-screen"]:   # reads words on the game's picture, also started by the app (progress/reader.py)
        from .progress.reader import serve as read_screen
        read_screen(argv[1])
        return 0
    app_mode = not argv or argv == ["--after-update"]
    args = p.parse_args(argv)
    if app_mode or args.app or args.serve_check:
        return _run_app(base, args)

    user_file = Path(args.settings_file) if args.settings_file else settings_path()
    try:
        ensure_settings_file(user_file)
    except OSError as exc:
        print(f"Could not create your settings file {user_file}: {exc}", file=sys.stderr)

    if args.settings:
        print(f"Your settings file: {user_file}")
        open_in_editor(user_file)
        return 0

    if args.check:
        from .selfcheck import run_check
        return run_check(args.config, args.model, str(user_file))

    if args.list_mics:
        from .listener import list_microphones
        print(list_microphones())
        return 0

    try:
        cfg = load_config(args.config, user_file)
    except (ConfigError, OSError) as exc:
        print(f"Problem with the settings: {exc}", file=sys.stderr)
        return 2

    if args.train:
        from .trainer import run_training
        mic = int(args.mic) if args.mic and args.mic.isdigit() else args.mic
        words = [w.strip().lower() for w in args.words.split(",")] if args.words else None
        return run_training(cfg, args.model, mic, user_file, args.rounds, words)

    use_print = args.dry_run or (args.type and not args.pad)
    try:
        if use_print:
            pad: BasePad = PrintPad(cfg.tap_ms)
        elif args.mac:
            from .mac_output import KeysMousePad
            pad = KeysMousePad(cfg.keyboard, cfg.tap_ms, mouse=cfg.mouse, walk=cfg.walking)
        elif args.keyboard:
            from .pad import KeyboardPad
            pad = KeyboardPad(cfg.keyboard, cfg.tap_ms)
        else:
            from .pad import XboxPad
            pad = XboxPad(cfg.tap_ms)
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 3

    print(f"Your settings: {user_file}  (open with --settings)")
    tracker = UtteranceTracker.for_config(cfg)
    print("Words: " + ", ".join(cfg.vocabulary))
    mode = "Printing presses only." if use_print else ("Pressing keys and moving the mouse: keep the game window in front." if args.mac else "Pressing keyboard keys: keep the game window in front." if args.keyboard else "Virtual Xbox controller connected.")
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


def _run_app(base: Path, args) -> int:
    from .app import hide_console, run_app
    from .engine import Engine
    from .profiles import ProfileStore
    from .settings import settings_dir

    user_file = Path(args.settings_file) if args.settings_file else settings_path()
    try:
        ensure_settings_file(user_file)
    except OSError:
        pass
    root = user_file.parent if args.settings_file else settings_dir()
    store = ProfileStore(root, Path(args.config), user_file)
    engine = Engine(store, args.model, user_file)
    if args.serve_check:
        return _serve_check(engine, base)
    if not args.no_window:
        hide_console()
    return run_app(engine, base, open_ui=not args.no_window, port=args.port, after_update=args.after_update)


def _serve_check(engine, base: Path) -> int:
    """CI: start the app server, load the page and state, type a command, quit."""
    import json
    import threading
    import urllib.request

    from .app import run_app

    engine.store.set_app(auto_listen=False)
    ready = threading.Event()
    t = threading.Thread(target=run_app, args=(engine, base), kwargs={"open_ui": False, "port": 0, "ready": ready},
                         daemon=True)
    t.start()
    if not ready.wait(20):
        print("[FAIL] app server did not start")
        return 1
    url = f"http://127.0.0.1:{ready.port}"
    hdr = {"X-Token": ready.token, "Content-Type": "application/json"}
    try:
        page = urllib.request.urlopen(url + "/", timeout=10).read().decode()
        assert "Accessible Controller" in page, "page title missing"
        for asset in ("app.js", "app.css", "controllers.js", "skins.css", "skins.js", "fonts/jersey-15-latin-400-normal.woff2",
                      "everplay/scene.js", "everplay/pads.js", "everplay/story.js", "everplay/flat.js", "everplay/stills/tall-home.jpg", "everplay/art.js", "everplay/everplay.css", "everplay/three.module.min.js"):
            urllib.request.urlopen(f"{url}/static/{asset}", timeout=10).read()
        state = json.load(urllib.request.urlopen(urllib.request.Request(url + "/api/state", headers=hdr), timeout=10))
        assert state["profile"]["name"], "no profile"
        req = urllib.request.Request(url + "/api/type", data=json.dumps({"text": "a"}).encode(), headers=hdr, method="POST")
        urllib.request.urlopen(req, timeout=10).read()
        print(f"[OK] app server: profile '{state['profile']['name']}', {len(state['vocabulary'])} words, output {state['profile']['config']['output']}")
        return 0
    except Exception as exc:
        print(f"[FAIL] app server: {exc!r}")
        return 1
    finally:
        ready.app.stop()


if __name__ == "__main__":
    sys.exit(main())
