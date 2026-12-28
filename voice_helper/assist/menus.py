"""Finds its way in the menus of FireRed and LeafGreen, from the picture: which row the arrow is on, what the
rows say, which Pokémon is marked. Every press is checked on the picture before the next one.

The words are read by the app's own text reader (progress/reader.py), which knows nothing about the game.
"""

from __future__ import annotations

import difflib
import re
import time
from collections.abc import Callable

import numpy as np

from .battle import SHAPE

SETTLE_S = 0.12         # after a press, before looking
MOVED_S = 0.6           # for the arrow to follow a press
SLOTS = ((8, 26, 80, 49), *((96, 8 + 24 * i, 144, 24) for i in range(5)), (192, 136, 48, 16))     # left, top, width, height; then CANCEL
NAMES = ((31, 35), *((117, 11 + 24 * i) for i in range(5)))        # where each name begins
NAME_SIZE = (59, 12)
CANCEL = 6
TEAL = ((32, 106, 98), (57, 139, 139), (74, 172, 164))
TITLE = (8, 8, 80, 24)          # the name of the bag's pocket
ROW = 12                        # rows are at least this far apart
ENDS = ("CANCEL", "CLOSE", "CLOSEBAG", "EXIT")

Row = tuple[str, int]           # what it says, and how far down it is


def plain(text: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", text.upper().replace("É", "E"))


# Letters that the small lettering makes look alike, for whoever reads it.
_LOOKS = str.maketrans("MWNU0QDILZ58", "HHHHOOO112SB")


def _unnumbered(shown: str) -> str:
    """"No28 DIG" and "HM01 CUT" without the number."""
    return re.sub(r"^(?:N[o0]\.?\s?|[HT]M)?(?=O*\d)[\dO]{1,3}(?=[\s_.A-Z])[\s_.]*", "", shown.strip())


def _same(wanted: str, now: str) -> bool:
    """The same row, also when the end of a long name wasn't looked at."""
    a, b = plain(_unnumbered(wanted)), plain(_unnumbered(now))
    return bool(a and b) and (alike(a, b) > 0.8 or len(b) >= 5 and alike(a[:len(b)], b) > 0.8)


def alike(said: str, shown: str) -> float:
    """0-1: could this be the name that was said?"""
    a, b = plain(said), plain(_unnumbered(shown))
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    score = max(difflib.SequenceMatcher(None, x, y, autojunk=False).ratio()
                for x, y in ((a, b), (a.translate(_LOOKS), b.translate(_LOOKS))))
    if len(a) >= 4 and (b.startswith(a) or b.endswith(a)):     # "potion" for SUPER POTION, "rod" for OLD ROD
        score = max(score, 0.8)
    elif len(a) == 3 and b.endswith(a):
        score = max(score, 0.7)
    return min(score, 0.99)


def best(said: str, shown: list[str], least: float = 0.62) -> int | None:
    """Which of these is meant. None when none of them, or when two are as likely."""
    scores = [alike(said, s) for s in shown]
    if not scores or max(scores) < least:
        return None
    top = scores.index(max(scores))
    twins = [i for i, s in enumerate(scores) if i != top and s > scores[top] - 0.04 and plain(shown[i]) != plain(shown[top])]
    return None if twins and scores[top] < 0.8 else top


def says(text: str, words: str) -> bool:
    """Do these words stand in what was read, give or take a letter? Both as plain() gives them."""
    if words in text:
        return True
    n = len(words)
    return any(difflib.SequenceMatcher(None, words, text[i:i + n], autojunk=False).ratio() >= 0.84 for i in range(max(0, len(text) - n) + 1))


def arrows(picture: np.ndarray) -> list[tuple[int, int]]:
    """(left, top) of every black arrow that points at a choice. Menus are written on something light."""
    dark = (picture.astype(np.int16).sum(2) < 300).astype(np.int16) * 2 - 1
    h, w = dark.shape
    fit = np.zeros((h - 8, w - 4), np.int16)
    for j in range(9):
        for i in range(5):
            fit += SHAPE[j, i] * dark[j:h - 8 + j, i:w - 4 + i]
    found: list[tuple[int, int, int]] = []
    light = picture.min(2) > 180
    for y, x in np.argwhere(fit >= 37).tolist():
        if (light[max(0, y - 1):y + 10, x:x + 7] | (dark[max(0, y - 1):y + 10, x:x + 7] > 0)).mean() < 0.93:
            continue
        near = next((f for f in found if abs(f[1] - x) < 6 and abs(f[2] - y) < 8), None)
        if near is None:
            found.append((int(fit[y, x]), x, y))
        elif fit[y, x] > near[0]:
            found[found.index(near)] = (int(fit[y, x]), x, y)
    return [(x, y) for _, x, y in found]


def arrow(picture: np.ndarray) -> tuple[int, int] | None:
    """The arrow of the menu on top: that is always the one furthest to the right."""
    return max(arrows(picture), default=None)


def marked(picture: np.ndarray) -> int | None:
    """Which Pokémon has the orange frame on the party screen: 0-5, or CANCEL. None on any other screen."""
    p = picture.astype(np.int16)
    left = p[84:130, :92]           # the party screen's own green, where nothing is ever written
    if (np.min([abs(left - green).max(2) for green in TEAL], 0) < 12).mean() < 0.9:
        return None
    orange = (p[..., 0] > 215) & (p[..., 1] > 70) & (p[..., 1] < 165) & (p[..., 2] < 95)
    share = []
    for x, y, w, h in SLOTS:
        above, below = orange[max(0, y - 1):y + 3, x + 4:x + w - 4], orange[y + h - 4:min(160, y + h + 1), x + 4:x + w - 4]
        share.append(min(float(above.any(0).mean()), float(below.any(0).mean())))
    return int(np.argmax(share)) if max(share) > 0.5 else CANCEL


def filled(picture: np.ndarray, slot: int) -> bool:
    """Is there a Pokémon in this place? Empty ones have nothing written in them."""
    x, y = NAMES[slot]
    part = picture[y:y + NAME_SIZE[1], x:x + NAME_SIZE[0]].astype(int)
    return bool(((part.min(2) > 225).sum()) > 12)


class NotThere(Exception):
    """The menu isn't as expected; the text says how to put it to the player."""


class Menus:
    def __init__(self, picture: Callable[[], np.ndarray], press: Callable[[str], None], wait: Callable[[float], None], reader):
        """press and wait raise once the player has taken over. reader: progress.reader.Reader, or alike."""
        self.picture, self.press, self.wait, self.reader = picture, press, wait, reader

    # ---- looking ------------------------------------------------------------------------
    def until(self, what: Callable[[], object], seconds: float):
        """The first true answer, or the last one."""
        end = time.monotonic() + seconds
        while True:
            answer = what()
            if answer or time.monotonic() > end:
                return answer
            self.wait(0.03)

    def open(self) -> bool:
        """Some menu is on the screen."""
        p = self.picture()
        return arrow(p) is not None or marked(p) is not None

    def text(self) -> str:
        """Everything written on the screen, for a word that tells what is going on."""
        return " ".join(t for t, *_ in self.reader.lines(self.picture()) if t)

    def rows(self) -> tuple[list[Row], int]:
        """The rows of the menu on top, and which one the arrow is on (-1: no menu)."""
        p = self.picture()
        at = arrow(p)
        if at is None:
            return [], -1
        x, y = at
        boxes = []
        for _, left, top, right, bottom in self.reader.lines(p, read=False):
            if x - 14 <= left <= x + 16 and right > x + 16:
                boxes.append((x + 6, top, right, bottom))        # without the arrow itself
        lines = [(t, (top + bottom) // 2) for t, _, top, _, bottom in self.reader.lines(p, boxes[:30]) if t]
        out: list[Row] = []
        for text, middle in sorted(lines, key=lambda r: r[1]):
            if not out or middle - out[-1][1] >= ROW - 2:
                out.append((text, middle))
        if not out:
            return [], -1
        on = min(range(len(out)), key=lambda i: abs(out[i][1] - (y + 4)))
        return (out, on) if abs(out[on][1] - (y + 4)) <= 8 else ([], -1)

    def _row(self) -> str:
        """What the arrow points at, without looking at the rest."""
        p = self.picture()
        at = arrow(p)
        if at is None:
            return ""
        x, y = at
        return self.reader.lines(p, [(x + 6, max(0, y - 3), min(240, x + 92), min(160, y + 12))])[0][0]

    # ---- choosing a row -------------------------------------------------------------------
    def _step(self, button: str) -> bool:
        """One press up or down. False when nothing on the screen changed: the end of the list."""
        before = self.picture()
        at = arrow(before)
        self.press(button)

        def moved() -> bool:
            now = self.picture()
            here = arrow(now)
            if here is None or at is None:
                return False
            # the arrow has moved, or the list has moved under it
            x, y = here
            return here != at or bool((before[8:112, x + 6:x + 90] != now[8:112, x + 6:x + 90]).any(2).mean() > 0.02)
        done = bool(self.until(moved, MOVED_S))
        self.wait(SETTLE_S)
        return done

    def _go(self, way: int) -> None:
        for _ in range(abs(way)):
            self._step("DPAD_DOWN" if way > 0 else "DPAD_UP")

    def move_to(self, name: str = "", number: int = 0, exact: bool = False) -> str | None:
        """Puts the arrow on the row with this name, or on the row with this number (-1 = last), scrolling
        when needed. Returns what the row says; None when there is no such row."""
        rows, on = self.until(lambda: self.rows() if arrow(self.picture()) else None, 1.5) or ([], -1)
        if on < 0:
            return None
        if number:
            want = number - 1 if number > 0 else len(rows) - 1
            if want >= len(rows):
                return None
            self._go(want - on)
            return rows[want][0]
        least = 0.85 if exact else 0.62
        for down in (True, False):
            seen: list[str] = []
            for _ in range(12):         # pages
                rows, on = self.rows()
                if on < 0:
                    return None
                found = best(name, [t for t, _ in rows], least)
                if found is not None and (alike(name, rows[found][0]) > 0.95 or self._no_better(name, rows, found, down)):
                    for _ in range(3):
                        wanted = rows[found][0]
                        self._go(found - on)
                        if _same(wanted, self._row()):
                            return wanted
                        rows, on = self.rows()
                        found = best(name, [t for t, _ in rows], least)
                        if found is None:
                            break
                    break
                page = [t for t, _ in rows]
                if page == seen or len(rows) < 2 or down and _is_end(page[-1]):
                    break
                seen = page
                self._go((len(rows) - 1 - on if down else -on) + (3 if down else -3))
        return None

    def _no_better(self, name: str, rows: list[Row], found: int, down: bool) -> bool:
        """A near miss is taken at once unless there is more of the list to look through."""
        return not down or _is_end(rows[-1][0]) or len(rows) < 5

    def choose(self, *names: str, number: int = 0, exact: bool = False) -> str | None:
        """move_to one of these names, then A."""
        for name in names or ("",):
            row = self.move_to(name, number, exact)
            if row is not None:
                self.press("A")
                self.wait(0.25)
                return row
        return None

    def agree(self) -> bool:
        """Answers YES if that is asked right now. It never goes looking through a longer list for it."""
        rows, on = self.rows()
        yes = best("YES", [t for t, _ in rows], 0.85)
        if yes is None or len(rows) > 3:
            return False
        self._go(yes - on)
        self.press("A")
        self.wait(0.25)
        return True

    # ---- the party screen -------------------------------------------------------------------
    def party(self) -> list[str]:
        """The names, as they can be read. [] when it isn't the party screen."""
        p = self.picture()
        if marked(p) is None:
            return []
        boxes = [(x, y, x + NAME_SIZE[0], y + NAME_SIZE[1]) for i, (x, y) in enumerate(NAMES) if filled(p, i)]
        return [t for t, *_ in self.reader.lines(p, boxes)]

    def member(self, target: str = "", slot: int = 0) -> int:
        """Which place this Pokémon has. Raises NotThere."""
        names = self.party()
        if slot:
            place = slot - 1 if slot > 0 else len(names) - 1
            if place >= len(names):
                raise NotThere(f"There are only {len(names)} Pokémon")
            return place
        found = best(target, names, 0.55)
        if found is None and names:     # short names are easily misread: then the one that is clearly nearest
            scores = [alike(target, n) for n in names]
            top, *rest = sorted(scores, reverse=True)
            if top >= 0.45 and top - max(rest, default=0.0) >= 0.15:
                found = scores.index(top)
        if found is None:
            raise NotThere(f"I can't find {target} in your party")
        return found

    def mark(self, place: int) -> bool:
        for _ in range(14):
            now = marked(self.picture())
            if now == place:
                return True
            if now is None:
                return False
            down = place > now and now != CANCEL
            self.press("DPAD_DOWN" if down or now == CANCEL else "DPAD_UP")
            self.until(lambda: marked(self.picture()) not in (now, None), MOVED_S)
            self.wait(SETTLE_S)
        return False

    # ---- the bag ---------------------------------------------------------------------------
    def pocket(self) -> int | None:
        """0 = items, 1 = key items, 2 = Poké Balls."""
        read = self.reader.lines(self.picture(), [TITLE])
        found = best(read[0][0], ["ITEMS", "KEY ITEMS", "POKE BALLS"], 0.5) if read and read[0][0] else None
        return found

    def to_pocket(self, want: int) -> bool:
        for _ in range(5):
            now = self.until(self.pocket, 0.8) if self.pocket() is None else self.pocket()
            if now == want:
                return True
            if now is None:
                return False
            self.press("DPAD_RIGHT" if want > now else "DPAD_LEFT")
            self.wait(0.6)
        return False


def _is_end(text: str) -> bool:
    return any(alike(e, text) > 0.8 for e in ENDS)
