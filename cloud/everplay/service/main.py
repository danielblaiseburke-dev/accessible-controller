"""Everplay updates: the one small server behind the phone app's updates (Cloud Run, us-central1).

Sign-in is required in the app, by Google or by email sign-up (Daniel, 31 Dec), and every account keeps
first name, last name and email ("We should always have this basic User info").
- /signin: the page the emailed sign-in link opens on the phone. It hands the link's code to the app.
- /sso: where Google sends the browser back after sign-in. It hands Google's answer to the app.
- /me: keeps the account's first name, last name and email in the private bucket (users/<id>.json).
- /admin/...: the Admin role only (ADMIN_EMAILS): people, invite links, crashes and errors, the AI agents' jobs
  (sources.py reads Crashlytics, New Relic and PostHog). Everyone else is a Normal user.
- /join/<code>: an invite link's page, with the app to download and who to sign in as.
- /latest: for invited people (ALLOWED_EMAILS, or an invite) with a name on file, reads latest.json from the private bucket and
  answers with the newest app and pages versions, each with a download link that works for 15 minutes.

Nothing is public: the bucket is private, and the links are signed for one file each.
"""

from __future__ import annotations

import datetime
import html
import json
import os
import secrets
import urllib.parse

from flask import Flask, Response, jsonify, redirect, request

BUCKET = os.environ.get("BUCKET", "")
ALLOWED = {e.strip().lower() for e in os.environ.get("ALLOWED_EMAILS", "").split(",") if e.strip()}
ADMINS = {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}
INVITE_DAYS = 14
PROJECT = os.environ.get("FIREBASE_PROJECT", "")
LINK_MINUTES = 15
APP_PACKAGE = "app.everplay.phone"

app = Flask(__name__)


def verify(token: str) -> dict:
    """The Firebase sign-in's details, or ValueError. Google's public keys check the signature."""
    from google.auth.transport import requests as grequests
    from google.oauth2 import id_token
    return id_token.verify_firebase_token(token, grequests.Request(), audience=PROJECT)


def storage_client():
    from google.cloud import storage
    return storage.Client()


def signed(blob) -> str:
    """A download link for one private file, signed through IAM (Cloud Run has no key file)."""
    import google.auth
    from google.auth.transport import requests as grequests
    creds, _ = google.auth.default()
    creds.refresh(grequests.Request())
    return blob.generate_signed_url(version="v4", expiration=datetime.timedelta(minutes=LINK_MINUTES), method="GET",
                                    service_account_email=creds.service_account_email, access_token=creds.token)


def claims() -> dict | None:
    """A signed-in account with an email that Google or the emailed link has proved, or None."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    try:
        c = verify(auth[7:])
    except Exception:          # expired, forged or for another project
        return None
    return c if c.get("email_verified") and c.get("email") and c.get("sub") else None


def profile_blob(bucket, c: dict):
    return bucket.blob(f"users/{c['sub']}.json")


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def read_json(blob, default):
    return json.loads(blob.download_as_bytes()) if blob.exists() else default


def invited(bucket) -> set[str]:
    """Emails let in by an invite link, kept in the bucket so the Admin page can add them."""
    return set(read_json(bucket.blob("access/invited.json"), []))


def role(email: str) -> str:
    return "admin" if email in ADMINS else "user"


def allowed(bucket, email: str) -> bool:
    return email in ALLOWED or email in ADMINS or email in invited(bucket)


@app.get("/me")
def me_get():
    c = claims()
    if not c:
        return jsonify(error="not signed in"), 401
    bucket = storage_client().bucket(BUCKET)
    rec = read_json(profile_blob(bucket, c), {})
    email = str(c["email"]).lower()
    return jsonify(first=rec.get("first", ""), last=rec.get("last", ""), email=email, role=role(email), invited=allowed(bucket, email))


@app.post("/me")
def me():
    c = claims()
    if not c:
        return jsonify(error="not signed in"), 401
    body = request.get_json(silent=True) or {}
    first, last = str(body.get("first", "")).strip(), str(body.get("last", "")).strip()
    if not first or not last or len(first) > 60 or len(last) > 60:
        return jsonify(error="first and last name are needed"), 400
    bucket = storage_client().bucket(BUCKET)
    blob = profile_blob(bucket, c)
    old = read_json(blob, {})
    # The email always comes from the sign-in itself: a new one counts only once Firebase has checked it.
    rec = {**old, "first": first, "last": last, "email": str(c["email"]).lower(),
           "provider": (c.get("firebase") or {}).get("sign_in_provider", ""), "updated": now()}
    rec.setdefault("created", rec["updated"])
    blob.upload_from_string(json.dumps(rec), content_type="application/json")
    return jsonify(ok=True, invited=allowed(bucket, rec["email"]), role=role(rec["email"]))


@app.get("/latest")
def latest():
    c = claims()
    if not c:
        return jsonify(error="not signed in"), 401
    bucket = storage_client().bucket(BUCKET)
    pb = profile_blob(bucket, c)
    if not pb.exists():
        return jsonify(need="profile"), 409
    email = str(c["email"]).lower()
    if not allowed(bucket, email):
        return jsonify(need="invite"), 403
    rec = read_json(pb, {})
    if rec.get("email") != email or (rec.get("seen") or "")[:13] != now()[:13]:    # last seen, at most once an hour
        rec.update(email=email, seen=now())
        pb.upload_from_string(json.dumps(rec), content_type="application/json")
    blob = bucket.blob("latest.json")
    if not blob.exists():
        return jsonify(error="nothing published yet"), 404
    man = json.loads(blob.download_as_bytes())
    out = {"app": None, "pages": None}
    for part in ("app", "pages"):
        p = man.get(part)
        if p and p.get("file"):
            out[part] = {k: v for k, v in p.items() if k != "file"}
            out[part]["url"] = signed(bucket.blob(p["file"]))
    return jsonify(out)


def admin() -> dict | None:
    c = claims()
    return c if c and str(c["email"]).lower() in ADMINS else None


@app.get("/admin/<part>")
def admin_part(part):
    if not admin():
        return jsonify(error="admins only"), 403
    import sources
    if part == "analytics":
        return jsonify(analytics=sources.analytics(), people=people())
    if part == "errors":
        return jsonify(crashlytics=sources.crashlytics(), newrelic=sources.new_relic())
    if part == "agents":
        return jsonify(sources.agents())
    if part == "invites":
        return jsonify(invites=invites())
    return jsonify(error="unknown"), 404


def people() -> list[dict]:
    bucket = storage_client().bucket(BUCKET)
    out = []
    for b in bucket.list_blobs(prefix="users/"):
        r = json.loads(b.download_as_bytes())
        out.append({k: r.get(k, "") for k in ("first", "last", "email", "provider", "created", "seen")} | {"role": role(r.get("email", ""))})
    return sorted(out, key=lambda r: r.get("seen") or r.get("created") or "", reverse=True)


def invites() -> list[dict]:
    bucket = storage_client().bucket(BUCKET)
    out = []
    for b in bucket.list_blobs(prefix="invites/"):
        r = json.loads(b.download_as_bytes())
        out.append({k: r.get(k) for k in ("email", "first", "made", "expires", "opened")} | {"link": f"{request.host_url.rstrip('/')}/join/{r['code']}"})
    return sorted(out, key=lambda r: r["made"], reverse=True)


@app.post("/admin/invite")
def admin_invite():
    """User support: a link for a new person. It lets their email in and gives them the app to download."""
    a = admin()
    if not a:
        return jsonify(error="admins only"), 403
    body = request.get_json(silent=True) or {}
    email, first = str(body.get("email", "")).strip().lower(), str(body.get("first", "")).strip()[:60]
    if "@" not in email or "." not in email.split("@")[-1] or len(email) > 200:
        return jsonify(error="that doesn't look like an email address"), 400
    bucket = storage_client().bucket(BUCKET)
    ib = bucket.blob("access/invited.json")
    emails = sorted(set(read_json(ib, [])) | {email})
    ib.upload_from_string(json.dumps(emails), content_type="application/json")
    code = secrets.token_urlsafe(18)
    expires = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=INVITE_DAYS)).isoformat(timespec="seconds")
    rec = {"code": code, "email": email, "first": first, "by": str(a["email"]).lower(), "made": now(), "expires": expires, "opened": None}
    bucket.blob(f"invites/{code}.json").upload_from_string(json.dumps(rec), content_type="application/json")
    return jsonify(link=f"{request.host_url.rstrip('/')}/join/{code}", email=email, expires=expires)


@app.get("/join/<code>")
def join(code):
    if not code.replace("-", "").replace("_", "").isalnum() or len(code) > 40:
        return Response("<p>This invite link isn't complete.</p>", 400, mimetype="text/html")
    bucket = storage_client().bucket(BUCKET)
    blob = bucket.blob(f"invites/{code}.json")
    rec = read_json(blob, None)
    if not rec or rec["expires"] < now():
        return Response("<p>This invite has ended. Ask for a new one.</p>", 410, mimetype="text/html")
    if not rec.get("opened"):
        rec["opened"] = now()
        blob.upload_from_string(json.dumps(rec), content_type="application/json")
    man = read_json(bucket.blob("latest.json"), {})
    app_file = (man.get("app") or {}).get("file")
    download = signed(bucket.blob(app_file)) if app_file else ""
    hi = f"Hi {html.escape(rec['first'])}, you're" if rec.get("first") else "You're"
    button = f'<a class=btn href="{html.escape(download)}">Download Everplay</a>' if download else "<p>The app isn't published yet. Check back soon.</p>"
    page = f"""<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Join Everplay</title>
<style>body{{font:18px system-ui;margin:0;min-height:100vh;display:grid;place-items:center;color:#14243f;
background:linear-gradient(#a9bdf0,#ecdcea 42%,#dcefe6)}}main{{max-width:440px;margin:24px;padding:28px;border-radius:28px;background:rgba(255,255,255,.82)}}
h1{{margin:0 0 8px}}.btn{{display:block;text-align:center;padding:18px;border-radius:999px;background:#14243f;color:#fff;font-weight:700;text-decoration:none;margin:18px 0}}
ol{{padding-left:22px;line-height:1.5}}</style>
<main><h1>Join Everplay</h1><p>{hi} invited to try Everplay on your Android phone.</p>{button}
<ol><li>Open the downloaded file. If Android asks, allow your browser to install apps.</li>
<li>Open Everplay and sign in with <b>{html.escape(rec['email'])}</b>, by Google or by email.</li>
<li>New versions then arrive inside the app.</li></ol></main>"""
    return Response(page, mimetype="text/html", headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/signin")
def signin():
    # Firebase's emailed link lands here with its one-time code; the button gives it to the app.
    code = request.args.get("oobCode", "")
    mode = request.args.get("mode") or "signIn"
    if code and mode != "signIn" and PROJECT:
        # Every other email link (a checked new email, a password reset for another app on this project) goes to
        # Firebase's own page, as if this server weren't here.
        return redirect(f"https://{PROJECT}.firebaseapp.com/__/auth/action?{request.query_string.decode('ascii', 'ignore')}", 302)
    if not code or mode != "signIn":
        return Response("<p>This sign-in link isn't complete. Ask Everplay for a new one.</p>", 400, mimetype="text/html")
    q = urllib.parse.urlencode({"oobCode": code})
    intent = f"intent://signin?{q}#Intent;scheme=everplay;package={APP_PACKAGE};end"
    page = f"""<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<title>Everplay sign-in</title><style>body{{font:18px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:90vh;text-align:center}}
a{{display:inline-block;padding:16px 28px;border-radius:12px;background:#3fbf6f;color:#06210f;font-weight:700;text-decoration:none}}</style>
<div><p>Open this link on the phone with Everplay.</p><p><a href="{html.escape(intent)}">Open Everplay</a></p></div>"""
    return Response(page, mimetype="text/html", headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/sso")
def sso():
    # Google sends the browser back here; the answer goes to the app unchanged, and only the app holds the
    # session that can finish the sign-in with it.
    q = request.query_string.decode("ascii", "ignore")
    if not q or len(q) > 4000:
        return Response("<p>This sign-in isn't complete. Go back to Everplay and try again.</p>", 400, mimetype="text/html")
    intent = f"intent://sso?{q}#Intent;scheme=everplay;package={APP_PACKAGE};end"
    page = f"""<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<title>Everplay sign-in</title><style>body{{font:18px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:90vh;text-align:center}}
a{{display:inline-block;padding:16px 28px;border-radius:12px;background:#3fbf6f;color:#06210f;font-weight:700;text-decoration:none}}</style>
<div><p>Signed in with Google.</p><p><a id=go href="{html.escape(intent)}">Back to Everplay</a></p></div>
<script>location.replace(document.getElementById("go").href)</script>"""
    return Response(page, mimetype="text/html", headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/")
def home():
    return Response("Everplay updates", mimetype="text/plain")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
