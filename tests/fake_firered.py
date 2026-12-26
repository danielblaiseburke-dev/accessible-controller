"""A tiny stand-in for FireRed: the same memory layout and walking rules, a map drawn as text.

It holds no game code or data. Its rules are written separately from route.py on purpose, so a
mistake in one shows up against the other.
"""

import struct
import threading
import time

from voice_helper.assist.firered import FireRed
from voice_helper.assist.memory import BLOCK, EWRAM, EWRAM_SIZE, IWRAM, ROM, GameMemory

GRID_AT, LAYOUT, SET1, SET2, EVENTS, WARPS, ATTR = 0x02031DFC, 0x1000, 0x1100, 0x1200, 0x1300, 0x1400, 0x2000
# letter -> (collision, level, behaviour)
TILES = {".": (0, 3, 0), "#": (1, 3, 0), "g": (0, 3, 0x02), "C": (1, 3, 0x80), "v": (1, 3, 0x3B), "~": (0, 1, 0x10),
         "=": (0, 0, 0), "h": (0, 4, 0), "D": (0, 3, 0x69), "n": (0, 3, 0x32), "s": (0, 3, 0x54)}
VEC = {1: (0, 1), 2: (0, -1), 3: (-1, 0), 4: (1, 0)}
KEYS = {"DPAD_DOWN": 1, "DPAD_UP": 2, "DPAD_LEFT": 3, "DPAD_RIGHT": 4}


class FakeFireRed:
    def __init__(self, rows, people=(), facing=1, version=1):
        """rows: the map. "@" is the player. people: (letter, picture number); letters are on the map as floor."""
        self.block = bytearray(BLOCK)
        rom = bytearray(0x4000)
        rom[0xAC:0xB0], rom[0xBC] = b"BPRE", version
        looks = dict(people)
        w, h = len(rows[0]), len(rows)
        names = list(TILES)
        attrs = [TILES[c][2] for c in names] + [0] * (640 - len(names))
        rom[ATTR:ATTR + 2560] = struct.pack("<640I", *attrs)
        for s in (SET1, SET2):
            struct.pack_into("<I", rom, s + 0x14, ROM + ATTR)
        struct.pack_into("<iiIIII", rom, LAYOUT, w, h, 0, 0, ROM + SET1, ROM + SET2)
        warps = [(x, y) for y, r in enumerate(rows) for x, c in enumerate(r) if c == "D"]
        struct.pack_into("<BBBB", rom, EVENTS, 0, len(warps), 0, 0)
        struct.pack_into("<I", rom, EVENTS + 8, ROM + WARPS)
        for i, (x, y) in enumerate(warps):
            struct.pack_into("<hhBBBB", rom, WARPS + i * 8, x, y, 0, 0, 0, 0)
        header = struct.pack("<IIIIHHBBBBBBbB", ROM + LAYOUT, ROM + EVENTS, 0, 0, 300, 77, 88, 0, 0, 3, 1, 1, 0, 0)
        rom[0x3000:0x301C] = header
        self.rom = bytes(rom)
        self.put(0x02036DFC, header)
        self.W, self.H = w + 15, h + 14
        self.put(0x03005040, struct.pack("<iiI", self.W, self.H, GRID_AT))
        self.tiles = {}
        grid = [0x0FFF] * (self.W * self.H)
        self.objects = []
        for y, r in enumerate(rows):
            for x, c in enumerate(r):
                if c == "@" or c in looks:
                    obj = {"x": x + 7, "y": y + 7, "px": x + 7, "py": y + 7, "z": 3, "f": 1,
                           "look": 0 if c == "@" else looks[c], "name": c}
                    self.objects.insert(0, obj) if c == "@" else self.objects.append(obj)
                    c = "."
                self.tiles[(x + 7, y + 7)] = TILES[c]
                grid[(y + 7) * self.W + x + 7] = names.index(c) | TILES[c][0] << 10 | TILES[c][1] << 12
        self.put(GRID_AT, struct.pack(f"<{len(grid)}H", *grid))
        self.me = self.objects[0]
        self.me["f"] = facing
        self.keys = set()
        self.wait = 0           # frames until the player is on the next square
        self.turning = 0
        self.talked = None
        self.battle = False
        self.a_was = False
        self.steps = 0
        self.log = []
        self.lock = threading.Lock()
        self.wander = None      # called every frame, may move people
        self.write()

    def put(self, addr, data):
        at = addr - EWRAM if addr < IWRAM else EWRAM_SIZE + addr - IWRAM
        self.block[at:at + len(data)] = data

    def game(self):
        def read(off, size):
            with self.lock:
                return bytes(self.block[off:off + size])
        return FireRed(GameMemory(read, self.rom))

    def write(self):
        for i, o in enumerate(self.objects):
            raw = bytearray(0x24)
            raw[0], raw[5], raw[8], raw[9], raw[10], raw[11] = 1, o["look"], 255 if i == 0 else i, 1, 3, o["z"] | o["z"] << 4
            struct.pack_into("<hhhh", raw, 0x10, o["x"], o["y"], o["px"], o["py"])
            raw[0x18] = o["f"] | o["f"] << 4
            self.put(0x02036E38 + i * 0x24, raw)
        self.put(0x02037078, bytes([1, 0, 2 if self.wait else 0, 1 if self.wait else 0, 0, 0, 0, 0]))
        self.put(0x03000EA8, bytes([0 if self.talked else 2]))
        self.put(0x03000F9C, bytes([1 if self.talked else 0]))
        self.put(0x030030F0 + 0x439, bytes([2 if self.battle else 0]))

    def pad_changed(self, down, held):
        self.keys = set(down)

    # ---- the game's rules --------------------------------------------------------
    def tile(self, x, y):
        return self.tiles.get((x, y), (1, 0, 0))

    def person_at(self, x, y, z):
        for o in self.objects[1:]:
            if (x, y) in ((o["x"], o["y"]), (o["px"], o["py"])) and (not z or not o["z"] or z == o["z"]):
                return o
        return None

    def walk(self, d):
        me, (dx, dy) = self.me, VEC[d]
        x, y = me["x"] + dx, me["y"] + dy
        col, z, beh = self.tile(x, y)
        jump = {0x3B: 1}.get(beh) == d
        if not jump and (col or (me["z"] and z not in (0, 15) and z != me["z"]) or self.person_at(x, y, me["z"])
                         or (d == 1 and beh == 0x32) or (d == 2 and self.tile(me["x"], me["y"])[2] == 0x32)):
            return
        if jump:
            x, y = x + dx, y + dy
        me.update(px=me["x"], py=me["y"], x=x, y=y)
        if self.tile(x, y)[1] != 15:
            me["z"] = self.tile(x, y)[1]
        self.wait = 32 if jump else 16
        self.steps += 1
        self.log.append((x, y))

    def frame(self):
        with self.lock:
            a = "A" in self.keys
            if self.wander:
                self.wander(self)
            if self.wait:
                self.wait -= 1
                if not self.wait:
                    self.me.update(px=self.me["x"], py=self.me["y"])
            if not self.wait and not self.talked and not self.battle:
                d = next((KEYS[k] for k in ("DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT") if k in self.keys), None)
                if self.turning:
                    self.turning -= 1
                elif a and not self.a_was:
                    self.press_a()
                elif d and d != self.me["f"]:
                    self.turning = 0 if self.walked else 8       # turns on the spot first when standing
                    self.me["f"] = d
                    if self.walked:
                        self.walk(d)
                elif d:
                    self.walk(d)
            self.walked = bool(self.wait)
            self.a_was = a
            self.write()

    walked = False

    def press_a(self):
        dx, dy = VEC[self.me["f"]]
        x, y = self.me["x"] + dx, self.me["y"] + dy
        if self.tile(x, y)[2] == 0x80:
            x, y = x + dx, y + dy
        o = next((o for o in self.objects[1:] if (o["x"], o["y"]) == (x, y)), None)
        if o and (not o["z"] or not self.me["z"] or o["z"] == self.me["z"]):
            self.talked = o["name"]

    def run(self, speed=4):
        """Frames on their own clock, `speed` times faster than the real console."""
        self.on = True

        def loop():
            due = time.monotonic()
            while self.on:
                self.frame()
                due += 1 / (60 * speed)
                time.sleep(max(0, due - time.monotonic()))
        threading.Thread(target=loop, daemon=True).start()
        return self
