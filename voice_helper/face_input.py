"""Face and head as a second input of the app, next to voice (Stage 2).

The camera (a webcam or the player's phone in webcam mode) is read by face_helper's CameraHub;
MediaPipe gives face movements and head angles; the player's calibration turns them
into gestures; the gestures press the same virtual controller voice uses.

Where things live (all in the app's data folder, never in the download):
  face/face.json        on/off and which camera
  face/calibration.json this player's calibration and sensitivity
  face/model.npz        this player's trained movement model (optional)
  face/sessions/        recorded training clips (optional)
The gesture mapping (which movement presses which button, head mode) is part of each
profile, under "face", so every game can have its own.
"""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path

FACE_DEFAULT = {
    "head": {"mode": "stick", "deadzone_deg": 5, "range_deg": 15, "smoothing": 0.5,
             "invert_x": False, "invert_y": False, "dpad_level": 0.6},
    "gestures": {
        "smile_left": {"signal": "mouthSmileLeft", "button": "A", "mode": "tap", "min_ms": 80,
                       "prompt": "Pull the LEFT corner of your mouth up (half smile)"},
        "smile_right": {"signal": "mouthSmileRight", "button": "B", "mode": "tap", "min_ms": 80,
                        "prompt": "Pull the RIGHT corner of your mouth up (half smile)"},
        "brows_up": {"signal": "browInnerUp", "button": "START", "mode": "tap", "min_ms": 150,
                     "prompt": "Raise your eyebrows"},
    },
    "safety": {"talk_mute_ms": 600, "lost_face_ms": 300},
}

# 3D games (Stage 2: Ship of Harkinian, then other 3D games): the head walks with the left stick
# and finer control near the middle; tilting the head turns the camera (right stick); raised
# eyebrows held = look around with the head (it steers the camera while they stay up); a pucker
# re-centres the head when the player has shifted in the chair.
FACE_3D = {
    "head": {"mode": "stick", "deadzone_deg": 5, "range_deg": 14, "smoothing": 0.5, "curve": 1.5,
             "roll": "camera", "roll_deadzone_deg": 6, "roll_range_deg": 14,
             "invert_x": False, "invert_y": False, "dpad_level": 0.6},
    "gestures": {
        "smile_left": {"signal": "mouthSmileLeft", "button": "A", "mode": "tap", "min_ms": 80,
                       "prompt": "Pull the LEFT corner of your mouth up (half smile)"},
        "smile_right": {"signal": "mouthSmileRight", "button": "B", "mode": "tap", "min_ms": 80,
                        "prompt": "Pull the RIGHT corner of your mouth up (half smile)"},
        "brows_up": {"signal": "browInnerUp", "button": "HEAD_LOOK", "mode": "hold", "min_ms": 150,
                     "prompt": "Raise your eyebrows and hold (look around)"},
        "pucker": {"signal": "mouthPucker", "button": "HEAD_CENTER", "mode": "tap", "min_ms": 250,
                   "prompt": "Pucker your lips (like a kiss) with your head at rest"},
    },
    "safety": {"talk_mute_ms": 600, "lost_face_ms": 300},
}
CONSOLES_3D = {"xbox", "playstation", "switch", "switch2", "gamecube", "n64"}


# Daniel, 23 Dec: "Absolutely no facial movements at this stage. Only buttons."
# Daniel, 29 Dec: "let's proceed to Stage 2: face CV model for ship of Harkinian and 3D games."
# While this is True the camera never turns on for play and nothing moves the stick but voice.
PAUSED = False
PAUSED_TEXT = "Face and head control is switched off for now. Only spoken buttons press anything."


def face_section(profile_config: dict) -> dict:
    """The profile's face settings, filled in with defaults."""
    sec = profile_config.get("face") or {}
    console = (profile_config.get("output") or {}).get("console")
    out = json.loads(json.dumps(FACE_3D if console in CONSOLES_3D else FACE_DEFAULT))
    if "gestures" not in sec and (profile_config.get("output") or {}).get("console") in ("switch", "switch2"):
        # Nintendo's confirm button sits where Xbox has B: keep "left smile = confirm".
        out["gestures"]["smile_left"]["button"], out["gestures"]["smile_right"]["button"] = "B", "A"
    elif "gestures" not in sec and (profile_config.get("output") or {}).get("console") == "n64":
        # An N64 pad has no Xbox B: its B button sits on Xbox X.
        out["gestures"]["smile_right"]["button"] = "X"
    out["head"].update(sec.get("head", {}))
    if "gestures" in sec:
        out["gestures"] = sec["gestures"]
    out["safety"].update(sec.get("safety", {}))
    return out


class FaceInput:
    def __init__(self, engine, model_path: Path):
        self.engine = engine
        self.model_path = Path(model_path)
        self.dir = Path(engine.store.root) / "face"
        self.hub = None
        self.controller = None
        self.learned = None
        self.error: str | None = None
        self.notice: str | None = None     # a non-blocking note (e.g. movements not calibrated yet)
        self.job: str | None = None        # "calibrate", "record", "train", "coach"
        self.job_cam = None
        self.cue = ""
        self.levels: dict = {}
        self.train_report: dict | None = None
        self._lock = threading.RLock()
        self._camera_search = threading.Lock()
        self._play_cam = None
        self._last_publish = 0.0

    # ---- settings ----------------------------------------------------------------
    def settings(self) -> dict:
        try:
            data = json.loads((self.dir / "face.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        return {"on": False, "camera": 0, **data}

    def set_settings(self, **changes) -> dict:
        data = self.settings()
        data.update({k: v for k, v in changes.items() if k in ("on", "camera")})
        self.dir.mkdir(parents=True, exist_ok=True)
        (self.dir / "face.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
        self._files_changed()
        return data

    def _files_changed(self) -> None:
        """The player's face files changed: the cloud copy follows (when signed in)."""
        store = getattr(self.engine, "store", None)
        if store is not None and hasattr(store, "_changed"):
            store._changed("app")

    def calibration_path(self) -> Path:
        return self.dir / "calibration.json"

    def calibration(self):
        from face_helper.profile import Profile
        p = self.calibration_path()
        return Profile.load(p) if p.is_file() else None

    def mapping(self):
        from face_helper.mapping import parse_mapping
        cfg = (self.engine.profile or {}).get("config", {})
        sec = face_section(cfg)
        cam = self.settings()["camera"]
        camera = {"url": cam} if isinstance(cam, str) and "://" in cam else {"index": int(cam or 0)}
        return parse_mapping({"camera": camera, **sec,
                              "safety": {**sec["safety"], "pause_words": [], "resume_words": []}})

    # ---- camera --------------------------------------------------------------------
    def _ensure_hub(self):
        from face_helper.hub import CameraHub
        if self.hub is None:
            if not self.model_path.is_file():
                raise RuntimeError("The face model is missing from this download. Reinstall the app.")
            self.hub = CameraHub(str(self.model_path), self.mapping().camera).start()
        return self.hub

    def _close_hub(self) -> None:
        if self.hub is not None:
            self.hub.stop()
            self.hub = None

    def set_camera(self, camera) -> None:
        self.set_settings(camera=camera)
        was_on = self.settings()["on"]
        self.stop_all()
        if was_on:
            self.start()
        self._publish(force=True)

    # ---- play ----------------------------------------------------------------------
    def start(self) -> None:
        if PAUSED:
            self.set_settings(on=False)
            self.notice = PAUSED_TEXT
            self._publish(force=True)
            return
        self.set_settings(on=True)
        with self._lock:
            if self.job:
                return
            self._start_play()
        self._publish(force=True)

    def stop(self) -> None:
        self.set_settings(on=False)
        self.stop_all()
        self._publish(force=True)

    def stop_all(self) -> None:
        with self._lock:
            for cam in (self._play_cam, self.job_cam):
                if cam is not None:
                    cam.close()
            self._play_cam = self.job_cam = None
            self.controller = None
            self.job = None
            self.levels = {}
        pad = self.engine.pad
        if pad is not None:
            pad.set_stick(0.0, 0.0)
            if hasattr(pad, "set_right_stick"):
                pad.set_right_stick(0.0, 0.0)
        self._close_hub()

    def reload(self) -> None:
        """The profile (or its pad) changed: rebuild the gesture mapping on the new pad."""
        if PAUSED:
            if self.settings()["on"]:
                self.set_settings(on=False)
            self.stop_all()
            self._publish(force=True)
            return
        if self.settings()["on"] and not self.job:
            with self._lock:
                if self._play_cam is not None:
                    self._play_cam.close()
                    self._play_cam = None
                self._start_play()
        self._publish(force=True)

    def _start_play(self) -> None:
        from face_helper.controller import FaceController, MissingCalibration
        from face_helper.profile import GestureCalibration
        from face_helper.signals import LEARNED_PREFIX

        self.error = None
        self.notice = None
        self.levels = {}
        self.controller = None
        cal = self.calibration()
        if cal is None:
            self.error = "Calibrate face and head first (Calibrate page)."
            return
        try:
            mapping = self.mapping()
            for name, b in mapping.gestures.items():
                if b.signal.startswith(LEARNED_PREFIX) and name not in cal.gestures:
                    cal.gestures[name] = GestureCalibration(b.signal, 0.0, 1.0, 0.6, 0.4)
            missing = [n for n in mapping.gestures if n not in cal.gestures]
            if missing:
                # Play with what is calibrated (head + the other movements); name the rest.
                from dataclasses import replace
                mapping = replace(mapping, gestures={n: b for n, b in mapping.gestures.items() if n not in missing})
                self.notice = ("Not calibrated for this game yet: " + ", ".join(m.replace("_", " ") for m in missing)
                               + ". Everything else works. Calibrate again to add them.")
            self.learned = None
            if any(b.signal.startswith(LEARNED_PREFIX) for b in mapping.gestures.values()):
                from face_helper.learn import MovementModel
                if not (self.dir / "model.npz").is_file():
                    self.error = "This profile uses trained movements: record clips and press Train first."
                    return
                self.learned = MovementModel.load(self.dir / "model.npz")
            self.controller = FaceController(mapping, cal, self.engine.pad, log=self._on_fire)
            hub = self._ensure_hub()
        except (MissingCalibration, RuntimeError, ValueError) as exc:
            self.error = str(exc)
            return
        cam = hub.subscribe()
        self._play_cam = cam
        threading.Thread(target=self._play_loop, args=(cam, self.controller), daemon=True).start()

    def _play_loop(self, cam, controller) -> None:
        from face_helper.hub import _Cancelled
        try:
            for now, frame in cam:
                e = self.engine
                if e.asleep or e.app_mode:   # "sleep" and steering the app pause the face too
                    if controller.head is not None and e.pad is not None and e.pad.stick != (0.0, 0.0):
                        e.pad.set_stick(0.0, 0.0)
                    if controller.head is not None and e.pad is not None and getattr(e.pad, "right_stick", (0.0, 0.0)) != (0.0, 0.0):
                        e.pad.set_right_stick(0.0, 0.0)
                    continue
                if self.learned is not None and frame is not None:
                    frame.scores.update(self.learned.scores_for(frame))
                controller.step(frame, now)
                levels = {}
                if frame is not None:
                    for name, det in controller.detectors.items():
                        lvl = det.cal.level(frame.value(det.cal.signal))
                        levels[name] = {"level": round(max(-0.2, min(1.5, lvl)), 3), "on": det.cal.on_level,
                                        "active": det.active, "button": det.binding.button}
                self.levels = levels
                self._publish()
        except _Cancelled:
            pass
        except Exception as exc:
            self.error = str(exc)
            self._publish(force=True)

    def _on_fire(self, msg: str) -> None:
        if " -> " in msg:
            name, button = msg.split(" -> ", 1)
            self.engine.bus.publish("action", {"text": f"{name.replace('_', ' ')} → {button}",
                                               "source": "face", "t": time.time()})
            if self.hub is not None:
                self.hub.highlight = f"{name} -> {button}"
                threading.Timer(1.2, self._clear_highlight).start()

    def _clear_highlight(self) -> None:
        if self.hub is not None:
            self.hub.highlight = ""

    def notice_speech(self) -> None:
        c = self.controller
        if c is not None:
            c.notice_speech(time.monotonic())

    # ---- calibrate / record / train / coach ----------------------------------------
    def _say(self, msg) -> None:
        msg = str(msg).strip()
        if msg:
            self.cue = msg.lstrip(">. ").strip()
            self.engine.bus.publish("face_cue", {"text": self.cue, "job": self.job})

    def start_job(self, job: str, **params) -> None:
        if job not in ("calibrate", "record", "train", "coach"):
            raise ValueError(f"Unknown face job {job}")
        if job == "coach" and not params.get("consent"):
            raise ValueError("Tick the consent box first: the coach sends recorded clips to OpenAI.")
        was_on = self.settings()["on"]
        with self._lock:
            if self.job:
                raise ValueError("Face is busy: wait or press Stop.")
            if self._play_cam is not None:
                self._play_cam.close()
                self._play_cam = None
            self.controller = None
            self.job = job
            self.cue = ""
            cam = None
            if job in ("calibrate", "record"):
                cam = self._ensure_hub().subscribe()
            self.job_cam = cam
        if self.engine.pad is not None:
            self.engine.pad.release_all()
        threading.Thread(target=self._run_job, args=(job, cam, params, was_on), daemon=True).start()
        self._publish(force=True)

    def cancel_job(self) -> None:
        with self._lock:
            if self.job_cam is not None:
                self.job_cam.close()

    def _run_job(self, job, cam, params, was_on) -> None:
        from face_helper.hub import _Cancelled
        try:
            getattr(self, f"_{job}")(cam, **params)
        except _Cancelled:
            self._say("Stopped.")
        except Exception as exc:
            self._say(f"Stopped: {exc}")
        finally:
            if cam is not None:
                cam.close()
            with self._lock:
                self.job, self.job_cam = None, None
            if was_on:
                with self._lock:
                    self._start_play()
            elif self.hub is not None and self._play_cam is None:
                self._close_hub()
            self._publish(force=True)

    def missing_calibration(self) -> list[str]:
        """Movements of the current profile that this player hasn't calibrated yet."""
        from face_helper.signals import LEARNED_PREFIX
        cal = self.calibration()
        have = set(cal.gestures) if cal else set()
        return [n for n, g in face_section((self.engine.profile or {}).get("config", {}))["gestures"].items()
                if not str(g.get("signal", "")).startswith(LEARNED_PREFIX) and n not in have]

    def _calibrate(self, cam, only: str = "") -> None:
        from face_helper.__main__ import cmd_calibrate
        names = {n for n in str(only).split(",") if n} or None
        rc = cmd_calibrate(cam, self.mapping(), "player", self.calibration_path(), say=self._say,
                           keep=self.calibration(), only=names, app=True)
        if rc == 0:
            self._say("✅ Calibration saved. Turn on “Use face and head” to play.")
        elif rc == 2:
            self._say("✅ Saved. Some movements weren't clear: they stay off until you calibrate them again.")
        else:
            self._say("Calibration not saved: no movement was clear. Sit closer to the camera with light on the face and try again.")

    def _record(self, cam, clips: int = 3, only: str = "", movement: str = "") -> None:
        from face_helper.__main__ import _movements
        from face_helper.clips import SessionRecorder, record_session
        moves = _movements(self.mapping(), [movement] if movement else [])
        if only:
            wanted = set(str(only).split(","))
            moves = [m for m in moves if m.name in wanted] or moves
        folder = self.dir / "sessions" / time.strftime("%Y%m%d-%H%M%S")
        rec = SessionRecorder(folder, "player", self.mapping().camera.fps)
        cam.hooks.append(rec.on_image)
        record_session(cam, rec, moves, max(1, min(20, int(clips))), mic=self.engine.store.app().get("mic"), say=self._say)
        self._say(f"Recorded {len(rec.manifest['clips'])} clips. Press Train (or ask the coach first).")

    def _sessions(self) -> list[Path]:
        root = self.dir / "sessions"
        return sorted(d for d in root.glob("*") if (d / "manifest.json").is_file()) if root.is_dir() else []

    def _train(self, _cam) -> None:
        from face_helper.learn import train_from_sessions
        sessions = self._sessions()
        if not sessions:
            self._say("No clips recorded yet. Press Record first.")
            return
        self._say(f"Training on {len(sessions)} sessions...")
        model, report = train_from_sessions(sessions)
        model.save(self.dir / "model.npz")
        (self.dir / "model.report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        self._files_changed()
        self.train_report = report
        self._say(f"Trained on {report['clips']} clips. Results are below.")

    def _coach(self, _cam, consent: bool = False, model: str = "gpt-6.3-astra") -> None:
        from face_helper import coach
        sessions = self._sessions()
        if not sessions:
            self._say("No clips recorded yet. Press Record first.")
            return
        client = coach.make_client()
        for s in sessions:
            self._say(f"Coach reviewing session {s.name}...")
            coach.coach_session(s, client, model, say=self._say)
        self._say("Coach finished. Press Train to use its timings.")

    # ---- tuning ----------------------------------------------------------------------
    def set_sensitivity(self, name: str, on_level: float) -> None:
        cal = self.calibration()
        if cal is None or name not in cal.gestures:
            raise ValueError("Calibrate first.")
        on = max(0.15, min(0.95, float(on_level)))
        cal.gestures[name].on_level = round(on, 3)
        cal.gestures[name].off_level = round(max(0.05, on - 0.2), 3)
        cal.save(self.calibration_path())
        self._files_changed()
        c = self.controller
        if c is not None and name in c.detectors:
            c.detectors[name].cal.on_level = cal.gestures[name].on_level
            c.detectors[name].cal.off_level = cal.gestures[name].off_level

    def save_face_config(self, face: dict) -> None:
        """Store the gesture mapping and head settings in the active profile."""
        from face_helper.mapping import parse_mapping
        parse_mapping({**face, "safety": {**face.get("safety", {}), "pause_words": [], "resume_words": []}})
        p = self.engine.profile
        if p is None:
            raise ValueError("No profile is loaded.")
        config = dict(p["config"])
        config["face"] = face
        self.engine.save_profile(p["id"], p["name"], config)

    # ---- state -------------------------------------------------------------------------
    def snapshot(self) -> dict:
        cal = self.calibration()
        hub = self.hub
        report = self.train_report
        if report is None and (self.dir / "model.report.json").is_file():
            try:
                report = json.loads((self.dir / "model.report.json").read_text(encoding="utf-8"))
            except (OSError, ValueError):
                report = None
        coach_reports = []
        for s in self._sessions()[-3:]:
            r = s / "coach_report.md"
            if r.is_file():
                coach_reports.append({"session": s.name, "text": r.read_text(encoding="utf-8")})
        pad = self.engine.pad
        return {
            **self.settings(),
            "paused": PAUSED,
            "available": self.model_path.is_file() and not PAUSED,
            "running": self._play_cam is not None,
            "error": self.error or (hub.error if hub else None),
            "notice": self.notice,
            "job": self.job,
            "cue": self.cue,
            "face_seen": bool(hub and hub.face_seen),
            "fps": round(hub.fps, 1) if hub else 0,
            "calibrated": cal is not None,
            "missing": self.missing_calibration() if cal is not None else [],
            "sensitivity": {n: g.on_level for n, g in (cal.gestures.items() if cal else [])},
            "config": face_section((self.engine.profile or {}).get("config", {})),
            "levels": self.levels,
            "stick": list(pad.stick) if pad is not None else [0, 0],
            "right_stick": list(getattr(pad, "right_stick", (0, 0))) if pad is not None else [0, 0],
            "sessions": len(self._sessions()),
            "train_report": report,
            "coach_reports": coach_reports,
        }

    def _publish(self, force: bool = False) -> None:
        now = time.monotonic()
        if not force and now - self._last_publish < 0.1:
            return
        self._last_publish = now
        snap = self.snapshot() if force else {"levels": self.levels, "stick": list(self.engine.pad.stick) if self.engine.pad else [0, 0],
                                              "face_seen": bool(self.hub and self.hub.face_seen),
                                              "fps": round(self.hub.fps, 1) if self.hub else 0, "partial": True}
        self.engine.bus.publish("face", snap)

    def cameras(self) -> list[dict]:
        if PAUSED:   # opening a camera runs its driver inside the app, where a faulty one can crash it
            return []
        with self._camera_search:   # one search at a time, even with two windows open
            return self._find_cameras()

    def _find_cameras(self) -> list[dict]:
        from face_helper.tracker import list_cameras
        if self.job:
            return [{"index": self.settings()["camera"], "label": "In use now (calibrating or recording)"}]
        # Windows lets only one user open a camera, so let go of ours while looking.
        was_open, was_on = self.hub is not None, self.settings()["on"]
        if was_open:
            self.stop_all()
        try:
            found = [{"index": i, "label": f"Camera {i} ({w}x{h})"} for i, w, h in list_cameras()]
        finally:
            if was_on:
                self.start()
            elif was_open:
                try:
                    self._ensure_hub()
                except RuntimeError:
                    pass
        return found

    def mjpeg(self, wfile) -> None:
        last = -1
        hub = self._ensure_hub()
        while self.hub is hub:
            seq, jpg = hub.latest_jpeg()
            if jpg is None or seq == last:
                time.sleep(0.03)
                continue
            last = seq
            wfile.write(b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: " + str(len(jpg)).encode()
                        + b"\r\n\r\n" + jpg + b"\r\n")
            wfile.flush()

    # ---- requests from the window ----------------------------------------------------
    def handle_post(self, path: str, body: dict):
        if path == "on":
            self.start() if body.get("on") else self.stop()
        elif path == "camera":
            cam = body.get("camera", 0)
            self.set_camera(str(cam) if isinstance(cam, str) and "://" in cam else int(cam))
        elif path == "job":
            self.start_job(str(body.get("job")), **{k: body[k] for k in ("clips", "only", "movement", "consent") if k in body})
        elif path == "cancel":
            self.cancel_job()
        elif path == "sensitivity":
            self.set_sensitivity(str(body["name"]), body["on_level"])
        elif path == "config":
            self.save_face_config(body["face"])
            self.reload()
        elif path == "center":
            c = self.controller
            if c is None or c.head is None or not c.head.recenter():
                raise ValueError("Turn on face and head control first, with the face in view.")
        elif path == "preview":
            self._ensure_hub()   # opens the camera for the picture without playing
        else:
            raise KeyError(path)
        self._publish(force=True)
        return {"ok": True}

    def handle_get(self, path: str, query: dict):
        if path == "state":
            return self.snapshot()
        if path == "cameras":
            return {"cameras": self.cameras()}
        raise KeyError(path)
