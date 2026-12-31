import json

import main


class Blob:
    def __init__(self, store, name): self.store, self.name = store, name
    def exists(self): return self.name in self.store
    def download_as_bytes(self): return self.store[self.name]


class Bucket:
    def __init__(self, store): self.store = store
    def blob(self, name): return Blob(self.store, name)


class Client:
    def __init__(self, store): self.store = store
    def bucket(self, name): return Bucket(self.store)


def setup(monkeypatch, store, claims):
    monkeypatch.setattr(main, "ALLOWED", {"player@example.com"})
    monkeypatch.setattr(main, "storage_client", lambda: Client(store))
    monkeypatch.setattr(main, "signed", lambda blob: "https://signed/" + blob.name)
    def verify(token):
        if token != "good": raise ValueError("bad token")
        return claims
    monkeypatch.setattr(main, "verify", verify)
    return main.app.test_client()


MAN = {"app": {"version": 20, "sha256": "ab", "size": 5, "file": "app/everplay-20.apk"},
       "pages": {"version": "p7", "minApp": 20, "sha256": "cd", "file": "pages/p7.zip"}}


def test_latest_for_the_player(monkeypatch):
    c = setup(monkeypatch, {"latest.json": json.dumps(MAN).encode()}, {"email": "Player@example.com", "email_verified": True})
    r = c.get("/latest", headers={"Authorization": "Bearer good"})
    assert r.status_code == 200
    j = r.get_json()
    assert j["app"] == {"version": 20, "sha256": "ab", "size": 5, "url": "https://signed/app/everplay-20.apk"}
    assert j["pages"]["url"] == "https://signed/pages/p7.zip" and "file" not in j["pages"]


def test_nobody_else(monkeypatch):
    store = {"latest.json": json.dumps(MAN).encode()}
    c = setup(monkeypatch, store, {"email": "someone@example.com", "email_verified": True})
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 401
    c = setup(monkeypatch, store, {"email": "player@example.com", "email_verified": False})
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 401
    assert c.get("/latest", headers={"Authorization": "Bearer forged"}).status_code == 401
    assert c.get("/latest").status_code == 401


def test_nothing_published(monkeypatch):
    c = setup(monkeypatch, {}, {"email": "player@example.com", "email_verified": True})
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 404


def test_signin_page_hands_the_code_to_the_app(monkeypatch):
    c = setup(monkeypatch, {}, {})
    r = c.get("/signin?mode=signIn&oobCode=abc%26x&apiKey=k")
    body = r.get_data(as_text=True)
    assert r.status_code == 200 and "intent://signin?oobCode=abc%26x#Intent;scheme=everplay;package=app.everplay.phone;end" in body
    assert c.get("/signin").status_code == 400
    assert c.get("/signin?mode=resetPassword&oobCode=x").status_code == 400
