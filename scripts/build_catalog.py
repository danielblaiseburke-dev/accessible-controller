"""Pull every game and platform from the IGDB API into one compact catalog file.

Run daily by .github/workflows/catalog.yml. Needs a free Twitch developer app:
    TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET in the environment (repository secrets).

Writes <out>/games.json.gz and <out>/catalog-meta.json. Format (v1):
    {"v": 1, "updated": "<UTC time>", "platforms": {"<id>": [name, abbreviation]},
     "games": [[id, name, year, [platform ids], cover image id, rating count], ...]}
IGDB terms: free for non-commercial use; credit IGDB as the source.
"""

from __future__ import annotations

import gzip
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://api.igdb.com/v4"
PAGE = 500                  # the most IGDB returns per request
PAUSE = 0.3                 # IGDB allows 4 requests a second
# Main games, standalone expansions, remakes, remasters, expanded games, ports.
GAME_TYPES = "(0,4,8,9,10,11)"


def token(cid: str, secret: str) -> str:
    qs = urllib.parse.urlencode({"client_id": cid, "client_secret": secret, "grant_type": "client_credentials"})
    with urllib.request.urlopen(urllib.request.Request(f"https://id.twitch.tv/oauth2/token?{qs}", method="POST"), timeout=30) as r:
        return json.loads(r.read())["access_token"]


def query(cid: str, tok: str, endpoint: str, body: str) -> list:
    for attempt in range(5):
        req = urllib.request.Request(f"{API}/{endpoint}", data=body.encode(), method="POST", headers={
            "Client-ID": cid, "Authorization": f"Bearer {tok}", "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                time.sleep(PAUSE)
                return json.loads(r.read())
        except urllib.error.HTTPError as exc:
            if exc.code == 429 or exc.code >= 500:
                time.sleep(2 * (attempt + 1))
                continue
            raise
    raise RuntimeError(f"IGDB kept refusing {endpoint}")


def paged(cid: str, tok: str, endpoint: str, fields: str, where: str = "") -> list:
    """Walk an endpoint by id, which avoids IGDB's offset limit."""
    out, last = [], 0
    while True:
        cond = f"id > {last}" + (f" & {where}" if where else "")
        rows = query(cid, tok, endpoint, f"fields {fields}; where {cond}; sort id asc; limit {PAGE};")
        out += rows
        if len(rows) < PAGE:
            return out
        last = rows[-1]["id"]
        if len(out) % 20000 < PAGE:
            print(f"  {endpoint}: {len(out)}", flush=True)


def main(out_dir: str) -> int:
    cid, secret = os.environ.get("TWITCH_CLIENT_ID", "").strip(), os.environ.get("TWITCH_CLIENT_SECRET", "").strip()
    if not cid or not secret:
        print("::warning::TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET secrets are not set, so no catalog was built.")
        return 0
    tok = token(cid, secret)
    platforms = {str(p["id"]): [p.get("name", ""), p.get("abbreviation", "")]
                 for p in paged(cid, tok, "platforms", "name,abbreviation")}
    print(f"platforms: {len(platforms)}")
    fields = "name,first_release_date,platforms,cover.image_id,total_rating_count"
    base = "platforms != null & version_parent = null"
    try:
        rows = paged(cid, tok, "games", fields, f"{base} & game_type = {GAME_TYPES}")
    except urllib.error.HTTPError as exc:      # older API without game_type
        print(f"game_type filter refused ({exc.code}); using category")
        rows = paged(cid, tok, "games", fields, f"{base} & category = {GAME_TYPES}")
    games = []
    for g in rows:
        ts = g.get("first_release_date")
        year = time.gmtime(ts).tm_year if isinstance(ts, int) and ts > 0 else None
        cover = (g.get("cover") or {}).get("image_id") if isinstance(g.get("cover"), dict) else None
        games.append([g["id"], g.get("name", "?"), year, g.get("platforms", []), cover,
                      int(g.get("total_rating_count") or 0)])
    print(f"games: {len(games)}")
    if len(games) < 1000:
        print("::error::Suspiciously few games; not publishing.")
        return 1
    updated = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    data = {"v": 1, "updated": updated, "source": "IGDB.com", "platforms": platforms, "games": games}
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    (out / "games.json.gz").write_bytes(gzip.compress(raw, 9))
    (out / "catalog-meta.json").write_text(json.dumps({"updated": updated, "games": len(games),
                                                        "platforms": len(platforms)}, indent=2))
    print(f"wrote {(out / 'games.json.gz').stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "catalog"))
