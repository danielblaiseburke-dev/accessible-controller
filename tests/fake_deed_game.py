"""The made-up game of fake_free_game.py with things in it: pots, blocks, chests, doors, cracked walls,
switches, levers... an item menu, and the word beside the R button. No game code, data or art.
"""

import numpy as np

from fake_free_game import KEYS, FreeGame
from voice_helper.assist.hud import MENU

THINGS = {"p": "pot", "B": "block", "C": "chest", "d": "door", "W": "cracked", "s": "switch", "o": "portal", "O": "orb",
          "L": "lever", "T": "torch", "m": "dust", "k": "item", "S": "sign", "g": "splittile", "u": "dirt", "G": "boss"}
SOLID = set("pBCWOLTmSuG")
KEY = {v: k for k, v in KEYS.items()}


class DeedGame(FreeGame):
    def __init__(self, rows, people=(), enemies=(), miss=0.0, items=("sword", "shield"), on=("shield", "sword"), blind=(), hud=True):
        """items: what the hero has. on: what is on A and B. blind: letters the vision never sees. hud: words can be read."""
        self.things = []
        plain = [list(r) for r in rows]
        for y, r in enumerate(plain):
            for x, c in enumerate(r):
                if c in THINGS:
                    self.things.append([c, x * 16.0, y * 16.0])
                    r[x] = "."
        super().__init__(["".join(r) for r in plain], people, enemies, miss)
        self.items, self.on_a, self.on_b = list(items), *on
        self.blind, self.has_hud = set(blind), hud
        self.menu, self.cursor, self.carrying, self.done = False, (0, 0), None, []
        self.tiny, self.pushing, self.fuse_time, self.bomb, self.pulled = False, 0, 0, None, 0
        self.menu_art = np.random.default_rng(9).integers(0, 255, (160, 240, 3), np.uint8)

    # ---- what is where ---------------------------------------------------------------
    def thing_at(self, x, y):
        return next((t for t in self.things if t[1] <= x < t[1] + 16 and t[2] <= y < t[2] + 16), None)

    def front(self, far=14):
        """The thing the hero touches."""
        fx, fy = self.facing
        return self.thing_at(self.x + fx * far, self.y + (0 if fx else fy * far))

    def blocked(self, x, y, me):
        if super().blocked(x, y, me):
            return True
        return any(t[0] in SOLID and x + 6 > t[1] and x - 6 < t[1] + 16 and y + 5 > t[2] and y - 5 < t[2] + 16 for t in self.things)

    def word(self):
        t = self.front()
        if self.carrying:
            return "throw"
        here = self.thing_at(self.x, self.y)
        if here and here[0] == "o":
            return "grow" if self.tiny else "shrink"
        if self.keys & set(KEYS):
            return "roll"
        if self.fuse_time:
            return "lift"
        if t and t[0] == "C" and self.facing == (0, -1):
            return "open"
        return {"p": "lift", "L": "grab", "S": "speak"}.get(t[0]) if t else None

    # ---- what the app sees -------------------------------------------------------------
    def grab(self):
        if self.menu:
            with self.lock:
                picture = self.menu_art.copy()
                r, c = self.cursor
                picture[r * 20 + 40:r * 20 + 50, c * 30 + 40:c * 30 + 50] = 255
                self.truth[picture.tobytes()] = {"screen": "other", "hud": {"menu": {"cursor": [r, c], "items": list(self.items)}}}
                return picture
        picture = super().grab()
        with self.lock:
            seen = self.truth[picture.tobytes()]
            left, top = self.view
            ground = np.array(seen["ground"])
            boxes = []
            for c, x, y in self.things:
                a, b = x - left, y - top
                if c in SOLID or c == "d":
                    for i in range(20):
                        for j in range(30):
                            if a - 2 <= j * 8 + 4 < a + 18 and b - 2 <= i * 8 + 4 < b + 18:
                                ground[i, j] = 3 if c == "d" else 1
                if -4 < a < 228 and 0 <= b < 150 and c not in self.blind:
                    boxes.append((THINGS[c], a, b, a + 16, b + 16))
            seen.update(ground=ground.tolist(), things=boxes)
            if self.has_hud:
                seen["hud"] = {"r": self.word(), "a": self.on_a, "b": self.on_b}
        return picture

    # ---- its rules -----------------------------------------------------------------------
    def press(self, button):
        if self.menu:
            r, c = self.cursor
            if button in KEYS:
                dx, dy = KEYS[button]
                self.cursor = (max(0, min(3, r + dy)), max(0, min(3, c + dx)))
            elif button in ("A", "B"):
                item = next((n for n, at in MENU.items() if at == self.cursor and n in self.items), None)
                if item:
                    old = self.on_a if button == "A" else self.on_b
                    if item in (self.on_a, self.on_b):          # the two change places
                        self.on_a, self.on_b = self.on_b, self.on_a
                    elif button == "A":
                        self.on_a = item
                    else:
                        self.on_b = item
                    self.done.append(f"{item} for {old}")
            elif button == "START":
                self.menu = False
            return
        if self.screen != "walk":
            return
        if button == "START":
            self.menu = True
        elif button == "RIGHT_SHOULDER":
            word, t = self.word(), self.front()
            if word == "throw":
                self.done.append(f"threw {KEY[self.facing][5:].lower()}")
                self.carrying = None
            elif word in ("shrink", "grow"):
                self.tiny = not self.tiny
                self.done.append(word)
            elif word == "lift":
                self.carrying = t or "bomb"
                if self.fuse_time:
                    self.fuse_time = 0
                    return
                self.things.remove(t)
                self.done.append(f"lifted {t[1] // 16:.0f},{t[2] // 16:.0f}")
            elif word in ("open", "speak"):
                self.done.append(f"{word} {t[1] // 16:.0f},{t[2] // 16:.0f}")
                self.screen = "talk"
            elif word != "grab":
                super().press(button)
        elif button == "LEFT_SHOULDER":
            who = self.ahead(24, 8)
            if who and who.kind != "enemy":
                self.done.append(f"fused {who.name}")
                self.screen = "other"
        elif button in ("A", "B"):
            self.use(self.on_a if button == "A" else self.on_b)

    def use(self, item):
        t = self.front(18)
        if item == "sword":
            super().press("B")
            if t and t[0] in "OLG":
                self.done.append(f"hit {t[0]}")
        elif item == "bombs":
            self.bomb, self.fuse_time = (self.x + self.facing[0] * 14, self.y + self.facing[1] * 14), 100
        elif item == "bow":
            for far in range(10, 130, 4):
                x, y = self.x + self.facing[0] * far, self.y + self.facing[1] * far
                hit = self.thing_at(x, y) or next((b for b in self.bodies if max(abs(b.x - x), abs(b.y - y)) < 9), None)
                if hit:
                    self.done.append(f"shot {hit[0] if isinstance(hit, list) else hit.name}")
                    break
            else:
                self.done.append(f"shot {KEY[self.facing][5:].lower()}")
        elif item == "lantern" and t and t[0] == "T":
            self.done.append(f"lit {t[1] // 16:.0f}")
        elif item == "mitts":
            t = self.front(20)
            if t and t[0] == "u":
                self.things.remove(t)
                self.done.append("dug")
        elif item in ("cape", "ocarina", "boots"):
            self.done.append(item)

    def frame(self):
        if self.menu:
            return
        super().frame()
        with self.lock:
            if self.screen != "walk":
                return
            ways = [KEYS[k] for k in KEYS if k in self.keys]
            t = self.front(12)
            push = len(ways) == 1 and ways[0] == self.facing and t and t[0] == "B"
            self.pushing = self.pushing + 1 if push else 0
            if self.pushing == 30:
                t[1] += self.facing[0] * 16
                t[2] += self.facing[1] * 16
                self.x += self.facing[0] * 16
                self.y += self.facing[1] * 16
                self.done.append(f"pushed to {t[1] // 16:.0f},{t[2] // 16:.0f}")
                self.pushing = 0
            here = self.thing_at(self.x, self.y - 5) or self.thing_at(self.x, self.y)
            if here and here[0] in "sk" and here not in self.done:
                self.done.append(here)
                if here[0] == "k":
                    self.things.remove(here)
            if here and here[0] == "d":
                self.done.append(f"door {here[1] // 16:.0f}")
                self.ground = np.random.default_rng(77).integers(0, 255, self.ground.shape, np.uint8)
                self.things.clear()
                self.x, self.y = 120.0, 80.0
            jar = {"A": self.on_a, "B": self.on_b}
            if any(k in self.keys and jar[k] == "gust jar" for k in jar):
                t = self.front()
                if t and t[0] == "m":
                    self.things.remove(t)
                    self.done.append("sucked")
            if self.fuse_time:
                self.fuse_time -= 1
                if not self.fuse_time:
                    x, y = self.bomb
                    if max(abs(self.x - x), abs(self.y - y)) < 26:
                        self.done.append("ouch")
                    for t in [t for t in self.things if t[0] == "W" and max(abs(t[1] + 8 - x), abs(t[2] + 8 - y)) < 24]:
                        self.things.remove(t)
                        self.done.append(f"blew up {t[1] // 16:.0f},{t[2] // 16:.0f}")

    def move(self, who, dx, dy):
        if who is self and "RIGHT_SHOULDER" in self.keys and (t := self.front()) and t[0] == "L":
            if (np.sign(dx), np.sign(dy)) == (-self.facing[0], -self.facing[1]):
                self.pulled += 1
                if self.pulled == 40:
                    self.done.append(f"pulled {t[1] // 16:.0f}")
            return
        super().move(who, dx, dy)

    def gripping(self):
        """Holding on to a lever: walking away doesn't turn the hero round."""
        t = self.front()
        return "RIGHT_SHOULDER" in self.keys and t is not None and t[0] == "L"
