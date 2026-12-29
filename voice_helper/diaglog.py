"""Diagnostic logs, for finding out why a button does or doesn't reach the game.

Everything goes into the app's data folder, in logs\\ (on Windows %APPDATA%\\VoiceHelper\\logs):

- app-<time>.log: one JSON line per event, with local time to the millisecond: what the
  microphone heard, what the app decided to press, the exact buttons and stick it sent to the
  virtual controller, and (on Windows) what Windows itself reports for every Xbox controller
  slot, plus which window had focus (mGBA only reacts to a controller while it has focus).
- mgba-config-<time>.ini: a copy of mGBA's config.ini, so its button mapping can be read.
- mgba-game-log.lua: load it in mGBA (Tools > Scripting > File > Load script) and mGBA writes
  game-<time>.log beside it: every change in the buttons the game itself receives.
"""

from __future__ import annotations

import json
import shutil
import sys
import threading
import time
from pathlib import Path

KEEP_FILES = 30

GAME_LOG_LUA = r'''-- Accessible Controller: logs every button the game receives, as it changes.
-- Load in mGBA: Tools > Scripting > File > Load script. The log is written next to this file.
local names = {"A", "B", "Select", "Start", "Right", "Left", "Up", "Down", "R", "L"}
-- mGBA 0.10 has no script.dir, so the app writes its logs folder in here.
local dir = (script and script.dir) or __LOGS_DIR__
local path = dir .. "/game-" .. os.date("%Y%m%d-%H%M%S") .. ".log"
local f = io.open(path, "w")
if not f then
  console:log("Accessible Controller can't write the game log to " .. path)
  return
end
local last = -1
local function keys(k)
  local t = {}
  for i = 0, 9 do
    if math.floor(k / 2 ^ i) % 2 == 1 then t[#t + 1] = names[i + 1] end
  end
  if #t == 0 then return "none" end
  return table.concat(t, "+")
end
local function line(s)
  f:write(os.date("%Y-%m-%d %H:%M:%S") .. " " .. s .. "\n")
  f:flush()
end
local function started()
  last = -1
  local ok, title = pcall(function() return emu:getGameTitle() end)
  line("game " .. (ok and title or "?"))
end
line("log started")
if emu then started() end
callbacks:add("start", started)
callbacks:add("reset", started)
callbacks:add("frame", function()
  local k = emu:getKeys()
  if k ~= last then
    line(string.format("frame %d keys %s", emu:currentFrame(), keys(k)))
    last = k
  end
end)
console:log("Accessible Controller is logging game buttons to " .. path)
'''

def game_log_script(logs_dir: Path) -> str:
    """The mGBA script, with this computer's logs folder written in (forward slashes work on Windows too)."""
    folder = str(Path(logs_dir).resolve()).replace("\\", "/")
    quoted = '"' + folder.replace('"', '\\"') + '"'
    return GAME_LOG_LUA.replace("__LOGS_DIR__", quoted)


XINPUT_BUTTONS = {
    0x0001: "DPAD_UP", 0x0002: "DPAD_DOWN", 0x0004: "DPAD_LEFT", 0x0008: "DPAD_RIGHT",
    0x0010: "START", 0x0020: "BACK", 0x0040: "LEFT_THUMB", 0x0080: "RIGHT_THUMB",
    0x0100: "LEFT_SHOULDER", 0x0200: "RIGHT_SHOULDER", 0x1000: "A", 0x2000: "B", 0x4000: "X", 0x8000: "Y",
}


def _stamp() -> str:
    t = time.time()
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t)) + f".{int(t * 1000) % 1000:03d}"


class DiagLog:
    def __init__(self, root: Path):
        self.dir = Path(root) / "logs"
        self._lock = threading.Lock()
        self._f = None
        self.path: Path | None = None
        self._stop = threading.Event()
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
            self._prune()
            self.path = self.dir / f"app-{time.strftime('%Y%m%d-%H%M%S')}.log"
            self._f = open(self.path, "a", encoding="utf-8")
            (self.dir / "mgba-game-log.lua").write_text(game_log_script(self.dir), encoding="utf-8")
        except OSError:
            self._f = None

    def _prune(self) -> None:
        for pattern in ("app-*.log", "game-*.log", "mgba-config-*.ini", "report-*.txt"):
            files = sorted(self.dir.glob(pattern))
            for old in files[:-KEEP_FILES]:
                try:
                    old.unlink()
                except OSError:
                    pass

    def event(self, kind: str, /, **data) -> None:
        if self._f is None:
            return
        row = {"t": _stamp(), "kind": kind}
        for k, v in data.items():
            if k == "t":
                continue          # events carry their own clock time; the stamp above is the one to read
            row["type" if k == "kind" else k] = v
        line = json.dumps(row, default=str)
        with self._lock:
            try:
                self._f.write(line + "\n")
                self._f.flush()
            except (OSError, ValueError):
                pass

    def snapshot_mgba(self) -> str | None:
        """Copy mGBA's config.ini into the logs, and note which mapping sections it has."""
        try:
            from . import emulators
            path = emulators.find_config()
            if path is None:
                self.event("mgba_config", found=False)
                return None
            copy = self.dir / f"mgba-config-{time.strftime('%Y%m%d-%H%M%S')}.ini"
            shutil.copy2(path, copy)
            cp = emulators._parser()
            cp.read(path, encoding="utf-8")
            inputs = {s: dict(cp.items(s)) for s in cp.sections() if ".input" in s}
            self.event("mgba_config", found=True, path=str(path), copy=str(copy),
                       running=emulators.mgba_running(), sections=inputs)
            return str(copy)
        except Exception as exc:  # never let logging break the app
            self.event("mgba_config", error=str(exc))
            return None

    def start_windows_probes(self) -> None:
        """Windows only: log what Windows reports for each Xbox slot, and the focused window."""
        if sys.platform != "win32":
            return
        threading.Thread(target=self._probe_loop, daemon=True).start()

    def _probe_loop(self) -> None:
        import ctypes
        from ctypes import wintypes

        class GAMEPAD(ctypes.Structure):
            _fields_ = [("wButtons", wintypes.WORD), ("bLeftTrigger", ctypes.c_ubyte),
                        ("bRightTrigger", ctypes.c_ubyte), ("sThumbLX", ctypes.c_short),
                        ("sThumbLY", ctypes.c_short), ("sThumbRX", ctypes.c_short), ("sThumbRY", ctypes.c_short)]

        class STATE(ctypes.Structure):
            _fields_ = [("dwPacketNumber", wintypes.DWORD), ("Gamepad", GAMEPAD)]

        xinput = None
        for dll in ("xinput1_4", "xinput1_3", "xinput9_1_0"):
            try:
                xinput = getattr(ctypes.windll, dll)
                break
            except OSError:
                continue
        user32 = ctypes.windll.user32
        last: dict[int, object] = {}
        last_title = None
        tick = 0
        while not self._stop.is_set():
            if xinput is not None:
                for slot in range(4):
                    st = STATE()
                    connected = xinput.XInputGetState(slot, ctypes.byref(st)) == 0
                    if connected:
                        g = st.Gamepad
                        now = ([n for bit, n in XINPUT_BUTTONS.items() if g.wButtons & bit],
                               g.bLeftTrigger, g.bRightTrigger, g.sThumbLX, g.sThumbLY, g.sThumbRX, g.sThumbRY)
                    else:
                        now = None
                    if last.get(slot, "unset") != now:
                        last[slot] = now
                        if now is None:
                            self.event("windows_pad", slot=slot, connected=False)
                        else:
                            self.event("windows_pad", slot=slot, connected=True, buttons=now[0],
                                       lt=now[1], rt=now[2], lx=now[3], ly=now[4], rx=now[5], ry=now[6])
            if tick % 15 == 0:
                try:
                    hwnd = user32.GetForegroundWindow()
                    buf = ctypes.create_unicode_buffer(256)
                    user32.GetWindowTextW(hwnd, buf, 256)
                    title = buf.value
                except Exception:
                    title = "?"
                if title != last_title:
                    last_title = title
                    self.event("focus", window=title)
            tick += 1
            self._stop.wait(0.016)

    def close(self) -> None:
        self._stop.set()
        with self._lock:
            if self._f is not None:
                try:
                    self._f.close()
                except OSError:
                    pass
                self._f = None
