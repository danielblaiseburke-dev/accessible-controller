"""Builds a single-file, clickable preview of the app window (engine simulated) for sharing.

    python scripts/build_preview.py out.html [--all-consoles] [--covers=FOLDER]

--covers: box art for the sample games, one <IGDB game id>.jpg each
(or <IGDB picture id>.jpg for a built-in game). The app itself loads box art from
IGDB; the preview can't, and other people's box art is not kept in this repository.
"""

import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from voice_helper import version  # noqa: E402
from voice_helper.progress import catalogue_for, snapshot  # noqa: E402
from voice_helper.profiles import ProfileStore, starter_data, template_overrides  # noqa: E402
from voice_helper.games import CONSOLE_PLATFORMS, COVER_URL, builtin_cover, platform_entry, platform_list, _builtin_results  # noqa: E402

WEB = ROOT / "voice_helper" / "web"

# A handful of games for the preview's search (the app itself searches the daily IGDB catalog).
P = {6: ("PC (Microsoft Windows)", "PC"), 14: ("Mac", "Mac"), 130: ("Nintendo Switch", "Switch"), 508: ("Nintendo Switch 2", "Switch 2"),
     167: ("PlayStation 5", "PS5"), 48: ("PlayStation 4", "PS4"), 169: ("Xbox Series X|S", "Series X|S"), 49: ("Xbox One", "XONE"),
     4: ("Nintendo 64", "N64"), 37: ("Nintendo 3DS", "3DS"), 24: ("Game Boy Advance", "GBA"), 41: ("Wii U", "WiiU"), 34: ("Android", "Android"), 3: ("Linux", "Linux"), 21: ("Nintendo GameCube", "GameCube"),
     22: ("Game Boy Color", "GBC"), 33: ("Game Boy", "GB")}
SAMPLE = [
    (1029, "The Legend of Zelda: Ocarina of Time", 1998, [4, 21, 130]), (1030, "The Legend of Zelda: Ocarina of Time 3D", 2011, [37]),
    (119388, "The Legend of Zelda: Tears of the Kingdom", 2023, [130, 508]), (270000, "The Legend of Zelda: Echoes of Wisdom", 2024, [130]),
    (7346, "The Legend of Zelda: Breath of the Wild", 2017, [130, 41]), (1559, "Pokémon FireRed Version", 2004, [24]),
    (200000, "Ship of Harkinian", 2022, [6, 14, 3]), (119133, "Elden Ring", 2022, [6, 167, 48, 169, 49]),
    (113112, "Hades", 2020, [6, 14, 130, 167, 48, 169, 49]), (17000, "Stardew Valley", 2016, [6, 14, 130, 48, 49, 34]),
    (14593, "Hollow Knight", 2017, [6, 14, 130, 48, 49]), (26758, "Super Mario Odyssey", 2017, [130]),
    (250000, "Astro Bot", 2024, [167]), (191411, "Pokémon Scarlet", 2022, [130]),
]


COVERS: Path | None = None


def sample_cover(gid: int) -> str | None:
    if COVERS and (COVERS / f"{gid}.jpg").is_file():
        return f"/static/covers/{gid}.jpg"
    return builtin_cover({1029: "oot", 1559: "firered", 119388: "totk", 200000: "soh"}.get(gid))


def sample_games() -> list[dict]:
    order = {"pc": 0, "emulator": 1, "console": 2}
    out = []
    # Best-known games per console, copied from the daily list, so that Find a game has something for each.
    known = {g[0] for g in SAMPLE} | {g["name"] for g in _builtin_results("")}
    more = [g for g in json.loads((WEB / "preview" / "games.json").read_text(encoding="utf-8")) if g[0] not in known and g[1] not in known]
    for gid, name, year, pids in SAMPLE + more:
        plats = [platform_entry(pid, *P[pid]) for pid in pids]
        plats.sort(key=lambda p: (not p["supported"], order.get(p.get("reach"), 3), p["name"]))
        out.append({"id": gid, "name": name, "year": year, "cover": sample_cover(gid), "platforms": plats})
    names = {g["name"] for g in out}
    out += [g for g in _builtin_results("") if g["name"] not in names and g["id"] != "builtin:pc"]
    return out


# One game per console for the preview of the console looks (--all-consoles), so that each one can be opened.
SHOWCASE = [(119133, 167), (250000, 167), (19560, 167), (11156, 167), (113112, 49), (1942, 49), (25076, 49), (17000, 49), (26758, 130), (119388, 508), (1029, 21), (1029, 4)]


def main(out: str, all_consoles: bool = False) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        store = ProfileStore(Path(tmp), ROOT / "config" / "default.toml")
        store.ensure()
        extra = []
        for gid, pid in SHOWCASE if all_consoles else []:
            g = next(x for x in sample_games() if x["id"] == gid)
            plat = next(p for p in g["platforms"] if p["id"] == pid)
            name = f"{g['name']} ({plat['short']})" if gid == 1029 else g["name"]   # only that one is there twice
            store.create_for_game(name, {**g, "name": name}, plat, plat["controllers"][0])
            extra.append(name)
        profiles = {p["id"]: {"id": p["id"], "name": p["name"], "config": store.get(p["id"])["config"]} for p in store.list()}
        for p in profiles.values():
            g = p["config"].get("game")
            if g and not g.get("cover"):
                g["cover"] = builtin_cover(g.get("id"))
        active = next(pid for pid, p in profiles.items() if p["config"]["output"]["console"] == "switch")
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (WEB / "app.css").read_text(encoding="utf-8")
    js = {n: (WEB / n).read_text(encoding="utf-8") for n in ("controllers.js", "app.js")}
    mock = (WEB / "preview" / "mock.js").read_text(encoding="utf-8")
    starters = {c: starter_data(store.base_data(), c) for c in [*template_overrides(), "gbc"]}
    progress = {}       # combos by game progress: the lists the preview needs to pretend with
    for p in profiles.values():
        cat = catalogue_for(p["config"])
        if cat is not None:
            progress[p["id"]] = {**snapshot(p["config"]), "needs": {c.id: list(c.needs) for c in cat.combos},
                                 "earlier": {u: sorted(e) for u, e in cat.earlier.items()}}
    data = json.dumps({"progress": progress, "profiles": profiles, "active": active, "starters": starters, "games": sample_games(), "platforms": platform_list(), "extra": extra, "console_platforms": CONSOLE_PLATFORMS}).replace("</", "<\\/")
    html = html.replace('<link rel="stylesheet" href="/static/app.css">', f"<style>\n{css}\n</style>")
    html = html.replace("<title>Accessible Controller</title>", "<title>Accessible Controller</title>\n  <meta name=\"claude:search\" content=\"Clickable preview of the Accessible Controller app: a voice-driven game controller with a live controller picture, editable spoken commands, combos, profiles and calibration. Type a command to see the controller respond; speech and the game connection are simulated.\">")
    html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">')
    html = html.replace("__TOKEN__", "preview").replace("__VERSION__", f"{version.VERSION} preview")
    html = html.replace('<script src="/static/controllers.js"></script>',
                        f"<script>window.PREVIEW_DATA = {data};</script>\n<script>\n{mock}\n</script>\n"
                        f"<script>\n{js['controllers.js']}\n</script>")
    html = html.replace('<script src="/static/app.js"></script>', f"<script>\n{js['app.js']}\n</script>")
    # Everything else the page loads (3D controllers, photos, face page) is copied beside it.
    static = Path(out).parent / "static"
    for ref in sorted(set(re.findall(r'(?:src|href)="/static/([^"]+)"', html))):
        (static / ref).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(WEB / ref, static / ref)
    for extra in ("lib", "photos", "covers", "fonts", "everplay"):
        if (WEB / extra).is_dir():
            shutil.copytree(WEB / extra, static / extra, dirs_exist_ok=True)
    for pic in COVERS.glob("*.jpg") if COVERS else []:
        shutil.copyfile(pic, static / "covers" / pic.name)
        html = html.replace(COVER_URL.format(pic.stem), f"static/covers/{pic.name}")
    html = html.replace('="/static/', '="static/').replace('"/static/covers/', '"static/covers/')
    # Only in the preview: buttons to see the introduction again.
    html = html.replace('<section class="view active" id="view-play">', """<section class="view active" id="view-play">
      <div class="preview-ever"><button data-intro="story">Play the introduction</button><button data-intro="short">Short one</button><button data-intro="calm">Calm one</button></div>""")
    html = html.replace("</body>", """<script>document.querySelector(".preview-ever").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) window.Skins.open(b.dataset.intro); });</script>\n</body>""")
    html = html.replace("</style>", ".preview-ever{display:none}html[data-skin=everplay] .preview-ever{display:flex;flex-wrap:wrap;gap:8px;order:0;margin:-58px 0 0!important}.preview-ever button{min-height:44px;padding:0 16px;border:1px dashed #435270;border-radius:22px;background:rgba(255,255,255,.88);color:#14243f}@media(max-width:760px){html[data-skin=everplay] .preview-ever{order:9;margin:0!important}}\n</style>", 1)
    html = html.replace("</style>", ".preview-note{margin:12px 26px 0;padding:10px 14px;border-radius:12px;background:rgba(111,211,255,.07);border:1px solid rgba(111,211,255,.25);color:var(--muted);font-size:.85em}@media(max-width:760px){.preview-note{margin:10px 14px 0}}\n</style>", 1)
    Path(out).write_text(html, encoding="utf-8")
    print(f"Wrote {out} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    COVERS = next((Path(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith("--covers=")), None)
    main(args[0] if args else "preview.html", "--all-consoles" in sys.argv)
