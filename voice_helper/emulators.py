"""Set up emulators for the virtual controller, so buttons never need mapping by hand.

mGBA keeps controller bindings in config.ini (in %APPDATA%\\mGBA, or next to mGBA.exe when
portable.ini is there). It loads a general section for each binding type, then a per-pad
profile section named by the pad's SDL GUID on top. We write the general sections and update
profiles that belong to an Xbox 360 style pad (the virtual controller is one), leaving any
other controller's mapping alone. mGBA must be closed, or it rewrites the file on exit.
"""

from __future__ import annotations

import configparser
import os
import shutil
import subprocess
import sys
from pathlib import Path

# GBA keys, as mGBA numbers them.
GBA = {"A": 0, "B": 1, "Select": 2, "Start": 3, "Right": 4, "Left": 5, "Up": 6, "Down": 7, "R": 8, "L": 9}

# mGBA 0.10 (SDLB): raw joystick buttons. Xbox 360 pads (and the virtual one) report
# A0 B1 X2 Y3 LB4 RB5 Back6 Start7, with the d-pad as hat 0.
SDLB = {"keyA": 0, "keyB": 1, "keyL": 4, "keyR": 5, "keySelect": 6, "keyStart": 7,
        "hat0Up": GBA["Up"], "hat0Right": GBA["Right"], "hat0Down": GBA["Down"], "hat0Left": GBA["Left"]}
# mGBA 0.11+ (SDLC): SDL game controller buttons, d-pad included.
SDLC = {"keyA": 0, "keyB": 1, "keySelect": 4, "keyStart": 6, "keyL": 9, "keyR": 10,
        "keyUp": 11, "keyDown": 12, "keyLeft": 13, "keyRight": 14}
# Hats in mGBA are "hat -> GBA key"; buttons are "GBA key name -> pad button".
SECTIONS = {"gba.input.SDLB": SDLB, "gba.input.SDLC": SDLC,
            # Game Boy / Color games use their own sections (same key numbers, no L or R).
            "gb.input.SDLB": {k: v for k, v in SDLB.items() if k not in ("keyL", "keyR")},
            "gb.input.SDLC": {k: v for k, v in SDLC.items() if k not in ("keyL", "keyR")}}
# Xbox 360 pads under SDL: "xinput" GUIDs, or USB vendor 045E product 028E.
XBOX_GUID_HINTS = ("78696e707574", "5e0400008e02")

MAPPING_TEXT = "Xbox A → GBA A, B → B, LB → L, RB → R, Back → Select, Start → Start, d-pad → d-pad"


def _parser() -> configparser.RawConfigParser:
    cp = configparser.RawConfigParser(strict=False, interpolation=None)
    cp.optionxform = str  # keep mGBA's key case (keyA, hat0Up)
    return cp


def candidate_configs(extra: list[Path] | None = None) -> list[Path]:
    """Where mGBA's config.ini may live on this computer, most likely first."""
    out: list[Path] = []
    for d in extra or []:
        out.append(Path(d) / "config.ini" if Path(d).is_dir() else Path(d))
    appdata = os.environ.get("APPDATA")
    if appdata:
        out.append(Path(appdata) / "mGBA" / "config.ini")
    # Portable copies: a portable.ini next to mGBA.exe means config.ini lives there too.
    roots = [Path(p) for p in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)")) if p]
    home = Path.home()
    roots += [home / "Downloads", home / "Desktop", home / "Documents", Path("C:/Stage 1"), Path("C:/Stage1")]
    for root in roots:
        try:
            for ini in list(root.glob("*mGBA*/portable.ini")) + list(root.glob("*/*mGBA*/portable.ini")) + list(root.glob("portable.ini")):
                out.append(ini.parent / "config.ini")
        except OSError:
            continue
    seen, uniq = set(), []
    for p in out:
        k = str(p).lower()
        if k not in seen:
            seen.add(k)
            uniq.append(p)
    return uniq


def find_config(extra: list[Path] | None = None) -> Path | None:
    for p in candidate_configs(extra):
        if p.is_file() or (p.parent / "portable.ini").is_file():
            return p
    return None


def mgba_running() -> bool:
    if sys.platform != "win32":
        return False
    try:
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq mGBA.exe", "/NH"], capture_output=True, text=True,
                             timeout=5, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    except (OSError, subprocess.SubprocessError):
        return False
    return "mgba.exe" in out.lower()


def is_set_up(path: Path) -> bool:
    cp = _parser()
    try:
        cp.read(path, encoding="utf-8")
    except (OSError, configparser.Error):
        return False
    return all(cp.has_section(s) and all(cp.get(s, k, fallback=None) == str(v) for k, v in m.items())
               for s, m in SECTIONS.items())


def write_mapping(path: Path) -> dict:
    """Write the virtual Xbox pad bindings into mGBA's config.ini. Keeps everything else."""
    cp = _parser()
    if path.is_file():
        cp.read(path, encoding="utf-8")
        backup = path.with_name("config.ini.before-accessible-controller")
        if not backup.exists():
            shutil.copy2(path, backup)
    profiles = []
    for name, mapping in SECTIONS.items():
        if not cp.has_section(name):
            cp.add_section(name)
        for k, v in mapping.items():
            cp.set(name, k, str(v))
    for section in cp.sections():
        if section.startswith(("gba.input-profile.", "gb.input-profile.")) and any(h in section.lower() for h in XBOX_GUID_HINTS):
            # A saved mapping for an Xbox 360 style pad would override ours: bring it in line.
            for k, v in SDLB.items():
                if section.startswith("gb.") and k in ("keyL", "keyR"):
                    continue
                cp.set(section, k, str(v))
            profiles.append(section.split(".", 2)[2])
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        cp.write(f, space_around_delimiters=False)
    tmp.replace(path)
    return {"path": str(path), "profiles": profiles}


def status(extra: list[Path] | None = None) -> dict:
    path = find_config(extra)
    return {"found": path is not None, "path": str(path) if path else None,
            "done": bool(path and path.is_file() and is_set_up(path)),
            "running": mgba_running(), "mapping": MAPPING_TEXT}


def set_up(extra: list[Path] | None = None) -> dict:
    from .config import ConfigError
    if mgba_running():
        raise ConfigError("Close mGBA first, then try again. mGBA saves its own settings when it closes.")
    path = find_config(extra)
    if path is None:
        appdata = os.environ.get("APPDATA")
        if not appdata:
            raise ConfigError("Couldn't find mGBA's settings. Open and close mGBA once, then try again.")
        path = Path(appdata) / "mGBA" / "config.ini"   # mGBA reads this on its next start
    result = write_mapping(path)
    return {**status(extra), **result}
