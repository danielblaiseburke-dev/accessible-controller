"""Puts a game engine we may not publish into one file the player adds by hand (everplay/play/pack.js reads it).

    python3 make_pack.py GAME FOLDER OUT.zip

Never commit the result, and never put it online: only the player's own phone gets it.
"""
import hashlib
import json
import sys
import zipfile
from pathlib import Path

game, folder, out = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
files = [{"path": p.relative_to(folder).as_posix(), "hash": hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(folder.rglob("*")) if p.is_file()]
about = {"game": game, "version": hashlib.sha256(json.dumps(files).encode()).hexdigest()[:7], "files": files}
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.writestr("pack.json", json.dumps(about))
    for f in files:
        z.write(folder / f["path"], f["path"])
print(f"{out}: {game} {about['version']}, {len(files)} files, {out.stat().st_size / 1e6:.1f} MB")
