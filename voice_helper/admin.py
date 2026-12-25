"""Two roles: the main player, and an admin who sets the app up.

The player only sees playing, controls, combos, profiles, calibration and simple settings.
The admin also sees the set-up parts: picture-reading and research keys (Groq or Claude),
updates, the controller driver, mGBA set-up, importing profiles and the data folder.

The app always opens for the player. The admin unlocks with an optional PIN (stored only as
a salted hash in <settings>/admin.json) and locks again when done, or when the app closes.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from pathlib import Path

from .config import ConfigError

# Requests only the admin may make.
ADMIN_ONLY = {
    "vision/key", "vision/use", "vision/forget", "admin/pin", "driver/install", "install",
    "profile/import", "games/refresh", "open/folder", "update/check", "update/install",
    "emulator/mgba/setup", "cloud/config", "cloud/invite", "roms/settings",
}


def _hash(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), bytes.fromhex(salt), 120_000).hex()


class AdminGate:
    def __init__(self, root: Path):
        self.path = Path(root) / "admin.json"
        self.unlocked = False

    def _load(self) -> dict:
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def has_pin(self) -> bool:
        return bool(self._load().get("pin_hash"))

    def status(self) -> dict:
        return {"admin": self.unlocked, "has_pin": self.has_pin()}

    def unlock(self, pin: str = "", trusted: bool = False) -> dict:
        d = self._load()
        if d.get("pin_hash") and not trusted:
            if not hmac.compare_digest(_hash(str(pin), d.get("salt", "")), d["pin_hash"]):
                raise ConfigError("That PIN isn't right.")
        self.unlocked = True
        return self.status()

    def lock(self) -> dict:
        self.unlocked = False
        return self.status()

    def set_pin(self, pin: str) -> dict:
        pin = str(pin or "").strip()
        if pin and not (pin.isdigit() and 4 <= len(pin) <= 8):
            raise ConfigError("Use 4 to 8 digits for the PIN.")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not pin:
            self.path.write_text("{}", encoding="utf-8")
        else:
            salt = secrets.token_hex(16)
            self.path.write_text(json.dumps({"salt": salt, "pin_hash": _hash(pin, salt)}), encoding="utf-8")
        return self.status()

    def check(self, path: str) -> None:
        if path in ADMIN_ONLY and not self.unlocked:
            raise ConfigError("Only the admin can change this. Unlock admin in Settings.")
