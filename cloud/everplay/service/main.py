"""Everplay updates: the one small server behind the phone app's updates (Cloud Run, us-central1).

Sign-in is required in the app, by Google or by email sign-up (Daniel, 31 Dec), and every account keeps
first name, last name and email ("We should always have this basic User info").
- /signin: the page the emailed sign-in link opens on the phone. It hands the link's code to the app.
- /sso: where Google sends the browser back after sign-in. It hands Google's answer to the app.
- /me: keeps the account's first name, last name and email in the private bucket (users/<id>.json).
- /latest: for the people on ALLOWED_EMAILS with a name on file, reads latest.json from the private bucket and
  answers with the newest app and pages versions, each with a download link that works for 15 minutes.

Nothing is public: the bucket is private, and the links are signed for one file each.
"""

from __future__ import annotations

import datetime
import html
import json
import os
import urllib.parse

from flask import Flask, Response, jsonify, request

BUCKET = os.environ.get("BUCKET", "")
ALLOWED = {e.strip().lower() for e in os.environ.get("ALLOWED_EMAILS", "").split(",") if e.strip()}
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


@app.post("/me")
def me():
    c = claims()
    if not c:
        return jsonify(error="not signed in"), 401
    body = request.get_json(silent=True) or {}
    first, last = str(body.get("first", "")).strip(), str(body.get("last", "")).strip()
    if not first or not last or len(first) > 60 or len(last) > 60:
        return jsonify(error="first and last name are needed"), 400
    rec = {"first": first, "last": last, "email": str(c["email"]).lower(),
           "provider": (c.get("firebase") or {}).get("sign_in_provider", ""),
           "updated": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")}
    profile_blob(storage_client().bucket(BUCKET), c).upload_from_string(json.dumps(rec), content_type="application/json")
    return jsonify(ok=True, invited=rec["email"] in ALLOWED)


@app.get("/latest")
def latest():
    c = claims()
    if not c:
        return jsonify(error="not signed in"), 401
    bucket = storage_client().bucket(BUCKET)
    if not profile_blob(bucket, c).exists():
        return jsonify(need="profile"), 409
    if str(c["email"]).lower() not in ALLOWED:
        return jsonify(need="invite"), 403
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


@app.get("/signin")
def signin():
    # Firebase's emailed link lands here with its one-time code; the button gives it to the app.
    code = request.args.get("oobCode", "")
    if not code or request.args.get("mode") not in (None, "", "signIn"):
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
