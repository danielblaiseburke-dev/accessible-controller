import json

import main


class Blob:
    def __init__(self, store, name): self.store, self.name = store, name
    def exists(self): return self.name in self.store
    def download_as_bytes(self): return self.store[self.name]
    def upload_from_string(self, data, content_type=None): self.store[self.name] = data.encode() if isinstance(data, str) else data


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
    c = setup(monkeypatch, {"latest.json": json.dumps(MAN).encode(), "users/u1.json": b"{}"}, {"email": "Player@example.com", "email_verified": True, "sub": "u1"})
    r = c.get("/latest", headers={"Authorization": "Bearer good"})
    assert r.status_code == 200
    j = r.get_json()
    assert j["app"] == {"version": 20, "sha256": "ab", "size": 5, "url": "https://signed/app/everplay-20.apk"}
    assert j["pages"]["url"] == "https://signed/pages/p7.zip" and "file" not in j["pages"]


def test_nobody_else(monkeypatch):
    store = {"latest.json": json.dumps(MAN).encode(), "users/u2.json": b"{}"}
    c = setup(monkeypatch, store, {"email": "someone@example.com", "email_verified": True, "sub": "u2"})
    r = c.get("/latest", headers={"Authorization": "Bearer good"})
    assert r.status_code == 403 and r.get_json() == {"need": "invite"}
    c = setup(monkeypatch, store, {"email": "player@example.com", "email_verified": False, "sub": "u2"})
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 401
    assert c.get("/latest", headers={"Authorization": "Bearer forged"}).status_code == 401
    assert c.get("/latest").status_code == 401


def test_nothing_published(monkeypatch):
    c = setup(monkeypatch, {"users/u1.json": b"{}"}, {"email": "player@example.com", "email_verified": True, "sub": "u1"})
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 404


def test_signin_page_hands_the_code_to_the_app(monkeypatch):
    c = setup(monkeypatch, {}, {})
    r = c.get("/signin?mode=signIn&oobCode=abc%26x&apiKey=k")
    body = r.get_data(as_text=True)
    assert r.status_code == 200 and "intent://signin?oobCode=abc%26x#Intent;scheme=everplay;package=app.everplay.phone;end" in body
    assert c.get("/signin").status_code == 400
    assert c.get("/signin?mode=resetPassword&oobCode=x").status_code == 400


def test_every_account_keeps_first_last_and_email(monkeypatch):
    store = {"latest.json": json.dumps(MAN).encode()}
    c = setup(monkeypatch, store, {"email": "Player@example.com", "email_verified": True, "sub": "u1",
                                   "firebase": {"sign_in_provider": "google.com"}})
    r = c.get("/latest", headers={"Authorization": "Bearer good"})
    assert r.status_code == 409 and r.get_json() == {"need": "profile"}
    assert c.post("/me", json={"first": "Daniel"}, headers={"Authorization": "Bearer good"}).status_code == 400
    assert c.post("/me", json={"first": "A", "last": "B"}).status_code == 401
    r = c.post("/me", json={"first": " Daniel ", "last": "Burke"}, headers={"Authorization": "Bearer good"})
    assert r.status_code == 200 and r.get_json() == {"ok": True, "invited": True}
    rec = json.loads(store["users/u1.json"])
    assert (rec["first"], rec["last"], rec["email"], rec["provider"]) == ("Daniel", "Burke", "player@example.com", "google.com")
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 200


def test_google_answer_goes_back_to_the_app(monkeypatch):
    c = setup(monkeypatch, {}, {})
    body = c.get("/sso?state=s1&code=4%2F0A&scope=email").get_data(as_text=True)
    assert "intent://sso?state=s1&amp;code=4%2F0A&amp;scope=email#Intent;scheme=everplay;package=app.everplay.phone;end" in body
    assert c.get("/sso").status_code == 400
