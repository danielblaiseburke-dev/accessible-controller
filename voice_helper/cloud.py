"""Google sign-in and cloud saving, all in one Google Cloud project.

Sign-in: the app opens Google's sign-in page in the browser (OAuth 2.0 for desktop apps, with
PKCE and a loopback redirect to this app's own local server). Google's ID token is swapped for a
Firebase Authentication session (Identity Platform), which Firestore's security rules trust.

Saving: each household (the admin and the players they invite) has one place in Firestore:
    households/{household}/members/{uid}   role: "admin" or "player", email
    households/{household}/profiles/{id}   one game profile (JSON), updated time, deleted flag
    households/{household}/prefs/{uid}     that person's app preferences
    users/{uid}                            which household this person belongs to
    invites/{email}                        an admin's invitation for a player
The rules in cloud/firestore.rules let only members read their household, and only the admin
invite people. The first person to sign in becomes the admin of a new household; anyone the
admin invites joins it as a player.

Nothing secret lives in the repository. The project's public identifiers (project id, web API
key, desktop OAuth client) come from a cloud_config.json written at build time from GitHub
secrets, or typed into the Admin page, which saves them in the settings folder. Each person's
sign-in (a Firebase refresh token) stays in the settings folder on their computer. AI keys are
never uploaded.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .config import ConfigError

CONFIG_KEYS = ("project_id", "api_key", "client_id", "client_secret")
BUNDLED_CONFIG = Path(__file__).with_name("cloud_config.json")
PREF_KEYS = ("auto_listen", "big_text")          # preferences that follow a person between computers
# The player's own files that follow her too: face settings, calibration, trained face movements and
# the last voice training result. Recorded camera clips and voice recordings stay on the computer.
PLAYER_FILES = ("face/face.json", "face/calibration.json", "face/model.npz", "face/model.report.json",
                "training/summary.json")
FILES_MAX = 700_000                                # Firestore documents hold up to 1 MiB
GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
IDP_SIGNIN = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key={key}"
REFRESH = "https://securetoken.googleapis.com/v1/token?key={key}"
FIRESTORE = "https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents"


class CloudError(ConfigError):
    pass


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _value(v):
    """Python -> Firestore value."""
    if isinstance(v, bool):
        return {"booleanValue": v}
    if isinstance(v, (int, float)):
        return {"doubleValue": float(v)}
    if v is None:
        return {"nullValue": None}
    return {"stringValue": str(v)}


def _plain(fields: dict) -> dict:
    """Firestore fields -> Python."""
    out = {}
    for k, v in (fields or {}).items():
        if "stringValue" in v:
            out[k] = v["stringValue"]
        elif "doubleValue" in v:
            out[k] = v["doubleValue"]
        elif "integerValue" in v:
            out[k] = int(v["integerValue"])
        elif "booleanValue" in v:
            out[k] = v["booleanValue"]
        else:
            out[k] = None
    return out


class Cloud:
    def __init__(self, root: Path, store, opener=None, publish=None):
        self.root = Path(root)
        self.store = store
        self._open = opener or urllib.request.urlopen
        self._publish = publish or (lambda *_: None)
        self.session_file = self.root / "cloud_session.json"
        self.on_files = None        # called after files from the cloud were written (the face settings reload)
        self.config_file = self.root / "cloud.json"
        self._pending: dict | None = None
        self._id_token: str | None = None
        self._id_expires = 0.0
        self._lock = threading.RLock()
        self._push_timer: threading.Timer | None = None
        self.error = ""
        self.syncing = False

    # ---- configuration ------------------------------------------------------------------
    def config(self) -> dict:
        cfg = {}
        for src in (BUNDLED_CONFIG, self.config_file):
            try:
                saved = json.loads(src.read_text(encoding="utf-8-sig"))
                # A value pasted on a phone often brings a space or line break along.
                cfg.update({k: str(v).strip() for k, v in saved.items() if k in CONFIG_KEYS and str(v or "").strip()})
            except (OSError, ValueError):
                pass
        for k in CONFIG_KEYS:
            env = os.environ.get(f"AC_CLOUD_{k.upper()}")
            if env:
                cfg[k] = env
        return cfg

    def configured(self) -> bool:
        cfg = self.config()
        return all(cfg.get(k) for k in CONFIG_KEYS)

    def set_config(self, values: dict) -> dict:
        """Admin: save the project's identifiers (blank keeps the current value)."""
        cur = {}
        try:
            cur = json.loads(self.config_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
        for k in CONFIG_KEYS:
            v = str(values.get(k) or "").strip()
            if v:
                cur[k] = v
        self.root.mkdir(parents=True, exist_ok=True)
        self.config_file.write_text(json.dumps(cur, indent=2), encoding="utf-8")
        return self.status(admin=True)

    # ---- session ------------------------------------------------------------------------
    def session(self) -> dict:
        try:
            return json.loads(self.session_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def _save_session(self, s: dict) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        self.session_file.write_text(json.dumps(s, indent=2), encoding="utf-8")

    def role(self) -> str | None:
        return self.session().get("role")

    def status(self, admin: bool = False) -> dict:
        s = self.session()
        cfg = self.config()
        out = {"configured": self.configured(), "signed_in": bool(s.get("refresh_token")), "email": s.get("email"),
               "name": s.get("name"), "role": s.get("role"), "synced": s.get("synced"), "syncing": self.syncing,
               "error": self.error, "pending": self._pending is not None}
        if admin:
            out["config"] = {k: bool(cfg.get(k)) for k in CONFIG_KEYS}
            out["project_id"] = cfg.get("project_id")
        return out

    # ---- HTTP ---------------------------------------------------------------------------
    def _call(self, method: str, url: str, body=None, form: bool = False, auth: str | None = None) -> dict:
        data, headers = None, {"User-Agent": "AccessibleController"}
        if body is not None:
            if form:
                data = urllib.parse.urlencode(body).encode()
                headers["Content-Type"] = "application/x-www-form-urlencoded"
            else:
                data = json.dumps(body).encode()
                headers["Content-Type"] = "application/json"
        if auth:
            headers["Authorization"] = f"Bearer {auth}"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with self._open(req, timeout=30) as r:
                raw = r.read()
        except urllib.error.HTTPError as exc:
            if exc.code == 404 and method == "GET":
                return {}
            try:
                msg = json.loads(exc.read() or b"{}").get("error", {})
                msg = msg.get("message") if isinstance(msg, dict) else msg
            except (ValueError, AttributeError):
                msg = ""
            raise CloudError(f"Cloud request failed ({exc.code}){': ' + str(msg) if msg else ''}.") from exc
        except (urllib.error.URLError, OSError) as exc:
            raise CloudError(f"Can't reach Google: {exc}") from exc
        return json.loads(raw or b"{}")

    # ---- sign in ------------------------------------------------------------------------
    def begin_signin(self, redirect_uri: str) -> str:
        """Returns Google's sign-in address; the browser comes back to redirect_uri."""
        if not self.configured():
            raise CloudError("Sign-in isn't set up yet. The admin adds the Google Cloud project on the Admin page.")
        cfg = self.config()
        verifier = _b64(secrets.token_bytes(48))
        state = secrets.token_urlsafe(16)
        self._pending = {"state": state, "verifier": verifier, "redirect": redirect_uri, "at": time.time()}
        q = {"client_id": cfg["client_id"], "redirect_uri": redirect_uri, "response_type": "code",
             "scope": "openid email profile", "state": state, "prompt": "select_account",
             "code_challenge": _b64(hashlib.sha256(verifier.encode()).digest()), "code_challenge_method": "S256"}
        return f"{GOOGLE_AUTH}?{urllib.parse.urlencode(q)}"

    def finish_signin(self, query: dict) -> dict:
        """The browser came back from Google with a code: sign in, join the household, sync."""
        p, self._pending = self._pending, None
        if not p or query.get("state") != p["state"] or time.time() - p["at"] > 900:
            raise CloudError("That sign-in expired. Press Sign in with Google again.")
        if query.get("error"):
            raise CloudError("Sign-in was cancelled.")
        cfg = self.config()
        tok = self._call("POST", GOOGLE_TOKEN, {
            "code": query.get("code", ""), "client_id": cfg["client_id"], "client_secret": cfg["client_secret"],
            "redirect_uri": p["redirect"], "grant_type": "authorization_code", "code_verifier": p["verifier"]}, form=True)
        if not tok.get("id_token"):
            raise CloudError("Google didn't confirm the sign-in.")
        fb = self._call("POST", IDP_SIGNIN.format(key=cfg["api_key"]), {
            "postBody": f"id_token={tok['id_token']}&providerId=google.com", "requestUri": "http://localhost",
            "returnSecureToken": True, "returnIdpCredential": True})
        if not fb.get("idToken"):
            raise CloudError("Google Cloud didn't accept the sign-in.")
        with self._lock:
            self._id_token, self._id_expires = fb["idToken"], time.time() + int(fb.get("expiresIn", 3600)) - 120
            s = {"uid": fb["localId"], "email": (fb.get("email") or "").lower(), "name": fb.get("displayName") or "",
                 "refresh_token": fb["refreshToken"]}
            self._save_session(s)
        self.error = ""
        self.join_household()
        self.sync()
        return self.status()

    def sign_out(self) -> dict:
        with self._lock:
            self._id_token, self._id_expires = None, 0
            self.session_file.unlink(missing_ok=True)
        return self.status()

    def _token(self) -> str:
        with self._lock:
            if self._id_token and time.time() < self._id_expires:
                return self._id_token
            s = self.session()
            if not s.get("refresh_token"):
                raise CloudError("Not signed in.")
            r = self._call("POST", REFRESH.format(key=self.config()["api_key"]),
                           {"grant_type": "refresh_token", "refresh_token": s["refresh_token"]}, form=True)
            self._id_token = r.get("id_token")
            self._id_expires = time.time() + int(r.get("expires_in", 3600)) - 120
            if r.get("refresh_token") and r["refresh_token"] != s["refresh_token"]:
                self._save_session({**s, "refresh_token": r["refresh_token"]})
            return self._id_token

    # ---- Firestore ----------------------------------------------------------------------
    def _doc_url(self, path: str) -> str:
        return f"{FIRESTORE.format(project=self.config()['project_id'])}/{path}"

    def _get(self, path: str) -> dict | None:
        r = self._call("GET", self._doc_url(path), auth=self._token())
        return _plain(r.get("fields")) if r else None

    def _put(self, path: str, data: dict) -> None:
        self._call("PATCH", self._doc_url(path), {"fields": {k: _value(v) for k, v in data.items()}}, auth=self._token())

    def _delete(self, path: str) -> None:
        self._call("DELETE", self._doc_url(path), auth=self._token())

    def _list(self, path: str) -> dict[str, dict]:
        out, page = {}, ""
        while True:
            r = self._call("GET", self._doc_url(path) + f"?pageSize=300{'&pageToken=' + page if page else ''}", auth=self._token())
            for d in r.get("documents", []):
                out[d["name"].rsplit("/", 1)[1]] = _plain(d.get("fields"))
            page = r.get("nextPageToken")
            if not page:
                return out

    # ---- household and roles ------------------------------------------------------------
    def join_household(self) -> dict:
        s = self.session()
        uid, email = s["uid"], s.get("email", "")
        me = self._get(f"users/{uid}") or {}
        h = me.get("household")
        if h:
            m = self._get(f"households/{h}/members/{uid}") or {}
            role = m.get("role") or "player"
        else:
            inv = self._get(f"invites/{urllib.parse.quote(email, safe='')}") if email else None
            if inv and inv.get("household"):
                h, role = inv["household"], "player"
            else:
                h, role = uid, "admin"   # the first person to sign in sets up a new household
            self._put(f"households/{h}/members/{uid}", {"role": role, "email": email, "name": s.get("name", ""), "joined": time.time()})
            self._put(f"users/{uid}", {"household": h, "email": email})
        self._save_session({**self.session(), "household": h, "role": role})
        self._publish("cloud", self.status())
        return {"household": h, "role": role}

    def invite(self, email: str) -> dict:
        s = self.session()
        if s.get("role") != "admin":
            raise CloudError("Only the admin's Google account can invite players.")
        email = (email or "").strip().lower()
        if "@" not in email or "." not in email.split("@")[-1]:
            raise CloudError("Type the player's Gmail address.")
        self._put(f"invites/{urllib.parse.quote(email, safe='')}", {"household": s["household"], "by": s.get("email", ""), "at": time.time()})
        return {"invited": email, "members": self.members()}

    def members(self) -> list[dict]:
        s = self.session()
        if not s.get("household"):
            return []
        ms = self._list(f"households/{s['household']}/members")
        return sorted(({"email": m.get("email"), "name": m.get("name"), "role": m.get("role")} for m in ms.values()),
                      key=lambda m: (m["role"] != "admin", m["email"] or ""))

    # ---- sync ---------------------------------------------------------------------------
    def signed_in(self) -> bool:
        s = self.session()
        return bool(s.get("refresh_token") and s.get("household")) and self.configured()

    def sync(self) -> dict:
        """Two-way: the newer copy of each profile wins; deletions travel too."""
        if not self.signed_in():
            return self.status()
        s = self.session()
        h = s["household"]
        self.syncing = True
        self._publish("cloud", self.status())
        try:
            remote = self._list(f"households/{h}/profiles")
            local = {p["id"]: p for p in self.store.list()}
            # The first sync on a computer: the household's saved copy wins over this computer's
            # starter profiles, even if those were made more recently.
            first = not s.get("synced")
            for pid, r in remote.items():
                l_upd = self.store.updated(pid) if pid in local else 0
                r_upd = float(r.get("updated") or 0)
                if r.get("deleted"):
                    if pid in local and r_upd >= l_upd and len(local) > 1:
                        self.store.delete(pid, quiet=True)
                        local.pop(pid)
                elif r_upd > l_upd or (first and pid in local):
                    try:
                        self.store.put_raw(pid, r.get("name") or pid, json.loads(r.get("json") or "{}"), r_upd)
                    except (ConfigError, ValueError):
                        continue
            for pid in local:
                r = remote.get(pid)
                if not r or (not first and not r.get("deleted") and self.store.updated(pid) > float(r.get("updated") or 0)):
                    self._push_profile(h, pid)
            prefs = self._get(f"households/{h}/prefs/{s['uid']}")
            if prefs:
                self.store.set_app(**{k: prefs[k] for k in PREF_KEYS if k in prefs}, _quiet=True)
                if self._take_player_files(prefs.get("files")):
                    self._push_prefs()
                if self.on_files:
                    self.on_files()
            else:
                self._push_prefs()
            self._save_session({**self.session(), "synced": time.time()})
            self.error = ""
        except CloudError as exc:
            self.error = str(exc)
        finally:
            self.syncing = False
        self._publish("cloud", self.status())
        return self.status()

    def _push_profile(self, h: str, pid: str) -> None:
        p = self.store.get(pid)
        self._put(f"households/{h}/profiles/{pid}", {"name": p["name"], "json": json.dumps(p["config"]),
                                                       "updated": self.store.updated(pid), "deleted": False})

    def _push_prefs(self) -> None:
        s = self.session()
        app = self.store.app()
        self._put(f"households/{s['household']}/prefs/{s['uid']}",
                  {**{k: app.get(k) for k in PREF_KEYS}, "files": json.dumps(self._player_files())})

    def _player_files(self) -> dict:
        out, size = {}, 0
        for rel in PLAYER_FILES:
            f = self.root / rel
            if not f.is_file():
                continue
            data = base64.b64encode(f.read_bytes()).decode()
            if size + len(data) > FILES_MAX:
                continue   # too big to keep in the cloud: it stays on this computer
            size += len(data)
            out[rel] = {"data": data, "updated": f.stat().st_mtime}
        return out

    def _take_player_files(self, raw: str | None) -> bool:
        """Write the cloud copy of each player file that is newer. True if this computer has newer ones."""
        try:
            remote = json.loads(raw or "{}")
        except ValueError:
            remote = {}
        newer_here = False
        for rel in PLAYER_FILES:
            f, r = self.root / rel, remote.get(rel)
            here = f.stat().st_mtime if f.is_file() else 0
            if r and float(r.get("updated") or 0) > here + 1:
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_bytes(base64.b64decode(r["data"]))
                os.utime(f, (float(r["updated"]), float(r["updated"])))
            elif here and (not r or here > float(r.get("updated") or 0) + 1):
                newer_here = True
        return newer_here

    def changed(self, kind: str, pid: str | None = None) -> None:
        """Called by the profile store after a local change: send it shortly, in the background."""
        if not self.signed_in():
            return

        def send():
            try:
                h = self.session()["household"]
                if kind == "save" and pid:
                    self._push_profile(h, pid)
                elif kind == "delete" and pid:
                    self._put(f"households/{h}/profiles/{pid}", {"deleted": True, "updated": time.time(), "name": pid, "json": "{}"})
                elif kind == "app":
                    self._push_prefs()
                self._save_session({**self.session(), "synced": time.time()})
                self.error = ""
            except (CloudError, ConfigError, OSError) as exc:
                self.error = str(exc)
            self._publish("cloud", self.status())

        threading.Thread(target=send, daemon=True).start()
