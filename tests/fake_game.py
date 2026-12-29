"""A tiny made-up walking game for testing AI Assist: it draws a 240 x 160 picture and follows the
same walking rules as the real one. It holds no game code, data or art; the squares are random dots.

`grab` gives the picture; `look` stands in for the vision models and says what is in that picture.
"""

import threading
import time

import numpy as np

SQUARES = {".": 0, "#": 1, "g": 2, "~": 3, "v": 4, ">": 5, "<": 6, "D": 7, "C": 8, "s": 9, "?": 10}
LEDGE = {"v": 1, ">": 4, "<": 3}
KINDS = ("player", "man", "woman", "boy", "girl", "nurse", "clerk", "other")
VEC = {1: (0, 1), 2: (0, -1), 3: (-1, 0), 4: (1, 0)}
KEYS = {"DPAD_DOWN": 1, "DPAD_UP": 2, "DPAD_LEFT": 3, "DPAD_RIGHT": 4}
PAD = 12        # wall squares round the map

_rng = np.random.default_rng(5)
FLOOR = _rng.integers(40, 256, (6, 16, 16, 3), np.uint8)


class FakeGame:
    def __init__(self, rows, people=(), facing=1, hidden=()):
        """rows: the map. "@" is the player. people: (letter, kind). hidden: (x, y) that turn out to be solid."""
        self.rows, looks = [list(r) for r in rows], dict(people)
        self.hidden = set(hidden)
        self.people = []
        for y, r in enumerate(self.rows):
            for x, c in enumerate(r):
                if c == "@":
                    self.x, self.y = x, y
                elif c in looks:
                    self.people.append({"name": c, "kind": looks[c], "x": x, "y": y, "px": x * 16, "py": y * 16})
                else:
                    continue
                r[x] = "."
        self.px, self.py = self.x * 16, self.y * 16
        self.facing = facing
        self.keys, self.pressed = set(), []
        self.going = 0          # direction of the step being taken
        self.walked = False
        self.turning = 0
        self.steps, self.log = 0, [(self.x, self.y)]
        self.talked = None
        self.screen = "walk"
        self.wander = None      # called every frame
        self.battle = None      # a FakeBattle takes over the screen and the buttons
        self.lock = threading.Lock()
        self.on = False
        self.truth = {}
        self.look_s = 0.02      # how long the vision models take
        h, w = len(self.rows), len(self.rows[0])
        self.ground = np.zeros(((h + 2 * PAD) * 16, (w + 2 * PAD) * 16, 3), np.uint8)
        for y in range(-PAD, h + PAD):
            for x in range(-PAD, w + PAD):
                n = SQUARES[self.at(x, y)]
                art = FLOOR[(x * 7 + y * 3) % 6] // 2 + 12 * n
                self.ground[(y + PAD) * 16:(y + PAD + 1) * 16, (x + PAD) * 16:(x + PAD + 1) * 16] = art

    def at(self, x, y):
        return self.rows[y][x] if 0 <= y < len(self.rows) and 0 <= x < len(self.rows[0]) else "#"

    # ---- what the app sees ---------------------------------------------------------
    def grab(self):
        with self.lock:
            picture, truth = (self.battle or self).draw()
            self.truth[picture.tobytes()] = truth
            if len(self.truth) > 200:
                self.truth.pop(next(iter(self.truth)))
        return picture

    def draw(self):
        left, top = self.px - 112 + PAD * 16, self.py - 72 + PAD * 16
        picture = self.ground[top:top + 160, left:left + 240].copy()
        boxes = [("player", 114.0, 68.0, 126.0, 88.0)]
        picture[68:88, 114:126] = (200, 30, 30 + 40 * self.facing)
        for p in self.people:
            x, y = p["px"] - self.px + 114, p["py"] - self.py + 68
            a, b, c, d = max(0, x), max(0, y), min(240, x + 12), min(160, y + 20)
            if c - a > 6 and d - b > 8:
                picture[b:d, a:c] = (30, 30, 200)
                boxes.append((p["kind"], float(a), float(b), float(c), float(d)))
        if self.screen != "walk":
            picture[112:160] = 255
        cx, cy = round(self.px / 16), round(self.py / 16)
        squares = [[SQUARES[self.at(cx + i, cy + j)] for i in range(-7, 8)] for j in range(-5, 6)]
        return picture, {"screen": self.screen, "face": self.facing, "squares": squares, "people": boxes}

    def look(self, picture, people=True):
        time.sleep(self.look_s)
        out = dict(self.truth[picture.tobytes()])
        if not people:
            out.pop("people")
        return out

    # ---- its rules -----------------------------------------------------------------
    def pad_changed(self, down, held):
        with self.lock:
            for b in set(down) - self.keys:
                self.pressed.append(b)
                (self.battle or self).press(b)
            self.keys = set(down)

    def press(self, button):
        if button == "A" and not self.going and self.screen == "walk":
            dx, dy = VEC[self.facing]
            x, y = self.x + dx, self.y + dy
            if self.at(x, y) == "C":
                x, y = x + dx, y + dy
            who = next((p for p in self.people if (p["x"], p["y"]) == (x, y)), None)
            if who:
                self.talked, self.screen = who["name"], "talk"

    def frame(self):
        with self.lock:
            if self.wander:
                self.wander(self)
            for p in self.people:
                p["px"] += int(np.sign(p["x"] * 16 - p["px"]))
                p["py"] += int(np.sign(p["y"] * 16 - p["py"]))
            if self.going:
                self.px += int(np.sign(self.x * 16 - self.px))
                self.py += int(np.sign(self.y * 16 - self.py))
                if (self.px, self.py) == (self.x * 16, self.y * 16):
                    self.going, self.walked = 0, True
                return
            d = next((KEYS[k] for k in KEYS if k in self.keys), 0)
            if self.turning:
                self.turning -= 1
            elif d and self.screen == "walk" and not self.battle:
                if d != self.facing:
                    self.facing = d
                    self.turning = 0 if self.walked else 8      # standing still, it turns first
                if not self.turning:
                    self.step(d)
            self.walked = False

    def step(self, d):
        dx, dy = VEC[d]
        x, y = self.x + dx, self.y + dy
        if LEDGE.get(self.at(x, y)) == d:
            x, y = x + dx, y + dy
        busy = {(p["x"], p["y"]) for p in self.people} | {(round(p["px"] / 16), round(p["py"] / 16)) for p in self.people}
        if self.at(x, y) in ".gD?" and (x, y) not in busy and (x, y) not in self.hidden:
            self.x, self.y, self.going = x, y, d
            self.steps += 1
            self.log.append((x, y))

    def run(self, speed=2):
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


class FakeBattle:
    """The battle screen: texts, the main menu, the move menu. Won after `hits` moves."""

    def __init__(self, game, hits=3, health=1.0, moves=4, empty=(), ends="walk", hurt=0.0):
        self.game, self.hits, self.health, self.moves, self.empty = game, hits, health, moves, set(empty)
        self.ends, self.hurt = ends, hurt
        self.screen, self.at, self.move_at = "battle", 3, min(2, moves - 1)     # not on the first choice
        self.used, self.texts = [], 2
        self.over = False
        game.battle = self

    def draw(self):
        from voice_helper.assist.battle import FIGHT_SPOTS, HEALTH, MOVE_SPOTS
        picture = np.full((160, 240, 3), 200, np.uint8)
        picture[:112, ::3] = 90
        bar = picture[HEALTH]
        bar[:] = 60
        bar[2:6, 3:3 + round(48 * self.health)] = (112, 248, 168) if self.health > 0.5 else (248, 88, 56)
        spots, at = {"fight_menu": (FIGHT_SPOTS, self.at), "move_menu": (MOVE_SPOTS, self.move_at)}.get(self.screen, ((), 0))
        if spots:
            x, y = spots[at]
            for j in range(9):
                picture[y + 3 + j, x + 1:x + 1 + min(j + 1, 9 - j)] = 40
        picture[150:152, 200:200 + 2 * self.texts] = 0          # something moves with every text
        return picture, {"screen": self.screen, "face": 1, "squares": [[0] * 15] * 11, "people": []}

    def press(self, button):
        if self.screen == "battle":
            if button in "AB":
                self.texts -= 1
                if self.texts <= 0:
                    if self.hits <= 0:
                        self.over = True
                        if self.ends == "walk":
                            self.game.battle = None
                        else:
                            self.screen = self.ends
                    else:
                        self.screen = "fight_menu"
            return
        name = "at" if self.screen == "fight_menu" else "move_at"
        at, last = getattr(self, name), 4 if self.screen == "fight_menu" else self.moves
        new = {"DPAD_RIGHT": at | 1, "DPAD_LEFT": at & 2, "DPAD_DOWN": at | 2, "DPAD_UP": at & 1}.get(button, at)
        if new < last:
            setattr(self, name, new)
        if button == "B" and self.screen == "move_menu":
            self.screen = "fight_menu"
        elif button == "A" and self.screen == "fight_menu":
            assert self.at == 0, "chose something else than FIGHT"
            self.screen = "move_menu"
        elif button == "A" and self.move_at not in self.empty:
            self.used.append(self.move_at + 1)
            self.hits -= 1
            self.health = max(0.05, self.health - self.hurt)
            self.screen, self.texts = "battle", 3
