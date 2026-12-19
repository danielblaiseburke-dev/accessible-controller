"""Studio: a local web app for the face helper (opens in the browser on this computer).

    python -m face_helper studio --player alex [--voice] [--dry-run]

Live camera with face points, a meter per gesture, the stick, the last button, a big
pause button, sliders to tune sensitivity, and buttons to calibrate, record, train and
ask the coach. Only this computer can open it (127.0.0.1). Live play never leaves it.
"""

from __future__ import annotations

import json
import threading
import time
from collections import deque
from dataclasses import asdict, replace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .hub import CameraHub, HubCam, _Cancelled
from .mapping import FaceMapping, apply_settings
from .profile import GestureCalibration, Profile
from .signals import LEARNED_PREFIX

WEB = Path(__file__).resolve().parent / "web"


class Studio:
    def __init__(self, base: Path, mapping: FaceMapping, model: str, player: str, pad, args=None):
        from . import __main__ as cli

        self.cli = cli
        self.base = base
        self.config_mapping = mapping
        self.player = player
        self.pad = pad
        self.args = args
        self.hub = CameraHub(model, mapping.camera).start()
        self.lock = threading.RLock()
        self.mode = "idle"
        self.cue = ""
        self.log: deque[str] = deque(maxlen=60)
        self.fired: deque[dict] = deque(maxlen=12)
        self.heard: deque[str] = deque(maxlen=8)
        self.levels: dict[str, dict] = {}
        self.face = None             # FaceController while playing
        self.learned = None
        self.job: threading.Thread | None = None
        self.job_cam: HubCam | None = None
        self.train_report: dict | None = None
        self.profile = self._load_profile()
        self.mapping = self._effective_mapping()

    # --- profile and settings ------------------------------------------------------------
    def _profile_path(self) -> Path:
        return self.cli._profile_path(self.base, self.player)

    def _load_profile(self) -> Profile | None:
        p = self._profile_path()
        return Profile.load(p) if p.is_file() else None

    def _effective_mapping(self) -> FaceMapping:
        if self.profile and self.profile.settings:
            return apply_settings(self.config_mapping, self.profile.settings)
        return self.config_mapping

    def say(self, msg) -> None:
        msg = str(msg).strip()
        if not msg:
            return
        with self.lock:
            self.log.append(msg)
            if not msg.endswith("...") or len(msg) > 8:
                self.cue = msg.lstrip(">. ").strip()
            else:
                self.cue = self.cue.split("  (")[0] + f"  ({msg.strip('. ')})"

    def on_fire(self, msg: str) -> None:
        # FaceController log lines: "smile_left -> A", "Face lost: ...", "Face control paused..."
        with self.lock:
            if " -> " in msg:
                name, button = msg.split(" -> ", 1)
                self.fired.appendleft({"what": name, "button": button, "t": time.time()})
                self.hub.highlight = f"{name} -> {button}"
            else:
                self.log.append(msg)

    def on_voice(self, word: str, actions) -> None:
        with self.lock:
            self.heard.appendleft(word)
            for a in actions:
                button = getattr(a, "button", None) or "release all"
                self.fired.appendleft({"what": f'said "{word}"', "button": button, "t": time.time()})
                self.hub.highlight = f'"{word}" -> {button}'

    # --- modes ----------------------------------------------------------------------------
    def stop_job(self) -> None:
        with self.lock:
            cam, job = self.job_cam, self.job
            self.job_cam = None
        if cam is not None:
            cam.close()
        if job is not None and job is not threading.current_thread():
            job.join(timeout=5)
        self.pad.release_all()
        with self.lock:
            self.face = None
            self.mode = "idle"
            self.levels = {}

    def start(self, mode: str, **params) -> str | None:
        """Starts play, calibrate, record, train or coach. Returns an error message or None."""
        self.stop_job()
        if mode == "idle":
            return None
        if mode == "play":
            err = self._prepare_play()
            if err:
                return err
        target = {"play": self._play, "calibrate": self._calibrate, "record": self._record,
                  "train": self._train, "coach": self._coach}.get(mode)
        if target is None:
            return f"Unknown mode {mode}"
        cam = self.hub.subscribe() if mode in {"play", "calibrate", "record"} else None
        with self.lock:
            self.mode = mode
            self.cue = ""
            self.job_cam = cam
            self.job = threading.Thread(target=self._run_job, args=(target, cam, params), daemon=True)
            self.job.start()
        return None

    def _run_job(self, target, cam, params) -> None:
        try:
            target(cam, **params)
        except _Cancelled:
            pass
        except Exception as exc:
            self.say(f"Stopped: {exc}")
        finally:
            if cam is not None:
                cam.close()
            self.pad.release_all()
            with self.lock:
                if self.job is threading.current_thread():
                    self.mode = "idle"
                    self.face = None

    def _prepare_play(self) -> str | None:
        from .controller import FaceController, MissingCalibration
        from .learn import MovementModel

        self.profile = self._load_profile()
        if self.profile is None:
            return "This player isn't calibrated yet. Press Calibrate first."
        self.mapping = self._effective_mapping()
        for name, b in self.mapping.gestures.items():
            if b.signal.startswith(LEARNED_PREFIX) and name not in self.profile.gestures:
                self.profile.gestures[name] = GestureCalibration(b.signal, 0.0, 1.0, 0.6, 0.4)
        self.learned = None
        if any(b.signal.startswith(LEARNED_PREFIX) for b in self.mapping.gestures.values()):
            mpath = self.cli._model_path(self.base, self.player)
            if not mpath.is_file():
                return "The config uses learned movements, but no model is trained yet. Record, then Train."
            self.learned = MovementModel.load(mpath)
        try:
            self.face = FaceController(self.mapping, self.profile, self.pad, log=self.on_fire)
        except MissingCalibration as exc:
            return str(exc)
        return None

    def _play(self, cam: HubCam) -> None:
        self.say("Playing. Face control is on.")
        for now, frame in cam:
            face = self.face
            if face is None:
                break
            if self.learned is not None and frame is not None:
                frame.scores.update(self.learned.scores_for(frame))
            face.step(frame, now)
            levels = {}
            if frame is not None:
                for name, det in face.detectors.items():
                    lvl = det.cal.level(frame.value(det.cal.signal))
                    levels[name] = {"level": round(max(-0.2, min(1.5, lvl)), 3), "on": det.cal.on_level,
                                    "off": det.cal.off_level, "active": det.active,
                                    "button": det.binding.button, "signal": det.cal.signal}
            with self.lock:
                self.levels = levels
            if self.hub.highlight and self.fired and time.time() - self.fired[0]["t"] > 1.2:
                self.hub.highlight = ""

    def _calibrate(self, cam: HubCam) -> None:
        rc = self.cli.cmd_calibrate(cam, self.config_mapping, self.player, self._profile_path(), say=self.say)
        if rc == 0:
            old = self.profile.settings if self.profile else {}
            self.profile = self._load_profile()
            if old and self.profile:   # keep the player's tuning across recalibration
                self.profile.settings = old
                self.profile.save(self._profile_path())
            self.say("Calibration saved. Press Play.")

    def _record(self, cam: HubCam, clips: int = 3, only: str = "", movement: str = "") -> None:
        from .clips import SessionRecorder, record_session

        moves = self.cli._movements(self.config_mapping, [movement] if movement else [])
        if only:
            wanted = set(only.split(","))
            moves = [m for m in moves if m.name in wanted]
        folder = self.base / "sessions" / self.cli._safe(self.player) / time.strftime("%Y%m%d-%H%M%S")
        rec = SessionRecorder(folder, self.player, self.config_mapping.camera.fps)
        cam.hooks.append(rec.on_image)
        mic = getattr(self.args, "mic", None)
        mic = int(mic) if mic and str(mic).isdigit() else mic
        record_session(cam, rec, moves, int(clips), mic=mic, say=self.say)
        self.say(f"Recorded {len(rec.manifest['clips'])} clips. Press Train (or Coach first).")

    def _train(self, _cam) -> None:
        from .learn import train_from_sessions

        sessions = self.cli._sessions(self.base, self.player)
        if not sessions:
            self.say("No recorded clips yet. Press Record first.")
            return
        self.say(f"Training on {len(sessions)} sessions...")
        model, report = train_from_sessions(sessions)
        path = self.cli._model_path(self.base, self.player)
        model.save(path)
        path.with_suffix(".report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        with self.lock:
            self.train_report = report
        self.say(f"Trained on {report['clips']} clips. Results below.")

    def _coach(self, _cam, consent: bool = False, model: str = "gpt-6.3-astra") -> None:
        from . import coach

        if not consent:
            self.say("Tick the consent box first: the coach uploads recorded clips to OpenAI.")
            return
        sessions = self.cli._sessions(self.base, self.player)
        if not sessions:
            self.say("No recorded clips yet. Press Record first.")
            return
        client = coach.make_client()
        for s in sessions:
            self.say(f"Coach reviewing session {s.name}...")
            coach.coach_session(s, client, model, say=self.say)
        self.say("Coach finished. Press Train to use its timings.")

    # --- tuning ---------------------------------------------------------------------------
    def tune(self, data: dict, save: bool = False) -> str | None:
        with self.lock:
            settings = json.loads(json.dumps(self.profile.settings)) if self.profile else {}
            if "head" in data:
                settings.setdefault("head", {}).update(data["head"])
            for name, g in data.get("gestures", {}).items():
                if "min_ms" in g:
                    settings.setdefault("min_ms", {})[name] = int(g["min_ms"])
            try:
                mapping = apply_settings(self.config_mapping, settings)
            except Exception as exc:
                return str(exc)
            self.mapping = mapping
            if self.profile is None:
                return "Calibrate first, then tune."
            self.profile.settings = settings
            for name, g in data.get("gestures", {}).items():
                cal = self.profile.gestures.get(name)
                if cal is not None and "on_level" in g:
                    on = max(0.15, min(0.95, float(g["on_level"])))
                    cal.on_level = round(on, 3)
                    cal.off_level = round(max(0.05, on - 0.2), 3)
            face = self.face
            if face is not None:   # apply live
                face.mapping = mapping
                if face.head is not None:
                    face.head.s = mapping.head
                for name, det in face.detectors.items():
                    det.binding = mapping.gestures[name]
                    if name in self.profile.gestures:
                        det.cal = self.profile.gestures[name]
            if save:
                self.profile.save(self._profile_path())
        return None

    # --- state for the browser ------------------------------------------------------------
    def state(self) -> dict:
        with self.lock:
            prof = self.profile
            return {
                "player": self.player,
                "mode": self.mode,
                "cue": self.cue,
                "paused": bool(self.face and self.face.paused),
                "face_seen": self.hub.face_seen,
                "fps": round(self.hub.fps, 1),
                "camera_error": self.hub.error,
                "levels": self.levels,
                "stick": list(self.pad.stick),
                "fired": list(self.fired),
                "heard": list(self.heard),
                "log": list(self.log)[-12:],
                "calibrated": prof is not None,
                "head": asdict(self.mapping.head),
                "gestures": {n: {"button": b.button, "signal": b.signal, "min_ms": b.min_ms, "prompt": b.prompt,
                                 "on_level": (prof.gestures[n].on_level if prof and n in prof.gestures else None)}
                             for n, b in self.mapping.gestures.items()},
                "movements": [m.name for m in self.cli._movements(self.config_mapping, [])],
                "sessions": len(self.cli._sessions(self.base, self.player)),
                "train_report": self.train_report or self._saved_report(),
                "coach_reports": self._coach_reports(),
                "voice": bool(getattr(self.args, "voice", False)),
            }

    def _saved_report(self):
        p = self.cli._model_path(self.base, self.player).with_suffix(".report.json")
        return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None

    def _coach_reports(self) -> list[dict]:
        out = []
        for s in self.cli._sessions(self.base, self.player)[-3:]:
            r = s / "coach_report.md"
            if r.is_file():
                out.append({"session": s.name, "text": r.read_text(encoding="utf-8")})
        return out

    def toggle_pause(self) -> bool:
        face = self.face
        if face is None:
            return False
        word = face.mapping.resume_words[0] if face.paused else face.mapping.pause_words[0]
        face.handle_word(word)
        return face.paused


# --- voice --------------------------------------------------------------------------------

def voice_thread(studio: Studio, args) -> None:
    from voice_helper.commands import CommandParser, UtteranceTracker
    from voice_helper.config import load_config
    from voice_helper.listener import listen

    cfg = load_config(args.voice_config)
    m = studio.config_mapping
    vocabulary = sorted(set(cfg.vocabulary) | set(m.pause_words) | set(m.resume_words))
    tracker = UtteranceTracker(CommandParser(cfg), cfg.trigger_on_partial)
    seen = 0
    mic = int(args.mic) if args.mic and str(args.mic).isdigit() else args.mic
    try:
        for kind, text in listen(args.voice_model, vocabulary, cfg.sample_rate, mic):
            words = [w for w in text.split() if w != "[unk]"]
            face = studio.face
            if words and face is not None:
                face.notice_speech(time.monotonic())
            new = words[seen:]
            seen = 0 if kind == "final" else max(seen, len(words))
            actions = tracker.partial(text) if kind == "partial" else tracker.final(text)
            for w in new:
                if face is not None:
                    face.handle_word(w)
            if studio.mode != "play":
                continue   # voice only drives the game while playing
            for action in actions:
                studio.pad.apply(action)
            for w in new:
                studio.on_voice(w, [a for a in actions] if w == new[-1] else [])
    except Exception as exc:
        studio.say(f"Voice stopped: {exc}")


# --- web server -----------------------------------------------------------------------------

def make_handler(studio: Studio):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):   # keep the console quiet
            pass

        def _send(self, code: int, body: bytes, ctype: str) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _json(self, data, code: int = 200) -> None:
            self._send(code, json.dumps(data).encode(), "application/json")

        def do_GET(self):
            path = self.path.split("?")[0]
            if path in ("/", "/index.html"):
                return self._send(200, (WEB / "studio.html").read_bytes(), "text/html; charset=utf-8")
            if path == "/overlay":
                return self._send(200, (WEB / "overlay.html").read_bytes(), "text/html; charset=utf-8")
            if path == "/api/state":
                return self._json(studio.state())
            if path == "/video":
                return self._video()
            if path == "/events":
                return self._events()
            self._send(404, b"not found", "text/plain")

        def _video(self):
            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            last = -1
            try:
                while True:
                    seq, jpg = studio.hub.latest_jpeg()
                    if jpg is None or seq == last:
                        time.sleep(0.02)
                        continue
                    last = seq
                    self.wfile.write(b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                                     + str(len(jpg)).encode() + b"\r\n\r\n" + jpg + b"\r\n")
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _events(self):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                while True:
                    self.wfile.write(b"data: " + json.dumps(studio.state()).encode() + b"\n\n")
                    self.wfile.flush()
                    time.sleep(0.1)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def do_POST(self):
            # Only pages served by Studio itself may change things.
            origin = self.headers.get("Origin")
            host = self.headers.get("Host", "")
            if origin and origin.split("//", 1)[-1] != host:
                return self._json({"error": "not allowed"}, 403)
            n = int(self.headers.get("Content-Length") or 0)
            try:
                data = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                return self._json({"error": "bad request"}, 400)
            path = self.path.split("?")[0]
            if path == "/api/mode":
                params = {k: v for k, v in data.items() if k in {"clips", "only", "movement", "consent"}}
                err = studio.start(str(data.get("mode", "idle")), **params)
                return self._json({"error": err} if err else {"ok": True}, 400 if err else 200)
            if path == "/api/pause":
                return self._json({"paused": studio.toggle_pause()})
            if path == "/api/release":
                studio.pad.release_all()
                return self._json({"ok": True})
            if path == "/api/tune":
                err = studio.tune(data, save=bool(data.get("save")))
                return self._json({"error": err} if err else {"ok": True}, 400 if err else 200)
            self._json({"error": "not found"}, 404)

    return Handler


def serve(studio: Studio, port: int = 8765, open_browser: bool = True) -> None:
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(studio))
    server.daemon_threads = True
    url = f"http://127.0.0.1:{port}/"
    print(f"Studio is running at {url}  (overlay: {url}overlay). Ctrl+C to quit.", flush=True)
    if open_browser:
        import webbrowser
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        studio.stop_job()
        studio.hub.stop()
        server.server_close()
