"""Updates from GitHub Releases, so nobody has to download and unzip new builds by hand.

Every push that CI builds is published as a release tagged app-v<version>-b<build>
with AccessibleController-windows.zip attached. The app installs itself under

    %LOCALAPPDATA%\\AccessibleController\\versions\\<tag>\\AccessibleController.exe

and keeps the Desktop and Start menu shortcuts pointing at the newest version. The
previous version stays on disk so a bad build can be rolled back by hand. Player
settings and profiles live in %APPDATA%\\VoiceHelper and are never touched.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from collections.abc import Callable
from pathlib import Path

from . import version

ASSET = "AccessibleController-windows.zip"
EXE = "AccessibleController.exe"
TAG_RE = re.compile(r"^app-v(\d+)\.(\d+)\.(\d+)-b(\d+)$")
NO_WINDOW = 0x08000000  # CREATE_NO_WINDOW


def parse_tag(tag: str) -> tuple[int, int, int, int] | None:
    m = TAG_RE.match(tag or "")
    return tuple(int(g) for g in m.groups()) if m else None  # type: ignore[return-value]


def pick_latest(releases: list[dict]) -> dict | None:
    best, best_key = None, None
    for r in releases:
        key = parse_tag(r.get("tag_name", ""))
        if key is None or r.get("draft"):
            continue
        asset = next((a for a in r.get("assets", []) if a.get("name") == ASSET), None)
        if asset is None:
            continue
        if best_key is None or key > best_key:
            best_key = key
            best = {"tag": r["tag_name"], "url": asset["browser_download_url"], "size": asset.get("size", 0),
                    "notes": (r.get("body") or "").strip()[:2000], "published": r.get("published_at", "")}
    return best


def _get_json(url: str, timeout: float = 10):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": "accessible-controller-updater"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp)


def check() -> dict:
    current = version.tag()
    latest = pick_latest(_get_json(f"https://api.github.com/repos/{version.REPO}/releases?per_page=30"))
    cur_key = parse_tag(current) or (0, 0, 0, 0)
    available = bool(latest and parse_tag(latest["tag"]) > cur_key and version.BUILD > 0)
    return {"current": current, "latest": latest["tag"] if latest else None, "available": available,
            "release": latest, "from_source": version.BUILD == 0}


# ---- install layout --------------------------------------------------------------

def install_root() -> Path:
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    return Path(base) / "AccessibleController"


def running_exe() -> Path | None:
    return Path(sys.executable).resolve() if getattr(sys, "frozen", False) else None


def is_installed() -> bool:
    exe = running_exe()
    if exe is None:
        return False
    try:
        exe.relative_to(install_root() / "versions")
        return True
    except ValueError:
        return False


def install_zip(zip_path: Path, tag: str) -> Path:
    """Unpack a downloaded build into versions/<tag> and point current.txt at it."""
    versions = install_root() / "versions"
    target = versions / tag
    partial = versions / f"{tag}.partial"
    shutil.rmtree(partial, ignore_errors=True)
    partial.mkdir(parents=True)
    with zipfile.ZipFile(zip_path) as z:
        for member in z.namelist():  # refuse paths that would escape the folder
            dest = (partial / member).resolve()
            if not str(dest).startswith(str(partial.resolve())):
                raise RuntimeError(f"Unsafe path in update: {member}")
        z.extractall(partial)
    if not (partial / EXE).is_file():
        raise RuntimeError(f"The update has no {EXE}.")
    shutil.rmtree(target, ignore_errors=True)
    partial.rename(target)
    (install_root() / "current.txt").write_text(tag, encoding="utf-8")
    return target / EXE


def download(url: str, dest: Path, progress: Callable[[float], None] = lambda f: None) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "accessible-controller-updater"})
    with urllib.request.urlopen(req, timeout=60) as resp, open(dest, "wb") as out:
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        while chunk := resp.read(1 << 16):
            out.write(chunk)
            done += len(chunk)
            if total:
                progress(done / total)


def update_to(release: dict, progress: Callable[[float], None] = lambda f: None) -> Path:
    zip_path = install_root() / "downloads" / f"{release['tag']}.zip"
    download(release["url"], zip_path, progress)
    try:
        exe = install_zip(zip_path, release["tag"])
    finally:
        zip_path.unlink(missing_ok=True)
    make_shortcuts(exe)
    return exe


def install_this_copy() -> Path:
    """Copy the running build (e.g. from an unzipped download) into the managed folder."""
    exe = running_exe()
    if exe is None:
        raise RuntimeError("Only the Windows app can install itself.")
    target = install_root() / "versions" / version.tag()
    if target.resolve() != exe.parent:
        shutil.rmtree(target, ignore_errors=True)
        shutil.copytree(exe.parent, target)
    (install_root() / "current.txt").write_text(version.tag(), encoding="utf-8")
    make_shortcuts(target / EXE)
    return target / EXE


def cleanup_old_versions(keep: int = 2) -> None:
    versions = install_root() / "versions"
    if not versions.is_dir():
        return
    found = sorted((parse_tag(p.name), p) for p in versions.iterdir() if p.is_dir() and parse_tag(p.name))
    current = running_exe().parent if running_exe() else None
    for _, path in found[:-keep]:
        if path != current:
            shutil.rmtree(path, ignore_errors=True)


def relaunch(exe: Path) -> None:
    flags = 0x00000008 | 0x00000200 if sys.platform == "win32" else 0  # DETACHED_PROCESS | NEW_PROCESS_GROUP
    subprocess.Popen([str(exe), "--after-update"], cwd=str(exe.parent), creationflags=flags, close_fds=True)


# ---- shortcuts (Windows) -----------------------------------------------------------

def _shortcut_dirs() -> dict[str, Path]:
    appdata = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))
    return {
        "desktop": Path(os.environ.get("USERPROFILE", Path.home())) / "Desktop",
        "start_menu": appdata / "Microsoft" / "Windows" / "Start Menu" / "Programs",
        "startup": appdata / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup",
    }


def _write_shortcut(link: Path, exe: Path, args: str = "") -> None:
    def q(s: str) -> str:
        return s.replace("'", "''")
    script = (f"$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{q(str(link))}');"
              f"$s.TargetPath='{q(str(exe))}';$s.WorkingDirectory='{q(str(exe.parent))}';"
              f"$s.Arguments='{q(args)}';$s.IconLocation='{q(str(exe))},0';"
              "$s.Description='Accessible Controller';$s.Save()")
    link.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
                   check=True, creationflags=NO_WINDOW, timeout=30)


def make_shortcuts(exe: Path, open_at_login: bool | None = None) -> None:
    if sys.platform != "win32":
        return
    dirs = _shortcut_dirs()
    for key in ("desktop", "start_menu"):
        _write_shortcut(dirs[key] / "Accessible Controller.lnk", exe)
    startup = dirs["startup"] / "Accessible Controller.lnk"
    if open_at_login is None:
        open_at_login = startup.exists()
    if open_at_login:
        _write_shortcut(startup, exe)


def set_open_at_login(enabled: bool) -> None:
    if sys.platform != "win32":
        return
    link = _shortcut_dirs()["startup"] / "Accessible Controller.lnk"
    if not enabled:
        link.unlink(missing_ok=True)
        return
    current = install_root() / "current.txt"
    exe = running_exe()
    if current.exists():
        exe = install_root() / "versions" / current.read_text(encoding="utf-8").strip() / EXE
    if exe:
        _write_shortcut(link, exe)
