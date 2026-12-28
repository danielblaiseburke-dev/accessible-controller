"""The files behind mind.py: a 163 MB download that hardly ever changes, so it isn't part of the app's own.

The Windows app fetches them once, in the background, the first time a game with AI Assist is listened to,
into the player's data folder. Until they are there AI Assist hears and understands as it did without them.
"""

from __future__ import annotations

import hashlib
import shutil
import sys
import threading
import zipfile
from collections.abc import Callable
from pathlib import Path

from .. import updater, version

SET = "assist-sentences-1"          # new files get a new number; this is also the release they are attached to
SHA256 = "4f2dad2662bac1797fe2ef647907568dd4b1ccfd6f85ecf600f5617527306ebc"
URL = f"https://github.com/{version.REPO}/releases/download/{SET}/{SET}.zip"
_busy = threading.Lock()


def folder(settings_file: str | Path) -> Path:
    return Path(settings_file).parent / SET


def fetch(target: Path, progress: Callable[[float], None] = lambda f: None, url: str = URL, sha256: str = SHA256) -> bool:
    """True when they are there. Never leaves half a set behind."""
    if target.is_dir():
        return True
    if not _busy.acquire(blocking=False):
        return False                # already on its way
    packed, partial = target.with_suffix(".zip"), target.with_suffix(".partial")
    try:
        updater.download(url, packed, progress)
        with open(packed, "rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != sha256:
                raise RuntimeError("the download is damaged")
        shutil.rmtree(partial, ignore_errors=True)
        with zipfile.ZipFile(packed) as z:
            z.extractall(partial)   # checked above: it is our own file
        partial.rename(target)
        return True
    finally:
        packed.unlink(missing_ok=True)
        shutil.rmtree(partial, ignore_errors=True)
        _busy.release()


def wanted() -> bool:
    """Only the installed Windows app fetches them by itself."""
    return sys.platform == "win32" and bool(getattr(sys, "frozen", False))
