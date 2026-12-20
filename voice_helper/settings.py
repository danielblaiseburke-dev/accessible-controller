"""The player's own settings file, kept outside the download folder so updates never overwrite it.

Windows: %APPDATA%\\VoiceHelper\\settings.toml
macOS:   ~/Library/Application Support/VoiceHelper/settings.toml
Other:   ~/.config/voice-helper/settings.toml
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

TEMPLATE = """\
# Your own Voice Helper settings. This file is never replaced when you download a new version.
# Anything set here wins over config\\default.toml in the download folder.
# Remove the # at the start of a line to use it, save, then restart the helper.

[settings]
# tap_ms = 120              # how long one press lasts, in milliseconds
# trigger_on_partial = true # press as soon as a word is recognised (false = wait for a pause)
# confirm_ms = 200          # a quick guess must stay the same this long before pressing (0 = no wait)

[movement]
# directions_walk = true    # "up" keeps walking until "stop"; another direction switches straight away
# step_word = "step"        # "step up" = one single press (for menus)

[repeat]
# word = "skip"             # keeps pressing the button below until "stop"
# button = "A"
# every_ms = 300            # time between presses

[hold]
# word = "go"
# stop_words = ["stop", "halt"]

[aliases]
# Extra words for a button word, e.g. if "a" is often misheard:
# press = "a"
# cancel = "b"
"""


def settings_dir() -> Path:
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / "VoiceHelper"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "VoiceHelper"
    return Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "voice-helper"


def settings_path() -> Path:
    return settings_dir() / "settings.toml"


def ensure_settings_file(path: Path | None = None) -> Path:
    path = path or settings_path()
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(TEMPLATE, encoding="utf-8")
    return path


def open_in_editor(path: Path) -> None:
    if sys.platform == "win32":
        subprocess.Popen(["notepad.exe", str(path)])
    elif sys.platform == "darwin":
        subprocess.Popen(["open", "-t", str(path)])
    else:
        print(f"Open this file in a text editor: {path}")


def set_value(path: Path, section: str, key: str, value: str) -> None:
    """Set `key = value` under [section], replacing an existing or commented-out line."""
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    lines = text.splitlines()
    header = f"[{section}]"
    line = f"{key} = {value}"
    start = next((i for i, l in enumerate(lines) if l.strip() == header), None)
    if start is None:
        lines += ["", header, line]
    else:
        end = next((i for i in range(start + 1, len(lines)) if lines[i].strip().startswith("[")), len(lines))
        pattern = re.compile(rf"^\s*#?\s*{re.escape(key)}\s*=")
        existing = next((i for i in range(start + 1, end) if pattern.match(lines[i])), None)
        if existing is not None and not lines[existing].lstrip().startswith("#"):
            lines[existing] = line
        else:
            lines.insert(start + 1, line)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
