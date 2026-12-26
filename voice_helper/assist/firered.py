"""Pokemon FireRed and LeafGreen (US, both revisions): what is where, read from the running game.

The addresses are the same in all four versions. They and the record layouts come from the
pret/pokefirered project's symbol maps and headers; no game code or data is copied here.
Positions are in the game's own grid, which has a border of 7 squares around the map.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

from .memory import EWRAM, EWRAM_SIZE, ROM, GameMemory

CODES = {b"BPRE", b"BPGE"}

OBJECTS, OBJECT_SIZE, OBJECT_COUNT = 0x02036E38, 0x24, 16
AVATAR = 0x02037078
MAP_HEADER, MAP_HEADER_SIZE = 0x02036DFC, 0x1C
GRID = 0x03005040                 # width, height, pointer to the squares
SCRIPT_STATUS = 0x03000EA8        # 2 = no conversation or event is running
CONTROLS_LOCKED = 0x03000F9C      # menus and events
IN_BATTLE = 0x030030F0 + 0x439    # bit 1
BORDER = 7
PRIMARY_TILES = 640

DOWN, UP, LEFT, RIGHT = 1, 2, 3, 4
STEP = {DOWN: (0, 1), UP: (0, -1), LEFT: (-1, 0), RIGHT: (1, 0)}

# Which pictures are people (by the game's character picture number), and what kind.
PEOPLE = set(range(16, 92))
KINDS = {
    "nurse": {64},
    "clerk": {68},
    "boy": {16, 18, 19, 20, 21, 36, 38, 39, 51},
    "girl": {17, 22, 37, 40},
    "man": {25, 26, 27, 30, 32, 33, 34, 41, 43, 45, 47, 49, 52, 53, 54, 55, 56, 57, 59, 60, 61, 62, 63, 68, 69, 70, 71,
            72, 73, 74, 78, 79, 80, 82, 84, 86, 87, 89, 90, 91},
    "woman": {23, 24, 28, 29, 31, 35, 42, 44, 46, 48, 50, 58, 64, 65, 66, 75, 76, 77, 81, 83, 85, 88},
}


@dataclass(frozen=True)
class Person:
    slot: int
    id: int                 # stays the same while the player is on this map
    look: int
    x: int
    y: int
    was: tuple[int, int]    # the square being left, while walking
    level: int
    facing: int

    def is_kind(self, kind: str | None) -> bool:
        return self.look in (KINDS[kind] if kind else PEOPLE)


@dataclass(frozen=True)
class State:
    x: int                  # the square the player is on, or walking onto
    y: int
    level: int
    facing: int
    moving: bool
    surfing: bool
    busy: bool              # talking, in a menu, or an event is running
    in_battle: bool
    map_id: tuple[int, int]
    others: tuple[Person, ...]      # everything that stands in the way, people or not
    people: tuple[Person, ...]      # people in view, on this map


@dataclass
class Map:
    width: int
    height: int
    squares: tuple[int, ...]
    behaviours: list[int]           # tile number -> how it behaves
    inside: tuple[int, int, int, int]    # x0, y0, x1, y1: this map without its border
    warps: set[tuple[int, int]]

    def at(self, x: int, y: int) -> int:
        return self.squares[y * self.width + x] if 0 <= x < self.width and 0 <= y < self.height else 0x0FFF

    def blocked(self, x: int, y: int) -> bool:
        return bool(self.at(x, y) & 0x0C00) or self.at(x, y) & 0x3FF == 0x3FF

    def level(self, x: int, y: int) -> int:
        return self.at(x, y) >> 12

    def behaviour(self, x: int, y: int) -> int:
        return self.behaviours[self.at(x, y) & 0x3FF]


class FireRed:
    def __init__(self, mem: GameMemory):
        self.mem = mem
        self._tiles: tuple[tuple[int, int], list[int]] | None = None

    @staticmethod
    def supports(rom: bytes) -> bool:
        return rom[0xAC:0xB0] in CODES and len(rom) > 0xBC and rom[0xBC] in (0, 1)

    def valid(self) -> bool:
        """Is this block of memory really this game, with a map loaded?"""
        try:
            header = self.mem.read(MAP_HEADER, MAP_HEADER_SIZE)
            layout = struct.unpack("<I", header[:4])[0]
            w, h, squares = struct.unpack("<iiI", self.mem.read(GRID, 12))
            # The game copies the map's header from the cartridge, so it must be in this ROM file.
            return (layout >= ROM and self.mem.rom.find(header) >= 0 and 0 < w <= 512 and 0 < h <= 512
                    and EWRAM <= squares < EWRAM + EWRAM_SIZE)
        except ValueError:
            return False

    def state(self) -> State:
        # One read for the people and the player, so they belong to the same moment.
        raw = self.mem.read(OBJECTS, AVATAR + 8 - OBJECTS)
        avatar = raw[AVATAR - OBJECTS:]
        mine = avatar[5] if avatar[5] < OBJECT_COUNT else 0
        me = raw[mine * OBJECT_SIZE:(mine + 1) * OBJECT_SIZE]
        x, y = struct.unpack_from("<hh", me, 0x10)
        map_id = (me[0x0A], me[0x09])
        others, people = [], []
        for i in range(OBJECT_COUNT):
            o = raw[i * OBJECT_SIZE:(i + 1) * OBJECT_SIZE]
            if i == mine or not o[0] & 1:
                continue
            px, py, wx, wy = struct.unpack_from("<hhhh", o, 0x10)
            p = Person(i, o[8], o[5], px, py, (wx, wy), o[0x0B] & 15, o[0x18] & 15)
            others.append(p)
            seen = not o[1] & 0x20 and abs(px - x) <= 7 and abs(py - y) <= 5
            if seen and (o[0x0A], o[0x09]) == map_id and p.look in PEOPLE:
                people.append(p)
        return State(
            x, y, me[0x0B] & 15, me[0x18] & 15, moving=avatar[3] != 0, surfing=bool(avatar[0] & 0x08),
            busy=self.mem.u8(SCRIPT_STATUS) != 2 or self.mem.u8(CONTROLS_LOCKED) != 0,
            in_battle=bool(self.mem.u8(IN_BATTLE) & 0x02), map_id=map_id, others=tuple(others), people=tuple(people))

    def map(self) -> Map:
        w, h, ptr = struct.unpack("<iiI", self.mem.read(GRID, 12))
        squares = struct.unpack(f"<{w * h}H", self.mem.read(ptr, w * h * 2))
        layout, events = struct.unpack("<II", self.mem.read(MAP_HEADER, 8))
        lw, lh, _, _, first, second = struct.unpack("<iiIIII", self.mem.read(layout, 24))
        if self._tiles is None or self._tiles[0] != (first, second):
            self._tiles = ((first, second), self._behaviours(first, PRIMARY_TILES)
                           + self._behaviours(second, 1024 - PRIMARY_TILES))
        warps = set()
        if events:
            count = self.mem.u8(events + 1)
            if count:
                table = self.mem.read(self.mem.u32(events + 8), count * 8)
                warps = {(a + BORDER, b + BORDER) for a, b in (struct.unpack_from("<hh", table, i * 8) for i in range(count))}
        return Map(w, h, squares, self._tiles[1], (BORDER, BORDER, BORDER + lw, BORDER + lh), warps)

    def _behaviours(self, tileset: int, count: int) -> list[int]:
        start = self.mem.u32(tileset + 0x14)
        size = min(count * 4, ROM + len(self.mem.rom) - start)
        data = self.mem.read(start, size)
        found = [v & 0x1FF for v in struct.unpack(f"<{size // 4}I", data)]
        return found + [0] * (count - len(found))
