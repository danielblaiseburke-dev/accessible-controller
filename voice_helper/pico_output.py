"""Official Console: Everplay's controller on a real Switch, through the Pico dongle (dongle/).

This computer sends the buttons to the Pico over Bluetooth; the Switch sees a wired controller.
Same link as the phone's (DongleLink.java, webapp/js/dongle.js): every change of a button is sent, in
order; of a moving stick only the newest position. Silence makes the dongle let go of everything.
"""

from __future__ import annotations

import asyncio
import sys
import threading
import time
from collections import deque
from collections.abc import Callable

from .pad import _StatePad

SERVICE = "7a1c0001-5f3b-4c2e-9d41-0b6a7c3e2f10"
REPORT = "7a1c0002-5f3b-4c2e-9d41-0b6a7c3e2f10"
STATUS = "7a1c0003-5f3b-4c2e-9d41-0b6a7c3e2f10"
EVERY_S = 0.1           # sent at least this often; the dongle lets go after 500 ms of silence
GAP_S = 0.012           # between two reports, so Bluetooth keeps up
SLOW_S = 1.0
PLUGGED, ASLEEP = 1, 2

# Everplay's names are positions on an Xbox controller; the bits are the Switch's letters (dongle/src/report.h).
BITS = {"X": 1 << 0, "A": 1 << 1, "B": 1 << 2, "Y": 1 << 3, "LEFT_SHOULDER": 1 << 4, "RIGHT_SHOULDER": 1 << 5,
        "LEFT_TRIGGER": 1 << 6, "RIGHT_TRIGGER": 1 << 7, "BACK": 1 << 8, "START": 1 << 9,
        "LEFT_THUMB": 1 << 10, "RIGHT_THUMB": 1 << 11, "GUIDE": 1 << 12}
HAT = ((7, 0, 1), (6, 8, 2), (5, 4, 3))        # [down + 1][right + 1]


def encode(down, left=(0.0, 0.0), right=(0.0, 0.0), number: int = 0) -> bytes:
    """The dongle's 8 bytes."""
    bits = sum(bit for b, bit in BITS.items() if b in down)
    x = ("DPAD_RIGHT" in down) - ("DPAD_LEFT" in down)
    y = ("DPAD_DOWN" in down) - ("DPAD_UP" in down)

    def axis(v: float) -> int:
        return max(0, min(255, round(128 + v * 127)))

    return bytes([bits & 255, bits >> 8, HAT[y + 1][x + 1],
                  axis(left[0]), axis(-left[1]), axis(right[0]), axis(-right[1]), number & 255])   # down is high


ASK = """import asyncio, bleak
try: asyncio.run(bleak.BleakScanner.discover(timeout=0.2))
except Exception: pass"""


class BleakRadio:
    """The Bluetooth side, with the bleak library."""

    def __init__(self):
        try:
            import bleak
        except ImportError as exc:
            raise RuntimeError("Playing on the official console needs the 'bleak' package: run the setup again.") from exc
        self._bleak = bleak
        self._client = None
        self._allowed = False

    async def connect(self, answer: Callable[[bytes], None]) -> bytes | None:
        """Finds the dongle and connects. Returns what it says first, or None when it isn't there."""
        if sys.platform == "darwin" and not self._allowed:
            # macOS stops a program at once when its Terminal may not use Bluetooth: let a helper ask first.
            asked = await asyncio.create_subprocess_exec(sys.executable, "-c", ASK, stderr=asyncio.subprocess.DEVNULL)
            if await asked.wait() < 0:
                raise RuntimeError("allow Bluetooth for Terminal in System Settings > Privacy & Security > Bluetooth")
            self._allowed = True
        found = await self._bleak.BleakScanner.find_device_by_filter(
            lambda d, ad: SERVICE in [u.lower() for u in ad.service_uuids], timeout=5, service_uuids=[SERVICE])
        if found is None:
            return None
        self._client = self._bleak.BleakClient(found, timeout=10)
        await self._client.connect()
        await self._client.start_notify(STATUS, lambda _, data: answer(bytes(data)))
        return bytes(await self._client.read_gatt_char(STATUS))

    @property
    def connected(self) -> bool:
        return self._client is not None and self._client.is_connected

    async def send(self, report: bytes) -> None:
        await self._client.write_gatt_char(REPORT, report, response=False)

    async def close(self) -> None:
        client, self._client = self._client, None
        if client is not None:
            await client.disconnect()


class PicoPad(_StatePad):
    def __init__(self, tap_ms: int = 120, radio=None, again_s: float = 2.0):
        super().__init__(tap_ms)
        self.on_link: Callable[[], None] = lambda: None
        self.link = "looking for the Everplay dongle"     # "" when the Switch reads it
        self._radio = radio or BleakRadio()
        self._again_s = again_s
        self._guard = threading.Lock()
        self._waiting: deque[tuple] = deque()
        self._state = (frozenset(), (0.0, 0.0), (0.0, 0.0))
        self._number = self._took = 0
        self._took_at = 0.0
        self._flags = PLUGGED
        self._on = self._closing = False
        self._loop = asyncio.new_event_loop()
        self._wake = asyncio.Event()
        self._thread = threading.Thread(target=self._run, name="pico", daemon=True)
        self._thread.start()

    # ---- what to send --------------------------------------------------------------
    def _commit(self) -> None:
        state = (frozenset(self._down), self._left_xy(), self._right_xy())
        with self._guard:
            self._state = state
            if not self._on:
                return
            if self._waiting and self._waiting[-1][0] == state[0]:     # only a stick moved
                self._waiting.pop()
            self._waiting.append(state)
        try:
            self._loop.call_soon_threadsafe(self._wake.set)
        except RuntimeError:      # closed meanwhile
            pass

    def _next(self) -> tuple:
        with self._guard:
            return self._waiting.popleft() if self._waiting else self._state

    # ---- the link --------------------------------------------------------------------
    def _say(self, text: str) -> None:
        if text != self.link:
            self.link = text
            self.on_link()

    def _answer(self, a: bytes) -> None:
        if not a:
            return
        if len(a) >= 5:
            if a[1] != self._took:
                self._took, self._took_at = a[1], time.monotonic()
            self._flags = a[2]
        else:                       # firmware 0.1 can't tell what the Switch does
            self._took_at, self._flags = time.monotonic(), PLUGGED

    def _tell(self) -> None:
        self._say("the dongle isn't plugged into the Switch" if not self._flags & PLUGGED
                  else "the Switch is asleep" if self._flags & ASLEEP
                  else "the Switch isn't reading the dongle" if time.monotonic() - self._took_at > SLOW_S else "")

    def _run(self) -> None:
        asyncio.set_event_loop(self._loop)
        try:
            self._loop.run_until_complete(self._main())
        finally:
            self._loop.close()

    async def _main(self) -> None:
        while not self._closing:
            try:
                first = await self._radio.connect(self._answer)
                if first is None:
                    self._say("looking for the Everplay dongle")
                else:
                    await self._talk(first)
            except Exception as exc:      # Bluetooth off, not allowed, or the dongle went away
                self._say(f"no link to the Everplay dongle: {exc.args[0] if exc.args else type(exc).__name__}")
            finally:
                was_on, self._on = self._on, False
                with self._guard:
                    self._waiting.clear()
                try:
                    await self._radio.close()
                except Exception:
                    pass
            if was_on and not self._closing:
                self.release_all()        # what was held must not start again by itself later
                self._say("looking for the Everplay dongle")
            if not self._closing:
                await asyncio.sleep(self._again_s)

    async def _talk(self, first: bytes) -> None:
        # Go on counting from what the Switch read last, so an old answer isn't taken for a new one.
        self._number = self._took = first[1] if len(first) > 1 else 0
        self._took_at = time.monotonic()
        self._answer(first)
        self._on = True
        while self._radio.connected and not (self._closing and not self._waiting):
            self._wake.clear()
            self._number = self._number + 1 & 255
            await self._radio.send(encode(*self._next(), self._number))
            self._tell()
            await asyncio.sleep(GAP_S)
            if not self._waiting:
                try:
                    await asyncio.wait_for(self._wake.wait(), EVERY_S - GAP_S)
                except asyncio.TimeoutError:
                    pass

    def close(self) -> None:
        self._closing = True
        try:
            self._loop.call_soon_threadsafe(self._wake.set)
        except RuntimeError:
            pass
        self._thread.join(timeout=2)
