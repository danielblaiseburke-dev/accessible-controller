"""Builds a single-file, clickable preview of the app window (engine simulated) for sharing.

    python scripts/build_preview.py out.html
"""

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from voice_helper import version  # noqa: E402
from voice_helper.profiles import ProfileStore  # noqa: E402

WEB = ROOT / "voice_helper" / "web"


def main(out: str) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        store = ProfileStore(Path(tmp), ROOT / "config" / "default.toml")
        store.ensure()
        profiles = {p["id"]: {"id": p["id"], "name": p["name"], "config": store.get(p["id"])["config"]} for p in store.list()}
        active = next(pid for pid, p in profiles.items() if p["config"]["output"]["console"] == "switch")
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (WEB / "app.css").read_text(encoding="utf-8")
    js = {n: (WEB / n).read_text(encoding="utf-8") for n in ("controllers.js", "app.js")}
    mock = (WEB / "preview" / "mock.js").read_text(encoding="utf-8")
    data = json.dumps({"profiles": profiles, "active": active}).replace("</", "<\\/")
    html = html.replace('<link rel="stylesheet" href="/static/app.css">', f"<style>\n{css}\n</style>")
    html = html.replace("<title>Accessible Controller</title>", "<title>Accessible Controller</title>\n  <meta name=\"claude:search\" content=\"Clickable preview of the Accessible Controller app: a voice-driven game controller with a live controller picture, editable spoken commands, combos, profiles and calibration. Type a command to see the controller respond; speech and the game connection are simulated.\">")
    html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">')
    html = html.replace("__TOKEN__", "preview").replace("__VERSION__", f"{version.VERSION} preview")
    html = html.replace('<script src="/static/controllers.js"></script>\n<script src="/static/app.js"></script>',
                        f"<script>window.PREVIEW_DATA = {data};</script>\n<script>\n{mock}\n</script>\n"
                        f"<script>\n{js['controllers.js']}\n</script>\n<script>\n{js['app.js']}\n</script>")
    html = html.replace('<div id="banners"></div>', '<div id="banners"></div>\n    <div class="preview-note">Preview: speech and the game are simulated. Type a command on the Play page, e.g. “sprint”, “spin”, “up”, “stop”.</div>')
    html = html.replace("</style>", ".preview-note{margin:12px 26px 0;padding:10px 14px;border-radius:12px;background:rgba(111,211,255,.07);border:1px solid rgba(111,211,255,.25);color:var(--muted);font-size:.85em}@media(max-width:760px){.preview-note{margin:10px 14px 0}}\n</style>", 1)
    Path(out).write_text(html, encoding="utf-8")
    print(f"Wrote {out} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "preview.html")
