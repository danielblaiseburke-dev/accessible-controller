import json

from main import app


def test_lines(capsys):
    c = app.test_client()
    assert c.post("/report", json=[{"kind": "error", "name": "Voice", "text": "Error: x\n    at a (https://a.b/app.js:1:2)", "version": "1"},
                                   {"kind": "event", "name": "app opened", "data": {"good": True, "n": [1]}}]).status_code == 204
    bad, seen = map(json.loads, capsys.readouterr().out.splitlines())
    assert bad["severity"] == "ERROR" and "\n    at a" in bad["message"] and bad["serviceContext"]["service"] == "everplay-test"
    assert seen["event"] == "app opened" and seen["data"] == {"good": True, "n": "[1]"}


def test_refuses():
    c = app.test_client()
    assert c.post("/report", json={"a": 1}).status_code == 400
    assert c.post("/report", json=[{}] * 11).status_code == 400
    assert c.post("/report", data="x" * 70000, content_type="application/json").status_code in (400, 413)
