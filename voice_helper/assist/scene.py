"""What AI Assist knows about the place on screen. Everything here was seen in the picture.

Squares are counted from where the player stood when the goal began: x to the right, y downwards.
"""

from __future__ import annotations

from dataclasses import dataclass, field

DOWN, UP, LEFT, RIGHT = 1, 2, 3, 4
STEP = {DOWN: (0, 1), UP: (0, -1), LEFT: (-1, 0), RIGHT: (1, 0)}

# Kinds of square and of character, in the order the vision models number them.
SQUARES = ("free", "wall", "grass", "water", "ledge_down", "ledge_right", "ledge_left", "way_out", "counter", "slide",
           "maybe")     # looks like a wall or water, but not surely: worth a try when there is no other way
CHARACTERS = ("player", "man", "woman", "boy", "girl", "nurse", "clerk", "other")
# What may stand on a square, as things.onnx numbers it. center, mart and gym are the doors of those buildings.
THINGS = ("none", "door", "exit", "stairs", "pad", "sign", "ball", "tree", "rock", "boulder", "pc", "shelf", "tv", "map", "bin",
          "switch", "waterfall", "center", "mart", "gym")
# What the screen shows: walking about, a text box, a battle (its text, main menu, move menu), any other menu or question.
SCREENS = ("walk", "talk", "battle", "fight_menu", "move_menu", "prompt")
GROWN_UP = {"man": {"man", "clerk"}, "woman": {"woman", "nurse"}}


@dataclass(frozen=True)
class Person:
    id: int                 # stays the same while they are in view
    kind: str
    x: int
    y: int
    was: tuple[int, int]    # the other square they touch while walking, or the same one

    def is_kind(self, kind: str | None) -> bool:
        return self.kind != "other" if kind is None else self.kind in GROWN_UP.get(kind, {kind})


@dataclass(frozen=True)
class State:
    x: int                  # the square the player is on, or walking onto
    y: int
    facing: int             # 0 = not known yet
    moving: bool
    screen: str
    place: int              # goes up when the picture jumps: another room, a battle...
    others: tuple[Person, ...] = ()     # everybody and everything standing in the way


@dataclass
class Map:
    """The squares seen so far. A square never seen counts as a wall."""
    squares: dict[tuple[int, int], str] = field(default_factory=dict)
    closed: set[tuple[int, int, int]] = field(default_factory=set)      # (x, y, direction) that turned out not to work
    changes: int = 0
    things: dict[tuple[int, int], str] = field(default_factory=dict)            # doors, signs, items... (kinds in THINGS)

    def at(self, x: int, y: int) -> str:
        return self.squares.get((x, y), "wall")
