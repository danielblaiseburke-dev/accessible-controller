"""Check the repository secrets against the real services. Prints only OK / MISSING / PROBLEM.

Run by .github/workflows/check-services.yml. The repository and its logs are public, so this never
prints a key, a secret or a raw answer from a service. The one name it can print is the project ID.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

problems = 0
EXPECTED_NUMBER_SHA256 = "31b80cd9fe18080df8145b5cc333aaa599ae4ec27bed74980d9e465673739dd3"


def say(name: str, ok: bool, note: str = "") -> None:
    global problems
    problems += not ok
    print(f"{'OK     ' if ok else 'PROBLEM'} {name}{': ' + note if note else ''}", flush=True)


def call(url: str, data=None, headers=None, method=None) -> tuple[int, dict | list]:
    """(status, JSON). Status 0 means the service couldn't be reached."""
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, json.loads(exc.read() or b"{}")
        except ValueError:
            return exc.code, {}
    except (OSError, ValueError):
        return 0, {}


def secret(name: str, pattern: str, looks_like: str) -> str:
    v = os.environ.get(name, "")
    if not v:
        say(name, False, "MISSING, not saved as a repository secret")
    elif v != v.strip():
        shape = "right shape otherwise" if re.fullmatch(pattern, v.strip()) else f"and doesn't look like {looks_like}"
        say(name, False, f"has a space or line break at the start or end, {shape}")
    elif not re.fullmatch(pattern, v):
        say(name, False, f"saved, but it doesn't look like {looks_like}")
    else:
        say(name, True, "saved, right shape")
    return v.strip()


def reason(body) -> str:
    """The service's short error code only (letters, digits, underscore)."""
    err = body.get("error", "") if isinstance(body, dict) else ""
    text = (err.get("message") or err.get("status") or "") if isinstance(err, dict) else str(err)
    m = re.match(r"[A-Za-z_]+(?= |$)", text)
    return m.group(0) if m else "no detail"


def firestore(label: str, project: str) -> None:
    """Rules or a missing sign-in say "Missing or insufficient permissions". A project that doesn't
    exist also answers 403, but with different words, so the status alone proves nothing."""
    code, body = call(f"https://firestore.googleapis.com/v1/projects/{urllib.parse.quote(project, safe='')}"
                      "/databases/(default)/documents/households/check")
    text = str((body.get("error") or {}).get("message", "")) if isinstance(body, dict) else ""
    ok = code == 403 and "insufficient permissions" in text
    say(f"Firestore database exists and refuses strangers ({label})", ok, "" if ok else
        "a stranger can read it, so the rules are NOT protecting it" if code == 200 else
        "no database in this project" if code == 404 else
        "the Firestore service is off, or there is no such project" if code == 403 else str(code))


def client_kind(cid: str) -> None:
    """Desktop clients accept a 127.0.0.1 return address and have a secret."""
    code, body = call("https://oauth2.googleapis.com/token", urllib.parse.urlencode({
        "code": "made-up", "client_id": cid, "grant_type": "authorization_code",
        "redirect_uri": "http://127.0.0.1:8766/", "code_verifier": "x" * 43}).encode())
    has_secret = "secret is missing" in str(body.get("error_description", "")).lower()
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": cid, "redirect_uri": "http://127.0.0.1:8766/", "response_type": "code", "scope": "openid email profile"})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r:
            final = r.geturl()
    except urllib.error.HTTPError as exc:
        final = exc.geturl() or ""
    except OSError:
        final = ""
    err = urllib.parse.parse_qs(urllib.parse.urlparse(final).query).get("authError", [""])[0]
    try:
        text = base64.urlsafe_b64decode(err + "=" * (-len(err) % 4)).decode("latin-1") if err else ""
    except ValueError:
        text = "unreadable"
    m = re.search(r"[a-z]+(?:_[a-z]+)+", text)
    say("Google's sign-in page opens for this client with the app's return address", bool(final) and not err,
        (m.group(0) if m else "refused") if err else "")
    print(f"INFO    Client type has a secret: {'yes (Desktop or Web)' if has_secret else 'no (Android, iOS or similar)'}", flush=True)


def google() -> None:
    project = secret("GCP_PROJECT_ID", r"[a-z][a-z0-9-]{4,28}[a-z0-9]", "a project ID (small letters, digits, dashes)")
    key = secret("FIREBASE_API_KEY", r"AIza[\w-]{35}", "a web API key (starts with AIza)")
    cid = secret("GOOGLE_OAUTH_CLIENT_ID", r"\d+-\w+\.apps\.googleusercontent\.com", "a client ID (ends with apps.googleusercontent.com)")
    csec = secret("GOOGLE_OAUTH_CLIENT_SECRET", r"GOCSPX-[\w-]+", "a client secret (starts with GOCSPX-)")
    number, doms = "", []
    if key:
        k = urllib.parse.quote(key, safe="")
        code, body = call(f"https://identitytoolkit.googleapis.com/v1/projects?key={k}")
        number = str(body.get("projectId", "")) if code == 200 else ""
        say("Web API key accepted, Authentication is set up", code == 200, "" if code == 200 else f"{code} {reason(body)}")
        if code == 200 and project:
            doms = [d for d in body.get("authorizedDomains", []) if d.endswith(".firebaseapp.com")]
            same = f"{project}.firebaseapp.com" in doms
            say("Web API key and project ID are the same project", same, "" if same else
                "the key's project lists no address of its own" if not doms else
                "GCP_PROJECT_ID is the start of the real ID, the ending is missing" if doms[0].startswith(project + "-")
                else "GCP_PROJECT_ID is a different project from the API key")
        code, body = call(f"https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key={k}",
                          json.dumps({"providerId": "google.com", "continueUri": "http://localhost"}).encode(),
                          {"Content-Type": "application/json"})
        ok = code == 200 and bool(body.get("authUri"))
        say("Google is turned on as a sign-in method", ok, "" if ok else f"{code} {reason(body)}")
        if not ok:
            # A second way to ask: a made-up Google sign-in is "invalid" when Google is on, "not allowed" when off.
            _, b2 = call(f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key={k}", json.dumps({
                "postBody": "id_token=made-up&providerId=google.com", "requestUri": "http://localhost",
                "returnSecureToken": True}).encode(), {"Content-Type": "application/json"})
            for label, b in (("sign-in page", body), ("made-up sign-in", b2)):
                msg = str((b.get("error") or {}).get("message", "")) if isinstance(b, dict) else ""
                print(f"INFO    Google's words ({label}): {re.sub(r'[^A-Za-z_ :.,]', '#', msg)[:160]}", flush=True)
            # Which other sign-in methods are on: shows whether Authentication was changed at all.
            for prov in ("facebook.com", "github.com", "apple.com", "microsoft.com"):
                c3, _ = call(f"https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key={k}",
                             json.dumps({"providerId": prov, "continueUri": "http://localhost"}).encode(),
                             {"Content-Type": "application/json"})
                if c3 == 200:
                    print(f"INFO    {prov} is turned on instead", flush=True)
        web = urllib.parse.parse_qs(urllib.parse.urlparse(body.get("authUri", "")).query).get("client_id", [""])[0] if ok else ""
        if cid and web:
            say("Client ID is the Desktop one, not Firebase's own web client", cid != web)
    if project == "accessible-controller":
        print("INFO    GCP_PROJECT_ID is the project's name as typed, with no ending", flush=True)
    if number:
        same = hashlib.sha256(number.encode()).hexdigest() == EXPECTED_NUMBER_SHA256
        say("API key belongs to the expected Firebase project number", same)
    if cid and number:
        say("Desktop client is in the same project", cid.split("-")[0] == number)
    if cid:
        client_kind(cid)
    if csec:
        print(f"INFO    Client secret length {len(csec)} (Google's are normally 35)", flush=True)
    if cid and csec:
        # A made-up code: a good client gets "invalid_grant", a bad one "invalid_client".
        code, body = call("https://oauth2.googleapis.com/token", urllib.parse.urlencode({
            "code": "made-up", "client_id": cid, "client_secret": csec, "grant_type": "authorization_code",
            "redirect_uri": "http://127.0.0.1:8766/", "code_verifier": "x" * 43}).encode())
        say("Client ID and secret accepted by Google", reason(body) == "invalid_grant",
            "" if reason(body) == "invalid_grant" else f"{code} {reason(body)}, " + (
                "Google doesn't know this client ID" if "not found" in str(body.get("error_description", "")).lower()
                else "Google knows the client ID, but the secret is wrong"))
    real = doms[0].removesuffix(".firebaseapp.com") if doms else ""
    # Only ever ask the project the API key belongs to: a wrong project ID could be a stranger's.
    if real and real != project:
        # A project ID is a public name (it's in the app's download), not a key. Naming it here lets
        # the admin open the right project.
        print(f"INFO    The API key's project is {real}", flush=True)
    if real:
        firestore("API key's project", real)


def twitch() -> None:
    cid = secret("TWITCH_CLIENT_ID", r"[a-z0-9]{20,40}", "a Twitch client ID")
    csec = secret("TWITCH_CLIENT_SECRET", r"[a-z0-9]{20,40}", "a Twitch client secret")
    if not (cid and csec):
        return
    code, body = call("https://id.twitch.tv/oauth2/token", urllib.parse.urlencode({
        "client_id": cid, "client_secret": csec, "grant_type": "client_credentials"}).encode())
    tok = body.get("access_token") if code == 200 else None
    say("Twitch accepts the ID and secret", bool(tok), "" if tok else
        f"refused ({code}: {re.sub(r'[^a-z ]', '', str(body.get('message', '')).lower())[:60]})")
    if not tok:
        c2, _ = call("https://id.twitch.tv/oauth2/token", urllib.parse.urlencode({
            "client_id": csec, "client_secret": cid, "grant_type": "client_credentials"}).encode())
        print(f"INFO    Twitch with the two values swapped: {'WORKS' if c2 == 200 else f'refused ({c2})'}", flush=True)
        print(f"INFO    Twitch lengths: ID {len(cid)}, secret {len(csec)} (both are normally 30), "
              f"{'the same value twice' if cid == csec else 'different values'}", flush=True)
    if tok:
        code, body = call("https://api.igdb.com/v4/platforms", b"fields name; limit 1;",
                          {"Client-ID": cid, "Authorization": f"Bearer {tok}", "Accept": "application/json"})
        say("The IGDB game database answers", code == 200 and bool(body), "" if code == 200 else f"refused ({code})")


if __name__ == "__main__":
    google()
    twitch()
    sys.exit(1 if problems else 0)
