"""Reading another program's memory, on real Windows: a second Python plays the part of mGBA."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

from fake_firered import FakeFireRed
from voice_helper.assist import memory
from voice_helper.assist.firered import FireRed

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="reads memory the Windows way")

CHILD = r"""
import ctypes, sys
from fake_firered import FakeFireRed
k = ctypes.WinDLL("kernel32"); k.VirtualAlloc.restype = ctypes.c_void_p
k.VirtualAlloc.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_uint32, ctypes.c_uint32]
def alloc(data, size):
    p = k.VirtualAlloc(None, size, 0x3000, 0x04)      # exactly how mGBA asks for its memory
    ctypes.memmove(p, bytes(data), len(data)); return p
w = FakeFireRed(["#####", "#@.a#", "#####"], [("a", 25)])
decoy = alloc(b"not this one", 0x48000)
real = alloc(w.block, 0x48000)
print("ready", flush=True)
for line in sys.stdin:
    if line.strip() == "move":
        w.me.update(x=9, px=9); w.write(); ctypes.memmove(real, bytes(w.block), len(w.block)); print("moved", flush=True)
"""


def test_finds_and_reads_the_running_game():
    here = Path(__file__).parent
    env = {**os.environ, "PYTHONPATH": os.pathsep.join([str(here), str(here.parent)])}
    child = subprocess.Popen([sys.executable, "-c", CHILD], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
    try:
        assert child.stdout.readline().strip() == "ready"
        rom = FakeFireRed(["#####", "#@.a#", "#####"], [("a", 25)]).rom
        # A virtual environment's python.exe starts the real one, so look at both.
        ids = subprocess.run(["powershell", "-NoProfile", "-Command",
                              f"(Get-CimInstance Win32_Process -Filter 'ParentProcessId={child.pid}').ProcessId"],
                             capture_output=True, text=True).stdout.split()
        game = None
        for pid in [child.pid, *map(int, ids)]:
            for read, close in memory.windows_blocks(pid):
                g = FireRed(memory.GameMemory(read, rom, close))
                if g.valid():
                    game = g
                    break
            if game:
                break
        assert game is not None
        s = game.state()
        assert (s.x, s.y) == (8, 8) and [p.x for p in s.people] == [10]
        child.stdin.write("move\n")
        child.stdin.flush()
        assert child.stdout.readline().strip() == "moved"
        assert game.state().x == 9
        child.stdin.close()           # ends the real program; killing would only end a virtual environment's starter
        child.wait(20)
        with pytest.raises(memory.GameGone):
            game.state()
        game.mem.close()
    finally:
        child.kill()


def test_a_program_that_is_not_there():
    assert list(memory.windows_blocks(0xFFFFFFF0)) == []
