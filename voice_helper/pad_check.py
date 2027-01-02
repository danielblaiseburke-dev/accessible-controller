"""Does Everplay's controller work? See it here before any game or emulator is installed.

    python -m voice_helper.pad_check

Reads the controller exactly the way a Switch emulator does (DSU, see dsu_output.py), asks for a few
words and movements, and ticks each one off when it arrives. Hands-free: a step that doesn't arrive
in time is marked and the next one starts.
"""

from __future__ import annotations

import argparse
import socket
import struct
import sys
import time
import zlib
from collections.abc import Callable
from dataclasses import dataclass

from .dsu_output import BITS_1, BITS_2, LETTERS, MSG_DATA, POSITIONS, VERSION, DsuSettings

NINTENDO = {"A": "B", "B": "A", "X": "Y", "Y": "X", "LEFT_SHOULDER": "L", "RIGHT_SHOULDER": "R",
            "LEFT_TRIGGER": "ZL", "RIGHT_TRIGGER": "ZR", "START": "+", "BACK": "-", "LEFT_THUMB": "left stick press",
            "RIGHT_THUMB": "right stick press", "DPAD_UP": "d-pad up", "DPAD_DOWN": "d-pad down",
            "DPAD_LEFT": "d-pad left", "DPAD_RIGHT": "d-pad right", "GUIDE": "Home"}


@dataclass(frozen=True)
class Seen:
    """One state of the controller, with Nintendo's button names. Sticks: -1..1, up = +1."""
    buttons: frozenset[str] = frozenset()
    left: tuple[float, float] = (0.0, 0.0)
    right: tuple[float, float] = (0.0, 0.0)

    @property
    def resting(self) -> bool:
        return not self.buttons and not any(self.left + self.right)

    def text(self) -> str:
        parts = sorted(self.buttons)
        for name, (x, y) in (("left stick", self.left), ("right stick", self.right)):
            if x or y:
                parts.append(f"{name} {x:+.2f} {y:+.2f}")
        return ", ".join(parts) or "nothing pressed"


def request(kind: int, body: bytes, client_id: int = 1) -> bytes:
    payload = struct.pack("<I", kind) + body
    head = struct.pack("<4sHHII", b"DSUC", VERSION, len(payload), 0, client_id)
    return struct.pack("<4sHHII", b"DSUC", VERSION, len(payload), zlib.crc32(head + payload), client_id) + payload


def parse_state(d: bytes, face_buttons: str = "letters") -> Seen | None:
    """The controller state in a reply, or None for anything else."""
    if len(d) != 100 or d[:4] != b"DSUS" or struct.unpack_from("<I", d, 16)[0] != MSG_DATA:
        return None
    if zlib.crc32(d[:8] + bytes(4) + d[12:]) != struct.unpack_from("<I", d, 8)[0]:
        return None
    face = {v: k for k, v in (LETTERS if face_buttons == "letters" else POSITIONS).items()}
    raw = [b for b, bit in BITS_1.items() if d[36] & bit] + [b for b, bit in BITS_2.items() if d[37] & bit]
    raw += ["GUIDE"] if d[38] else []
    lx, ly, rx, ry = ((v - 128) / 127 for v in d[40:44])
    return Seen(frozenset(NINTENDO[face.get(b, b)] for b in raw), (lx, ly), (rx, ry))


class Reader:
    """Asks for the controller the way an emulator does."""

    def __init__(self, settings: DsuSettings | None = None):
        self.settings = settings or DsuSettings()
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._sock.settimeout(0.3)
        self._asked = 0.0

    def read(self) -> Seen | None:
        """The next state, or None when Everplay doesn't answer."""
        if time.monotonic() - self._asked > 1:
            self._asked = time.monotonic()
            try:
                self._sock.sendto(request(MSG_DATA, bytes(8)), ("127.0.0.1", self.settings.port))
            except OSError:
                return None
        try:
            return parse_state(self._sock.recv(1024), self.settings.face_buttons)
        except OSError:       # silence, or nobody on that port (macOS reports that as an error)
            return None

    def close(self) -> None:
        self._sock.close()


@dataclass(frozen=True)
class Step:
    ask: str
    name: str
    ok: Callable[[Seen], bool]
    face: bool = False


def _partly(stick: tuple[float, float]) -> bool:
    """Tilted, but not all the way: only head movement does that, a word is always full tilt."""
    return 0.1 < max(abs(stick[0]), abs(stick[1])) < 0.95


STEPS = [
    Step('Say "a"', "Word: a presses A", lambda s: "A" in s.buttons),
    Step('Say "jump"', "Word: jump presses B", lambda s: "B" in s.buttons),
    Step('Say "up"', "Word: up walks", lambda s: s.left[1] > 0.95),
    Step('Say "stop"', "Word: stop lets go", lambda s: not s.buttons and abs(s.left[1]) < 0.95),
    Step('Say "target"', "Word: target holds ZL", lambda s: "ZL" in s.buttons),
    Step('Say "stop" again', "Word: stop lets go of ZL", lambda s: "ZL" not in s.buttons),
    Step("Turn or nod your head a little, slowly", "Head: smooth camera", lambda s: _partly(s.right), face=True),
    Step("Pucker your lips, hold it, and turn your head a little", "Face and head: smooth walking", lambda s: _partly(s.left), face=True),
    Step("Pull the LEFT corner of your mouth up (half smile)", "Face: half smile presses A",
         lambda s: "A" in s.buttons, face=True),
]


def run(reader: Reader, steps: list[Step], wait: float = 30.0, out: Callable[[str], None] = print,
        find: float = 60.0) -> list[tuple[str, bool]] | None:
    """Go through the steps. None = Everplay's controller was never there."""
    out("Looking for Everplay's controller...")
    end = time.monotonic() + find
    while reader.read() is None:
        if time.monotonic() > end:
            return None
    out("Found it.\n")
    results, last = [], Seen()
    for i, step in enumerate(steps, 1):
        out(f"{i} of {len(steps)}. {step.ask}")
        done, end = False, time.monotonic() + wait
        while not done and time.monotonic() < end:
            s = reader.read()
            if s is None:
                continue
            if s != last:
                last = s
                if s.buttons or max(map(abs, s.left + s.right)) >= 0.95:
                    out(f"     the controller shows: {s.text()}")
            done = step.ok(s)
        out("     [OK]\n" if done else "     [not seen]\n")
        results.append((step.name, done))
    return results


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="pad_check", description="See Everplay's controller without a game.")
    p.add_argument("--no-face", action="store_true", help="only the spoken words")
    p.add_argument("--wait", type=float, default=30, help="seconds to wait for each step")
    p.add_argument("--find", type=float, default=60, help="seconds to look for Everplay")
    p.add_argument("--port", type=int, default=DsuSettings.port)
    p.add_argument("--positions", action="store_true", help='if the profile has face_buttons = "positions"')
    args = p.parse_args(argv)

    print('In Everplay, pick the profile "Echoes of Wisdom", play on Emulated Console (Astris), and turn listening on.')
    if not args.no_face:
        print("For head and face, calibrate them and turn them on there too.")
    print()
    reader = Reader(DsuSettings(args.port, "positions" if args.positions else "letters"))
    try:
        results = run(reader, [s for s in STEPS if not (args.no_face and s.face)], args.wait, find=args.find)
    except KeyboardInterrupt:
        print("\nStopped.")
        return 1
    finally:
        reader.close()
    if results is None:
        print('Everplay\'s controller isn\'t there. Is Everplay open, with "Echoes of Wisdom" on Emulated Console (Astris)?')
        return 2
    print("Result")
    for name, ok in results:
        print(f"  [{'OK' if ok else 'not seen'}] {name}")
    good = sum(ok for _, ok in results)
    print(f"\n{good} of {len(results)} arrived." + (" An emulator will see the same controller." if good == len(results) else ""))
    return 0 if good == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
