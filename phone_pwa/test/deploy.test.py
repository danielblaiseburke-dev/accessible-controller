"""deploy.py [dist-everplay] against a pretend Google: every file arrives, once, and the app is released."""
import gzip, hashlib, json, os, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
FOLDER = sys.argv[1] if len(sys.argv) > 1 else "dist"
steps, sent, wanted, seen = [], {}, {}, {}


class Google(BaseHTTPRequestHandler):
    def go(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        path, code, out = self.path, 200, {}
        assert self.headers["Authorization"] == "Bearer t" and self.headers["x-goog-user-project"] == "p1"
        if path.startswith("/up/"):
            sent[path[4:]] = body
            self.send_response(200); self.end_headers(); return
        steps.append(f"{self.command} {path}")
        if self.command == "GET": code = 404
        if path.endswith(":addFirebase"): out = {"done": True}
        elif path.endswith("/versions"): seen.update(json.loads(body)["config"]); out = {"name": "sites/p1-test/versions/v"}
        elif path.endswith(":populateFiles"):
            wanted.update(json.loads(body)["files"])
            out = {"uploadRequiredHashes": sorted(set(wanted.values())), "uploadUrl": f"http://localhost:{self.server.server_port}/up"}
        self.send_response(code); self.end_headers(); self.wfile.write(json.dumps(out).encode())
    do_GET = do_POST = do_PATCH = go
    def log_message(self, *a): pass


s = ThreadingHTTPServer(("localhost", 0), Google)
threading.Thread(target=s.serve_forever, daemon=True).start()
at = f"http://localhost:{s.server_port}"
done = subprocess.run([sys.executable, HERE / "deploy.py", "p1", "p1-test", FOLDER], env={**os.environ, "HOSTING_API": at, "FIREBASE_API": at, "TOKEN": "t", "REPORTS": "everplay-reports", "REGION": "us-central1"}, capture_output=True, text=True)
assert done.returncode == 0, done.stderr
for path, h in wanted.items():
    assert hashlib.sha256(sent[h]).hexdigest() == h and gzip.decompress(sent[h]) == (HERE / FOLDER / path[1:]).read_bytes(), path
assert len(wanted) == sum(p.is_file() for p in (HERE / FOLDER).rglob("*")) and "/index.html" in wanted
assert seen["rewrites"][0]["run"]["serviceId"] == "everplay-reports" and seen["headers"]
assert steps[-1] == "POST /v1beta1/sites/p1-test/releases?versionName=sites/p1-test/versions/v" and "FINALIZED" not in steps
print(done.stdout.strip(), "\nok:", len(wanted), "files,", round(sum(map(len, sent.values())) / 1e6), "MB sent")
