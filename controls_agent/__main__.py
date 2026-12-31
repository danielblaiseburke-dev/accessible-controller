"""python -m controls_agent lookup "Golden Sun" GBA [--picture screen.jpg]
python -m controls_agent changes          re-reads only the games whose pages changed"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .consoles import CONSOLES, find_console
from .graph import build, changed
from .library import Library, alone, find_game, merge, rivals
from .model import Model
from .watch import Watch


def look_up(lib: Library, game: dict, picture: bytes | None = None, replace: bool = False, catalog: Path | None = None) -> bool:
    console = CONSOLES[game["platform"]][0]
    print(f"== {game['name']} ({console})", flush=True)
    old = lib.get(game["igdb"], game["platform"])
    before = old if old and old["status"] == "one source" and old.get("sources") and not replace else None
    watch = Watch()
    try:
        out = build(Model(), say=lambda s: print("  " + s, flush=True)).invoke(
            {"game": game, "picture": picture, "before": before, "rivals": rivals(catalog, game["name"]) if catalog else [],
             "alone": bool(catalog) and alone(catalog, game)}, {"recursion_limit": 200, **watch.config(game, console, bool(picture))})["result"]
    finally:
        watch.finish()
    if not out:
        return False
    if old and old["status"] == "agree" and out["status"] != "agree":
        print("  Kept the older entry: it was confirmed by two sources and this one isn't")
        return True
    if old and old["status"] == "agree" and not replace:
        ids = CONSOLES[game["platform"]][2]
        both = {**out["controls"], **old["controls"]}      # new buttons are added; confirmed ones stay
        out["controls"] = {k: both[k] for k in sorted(both, key=lambda b: (b.count("+"), ids.index(b.split("+")[0])))}
        out["sources"] = list(dict.fromkeys([*old["sources"], *out["sources"]]))
        out["note"] = old.get("note")
    lib.put(out)
    print(json.dumps(out, ensure_ascii=False, indent=1), flush=True)
    return True


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="controls_agent", description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("--library", type=Path, default=Path("library/controls.json"))
    p.add_argument("--catalog", type=Path, default=Path("games.json.gz"), help="the daily game list")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("lookup")
    a.add_argument("game")
    a.add_argument("console")
    a.add_argument("--picture", type=Path, help="a picture of the game's own controls screen")
    a.add_argument("--again", action="store_true", help="look it up even if it is already confirmed")
    sub.add_parser("changes")
    m = sub.add_parser("merge", help="used by the workflow when two look-ups finish together")
    m.add_argument("before", type=Path)
    m.add_argument("mine", type=Path)
    o = p.parse_args(argv)
    lib = Library(o.library)
    if o.cmd == "merge":
        print(f"{merge(lib, o.before, o.mine)} game(s) saved")
        return 0
    if o.cmd == "lookup":
        try:
            game = find_game(o.catalog, o.game, find_console(o.console))
        except (LookupError, ValueError) as e:
            print(e)
            return 2
        old = lib.get(game["igdb"], game["platform"])
        if old and old["status"] == "agree" and not o.again and not o.picture:
            print(f"{game['name']} is already in the library, confirmed by two sources. Nothing to do.")
            return 0
        return 0 if look_up(lib, game, o.picture.read_bytes() if o.picture else None, catalog=o.catalog) else 1
    for g in list(lib.data["games"]):
        if not g.get("prints"):
            continue
        c = changed(g)
        print(f"{g['name']}: " + {True: "changed", False: "the same", None: "its pages couldn't be read"}[c], flush=True)
        if c:
            look_up(lib, {k: g[k] for k in ("igdb", "name", "platform")}, replace=True, catalog=o.catalog)
    return 0


if __name__ == "__main__":
    sys.exit(main())
