"""Puts a built app on Firebase Hosting in Daniel's Google Cloud project, with the sign-in that Cloud Shell already has.

    python3 deploy.py PROJECT [SITE [FOLDER]]

SITE is the first part of the app's address (https://SITE.web.app); PROJECT-test if not given. FOLDER is dist if not given. Nothing else in the
project is changed. Safe to run again: only files that changed are sent, and installed apps update themselves.
"""

import gzip
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOSTING = os.environ.get("HOSTING_API", "https://firebasehosting.googleapis.com")
FIREBASE = os.environ.get("FIREBASE_API", "https://firebase.googleapis.com")


def main(project: str, site: str, folder: str = "dist") -> None:
    token = os.environ.get("TOKEN") or subprocess.run(["gcloud", "auth", "print-access-token"], check=True, capture_output=True, text=True).stdout.strip()

    def call(method: str, url: str, body=None, raw: bytes | None = None, missing_ok: bool = False):
        headers = {"Authorization": f"Bearer {token}", "x-goog-user-project": project,
                   "Content-Type": "application/octet-stream" if raw is not None else "application/json"}
        data = raw if raw is not None else None if body is None else json.dumps(body).encode()
        for again in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, data, headers, method=method), timeout=300) as r:
                    text = r.read()
                    return json.loads(text) if text.strip() else {}
            except urllib.error.HTTPError as e:
                if e.code == 404 and missing_ok:
                    return None
                if e.code < 500 and e.code != 429 or again == 3:
                    sys.exit(f"Google answered {e.code} to {method} {url.split('?')[0]}:\n{e.read().decode(errors='replace')[:800]}")
            except (urllib.error.URLError, TimeoutError):
                if again == 3:
                    raise
            time.sleep(2 ** again)

    first = not os.environ.get("PUBLISH_ONLY")      # the GitHub workflow may only publish; the addresses are there already
    if first and call("GET", f"{FIREBASE}/v1beta1/projects/{project}", missing_ok=True) is None:
        print("Adding Firebase to the project")
        op = call("POST", f"{FIREBASE}/v1beta1/projects/{project}:addFirebase", {})
        while not op.get("done"):
            time.sleep(3)
            op = call("GET", f"{FIREBASE}/v1beta1/{op['name']}")
        if "error" in op:
            sys.exit(f"Firebase could not be added: {op['error'].get('message')}")
    if first and call("GET", f"{HOSTING}/v1beta1/projects/{project}/sites/{site}", missing_ok=True) is None:
        print(f"Making the address {site}.web.app")
        call("POST", f"{HOSTING}/v1beta1/projects/{project}/sites?siteId={site}", {})

    packed, paths = {}, {}
    for p in sorted((HERE / folder).rglob("*")):
        if p.is_file():
            z = gzip.compress(p.read_bytes(), 6, mtime=0)
            digest = hashlib.sha256(z).hexdigest()
            packed[digest], paths["/" + p.relative_to(HERE / folder).as_posix()] = z, digest
    config = json.loads((HERE / "hosting.json").read_text())
    if os.environ.get("REPORTS"):       # crash reports go to the app's own address, and from there to Cloud Run
        config["rewrites"] = [{"glob": "/report", "run": {"serviceId": os.environ["REPORTS"], "region": os.environ["REGION"]}}]
    version = call("POST", f"{HOSTING}/v1beta1/sites/{site}/versions", {"config": config})["name"]
    want = call("POST", f"{HOSTING}/v1beta1/{version}:populateFiles", {"files": paths})
    need = want.get("uploadRequiredHashes", [])
    print(f"Sending {len(need)} files, {sum(len(packed[h]) for h in need) / 1e6:.0f} MB")
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda h: call("POST", f"{want['uploadUrl']}/{h}", raw=packed[h]), need))
    call("PATCH", f"{HOSTING}/v1beta1/{version}?update_mask=status", {"status": "FINALIZED"})
    call("POST", f"{HOSTING}/v1beta1/sites/{site}/releases?versionName={version}")
    print(f"\nDone. Open this on the phone, in Chrome, and tap Install:\nhttps://{site}.web.app")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else f"{sys.argv[1]}-test", *sys.argv[3:4])
