"""The Accessible Controller app: a local web page in its own window, driven by the engine.

Runs a small web server on 127.0.0.1 only and opens it in a Microsoft Edge app window
(no address bar), or the default browser elsewhere. Closing the window quits the app
and lets go of every button.
"""

from __future__ import annotations

import json
import mimetypes
import queue
import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from html import escape as html_escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socketserver import TCPServer
from urllib.parse import parse_qs, quote, urlparse

from . import controls_reader, emulators, game_insights, updater, version
from .admin import AdminGate
from .controls_library import ControlsLibrary
from . import games
from .games import GameLibrary
from .cloud import Cloud
from .config import ConfigError, parse_config
from .engine import Engine
from .profiles import normalise

PORT = 8766
APP_ID = "accessible-controller"
WEB_DIR = Path(__file__).resolve().parent / "web"


class App:
    def __init__(self, engine: Engine, base_dir: Path):
        self.engine = engine
        self.base_dir = base_dir
        self.token = secrets.token_urlsafe(16)
        self.server: ThreadingHTTPServer | None = None
        self.pending_exe: Path | None = None
        self.games = GameLibrary(engine.store.root, version.REPO)
        self.fetch_catalog = True
        self.keys = controls_reader.KeyStore(engine.store.root)
        self.library = ControlsLibrary(engine.store.root)
        self.admin = AdminGate(engine.store.root)
        self.cloud = Cloud(engine.store.root, engine.store, publish=self._cloud_event)
        engine.store.on_change = self.cloud.changed
        self.cloud.on_files = lambda: getattr(engine, "face", None) and engine.face.reload()
        self.insights = game_insights.InsightsStore(engine.store.root)
        self.insights_running: set[str] = set()
        self.research_enabled = True
        self._had_client = False
        self._no_client_since = time.time()

    # ---- request handling ----------------------------------------------------------
    def handle_post(self, path: str, body: dict):
        e = self.engine
        store = e.store
        self.admin.check(path)
        if path.startswith("face/"):   # Stage 2: face and head (voice_helper/face_input.py)
            return e.face.handle_post(path[len("face/"):], body)
        if path == "listen":
            e.set_listening(bool(body.get("on")))
        elif path == "type":
            e.type_text(str(body.get("text", ""))[:200])
        elif path == "try":
            e.try_button(str(body.get("button", "")).upper())
        elif path == "release":
            e.release_all()
        elif path == "dictate":
            e.set_dictation(bool(body.get("on")))
        elif path == "appmode":
            e.set_app_mode(bool(body.get("on")))
        elif path == "profile/use":
            e.load_profile(body["id"])
            self._after_profile_change()
        elif path == "game/launch":
            return self.launch_game(str(body.get("game", "")), body.get("profile"), str(body.get("start", "new")),
                                    switch=bool(body.get("switch")), check=bool(body.get("check")))
        elif path == "roms/settings":
            changes = {k: str(body[k]).strip().strip('"') for k in ("rom_folder", "mgba_path") if k in body}
            if "link" in body:   # {"file": ROM file, "game": game name or ""}
                links = dict(store.app().get("rom_links") or {})
                f, g = str(body["link"].get("file", "")), str(body["link"].get("game", ""))
                links.pop(f, None) if not g else links.__setitem__(f, g)
                changes["rom_links"] = links
            store.set_app(**changes)
            e._state_changed()
        elif path == "profile/save":
            e.save_profile(body["id"], body["name"], body["config"])
        elif path == "words/check":
            from .listener import can_hear
            from .wordlist import everyday
            word = str(body.get("word", ""))[:40].lower()
            return {"heard": can_hear(e.model_path, word), "everyday": everyday(word)}
        elif path == "progress/set":
            e.set_progress(body["id"], str(body["unlock"]), bool(body["on"]))
        elif path == "progress/reset":
            e.reset_progress(body["id"])
        elif path == "profile/create":
            pid = store.create(body.get("name", "New profile"), body.get("console", "xbox"))
            e.load_profile(pid)
            return {"id": pid}
        elif path == "profile/create_for_game":
            game, plat, ctrl = self.games.check_choice(body.get("game_id"), body.get("platform_id"), body.get("controller"))
            pid = store.create_for_game(body.get("name") or game["name"], game, plat, ctrl)
            e.load_profile(pid)
            self._after_profile_change()
            self.start_insights(pid)
            return {"id": pid}
        elif path == "profile/set_game":
            game, plat, ctrl = self.games.check_choice(body.get("game_id"), body.get("platform_id"), body.get("controller"))
            store.set_game(body["id"], game, plat, ctrl)
            e.load_profile(body["id"])
            self._after_profile_change()
            self.start_insights(body["id"])
        elif path == "profile/set_controller":
            store.set_controller(body["id"], str(body.get("controller", "")))
            e.load_profile(body["id"])
            self._after_profile_change()
        elif path == "controls/read":
            return self.read_controls(body)
        elif path == "controls/apply":
            p = store.get(body["id"])
            picks = body.get("picks", {})
            res = controls_reader.apply_reading(p["config"], picks, body.get("reference") or {})
            e.save_profile(body["id"], p["name"], res["config"])
            if body.get("share", True):
                self.library.add(p["config"].get("game") or {}, picks.get("controls", []), picks.get("combos", []),
                                 body.get("reference") or None)
            return {"words": res["words"], "combos": res["combos"]}
        elif path == "video/open":
            # Search words only, never an address: the app decides where it goes. Opens in the computer's own browser.
            by, vid = str(body.get("by") or ""), str(body.get("id") or "")
            if game_insights.CLIP_RE.fullmatch(f"@{by}/{vid}"):
                webbrowser.open(f"https://www.tiktok.com/@{by}/video/{vid}")
                return {}
            words = " ".join(str(body.get("q") or "").split())[:160]
            if not words:
                raise ConfigError("Nothing to search for.")
            webbrowser.open(f"https://www.tiktok.com/search?q={quote(words)}")
        elif path == "insights/refresh":
            self.start_insights(str(body.get("id") or (e.profile or {}).get("id", "")),
                                labels=body.get("labels"), focus=str(body.get("focus") or "")[:200])
        elif path == "admin/unlock":
            # Signed in with the household admin's Google account: no PIN needed.
            trusted = self.cloud.signed_in() and self.cloud.role() == "admin"
            return self._role(self.admin.unlock(str(body.get("pin", "")), trusted=trusted))
        elif path == "cloud/signin":
            url = self.cloud.begin_signin(f"http://127.0.0.1:{PORT}/")
            if body.get("open", True):
                webbrowser.open(url)
            return {"url": url}
        elif path == "cloud/signout":
            return self.cloud.sign_out()
        elif path == "cloud/sync":
            threading.Thread(target=self._cloud_sync, daemon=True).start()
        elif path == "cloud/invite":
            return self.cloud.invite(str(body.get("email", "")))
        elif path == "cloud/config":
            return self.cloud.set_config(body)
        elif path == "admin/lock":
            return self._role(self.admin.lock())
        elif path == "admin/pin":
            return self._role(self.admin.set_pin(str(body.get("pin", ""))))
        elif path == "vision/key":
            self.keys.set(str(body.get("key", "")), str(body.get("provider", "groq")))
            return self.keys.status()
        elif path == "vision/use":
            self.keys.use(str(body.get("provider", "")))
            return self.keys.status()
        elif path == "vision/forget":
            self.keys.forget(body.get("provider"))
            return self.keys.status()
        elif path == "emulator/mgba/setup":
            return emulators.set_up()
        elif path == "games/refresh":
            threading.Thread(target=self.refresh_catalog, args=(True,), daemon=True).start()
        elif path == "profile/duplicate":
            pid = store.duplicate(body["id"], body.get("name"))
            e._state_changed()
            return {"id": pid}
        elif path == "profile/rename":
            store.rename(body["id"], body["name"])
            if e.profile and e.profile["id"] == body["id"]:
                e.load_profile(body["id"])
            else:
                e._state_changed()
        elif path == "profile/play_on":
            store.set_play_on(body["id"], body.get("where"), body.get("emulator"))
            if e.profile and e.profile["id"] == body["id"]:
                e.load_profile(body["id"])
            else:
                e._state_changed()
        elif path == "profile/delete":
            store.delete(body["id"])
            e.load_profile(store.app()["active_profile"])
        elif path == "profile/import":
            pid = store.import_json(str(body.get("text", "")))
            e._state_changed()
            return {"id": pid}
        elif path == "validate":
            parse_config(normalise(body["config"]))
        elif path == "app/set":
            changes = {k: body[k] for k in ("auto_listen", "mic", "auto_update", "open_at_login", "big_text", "save_screens") if k in body}
            store.set_app(**changes)
            if "open_at_login" in changes:
                updater.set_open_at_login(bool(changes["open_at_login"]))
            if "mic" in changes and e.listening:
                e.stop_listening()
                e.start_listening()
            e._state_changed()
        elif path == "train/start":
            e.start_training(body.get("words"), int(body.get("rounds", 3)))
        elif path == "train/stop":
            e.stop_training()
        elif path == "update/check":
            threading.Thread(target=self.check_updates, args=(False,), daemon=True).start()
        elif path == "update/install":
            threading.Thread(target=self.check_updates, args=(True,), daemon=True).start()
        elif path == "update/restart":
            self.restart_into_update()
        elif path == "install":
            exe = updater.install_this_copy()
            self.pending_exe = exe
            self.restart_into_update()
        elif path == "driver/install":
            msi = self.base_dir / "ViGEmBusSetup_x64.msi"
            if not msi.exists():
                raise ConfigError("The driver installer isn't in this download.")
            e.install_driver(msi)
        elif path == "pad/retry":
            e.retry_pad()
        elif path == "open/folder":
            _open_folder(store.root)
        elif path == "logs/collect":
            # Fresh copy of mGBA's mapping beside the logs, then show the folder.
            copy = e.diag.snapshot_mgba()
            e.diag.event("logs_collected", by="button")
            from .diagreport import build_report
            report = build_report(e.diag.dir)
            _open_folder(report if sys.platform == "win32" else e.diag.dir)
            return {"ok": True, "folder": str(e.diag.dir), "mgba_config": copy, "report": str(report)}
        elif path == "quit":
            threading.Timer(0.3, self.stop).start()
        else:
            raise KeyError(path)
        return {"ok": True}

    def handle_get(self, path: str, query: dict):
        e = self.engine
        if path.startswith("face/"):
            return e.face.handle_get(path[len("face/"):], query)
        if path == "state":
            return e.snapshot()
        if path == "mics":
            try:
                from .listener import input_devices
                return {"mics": input_devices()}
            except Exception as exc:
                return {"mics": [], "error": str(exc)}
        if path == "about":
            return {"version": version.label(), "tag": version.tag(), "installed": updater.is_installed(),
                    "frozen": getattr(sys, "frozen", False), "platform": sys.platform,
                    "data_folder": str(e.store.root), "driver_installer": (self.base_dir / "ViGEmBusSetup_x64.msi").exists()}
        if path == "games/search":
            plat = query.get("platform", [""])[0]
            cons = query.get("console", [""])[0][:20] or None
            return self.games.search(query.get("q", [""])[0], limit=30 if plat else 24 if cons else 12,
                                     platform=int(plat) if plat.lstrip("-").isdigit() else None, console=cons)
        if path == "games/platforms":
            return {"platforms": games.platform_list()}
        if path == "controls/windows":
            return {"windows": controls_reader.list_windows()}
        if path == "vision/status":
            st = self.keys.status()
            return st if self.admin.unlocked else {"ready": st.get("ready"), "provider": st.get("provider"),
                                                    "providers": [{"id": p["id"], "name": p["name"]} for p in st.get("providers", [])]}
        if path == "admin/status":
            return self.admin.status()
        if path == "cloud/status":
            return self.cloud.status(admin=self.admin.unlocked)
        if path == "cloud/members":
            return {"members": self.cloud.members() if self.cloud.signed_in() else []}
        if path == "insights":
            pid = query.get("id", [""])[0] or (e.profile or {}).get("id", "")
            return {"id": pid, "running": pid in self.insights_running, "result": self.insights.get(pid)}
        if path == "controls/library":
            return self.library.get(((e.profile or {}).get("config") or {}).get("game") or {})
        if path == "emulator/mgba":
            return emulators.status()
        if path == "games/status":
            return self.games.status()
        if path == "profile/export":
            p = e.store.get(query.get("id", [""])[0])
            return {"name": p["name"], "config": p["config"], "app": APP_ID, "version": version.VERSION}
        raise KeyError(path)

    # ---- updates -----------------------------------------------------------------
    def _set_update(self, **status) -> None:
        self.engine.update_status = status
        self.engine.bus.publish("update", status)

    def check_updates(self, install: bool) -> None:
        self._set_update(state="checking")
        try:
            info = updater.check()
        except Exception as exc:
            self._set_update(state="error", message=f"Couldn't reach GitHub: {exc}")
            return
        if info["from_source"]:
            self._set_update(state="source", latest=info["latest"], message="Running from source: updates come from git.")
            return
        if not info["available"]:
            self._set_update(state="current", latest=info["latest"])
            return
        rel = info["release"]
        if not install:
            self._set_update(state="available", latest=rel["tag"], notes=rel["notes"])
            return
        try:
            def progress(f):
                self._set_update(state="downloading", latest=rel["tag"], progress=round(f, 3))
            self.pending_exe = updater.update_to(rel, progress)
            self._set_update(state="ready", latest=rel["tag"], notes=rel["notes"])
        except Exception as exc:
            self._set_update(state="error", message=f"Update failed: {exc}")

    def restart_into_update(self) -> None:
        if self.pending_exe is None:
            return
        self.engine.shutdown()
        updater.relaunch(self.pending_exe)
        threading.Timer(0.5, self.stop).start()

    def refresh_catalog(self, force: bool = False) -> None:
        self.engine.bus.publish("games", {**self.games.status(), "state": "checking"})
        try:
            self.games.refresh(force)
        except Exception as exc:  # never let the catalog stop the app
            self.games.last_error = str(exc)
        self.engine.bus.publish("games", {**self.games.status(), "state": "done"})

    def catalog_loop(self) -> None:
        """Fetch the game catalog when the app opens, then check again every few hours."""
        while self.server is not None:
            self.refresh_catalog()
            for _ in range(6 * 3600):
                if self.server is None:
                    return
                time.sleep(1)

    def read_controls(self, body: dict) -> dict:
        """Picture of the game's controls screen -> Claude's reading, for the player to review."""
        import base64
        if body.get("source") == "window":
            raw = controls_reader.grab_window(int(body.get("window_id", 0)))
        else:
            data = str(body.get("data", ""))
            raw = base64.b64decode(data.split(",", 1)[-1] or "", validate=False)
            if not raw:
                raise ConfigError("Pick a picture first.")
        image, kind = controls_reader.prepare_image(raw)
        prof = self.engine.profile or {}
        cfg = prof.get("config", {})
        game = (cfg.get("game") or {})
        folder = self.engine.store.root / "references" / str(prof.get("id", "profile"))
        folder.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        ext = ".jpg" if kind == "image/jpeg" else ".png"
        (folder / f"{stamp}{ext}").write_bytes(image)
        reading = controls_reader.read_controls(
            image, kind, game.get("name") or prof.get("name", ""),
            game.get("controller_name") or cfg.get("output", {}).get("console", "xbox"),
            {str(k).upper(): str(v)[:30] for k, v in (body.get("labels") or {}).items()}, self.keys)
        thumb = ""
        try:
            from PIL import Image
            import io
            im = Image.open(io.BytesIO(image))
            im.thumbnail((720, 720))
            buf = io.BytesIO()
            im.convert("RGB").save(buf, "JPEG", quality=80)
            thumb = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
        except Exception:
            pass
        return {**reading, "thumb": thumb,
                "reference": {"file": f"references/{prof.get('id', 'profile')}/{stamp}{ext}", "taken": stamp,
                              "summary": reading.get("summary", "")}}

    # ---- cloud ------------------------------------------------------------------------
    def _cloud_event(self, kind: str, data) -> None:
        self.engine.bus.publish(kind, data)

    def _cloud_sync(self) -> None:
        """Sync, then reload the profile in use in case it changed on another computer."""
        e = self.engine
        before = e.store.updated((e.profile or {}).get("id", "")) if e.profile else 0
        self.cloud.sync()
        try:
            pid = e.store.app().get("active_profile") or (e.profile or {}).get("id")
            if pid and (not e.profile or pid != e.profile["id"] or e.store.updated(pid) != before):
                e.load_profile(pid)
            else:
                e._state_changed()
        except ConfigError:
            pass

    def cloud_callback(self, query: dict) -> str:
        """Google sent the browser back here after sign-in."""
        try:
            self.cloud.finish_signin({k: v[0] for k, v in query.items()})
            threading.Thread(target=self._cloud_sync, daemon=True).start()
            st = self.cloud.status()
            return f"Signed in as {st.get('email')} ({st.get('role')}). You can close this tab and go back to Accessible Controller."
        except ConfigError as exc:
            self._cloud_event("cloud", self.cloud.status())
            return f"Sign-in didn't finish: {exc}"

    def _role(self, status: dict) -> dict:
        self.engine.bus.publish("role", status)
        return status

    # ---- game research -----------------------------------------------------------
    def start_insights(self, pid: str, labels: dict | None = None, focus: str = "") -> None:
        if not pid or pid in self.insights_running or not self.research_enabled:
            return
        self.insights_running.add(pid)
        self.engine.bus.publish("insights", {"id": pid, "running": True})
        threading.Thread(target=self.run_insights, args=(pid, labels, focus), daemon=True).start()

    def run_insights(self, pid: str, labels: dict | None = None, focus: str = "") -> dict | None:
        """Background job: research the profile's game and recommend combos for this player."""
        result = None
        try:
            p = self.engine.store.get(pid)
            cfg = p["config"]
            game = cfg.get("game") or {"name": p["name"]}
            face = None
            if getattr(self.engine, "face", None) is not None:
                try:
                    face = {**self.engine.face.snapshot(), **self.engine.face.settings()}
                except Exception:
                    face = None
            setup = game_insights.player_setup(cfg, face)
            library = self.library.get(game)
            labels = {str(k).upper(): str(v)[:30] for k, v in (labels or {}).items()} or dict(cfg.get("labels") or {})
            try:
                out = game_insights.research(game, labels, cfg, setup, library, self.keys, focus=focus)
            except ConfigError as exc:
                out = {**game_insights.basic_insights(cfg, library, setup), "provider": "basic", "note": str(exc)}
            result = self.insights.save(pid, {**out, "game": game.get("name"), "game_key": game_insights.game_key(game),
                                              "setup": game_insights.setup_fingerprint(setup)})
        except Exception as exc:   # never let research break the app
            result = {"error": str(exc)[:200]}
        finally:
            self.insights_running.discard(pid)
            self.engine.bus.publish("insights", {"id": pid, "running": False, "result": result})
        return result

    def launch_game(self, game: str, profile: str | None, start: str, switch: bool = False, check: bool = False) -> dict:
        """My Games: use the game's profile and open its ROM in mGBA (start = "new" or "saved").
        check = only say what would happen, for the window's cartridge animation. Nothing changes."""
        from . import roms
        e, store = self.engine, self.engine.store
        app = store.app()
        rom = roms.match(game, roms.cached_scan(app.get("rom_folder"), ttl=0), app.get("rom_links"))
        if rom is None:
            raise ConfigError(f"The game file for {game} isn't in the games folder any more.")
        mgba = roms.find_mgba(app.get("mgba_path"))
        if mgba is None:
            raise ConfigError("mGBA wasn't found. The admin can set where it is on the Admin page.")
        now, _ = roms.open_state(rom, game)
        if now == "other_game_open":     # nothing changes, not even the profile, until this game can open
            found = roms.cached_scan(app.get("rom_folder"), ttl=0)
            hwnd, open_rom = roms.open_rom(found)
            names = [p.get("game") for p in store.list() if p.get("game")]
            open_game = next((n for n in names if open_rom and roms.match(n, found, app.get("rom_links")) is open_rom), None)
            if check or not switch:
                text = (f"mGBA has {open_game or 'another game'} open. Choose “Save and switch” to save it and open {game}, "
                        "or save there and close mGBA yourself.")
                e.bus.publish("action", {"text": text, "source": "app", "t": time.time()})
                return {"ok": False, "state": now, "message": text, "open_game": open_game,
                        "can_switch": bool(hwnd and open_rom)}
            done = self._save_and_close(hwnd, open_rom, open_game)
            if not done["ok"]:
                e.bus.publish("action", {"text": done["reason"], "source": "app", "t": time.time()})
                return {"ok": False, "state": "switch_failed", "message": done["reason"]}
            app = store.app()
        if check:
            return {"ok": True, "state": now, "message": ""}
        mine = [p for p in store.list() if p.get("game") == game]
        ids = {p["id"] for p in mine}
        last = (app.get("last_profiles") or {}).get(game)
        # The profile asked for, else the one in use if it's this game's, else the one last used for it.
        pid = profile if profile in ids else (
            e.profile["id"] if e.profile and e.profile["id"] in ids else (last if last in ids else (mine[0]["id"] if mine else None)))
        state = rom["states"][0]["path"] if start == "saved" and rom["states"] else None
        result = roms.launch(rom, mgba, state=state, game=game)
        if result["state"] != "other_game_open" and pid and (not e.profile or e.profile["id"] != pid):
            e.load_profile(pid)
            self._after_profile_change()
        if result["state"] in ("launched", "already_open") and e.app_mode:
            e.set_app_mode(False)      # the game is in front: words play it again, no "game" needed
        e.diag.event("game_launch", game=game, rom=rom["file"], start=start, result=result["state"])
        text = {"launched": f"Opening {game} in mGBA",
                "already_open": f"{game} is already open in mGBA: brought it to the front",
                "other_game_open": "mGBA has another game open. Save there and close mGBA, then choose this game again."}[result["state"]]
        e.bus.publish("action", {"text": text, "source": "app", "t": time.time()})
        return {"ok": result["state"] != "other_game_open", **result, "message": text}

    def _save_and_close(self, hwnd, open_rom, open_game) -> dict:
        """Save the open game in a slot the player doesn't use, check it was written, then close mGBA."""
        from . import roms
        store = self.engine.store
        if not hwnd or open_rom is None:
            return {"ok": False, "reason": "The app can't tell which game mGBA has open, so it left it alone. Save there and close mGBA yourself."}
        slots = dict(store.app().get("switch_slots") or {})
        mine = slots.get(open_rom["file"])
        if isinstance(mine, int):            # older builds kept just the slot: unknown time, so not trusted
            mine = {"slot": mine, "time": None}
        mine = mine or {}
        slot = roms.switch_slot(open_rom, mine.get("slot"), mine.get("time"))
        if slot is None:
            return {"ok": False, "reason": "Save-state slots 7, 8 and 9 are all in use for that game, so the app left it alone."}
        done = roms.save_and_close(hwnd, open_rom, slot)
        self.engine.diag.event("save_and_switch", rom=open_rom["file"], slot=slot, **{k: v for k, v in done.items() if k not in ("state", "slot")})
        if done.get("saved") or done["ok"]:
            slots[open_rom["file"]] = {"slot": slot, "time": done.get("written")}
            store.set_app(switch_slots=slots, _quiet=True)
        if done["ok"]:
            self.engine.bus.publish("action", {"text": f"Saved {open_game or 'the game'} (save state {slot}) and closed mGBA",
                                               "source": "app", "t": time.time()})
        return done

    def _after_profile_change(self) -> None:
        if sys.platform == "win32":
            threading.Thread(target=self.auto_setup_mgba, daemon=True).start()

    def auto_setup_mgba(self) -> None:
        """Emulator profiles on the virtual pad: map mGBA's buttons so nobody has to."""
        cfg = (self.engine.profile or {}).get("config", {})
        game = cfg.get("game") or {}
        if game.get("reach") != "emulator" or cfg.get("output", {}).get("controller") != "virtual_xbox":
            return
        try:
            # Only ever once: if the player then maps mGBA by hand, that mapping is left alone.
            if self.engine.store.app().get("mgba_mapped_once"):
                return
            st = emulators.status()
            if st["found"] and st["done"]:
                self.engine.store.set_app(mgba_mapped_once=True)
            if st["found"] and not st["done"] and not st["running"]:
                self.engine.diag.event("mgba_setup", before=self.engine.diag.snapshot_mgba())
                emulators.set_up()
                self.engine.store.set_app(mgba_mapped_once=True)
                self.engine.bus.publish("action", {"text": "mGBA buttons set up for the virtual controller",
                                                   "source": "app", "t": time.time()})
        except Exception:
            pass

    def startup_tasks(self) -> None:
        from . import version
        self.engine.diag.event("app_started", version=version.label(), platform=sys.platform)
        self.engine.diag.start_windows_probes()
        self.engine.recorder.start()
        if sys.platform == "win32":
            self.auto_setup_mgba()
            self.engine.diag.snapshot_mgba()
        self.engine.watcher.start()
        if self.fetch_catalog:
            threading.Thread(target=self.catalog_loop, daemon=True).start()
        if self.cloud.signed_in():
            threading.Thread(target=self._cloud_sync, daemon=True).start()
        app = self.engine.store.app()
        if getattr(sys, "frozen", False) and updater.is_installed():
            try:
                updater.cleanup_old_versions()
            except Exception:
                pass
            self.check_updates(install=bool(app.get("auto_update", True)))
        elif getattr(sys, "frozen", False):
            self._set_update(state="not_installed")

    # ---- lifetime ----------------------------------------------------------------
    def watchdog(self) -> None:
        """Quit once the window has been closed for a while (page reloads reconnect within a second)."""
        start = time.time()
        while self.server is not None:
            time.sleep(1)
            n = self.engine.bus.count
            if n:
                self._had_client = True
                self._no_client_since = time.time()
                continue
            idle = time.time() - self._no_client_since
            if (self._had_client and idle > 8) or (not self._had_client and time.time() - start > 180):
                self.stop()
                return

    def watch_games(self, every: float = 4.0) -> None:
        """A save (or a game file) added to the games folder shows in My Games by itself, without
        waiting for something else to refresh the page."""
        last = None
        while self.server is not None:
            time.sleep(every)
            if not self.engine.bus.count:
                continue
            try:
                lib = self.engine.library()
                sig = json.dumps([lib.get("games"), lib.get("unmatched")], sort_keys=True)
            except Exception:
                continue
            if last is not None and sig != last:
                self.engine._state_changed()
            last = sig

    def stop(self) -> None:
        self.engine.shutdown()
        server, self.server = self.server, None
        if server is not None:
            threading.Thread(target=server.shutdown, daemon=True).start()


def make_handler(app: App):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):  # keep the console quiet
            pass

        def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def _json(self, code: int, data) -> None:
            self._send(code, json.dumps(data).encode(), "application/json")

        def _authorised(self, query: dict) -> bool:
            return secrets.compare_digest(self.headers.get("X-Token") or query.get("token", [""])[0], app.token)

        def do_GET(self):
            url = urlparse(self.path)
            query = parse_qs(url.query)
            path = url.path
            if path == "/api/ping":
                return self._json(200, {"app": APP_ID, "windows": app.engine.bus.count})
            if path == "/" and "state" in query and ("code" in query or "error" in query):
                msg = app.cloud_callback(query)
                page = ("<!doctype html><meta charset=utf-8><title>Accessible Controller</title>"
                        "<body style='font:18px system-ui;background:#0b0d12;color:#eef0f4;display:grid;place-items:center;height:90vh'>"
                        f"<p>{html_escape(msg)}</p>")
                return self._send(200, page.encode(), "text/html; charset=utf-8")
            if path in ("/", "/index.html"):
                html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
                html = html.replace("__TOKEN__", app.token).replace("__VERSION__", version.label())
                return self._send(200, html.encode(), "text/html; charset=utf-8")
            if path.startswith("/static/"):
                f = (WEB_DIR / path[len("/static/"):]).resolve()
                if WEB_DIR.resolve() not in f.parents or not f.is_file():
                    return self._send(404, b"not found", "text/plain")
                ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
                if f.suffix == ".js":
                    ctype = "text/javascript"
                return self._send(200, f.read_bytes(), ctype)
            if not path.startswith("/api/") or not self._authorised(query):
                return self._send(403, b"forbidden", "text/plain")
            name = path[len("/api/"):]
            if name == "events":
                return self._events()
            if name == "face/video":
                return self._face_video()
            try:
                data = app.handle_get(name, query)
            except KeyError:
                return self._send(404, b"not found", "text/plain")
            except (ConfigError, OSError) as exc:
                return self._json(400, {"error": str(exc)})
            extra = None
            if name == "profile/export":
                fname = "".join(c for c in data["name"] if c.isalnum() or c in " -_").strip() or "profile"
                extra = {"Content-Disposition": f'attachment; filename="{fname}.json"'}
                return self._send(200, json.dumps(data, indent=2).encode(), "application/json", extra)
            self._json(200, data)

        def do_POST(self):
            url = urlparse(self.path)
            if not url.path.startswith("/api/") or not self._authorised({}):
                return self._send(403, b"forbidden", "text/plain")
            length = int(self.headers.get("Content-Length") or 0)
            if length > 30_000_000:
                return self._json(413, {"error": "That file is too big (30 MB at most)."})
            try:
                body = json.loads(self.rfile.read(length) or b"{}") if length else {}
                result = app.handle_post(url.path[len("/api/"):], body)
                self._json(200, result or {"ok": True})
            except KeyError as exc:
                self._json(404, {"error": f"unknown request {exc}"})
            except (ConfigError, ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
                self._json(400, {"error": str(exc)})

        def _events(self):
            q = app.engine.bus.subscribe()
            try:
                # A write to a window that stopped reading (asleep, frozen) must not hang this thread forever.
                self.connection.settimeout(15)
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "keep-alive")
                self.end_headers()
                self._event("state", app.engine.snapshot())
                app.engine.bus.delivered(q)
                while app.server is not None:
                    try:
                        kind, data = q.get(timeout=5)
                    except queue.Empty:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
                    else:
                        self._event(kind, data)
                    app.engine.bus.delivered(q)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass
            finally:
                app.engine.bus.unsubscribe(q)
                self.close_connection = True

        def _face_video(self):
            """The camera picture with the face points, for the Calibrate and Play pages."""
            try:
                self.send_response(200)
                self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                app.engine.face.mjpeg(self.wfile)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError, RuntimeError):
                pass
            finally:
                self.close_connection = True

        def _event(self, kind: str, data) -> None:
            self.wfile.write(f"event: {kind}\ndata: {json.dumps(data)}\n\n".encode())
            self.wfile.flush()

    return Handler


# ---- window ----------------------------------------------------------------------

def _find_edge() -> str | None:
    if sys.platform != "win32":
        return None
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"), os.environ.get("LOCALAPPDATA")):
        if base:
            p = Path(base) / "Microsoft" / "Edge" / "Application" / "msedge.exe"
            if p.is_file():
                return str(p)
    return shutil.which("msedge")


def open_window(url: str, data_dir: Path) -> None:
    edge = _find_edge()
    if edge:
        subprocess.Popen([edge, f"--app={url}", f"--user-data-dir={data_dir / 'window'}",
                          "--no-first-run", "--no-default-browser-check", "--window-size=1440,900",
                          "--disable-features=Translate"])
    else:
        webbrowser.open(url)


def _open_folder(path: Path) -> None:
    if sys.platform == "win32":
        os.startfile(str(path))  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)])


def hide_console() -> None:
    """When started from a shortcut, the console window is ours alone: hide it."""
    if sys.platform != "win32":
        return
    try:
        import ctypes
        k32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
        procs = (ctypes.c_uint * 4)()
        if k32.GetConsoleProcessList(procs, 4) <= 2:  # this exe (+ the PyInstaller bootloader)
            hwnd = k32.GetConsoleWindow()
            if hwnd:
                ctypes.windll.user32.ShowWindow(hwnd, 0)  # type: ignore[attr-defined]
    except Exception:
        pass


def _existing_instance() -> dict | None:
    """The copy of the app already running on our port, if any: {"app": ..., "windows": open windows}."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/ping", timeout=1) as r:
            info = json.load(r)
            return info if info.get("app") == APP_ID else None
    except Exception:
        return None


WINDOW_TITLE = "Accessible Controller"   # the page's <title>, which Edge uses for the app window


def _is_edge_window(hwnd) -> bool:
    """Windows: is this window Edge's (the app's own window), not some other window with the same title?"""
    import ctypes
    from ctypes import wintypes
    user32, k32 = ctypes.windll.user32, ctypes.windll.kernel32  # type: ignore[attr-defined]
    cls = ctypes.create_unicode_buffer(64)
    user32.GetClassNameW(hwnd, cls, 64)
    if cls.value != "Chrome_WidgetWin_1":
        return False
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    proc = k32.OpenProcess(0x1000, False, pid.value)       # PROCESS_QUERY_LIMITED_INFORMATION
    if not proc:
        return False
    try:
        path = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if not k32.QueryFullProcessImageNameW(proc, 0, path, ctypes.byref(size)):
            return False
        return Path(path.value).name.lower() == "msedge.exe"
    finally:
        k32.CloseHandle(proc)


def _show_existing_window() -> bool:
    """Windows: bring the app's open window to the front (restoring it if minimised). False if none found."""
    if sys.platform != "win32":
        return False
    try:
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32  # type: ignore[attr-defined]
        found: list[int] = []

        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def each(hwnd, _):
            buf = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(hwnd, buf, 256)
            if buf.value == WINDOW_TITLE and user32.IsWindowVisible(hwnd) and _is_edge_window(hwnd):
                found.append(hwnd)
            return True

        user32.EnumWindows(each, 0)
        if not found:
            return False
        hwnd = found[0]
        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, 9)          # SW_RESTORE
        user32.SetForegroundWindow(hwnd)        # allowed: this process was just started by the player
        return True
    except Exception:
        return False


class AppServer(ThreadingHTTPServer):
    # On Windows, address reuse lets two copies of the app share one port, so a window can load from the
    # copy that is closing. Without it the second copy gets an error, as it does on other systems.
    allow_reuse_address = sys.platform != "win32"
    daemon_threads = True

    def server_bind(self) -> None:
        # HTTPServer also looks up this computer's network name here. On a Mac that can take half a
        # minute, with the app looking dead meanwhile. Nothing uses the name.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


def _bind(app: App, port: int, wait: float = 0) -> AppServer:
    """Take the port, trying for up to `wait` seconds while the copy being replaced lets go of it."""
    deadline = time.monotonic() + wait
    while True:
        try:
            return AppServer(("127.0.0.1", port), make_handler(app))
        except OSError:
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.2)


def _window_after_update(app: App, url: str, wait: float = 6) -> None:
    """The window from before the update reconnects by itself; open a new one only if it doesn't."""
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        if app.server is None or app.engine.bus.count:
            return
        time.sleep(0.2)
    open_window(url, app.engine.store.root)


def run_app(engine: Engine, base_dir: Path, open_ui: bool = True, port: int | None = None,
            ready: threading.Event | None = None, after_update: bool = False) -> int:
    app = App(engine, base_dir)
    want = PORT if port is None else port
    try:
        server = _bind(app, want, wait=20 if after_update else 0)
    except OSError:
        running = _existing_instance() if want == PORT else None
        if running:
            # Already running: show its window, and open one only if it has none.
            if open_ui and not (running.get("windows") and _show_existing_window()):
                open_window(f"http://127.0.0.1:{PORT}/", engine.store.root)
            return 0
        server = _bind(app, 0)
    app.server = server
    app.fetch_catalog = open_ui or getattr(sys, "frozen", False)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"Accessible Controller {version.label()} at {url}", flush=True)
    if engine.store.app().get("auto_listen", True):
        engine.start_listening()
    threading.Thread(target=app.startup_tasks, daemon=True).start()
    threading.Thread(target=app.watch_games, daemon=True).start()
    if open_ui:
        threading.Thread(target=app.watchdog, daemon=True).start()
        if after_update:
            threading.Thread(target=_window_after_update, args=(app, url), daemon=True).start()
        else:
            open_window(url, engine.store.root)
    if ready is not None:
        ready.port = server.server_address[1]  # type: ignore[attr-defined]
        ready.token = app.token  # type: ignore[attr-defined]
        ready.app = app  # type: ignore[attr-defined]
        ready.set()
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        engine.shutdown()
        server.server_close()
    return 0
