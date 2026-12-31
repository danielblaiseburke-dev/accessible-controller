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
    def list_blobs(self, prefix=""): return [Blob(self.store, n) for n in sorted(self.store) if n.startswith(prefix)]


class Client:
    def __init__(self, store): self.store = store
    def bucket(self, name): return Bucket(self.store)


def setup(monkeypatch, store, claims):
    monkeypatch.setattr(main, "ALLOWED", {"player@example.com"})
    monkeypatch.setattr(main, "ADMINS", {"boss@example.com"})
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
    monkeypatch.setattr(main, "PROJECT", "acp")
    r = c.get("/signin?mode=verifyAndChangeEmail&oobCode=x&apiKey=k")
    assert r.status_code == 302 and r.headers["Location"] == "https://acp.firebaseapp.com/__/auth/action?mode=verifyAndChangeEmail&oobCode=x&apiKey=k"


def test_every_account_keeps_first_last_and_email(monkeypatch):
    store = {"latest.json": json.dumps(MAN).encode()}
    c = setup(monkeypatch, store, {"email": "Player@example.com", "email_verified": True, "sub": "u1",
                                   "firebase": {"sign_in_provider": "google.com"}})
    r = c.get("/latest", headers={"Authorization": "Bearer good"})
    assert r.status_code == 409 and r.get_json() == {"need": "profile"}
    assert c.post("/me", json={"first": "Daniel"}, headers={"Authorization": "Bearer good"}).status_code == 400
    assert c.post("/me", json={"first": "A", "last": "B"}).status_code == 401
    r = c.post("/me", json={"first": " Daniel ", "last": "Burke"}, headers={"Authorization": "Bearer good"})
    assert r.status_code == 200 and r.get_json() == {"ok": True, "invited": True, "role": "user"}
    rec = json.loads(store["users/u1.json"])
    assert (rec["first"], rec["last"], rec["email"], rec["provider"]) == ("Daniel", "Burke", "player@example.com", "google.com")
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 200


def test_google_answer_goes_back_to_the_app(monkeypatch):
    c = setup(monkeypatch, {}, {})
    body = c.get("/sso?state=s1&code=4%2F0A&scope=email").get_data(as_text=True)
    assert "intent://sso?state=s1&amp;code=4%2F0A&amp;scope=email#Intent;scheme=everplay;package=app.everplay.phone;end" in body
    assert c.get("/sso").status_code == 400


def test_roles_and_invite_links(monkeypatch):
    store = {"latest.json": json.dumps(MAN).encode()}
    boss = {"email": "Boss@example.com", "email_verified": True, "sub": "b1"}
    c = setup(monkeypatch, store, boss)
    h = {"Authorization": "Bearer good"}
    c.post("/me", json={"first": "Dan", "last": "B"}, headers=h)
    assert c.get("/me", headers=h).get_json()["role"] == "admin"
    r = c.post("/admin/invite", json={"email": "New@Example.com", "first": "Sam"}, headers=h)
    assert r.status_code == 200
    link = r.get_json()["link"]
    code = link.rsplit("/", 1)[1]
    assert json.loads(store["access/invited.json"]) == ["new@example.com"]
    page = c.get(f"/join/{code}").get_data(as_text=True)
    assert "Hi Sam" in page and "https://signed/app/everplay-20.apk" in page and "new@example.com" in page
    assert json.loads(store[f"invites/{code}.json"])["opened"]
    assert c.get("/join/nope").status_code == 410
    assert c.get("/admin/invites", headers=h).get_json()["invites"][0]["email"] == "new@example.com"
    ppl = c.get("/admin/analytics", headers=h).get_json()
    assert ppl["analytics"] == {"off": "PostHog isn't connected yet"}
    assert ppl["people"][0]["email"] == "boss@example.com" and ppl["people"][0]["role"] == "admin"
    errs = c.get("/admin/errors", headers=h).get_json()
    assert "off" in errs["crashlytics"] and "off" in errs["newrelic"]
    assert "off" in c.get("/admin/agents", headers=h).get_json()
    # the invited person gets updates once they sign in with that email and give a name
    newbie = setup(monkeypatch, store, {"email": "new@example.com", "email_verified": True, "sub": "n1"})
    assert newbie.post("/me", json={"first": "Sam", "last": "Lee"}, headers=h).get_json() == {"ok": True, "invited": True, "role": "user"}
    assert newbie.get("/latest", headers=h).status_code == 200
    assert newbie.get("/admin/analytics", headers=h).status_code == 403
    assert newbie.post("/admin/invite", json={"email": "x@y.com"}, headers=h).status_code == 403


def test_a_changed_email_counts_once_firebase_checked_it(monkeypatch):
    store = {"latest.json": json.dumps(MAN).encode(), "users/u1.json": json.dumps({"first": "D", "last": "B", "email": "old@example.com"}).encode()}
    c = setup(monkeypatch, store, {"email": "Player@example.com", "email_verified": True, "sub": "u1"})
    assert c.get("/latest", headers={"Authorization": "Bearer good"}).status_code == 200
    assert json.loads(store["users/u1.json"])["email"] == "player@example.com"


def test_sources_read_posthog_and_new_relic(monkeypatch):
    import sources
    sources._cache.clear()
    monkeypatch.setenv("POSTHOG_PERSONAL_KEY", "k"); monkeypatch.setenv("POSTHOG_PROJECT", "7")
    monkeypatch.setenv("NEW_RELIC_API_KEY", "nr"); monkeypatch.setenv("NEW_RELIC_ACCOUNT", "42")
    seen = []
    def post(url, body, headers):
        seen.append((url, headers))
        if "newrelic" in url:
            return {"data": {"actor": {"account": {"nrql": {"results": [{"crashException": "NullPointerException", "count": 3, "users": 2}]}}}}}
        q = body["query"]["query"]
        if "agent_job" in q and "properties.error" in q: return {"results": [["assist", "timeout", 2]]}
        if "agent_job" in q: return {"results": [["assist", 10, 8, 420.0, "2026-12-31 05:00:00"]]}
        if "uniqIf" in q: return {"results": [[1, 3, 5]]}
        return {"results": []}
    monkeypatch.setattr(sources, "post_json", post)
    a = sources.analytics()
    assert a["active"] == {"day": 1, "week": 3, "month": 5}
    g = sources.agents()
    assert g["agents"][0] == {"agent": "assist", "jobs": 10, "success": 80, "avgMs": 420, "last": "2026-12-31 05:00:00"}
    assert g["failures"][0]["error"] == "timeout"
    n = sources.new_relic()
    assert n["crashes"][0] == {"title": "NullPointerException", "count": 3, "users": 2}
    assert seen[0][0] == "https://us.posthog.com/api/projects/7/query/" and seen[0][1]["Authorization"] == "Bearer k"
    assert any(h.get("API-Key") == "nr" for _, h in seen)
