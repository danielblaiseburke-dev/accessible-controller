"""Google sign-in and cloud saving, against a fake Google and Firestore."""

import io
import json
import os
import urllib.error
import urllib.parse
from pathlib import Path

import pytest

from voice_helper.cloud import Cloud, CloudError
from voice_helper.profiles import ProfileStore

DEFAULT = Path(__file__).resolve().parents[1] / "config" / "default.toml"
CFG = {"project_id": "proj", "api_key": "k", "client_id": "cid", "client_secret": "sec"}


class FakeGoogle:
    """Google's token endpoint, Firebase sign-in and a Firestore that keeps documents in a dict."""

    def __init__(self):
        self.docs: dict[str, dict] = {}
        self.accounts = {"code-dan": ("uid-dan", "dan@gmail.com"), "code-wife": ("uid-wife", "wife@gmail.com")}

    def __call__(self, req, timeout=30):
        url, method = req.full_url, req.get_method()
        body = req.data.decode() if req.data else ""
        if url.startswith("https://oauth2.googleapis.com/token"):
            code = urllib.parse.parse_qs(body)["code"][0]
            assert "code_verifier" in urllib.parse.parse_qs(body)
            return self._ok({"id_token": f"google-{code}"})
        if "accounts:signInWithIdp" in url:
            code = json.loads(body)["postBody"].split("id_token=google-")[1].split("&")[0]
            uid, email = self.accounts[code]
            return self._ok({"idToken": f"fb-{uid}", "refreshToken": f"r-{uid}", "localId": uid, "email": email, "expiresIn": "3600"})
        if "securetoken" in url:
            uid = urllib.parse.parse_qs(body)["refresh_token"][0][2:]
            return self._ok({"id_token": f"fb-{uid}", "expires_in": "3600"})
        assert req.headers.get("Authorization", "").startswith("Bearer fb-")
        path = urllib.parse.unquote(url.split("/documents/", 1)[1].split("?")[0])
        if method == "PATCH":
            self.docs[path] = json.loads(body)["fields"]
            return self._ok({})
        if method == "DELETE":
            self.docs.pop(path, None)
            return self._ok({})
        if path in self.docs:
            return self._ok({"name": path, "fields": self.docs[path]})
        kids = [{"name": f"x/{k}", "fields": v} for k, v in self.docs.items()
                if k.startswith(path + "/") and "/" not in k[len(path) + 1:]]
        if kids:
            return self._ok({"documents": kids})
        raise urllib.error.HTTPError(url, 404, "nf", {}, io.BytesIO(b"{}"))

    @staticmethod
    def _ok(data):
        return io.BytesIO(json.dumps(data).encode())


def make(tmp_path, name, google):
    root = tmp_path / name
    store = ProfileStore(root, DEFAULT)
    store.ensure()
    cloud = Cloud(root, store, opener=google)
    cloud.set_config(CFG)
    store.on_change = None
    return store, cloud


def sign_in(cloud, code):
    url = cloud.begin_signin("http://127.0.0.1:8766/")
    q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    assert q["code_challenge_method"] == ["S256"] and q["client_id"] == ["cid"]
    return cloud.finish_signin({"state": q["state"][0], "code": code})


def test_not_configured(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    store.ensure()
    with pytest.raises(CloudError):
        Cloud(tmp_path, store, opener=FakeGoogle()).begin_signin("http://127.0.0.1:8766/")


def test_admin_then_invited_player_share_profiles(tmp_path):
    g = FakeGoogle()
    dan_store, dan = make(tmp_path, "dan", g)
    st = sign_in(dan, "code-dan")
    assert st["role"] == "admin" and st["email"] == "dan@gmail.com"
    assert any(k.startswith("households/uid-dan/profiles/") for k in g.docs)

    dan.invite("Wife@Gmail.com")
    assert "invites/wife@gmail.com" in g.docs

    wife_store, wife = make(tmp_path, "wife", g)
    # A fresh computer: its starter profiles are newer than Dan's, but the household's copy wins.
    st = sign_in(wife, "code-wife")
    assert st["role"] == "player"
    assert g.docs["households/uid-dan/members/uid-wife"]["role"]["stringValue"] == "player"
    assert {m["email"] for m in dan.members()} == {"dan@gmail.com", "wife@gmail.com"}
    first = dan_store.list()[0]["id"]
    assert wife_store.updated(first) == dan_store.updated(first)

    # A change on Dan's computer reaches the player's computer on the next sync.
    pid = dan_store.list()[0]["id"]
    p = dan_store.get(pid)
    dan_store.save(pid, "Renamed by Dan", p["config"])
    dan._push_profile("uid-dan", pid)
    wife.sync()
    assert wife_store.get(pid)["name"] == "Renamed by Dan"


def test_player_cannot_invite_and_expired_state(tmp_path):
    g = FakeGoogle()
    _, dan = make(tmp_path, "dan", g)
    sign_in(dan, "code-dan")
    dan.invite("wife@gmail.com")
    _, wife = make(tmp_path, "wife", g)
    sign_in(wife, "code-wife")
    with pytest.raises(CloudError):
        wife.invite("someone@gmail.com")
    wife.begin_signin("http://127.0.0.1:8766/")
    with pytest.raises(CloudError):
        wife.finish_signin({"state": "wrong", "code": "code-wife"})


def test_prefs_follow_the_person(tmp_path):
    g = FakeGoogle()
    s1, c1 = make(tmp_path, "pc1", g)
    sign_in(c1, "code-dan")
    s1.set_app(big_text=True)
    c1._push_prefs()
    s2, c2 = make(tmp_path, "pc2", g)
    sign_in(c2, "code-dan")
    assert s2.app()["big_text"] is True


def test_sign_out_forgets_the_session(tmp_path):
    g = FakeGoogle()
    _, c = make(tmp_path, "dan", g)
    sign_in(c, "code-dan")
    assert c.signed_in()
    c.sign_out()
    assert not c.signed_in() and not (tmp_path / "dan" / "cloud_session.json").exists()


def test_pasted_values_are_trimmed(tmp_path):
    store = ProfileStore(tmp_path, DEFAULT)
    cloud = Cloud(tmp_path, store, opener=FakeGoogle())
    cloud.config_file.write_text(json.dumps({**CFG, "client_id": " cid\r\n", "client_secret": "\n"}), encoding="utf-8")
    assert cloud.config()["client_id"] == "cid"
    assert not cloud.configured()      # a blank line isn't a value


def test_player_signs_out_and_gets_everything_back(tmp_path):
    g = FakeGoogle()
    _, dan = make(tmp_path, "dan", g)
    sign_in(dan, "code-dan")
    dan.invite("wife@gmail.com")
    s1, wife = make(tmp_path, "wife", g)
    sign_in(wife, "code-wife")
    pid = s1.list()[0]["id"]
    p = s1.get(pid)
    cfg = {**p["config"], "buttons": {**p["config"]["buttons"], "charge": "A"}, "word_modes": {"charge": "hold"},
           "special": {"count": "after"}, "end_words": {"drop": {"button": "A", "way": "hold"}}}
    s1.save(pid, "Her Zelda", cfg)
    wife._push_profile(wife.session()["household"], pid)
    s1.set_app(big_text=True, auto_listen=False)
    wife._push_prefs()
    wife.sign_out()
    assert s1.get(pid)["name"] == "Her Zelda"          # signing out deletes nothing on this computer
    # Back again, on a fresh computer: her profile, its words and settings, and her preferences return.
    s2, again = make(tmp_path, "wife-new-pc", g)
    sign_in(again, "code-wife")
    back = s2.get(pid)
    assert back["name"] == "Her Zelda"
    assert back["config"]["buttons"]["charge"] == "A" and back["config"]["end_words"]["drop"]["button"] == "A"
    assert back["config"]["special"]["count"] == "after"
    assert s2.app()["big_text"] is True and s2.app()["auto_listen"] is False


def test_face_and_voice_training_follow_the_player(tmp_path):
    g = FakeGoogle()
    _, dan = make(tmp_path, "dan", g)
    sign_in(dan, "code-dan")
    dan.invite("wife@gmail.com")
    _, wife = make(tmp_path, "wife", g)
    sign_in(wife, "code-wife")
    root = tmp_path / "wife"
    (root / "face").mkdir(parents=True, exist_ok=True)
    (root / "face" / "calibration.json").write_text('{"player": "her"}')
    (root / "face" / "model.npz").write_bytes(b"\x00\x01binary model")
    (root / "training").mkdir(exist_ok=True)
    (root / "training" / "summary.json").write_text('{"confirm_ms": 350}')
    (root / "face" / "sessions").mkdir()
    (root / "face" / "sessions" / "clip.npz").write_bytes(b"camera clip")   # recordings stay put
    wife._push_prefs()
    wife.sign_out()
    s2, again = make(tmp_path, "new-pc", g)
    reloaded = []
    again.on_files = lambda: reloaded.append(True)
    sign_in(again, "code-wife")
    new = tmp_path / "new-pc"
    assert (new / "face" / "calibration.json").read_text() == '{"player": "her"}'
    assert (new / "face" / "model.npz").read_bytes() == b"\x00\x01binary model"
    assert (new / "training" / "summary.json").read_text() == '{"confirm_ms": 350}'
    assert not (new / "face" / "sessions").exists()
    assert reloaded
    # A newer calibration made on the new computer is not overwritten by the older cloud copy.
    cal = new / "face" / "calibration.json"
    cal.write_text('{"player": "her", "v": 2}')
    later = cal.stat().st_mtime + 10
    os.utime(cal, (later, later))
    again.sync()
    assert '"v": 2' in cal.read_text()
    import base64
    files = json.loads(g.docs["households/uid-dan/prefs/uid-wife"]["files"]["stringValue"])
    assert b'"v": 2' in base64.b64decode(files["face/calibration.json"]["data"])
