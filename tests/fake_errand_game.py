"""The made-up game of fake_game.py with things standing in it and menus like FireRed's: START, a bag, a party,
a shop. The menus are drawn as an arrow and coloured frames only; `Words` stands in for the text reader and
says what would be written. No game code, data or art.
"""

import threading

import numpy as np

from fake_game import VEC, FakeGame
from voice_helper.assist.battle import SHAPE
from voice_helper.assist.menus import NAMES, SLOTS, TEAL, TITLE

THINGS = {"d": "door", "P": "center", "x": "exit", "l": "stairs", "S": "sign", "b": "ball", "t": "tree", "r": "rock", "O": "boulder"}
POCKETS = ("ITEMS", "KEY ITEMS", "POKE BALLS")


class ErrandGame(FakeGame):
    def __init__(self, rows, people=(), facing=1, bag=(("POTION", "REPEL"), ("BICYCLE",), ("POKE BALL", "GREAT BALL")),
                 party=("PIKACHU", "ONIX", "LAPRAS"), shop=("POKE BALL", "POTION")):
        self.things = {(x, y): THINGS[c] for y, r in enumerate(rows) for x, c in enumerate(r) if c in THINGS}
        plain = ["".join({"d": "#", "P": "#", "S": "#", "x": "D", "l": "D"}.get(c, "." if c in THINGS else c) for c in r) for r in rows]
        super().__init__(plain, people, facing)
        self.bag, self.party, self.shop = [list(p) for p in bag], list(party), list(shop)
        self.stack, self.done, self.pocket, self.strong, self.warped = [], [], 0, False, None
        self.jump = 0

    # ---- its menus: (kind, rows, where the arrow is, what follows) -----------------------------------
    def open(self, kind, rows=(), then=None, left=100):
        self.stack.append({"kind": kind, "rows": list(rows), "at": 0, "then": then, "left": left})

    def texts(self, n, then=None):
        self.open("text", then=then)
        self.stack[-1]["left_over"] = n

    def ask(self, then):
        self.open("list", ("YES", "NO"), lambda row: then() if row == "YES" else None, 170)

    def draw(self):
        picture, truth = super().draw()
        cx, cy = round(self.px / 16), round(self.py / 16)
        truth["things"] = [(x - cx + 7, y - cy + 5, k) for (x, y), k in self.things.items() if abs(x - cx) <= 7 and abs(y - cy) <= 5]
        if self.jump:
            return np.full((160, 240, 3), self.jump % 2 * 90, np.uint8), {**truth, "things": []}
        words = []
        for m in self.stack:
            if m["kind"] == "text":
                picture[112:160], truth["screen"], words = 255, "talk", []
            elif m["kind"] == "party":
                picture[:] = TEAL[1]
                words = []
                for i, (x, y, w, h) in enumerate(SLOTS):
                    if i < len(self.party) or i == 6:
                        picture[y:y + h, x:x + w] = (60, 140, 220)
                    if i == m["at"]:
                        picture[y:y + 2, x:x + w] = picture[y + h - 2:y + h, x:x + w] = (248, 112, 48)
                    if i < len(self.party):
                        a, b = NAMES[i]
                        picture[b + 2:b + 8, a:a + 40:2] = 250
                        words.append((self.party[i], a, b, a + 59, b + 12))
                truth["screen"] = "talk"
            else:
                rows = self.rows_of(m)
                x = m["left"]
                picture[0:112, x - 6:240], truth["screen"] = 250, "walk" if m["kind"] == "bag" else "prompt"
                first = max(0, m["at"] - 5)
                words = [(r, x + 9, 4 + 16 * i, x + 70, 16 + 16 * i) for i, r in enumerate(rows[first:first + 6])]
                for i, r in enumerate(rows[first:first + 6]):       # something that differs from row to row
                    picture[6 + 16 * i:14 + 16 * i, x + 20 + sum(map(ord, r)) % 40:x + 64] = 120
                y = 5 + 16 * (m["at"] - first)
                picture[y:y + 9, x:x + 5][SHAPE == 1] = 40
                if m["kind"] == "bag":
                    words.append((POCKETS[self.pocket], *TITLE))
        self.words = words
        return picture, truth

    def rows_of(self, m):
        return [*self.bag[self.pocket], "CANCEL"] if m["kind"] == "bag" else m["rows"]

    def press(self, b):
        if self.stack:
            m = self.stack[-1]
            return getattr(self, f"_{m['kind']}")(m, b)
        if self.going or self.jump:
            return None
        if b == "START":
            return self.open("list", ("POKeDEX", "POKeMON", "BAG", "RED", "SAVE", "OPTION", "EXIT"), self._start, 170)
        if b != "A":
            return None
        dx, dy = VEC[self.facing]
        spot = (self.x + dx, self.y + dy)
        kind = self.things.get(spot)
        if kind == "ball":
            self.done.append("got")
            self.things.pop(spot)
            self.texts(2)
        elif kind in ("tree", "rock"):
            self.texts(1, lambda: self.ask(lambda: (self.things.pop(spot), self.done.append(kind), self.texts(1))))
        elif kind == "boulder":
            self.texts(1, lambda: self.ask(lambda: (setattr(self, "strong", True), self.texts(1))))
        elif kind == "sign":
            self.done.append("read")
            self.texts(1)
        else:
            super().press(b)
            if self.talked:
                who = next(p for p in self.people if p["name"] == self.talked)
                self.screen, self.talked = "walk", None
                if who["kind"] == "clerk":
                    self.texts(1, lambda: self.open("list", ("BUY", "SELL", "SEE YA"), lambda r: self.open("list", (*self.shop, "CANCEL"), self._sold) if r == "BUY" else None))
                else:
                    self.texts(1, lambda: self.ask(lambda: (self.done.append("healed"), self.texts(3))))
        return None

    def _text(self, m, b):
        if b in ("A", "B"):
            m["left_over"] -= 1
            if m["left_over"] <= 0:
                self.stack.remove(m)
                if m["then"]:
                    m["then"]()

    def _list(self, m, b):
        rows = self.rows_of(m)
        if b in ("DPAD_UP", "DPAD_DOWN"):
            m["at"] = max(0, min(len(rows) - 1, m["at"] + (1 if b == "DPAD_DOWN" else -1)))
        elif b == "B":
            self.stack.remove(m)
        elif b == "A":
            if rows[m["at"]] in ("CANCEL", "NO", "EXIT"):
                return self.stack.remove(m)
            if len(rows) < 6 and "BAG" not in rows and "BUY" not in rows and m["kind"] == "list" and rows[-1] != "CANCEL":
                self.stack.remove(m)
            m["then"](rows[m["at"]])
        return None

    def _bag(self, m, b):
        if b in ("DPAD_LEFT", "DPAD_RIGHT"):
            self.pocket, m["at"] = max(0, min(2, self.pocket + (1 if b == "DPAD_RIGHT" else -1))), 0
        else:
            self._list(m, b)

    def _start(self, row):
        if row == "BAG":
            self.open("bag", then=lambda item: self.open("list", ("USE", "GIVE", "TOSS "), lambda r: self._used(item)))
        elif row == "POKeMON":
            self.open("party", then=self._member)
        elif row == "SAVE":
            self.stack.clear()
            self.ask(lambda: self.ask(lambda: (self.done.append("saved"), self.texts(1), self.stack[-1].update(says="RED saved the game."))))

    def _used(self, item):
        if item == "POTION":
            self.open("party", then=lambda i: (self.done.append(f"{item} on {self.party[i]}"), self.stack.pop(), self.texts(1)))
        else:
            self.done.append(f"used {item}")
            self.stack.clear()

    def _member(self, i):
        m = self.stack[-1]
        if m.get("moving") is not None:
            a = m.pop("moving")
            self.party[a], self.party[i] = self.party[i], self.party[a]
            self.done.append(f"swapped {a} {i}")
        else:
            self.open("list", ("SUMMARY", "SURF", "SWITCH", "ITEM "), lambda r: m.update(moving=i) if r == "SWITCH" else self.done.append(r))

    def _party(self, m, b):
        ring = [*range(len(self.party)), 6]
        if b in ("DPAD_UP", "DPAD_DOWN"):
            m["at"] = ring[(ring.index(m["at"]) + (1 if b == "DPAD_DOWN" else -1)) % len(ring)]
        elif b == "B" or b == "A" and m["at"] == 6:
            self.stack.remove(m)
        elif b == "A":
            m["then"](m["at"])

    def _sold(self, item):
        self.open("count", then=item)
        self.stack[-1]["n"] = 1

    def _count(self, m, b):
        m["n"] += {"DPAD_UP": 1, "DPAD_DOWN": -1, "DPAD_RIGHT": 10}.get(b, 0)
        if b == "B":
            self.stack.remove(m)
        elif b == "A":
            self.stack.remove(m)
            self.ask(lambda: (self.done.append(f"bought {m['n']} {m['then']}"), self.texts(1)))

    # ---- its rules -------------------------------------------------------------------------------------
    def step(self, d):
        dx, dy = VEC[d]
        spot = (self.x + dx, self.y + dy)
        kind = self.things.get(spot)
        if kind == "boulder" and self.strong and self.at(spot[0] + dx, spot[1] + dy) == ".":
            self.things.pop(spot)
            self.things[spot[0] + dx, spot[1] + dy] = kind
            self.done.append("pushed")
        elif kind in ("door", "center") and d == 2 or self.things.get((self.x, self.y)) == "exit" and d == 1:
            self.warped, self.jump = kind or "exit", 1
            threading.Timer(0.3, self.land).start()
        elif kind not in ("ball", "tree", "rock", "boulder", "sign"):
            super().step(d)
            if self.things.get((self.x, self.y)) == "stairs" and self.going:
                self.warped, self.jump = "stairs", 1
                threading.Timer(0.3, self.land).start()

    def land(self):
        self.jump = 0


class Words:
    """Reads what the game would have written."""

    def __init__(self, game):
        self.game, self.alive = game, True

    def lines(self, picture, boxes=None, read=True):
        g = self.game
        with g.lock:
            g.draw()
            words = list(g.words)
            if g.stack and "says" in g.stack[-1]:
                words = [(g.stack[-1]["says"], 16, 120, 200, 132)]
        if boxes is None:
            return words
        out = []
        for l, t, r, b in boxes:
            near = [w for w in words if w[2] < b and w[4] > t and w[1] < r and w[3] > l]
            best = min(near, key=lambda w: abs((w[2] + w[4]) - (t + b)), default=("",))
            out.append((best[0], l, t, r, b))
        return out

    def close(self):
        pass
