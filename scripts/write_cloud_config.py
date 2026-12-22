"""Build step: put the Google sign-in values into the app, but only when sign-in really works.

Reads GCP_PROJECT_ID, FIREBASE_API_KEY, GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET from
the environment. If one is missing, or Google isn't turned on as a sign-in method in Firebase, no
file is written and the app keeps its sign-in button hidden. Never prints a value.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

NAMES = {"project_id": "GCP_PROJECT_ID", "api_key": "FIREBASE_API_KEY",
         "client_id": "GOOGLE_OAUTH_CLIENT_ID", "client_secret": "GOOGLE_OAUTH_CLIENT_SECRET"}
CHECK = "https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key={}"


def sign_in_works(api_key: str, opener=None) -> bool:
    req = urllib.request.Request(CHECK.format(urllib.parse.quote(api_key, safe="")), method="POST",
                                 data=json.dumps({"providerId": "google.com", "continueUri": "http://localhost"}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=30) as r:
            return bool(json.loads(r.read()).get("authUri"))
    except (urllib.error.URLError, OSError, ValueError):
        return False


def main(out: str, env=os.environ, opener=None) -> bool:
    values = {k: env.get(name, "").strip() for k, name in NAMES.items()}
    if not all(values.values()):
        print("Google sign-in secrets not set; the admin can enter them in the app.")
        return False
    if not sign_in_works(values["api_key"], opener):
        print("::warning::Google isn't turned on as a sign-in method in Firebase, so sign-in is left out of this build.")
        return False
    Path(out).write_text(json.dumps(values), encoding="utf-8")
    print("Google sign-in is built in.")
    return True


if __name__ == "__main__":
    main(sys.argv[1])
