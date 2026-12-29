"""Sign-in only goes into a build when Google is turned on in Firebase."""

import importlib.util
import io
import json
import urllib.error
from pathlib import Path

spec = importlib.util.spec_from_file_location("wcc", Path(__file__).resolve().parents[1] / "scripts" / "write_cloud_config.py")
wcc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wcc)
ENV = {"GCP_PROJECT_ID": "proj", "FIREBASE_API_KEY": "k", "GOOGLE_OAUTH_CLIENT_ID": "cid\n", "GOOGLE_OAUTH_CLIENT_SECRET": " sec "}


def on(req, timeout=30):
    return io.BytesIO(b'{"authUri": "https://accounts.google.com/x"}')


def off(req, timeout=30):
    raise urllib.error.HTTPError(req.full_url, 400, "OPERATION_NOT_ALLOWED", {}, io.BytesIO(b"{}"))


def test_written_and_trimmed_when_on(tmp_path):
    out = tmp_path / "c.json"
    assert wcc.main(str(out), ENV, on)
    assert json.loads(out.read_text()) == {"project_id": "proj", "api_key": "k", "client_id": "cid", "client_secret": "sec"}


def test_left_out_when_off_or_missing(tmp_path, capsys):
    out = tmp_path / "c.json"
    assert not wcc.main(str(out), ENV, off)
    assert not wcc.main(str(out), {**ENV, "FIREBASE_API_KEY": " "}, on)
    assert not out.exists()
    assert "sec" not in capsys.readouterr().out.replace("secrets", "")
