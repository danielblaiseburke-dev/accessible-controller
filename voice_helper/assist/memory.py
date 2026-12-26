"""Reads the memory of the game running in mGBA. Read only: nothing in the game is ever changed.

mGBA (0.10) keeps the console's two work memories in one block of its own: 256 KB (at 0x02000000
in the game) followed by 32 KB (0x03000000). The app finds that block by its size and checks it
holds the right game before trusting it. The cartridge itself is read from the game file.
"""

from __future__ import annotations

import ctypes
import struct
import sys
import zipfile
from collections.abc import Callable, Iterator
from pathlib import Path

EWRAM, EWRAM_SIZE = 0x02000000, 0x40000
IWRAM, IWRAM_SIZE = 0x03000000, 0x8000
ROM = 0x08000000
BLOCK = EWRAM_SIZE + IWRAM_SIZE


class GameGone(Exception):
    """mGBA closed, or its memory can't be read any more."""


class GameMemory:
    """Game addresses -> bytes. `read_block(offset, size)` reads from mGBA's work memory block."""

    def __init__(self, read_block: Callable[[int, int], bytes], rom: bytes, close: Callable[[], None] = lambda: None):
        self._read, self.rom, self.close = read_block, rom, close

    def read(self, addr: int, size: int) -> bytes:
        if EWRAM <= addr and addr + size <= EWRAM + EWRAM_SIZE:
            data = self._read(addr - EWRAM, size)
        elif IWRAM <= addr and addr + size <= IWRAM + IWRAM_SIZE:
            data = self._read(EWRAM_SIZE + addr - IWRAM, size)
        elif ROM <= addr and addr + size <= ROM + len(self.rom):
            data = self.rom[addr - ROM:addr - ROM + size]
        else:
            raise ValueError(f"address {addr:#x} is outside the game's memory")
        if len(data) != size:
            raise GameGone("mGBA's memory can't be read any more")
        return data

    def u8(self, addr: int) -> int:
        return self.read(addr, 1)[0]

    def u32(self, addr: int) -> int:
        return struct.unpack("<I", self.read(addr, 4))[0]


def load_rom(path: str | Path) -> bytes:
    path = Path(path)
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as z:
            return z.read(next(n for n in z.namelist() if n.lower().endswith(".gba")))
    return path.read_bytes()


# ---- Windows -----------------------------------------------------------------------------

class _Region(ctypes.Structure):       # MEMORY_BASIC_INFORMATION, 64-bit
    _fields_ = [("base", ctypes.c_uint64), ("alloc_base", ctypes.c_uint64), ("alloc_protect", ctypes.c_uint32),
                ("partition", ctypes.c_uint16), ("size", ctypes.c_uint64), ("state", ctypes.c_uint32),
                ("protect", ctypes.c_uint32), ("type", ctypes.c_uint32)]


MEM_COMMIT, MEM_PRIVATE, PAGE_READWRITE = 0x1000, 0x20000, 0x04
READ_ACCESS = 0x0010 | 0x0400          # PROCESS_VM_READ | PROCESS_QUERY_INFORMATION


def _kernel32():
    k = ctypes.WinDLL("kernel32", use_last_error=True)  # type: ignore[attr-defined]
    k.OpenProcess.restype = ctypes.c_void_p
    k.OpenProcess.argtypes = [ctypes.c_uint32, ctypes.c_int, ctypes.c_uint32]
    k.VirtualQueryEx.restype = ctypes.c_size_t
    k.VirtualQueryEx.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]
    k.ReadProcessMemory.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p]
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    return k


def windows_blocks(pid: int) -> Iterator[tuple[Callable[[int, int], bytes], Callable[[], None]]]:
    """Every block of this program that has the size of the console's work memory."""
    k = _kernel32()
    handle = k.OpenProcess(READ_ACCESS, False, pid)
    if not handle:
        return
    kept = False
    try:
        addr, info = 0, _Region()
        while addr < 0x7FFFFFFF0000 and k.VirtualQueryEx(handle, addr, ctypes.byref(info), ctypes.sizeof(info)):
            if (info.size == BLOCK and info.base == info.alloc_base and info.state == MEM_COMMIT
                    and info.type == MEM_PRIVATE and info.protect == PAGE_READWRITE):

                def read(offset: int, size: int, base=info.base) -> bytes:
                    buf = ctypes.create_string_buffer(size)
                    got = ctypes.c_size_t()
                    if not k.ReadProcessMemory(handle, base + offset, buf, size, ctypes.byref(got)):
                        return b""
                    return buf.raw[:got.value]

                kept = True           # the reader keeps the handle until it is closed
                yield read, lambda: k.CloseHandle(handle)
                kept = False
            addr = info.base + info.size
    finally:
        if not kept:
            k.CloseHandle(handle)


def mgba_pids() -> list[int]:
    """Windows only: the programs behind the open mGBA windows."""
    if sys.platform != "win32":
        return []
    from ..roms import mgba_windows
    user32 = ctypes.windll.user32  # type: ignore[attr-defined]
    pids = []
    for hwnd, _ in mgba_windows():
        pid = ctypes.c_uint32()
        user32.GetWindowThreadProcessId(ctypes.c_void_p(hwnd), ctypes.byref(pid))
        if pid.value and pid.value not in pids:
            pids.append(pid.value)
    return pids
