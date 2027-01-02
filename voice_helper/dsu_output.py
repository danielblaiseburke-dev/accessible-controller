"""Everplay as a controller for Switch emulators on a Mac, without any Apple permission.

macOS only lets approved apps create a virtual gamepad. Emulators also accept controllers over
DSU (the "cemuhook" protocol): the emulator asks a small server on this computer for the state
of a controller, and the server answers with buttons and both sticks. Everplay is that server.
Sticks keep their full range, so a small head turn is a small stick move.

Protocol: https://github.com/v1993/cemuhook-protocol
Only this computer can connect (127.0.0.1).
"""

from __future__ import annotations

import socket
import struct
import threading
import time
import zlib
from dataclasses import dataclass

from .pad import _StatePad

VERSION = 1001
MSG_VERSION, MSG_INFO, MSG_DATA = 0x100000, 0x100001, 0x100002
MAC = b"\x02EVPL\x01"            # made up; the first byte marks it as locally assigned
CLIENT_TIMEOUT_S = 5.0           # an emulator that stopped asking is forgotten
RESEND_S = 1 / 60                # also sent at once on every change

BITS_1 = {"BACK": 1, "LEFT_THUMB": 2, "RIGHT_THUMB": 4, "START": 8,
          "DPAD_UP": 16, "DPAD_RIGHT": 32, "DPAD_DOWN": 64, "DPAD_LEFT": 128}
BITS_2 = {"LEFT_TRIGGER": 1, "RIGHT_TRIGGER": 2, "LEFT_SHOULDER": 4, "RIGHT_SHOULDER": 8,
          "TOP": 16, "RIGHT": 32, "BOTTOM": 64, "LEFT": 128}
ANALOG = ["DPAD_LEFT", "DPAD_DOWN", "DPAD_RIGHT", "DPAD_UP", "LEFT", "BOTTOM", "RIGHT", "TOP",
          "RIGHT_SHOULDER", "LEFT_SHOULDER", "RIGHT_TRIGGER", "LEFT_TRIGGER"]

# Everplay names buttons by position, Xbox style: A = bottom, B = right, X = left, Y = top.
POSITIONS = {"A": "BOTTOM", "B": "RIGHT", "X": "LEFT", "Y": "TOP"}
# Astris reads the DSU buttons by their Xbox letter (bottom = "A"). On a Switch A is on the right,
# so Everplay's right button has to be sent as the bottom one, and so on.
LETTERS = {"A": "RIGHT", "B": "BOTTOM", "X": "TOP", "Y": "LEFT"}


@dataclass(frozen=True)
class DsuSettings:
    port: int = 26760
    face_buttons: str = "letters"     # letters (Astris) or positions


def packet(kind: int, body: bytes, server_id: int) -> bytes:
    """A reply with its length and checksum filled in."""
    payload = struct.pack("<I", kind) + body
    head = struct.pack("<4sHHII", b"DSUS", VERSION, len(payload), 0, server_id)
    crc = zlib.crc32(head + payload)
    return struct.pack("<4sHHII", b"DSUS", VERSION, len(payload), crc, server_id) + payload


def parse_request(data: bytes) -> tuple[int, bytes] | None:
    """(message type, body) of a well-formed request, else None."""
    if len(data) < 20:
        return None
    magic, version, length, crc, _ = struct.unpack_from("<4sHHII", data)
    if magic != b"DSUC" or version > VERSION or length < 4 or len(data) < 16 + length:
        return None
    data = data[:16 + length]
    if zlib.crc32(data[:8] + b"\0\0\0\0" + data[12:]) != crc:
        return None
    return struct.unpack_from("<I", data, 16)[0], data[20:]


def stick_byte(v: float) -> int:
    return max(0, min(255, 128 + round(v * 127)))


class DsuPad(_StatePad):
    """Controller 1 (slot 0) for any emulator on this computer that reads DSU controllers."""

    def __init__(self, tap_ms: int = 120, settings: DsuSettings | None = None):
        super().__init__(tap_ms)
        self.settings = settings or DsuSettings()
        self.on_link = lambda: None
        self._id = int(time.time()) & 0xFFFFFFFF
        self._clients: dict[tuple, float] = {}
        self._count = 0
        self._state: tuple = (frozenset(), (0.0, 0.0), (0.0, 0.0))
        self._send_lock = threading.Lock()
        self._changed = threading.Event()
        self._closing = False
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            self._sock.bind(("127.0.0.1", self.settings.port))
        except OSError as exc:
            self._sock.close()
            raise RuntimeError(f"The emulator controller can't start: port {self.settings.port} is in use. "
                               "Close any other Everplay window or DSU program, then try again.") from exc
        self._sock.settimeout(0.25)
        self._threads = [threading.Thread(target=f, daemon=True) for f in (self._listen, self._send)]
        for t in self._threads:
            t.start()

    @property
    def connected(self) -> bool:
        """Is an emulator asking for this controller right now?"""
        now = time.monotonic()
        return any(now - t < CLIENT_TIMEOUT_S for t in list(self._clients.values()))

    @property
    def link(self) -> str:
        return "" if self.connected else "waiting for the emulator"

    def _commit(self) -> None:
        self._state = (frozenset(self._down), self._left_xy(), self._right_xy())
        self._changed.set()

    def _info(self, slot: int = 0) -> bytes:
        if slot != 0:
            return bytes([slot]) + bytes(10)
        return struct.pack("<BBBB6sB", 0, 2, 1, 1, MAC, 5)      # connected, no gyro, cable, full battery

    def _report(self) -> bytes:
        down, left, right = self._state
        face = LETTERS if self.settings.face_buttons == "letters" else POSITIONS
        on = {face.get(b, b) for b in down}
        self._count = (self._count + 1) & 0xFFFFFFFF
        body = self._info() + struct.pack(
            "<BI8B", 1, self._count,
            sum(bit for b, bit in BITS_1.items() if b in on), sum(bit for b, bit in BITS_2.items() if b in on),
            int("GUIDE" in on), 0, *(stick_byte(v) for v in (*left, *right)))
        body += bytes(255 if b in on else 0 for b in ANALOG)
        body += bytes(12) + struct.pack("<Q6f", time.monotonic_ns() // 1000, *[0.0] * 6)   # no touch, no motion
        return packet(MSG_DATA, body, self._id)

    def _listen(self) -> None:
        while not self._closing:
            try:
                data, who = self._sock.recvfrom(1024)
            except OSError:           # nothing asked for a while, or an emulator went away
                continue
            request = parse_request(data)
            if request is None:
                continue
            kind, body = request
            replies = []
            if kind == MSG_VERSION:
                replies.append(packet(kind, struct.pack("<H", VERSION), self._id))
            elif kind == MSG_INFO and len(body) >= 4:
                count = max(0, min(4, struct.unpack_from("<i", body)[0]))
                replies += [packet(kind, self._info(s) + b"\0", self._id) for s in body[4:4 + count] if s < 4]
            elif kind == MSG_DATA and len(body) >= 8:
                flags, slot, mac = body[0], body[1], body[2:8]
                if flags == 0 or (flags & 1 and slot == 0) or (flags & 2 and mac == MAC):
                    with self._send_lock:
                        self._clients[who] = time.monotonic()
                    self._changed.set()
            for reply in replies:
                self._to(reply, who)

    def _to(self, data: bytes, who: tuple) -> None:
        try:
            self._sock.sendto(data, who)
        except OSError:
            pass

    def _send_now(self) -> None:
        with self._send_lock:
            now = time.monotonic()
            self._clients = {c: t for c, t in self._clients.items() if now - t < CLIENT_TIMEOUT_S}
            if self._clients:
                data = self._report()
                for who in self._clients:
                    self._to(data, who)

    def _send(self) -> None:
        was = False
        while not self._closing:
            if self.connected != was:
                was = not was
                self.on_link()
            self._changed.wait(RESEND_S if self._clients else 0.25)
            self._changed.clear()
            self._send_now()

    def close(self) -> None:
        if self._closing:
            return
        self._send_now()              # the last state (everything let go) still reaches the game
        self._closing = True
        self._changed.set()
        for t in self._threads:
            t.join(timeout=1)
        self._sock.close()
