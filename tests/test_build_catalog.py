import gzip
import json
import runpy
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "build_catalog.py"


def test_no_secrets_skips_quietly(tmp_path, monkeypatch):
    monkeypatch.delenv("TWITCH_CLIENT_ID", raising=False)
    monkeypatch.delenv("TWITCH_CLIENT_SECRET", raising=False)
    mod = runpy.run_path(str(SCRIPT))
    assert mod["main"](str(tmp_path)) == 0
    assert not (tmp_path / "games.json.gz").exists()


def test_builds_catalog(tmp_path, monkeypatch):
    monkeypatch.setenv("TWITCH_CLIENT_ID", "id")
    monkeypatch.setenv("TWITCH_CLIENT_SECRET", "secret")
    mod = runpy.run_path(str(SCRIPT))
    games = [{"id": i, "name": f"Game {i}", "first_release_date": 1_000_000_000, "platforms": [6],
              "cover": {"id": 1, "image_id": "abc"}, "total_rating_count": i} for i in range(1, 1201)]

    def fake_query(cid, tok, endpoint, body):
        last = int(body.split("id > ")[1].split()[0].rstrip(";"))
        rows = [{"id": 6, "name": "PC (Microsoft Windows)", "abbreviation": "PC"}] if endpoint == "platforms" else games
        return [r for r in rows if r["id"] > last][:500]

    g = mod["main"].__globals__
    g["token"] = lambda cid, secret: "tok"
    g["query"] = fake_query
    assert mod["main"](str(tmp_path)) == 0
    data = json.loads(gzip.decompress((tmp_path / "games.json.gz").read_bytes()))
    assert data["v"] == 1 and len(data["games"]) == 1200
    assert data["games"][0] == [1, "Game 1", 2001, [6], "abc", 1]
    assert data["platforms"]["6"] == ["PC (Microsoft Windows)", "PC"]
