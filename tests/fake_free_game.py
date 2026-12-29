"""A tiny made-up game with free walking, for testing AI Assist: a hero who walks in eight directions,
a view that stops at the edges of the room, and enemies that walk up and hit. No game code, data or art.
"""

import threading
import time

import numpy as np

KEYS = {"DPAD_DOWN": (0, 1), "DPAD_UP": (0, -1), "DPAD_LEFT": (-1, 0), "DPAD_RIGHT": (1, 0)}
KIND = {".": 0, "#": 1, "~": 2, "D": 3, "?": 0}
_rng = np.random.default_rng(6)
FLOOR = _rng.integers(40, 256, (6, 16, 16, 3), np.uint8)


class Body:
    def __init__(self, name, kind, x, y, hits=0, speed=0.0):
        self.name, self.kind, self.x, self.y = name, kind, float(x), float(y)     # where the feet are
        self.hits, self.speed, self.hurt, self.rest = hits, speed, 0, 0


class FreeGame:
    def __init__(self, rows, people=(), enemies=(), miss=0.0):
        """rows: 16-pixel squares; "@" is the hero, "?" looks like floor but is solid.
        people: (letter, kind). enemies: (letter, hits needed, speed). miss: how often the vision overlooks somebody."""
        self.rows = [list(r) for r in rows]
        self.bodies = []
        looks, foes = dict(people), {n: (h, v) for n, h, v in enemies}
        for y, r in enumerate(self.rows):
            for x, c in enumerate(r):
                px, py = x * 16 + 8, y * 16 + 8
                if c == "@":
                    self.x, self.y = float(px), float(py)
                elif c in looks:
                    self.bodies.append(Body(c, looks[c], px, py))
                elif c in foes:
                    self.bodies.append(Body(c, "enemy", px, py, *foes[c]))
                else:
                    continue
                r[x] = "."
        self.w, self.h = len(self.rows[0]) * 16, len(self.rows) * 16
        assert self.w >= 240 and self.h >= 160
        self.miss, self.dice = miss, np.random.default_rng(3)
        self.facing, self.keys, self.pressed = (0, 1), set(), []
        self.screen, self.talked = "walk", None
        self.swings = self.rolls = self.times_hit = 0
        self.busy = 0               # frames until the sword can be used again
        self.wander = None
        self.lock, self.on, self.truth, self.look_s = threading.Lock(), False, {}, 0.05
        self.ground = np.zeros((self.h, self.w, 3), np.uint8)
        self.solid = np.zeros((self.h, self.w), bool)
        self.cells = np.zeros((self.h, self.w), np.uint8)
        for y, r in enumerate(self.rows):
            for x, c in enumerate(r):
                spot = (slice(y * 16, y * 16 + 16), slice(x * 16, x * 16 + 16))
                self.ground[spot] = FLOOR[(x * 7 + y * 3) % 6] // 2 + 25 * KIND[c]
                self.solid[spot], self.cells[spot] = c in "#~?", KIND[c]

    # ---- what the app sees ---------------------------------------------------------
    @property
    def view(self):
        return int(min(max(self.x - 120, 0), self.w - 240)), int(min(max(self.y - 80, 0), self.h - 160))

    def grab(self):
        with self.lock:
            left, top = self.view
            picture = self.ground[top:top + 160, left:left + 240].copy()
            boxes = []
            for kind, x, y, tint in [("player", self.x, self.y, 60)] + [(b.kind, b.x, b.y, 200) for b in self.bodies
                                                                       if b.hurt % 8 < 4]:
                a, b, c, d = int(x) - 8 - left, int(y) - 14 - top, int(x) + 8 - left, int(y) + 6 - top
                a, b, c, d = max(0, a), max(0, b), min(240, c), min(160, d)
                if c - a > 6 and d - b > 8:
                    picture[b:d, a:c] = (tint, 30, 255 - tint)
                    if kind == "player" or self.dice.random() >= self.miss:
                        wobble = self.dice.integers(-1, 2, 4)
                        boxes.append((kind, *(float(v + n) for v, n in zip((a, b, c, d), wobble))))
            picture[4:12, 4:60] = (230, 40, 40)         # hearts: they never scroll
            if self.screen != "walk":
                picture[112:160] = 255
            ground = self.cells[top + 4:top + 160:8, left + 4:left + 240:8]
            self.truth[picture.tobytes()] = {"screen": self.screen, "ground": ground.tolist(), "people": boxes}
            if len(self.truth) > 200:
                self.truth.pop(next(iter(self.truth)))
        return picture

    def look(self, picture, people=True):
        time.sleep(self.look_s)
        return dict(self.truth[picture.tobytes()])

    # ---- its rules -----------------------------------------------------------------
    def pad_changed(self, down, held):
        with self.lock:
            for b in set(down) - self.keys:
                self.pressed.append(b)
                self.turn({b}, set(down))
                self.press(b)
            self.keys = set(down)

    def turn(self, new, down):
        """The hero turns as soon as a way is pressed. Waiting for the next frame lost a short press whenever a busy
        computer held up the game's thread, and then what came next was done facing the wrong way."""
        ways = [KEYS[k] for k in KEYS if k in down]
        if new & set(KEYS) and len(ways) == 1 and self.screen == "walk" and not getattr(self, "menu", False) and self.busy < 6 and not self.gripping():
            self.facing = ways[0]

    def ahead(self, reach, wide):
        """Who is in front of the hero."""
        for b in self.bodies:
            dx, dy = b.x - self.x, b.y - self.y
            along, across = dx * self.facing[0] + dy * self.facing[1], abs(dx * self.facing[1]) + abs(dy * self.facing[0])
            if 0 < along <= reach and across <= wide:
                return b
        return None

    def press(self, button):
        if self.screen != "walk":
            return
        if button == "RIGHT_SHOULDER":
            if self.keys & set(KEYS):
                self.rolls += 1
                return
            who = self.ahead(24, 8)
            if who and who.kind != "enemy":
                self.talked, self.screen = who.name, "talk"
        elif button == "B" and not self.busy:
            self.swings += 1
            self.busy = 14
            who = self.ahead(30, 12)
            if who and who.kind == "enemy" and not who.hurt:
                who.hits, who.hurt = who.hits - 1, 30
                self.move(who, self.facing[0] * 14, self.facing[1] * 14)
                if who.hits <= 0:
                    self.bodies.remove(who)

    def blocked(self, x, y, me):
        a, b, c, d = int(x) - 6, int(y) - 5, int(x) + 6, int(y) + 5
        if a < 0 or b < 0 or c > self.w or d > self.h or self.solid[b:d, a:c].any():
            return True
        rest = [(o.x, o.y) for o in self.bodies if o is not me] + ([] if me is self else [(self.x, self.y)])
        mine = max(abs(me.x - x), abs(me.y - y))
        return mine > 0 and any(max(abs(p - x), abs(q - y)) < 13 > 0 and
                                max(abs(p - x), abs(q - y)) < max(abs(p - me.x), abs(q - me.y)) for p, q in rest)

    def move(self, who, dx, dy):
        for sx, sy in ((dx, 0), (0, dy)):
            if (sx or sy) and not self.blocked(who.x + sx, who.y + sy, who):
                who.x, who.y = who.x + sx, who.y + sy

    def gripping(self):
        return False

    def frame(self):
        with self.lock:
            if self.wander:
                self.wander(self)
            self.busy = max(0, self.busy - 1)
            if self.screen != "walk":
                return
            for b in self.bodies:
                b.hurt = max(0, b.hurt - 1)
                b.rest = max(0, b.rest - 1)
                if b.speed and not b.hurt and not b.rest:
                    dx, dy = self.x - b.x, self.y - b.y
                    if max(abs(dx), abs(dy)) < 15:         # it bumps into the hero, who is pushed back
                        self.times_hit += 1
                        self.move(self, 10 * np.sign(dx), 10 * np.sign(dy))
                        b.rest = 40
                    self.move(b, b.speed * np.sign(dx) * (abs(dx) > 2), b.speed * np.sign(dy) * (abs(dy) > 2))
            ways = [KEYS[k] for k in KEYS if k in self.keys]
            if ways and self.busy < 6:
                dx, dy = sum(w[0] for w in ways), sum(w[1] for w in ways)
                if (len(ways) == 1 or self.facing not in ways) and not self.gripping():
                    self.facing = ways[0]
                speed = 1.25 if len(ways) == 1 else 0.9
                self.move(self, dx * speed, dy * speed)

    def run(self):
        self.on = True

        def loop():
            due = time.monotonic()
            while self.on:
                self.frame()
                due += 1 / 60
                time.sleep(max(0, due - time.monotonic()))
        threading.Thread(target=loop, daemon=True).start()
        return self
