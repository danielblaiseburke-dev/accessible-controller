"""Does one small thing in The Minish Cap: walks to the right place, puts the right item on a button, uses it.

What to do comes from deeds.py. The game's own words on the screen (hud.py) and what happens to the
picture tell whether it worked. No guide gives timings for this game: the ones below are first guesses.
"""

from __future__ import annotations

import math
import time

from . import free_route as route
from .deeds import ACTS, NAMES, Deed
from .free_eyes import CELL, Someone, Thing
from .free_runner import BLOCKED_S, BUTTON, CLOSE, IN_LINE, NO_WAY_S, REPLAN_S, TURN_S, WALK_LIMIT_S, FreeRunner
from .hud import MENU
from .runner import LOOK_EVERY_S

WAY = {"left": (-1, 0), "right": (1, 0), "up": (0, -1), "down": (0, 1)}
SAID = {"left": "on the left", "right": "on the right", "up": "above you", "down": "below you"}
R, L, START, SELECT = "RIGHT_SHOULDER", "LEFT_SHOULDER", "START", "BACK"
SWORD_BUTTON = "B"          # where the game puts it at the start

BESIDE = 8                  # from the edge of a thing to the hero's feet
AT = 3                      # pixels: standing there
TRIES = 3
WORD_S = 0.35               # the word beside R may follow this much later
HAPPENS_S = 1.2             # for a talk, a door or a chest to begin
MENU_S = 1.5
SHOT_REACH = 80             # pixels an arrow is trusted to fly straight
SHOT_LINE = 6
CHARGE_S = 2.2              # holding the sword until copies can be made
JAR_S = 2.0
FAR_WALK_S = 12.0
NEAR = 44                   # "push it", "bomb it": something this close is meant

# For these it has to be seen: anything solid ahead would do for a bomb or a push, but isn't a chest.
PLAIN_TO_SEE = ("approach", "open", "read", "lift", "throw", "collect")

Way = tuple[int, int]
End = tuple[str, str]


class _Over(Exception):
    """This is how it ended."""

    def __init__(self, state: str, text: str):
        super().__init__(text)
        self.end = (state, text)


class DeedRunner(FreeRunner):
    goal: Deed

    # ---- small steps: every one of them raises _Over once the player has taken over ----
    def _sleep(self, seconds: float) -> None:
        if not self.wait(seconds):
            raise _Over("stopped", "Stopped")

    def _keys(self, *buttons: str) -> None:
        if not self._set(set(buttons)):
            raise _Over("stopped", "Stopped")

    def _tap(self, button: str, ms: int = 80) -> None:
        self._keys(button)
        self._sleep(ms / 1000)
        self._keys()
        self._sleep(0.05)

    def _face(self, way: Way) -> None:
        self._keys(BUTTON[way])
        self._sleep(TURN_S)
        self._keys()
        self._sleep(0.05)

    def _word(self) -> str | None:
        hud = self.eyes.state().hud
        return hud.get("r") if hud else None

    def _until(self, what, seconds: float) -> bool:
        """Waits for something to be so."""
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            if what():
                return True
            self._sleep(LOOK_EVERY_S)
        return False

    def _talking(self) -> bool:
        return self.eyes.state().screen != "walk"

    # ---- which one is meant -----------------------------------------------------------
    def _all(self, kinds: tuple[str, ...]) -> list[Thing | Someone]:
        s = self.eyes.state()
        found: list = [t for t in s.things if t.kind in kinds]
        if "person" in kinds:
            found += [p for p in s.others if p.is_kind(None)]
        if "enemy" in kinds:
            found += s.enemies
        return [t for t in found if t.id not in self.skip]

    def _pick(self, spots) -> Thing | Someone | None:
        """The one the player means. spots(thing) = where to stand for it; None when there is none like that."""
        d, s, g = self.goal, self.eyes.state(), self.eyes.map()
        kinds = d.kinds
        found = self._all(kinds)
        if d.beside:
            by = [t for k in Deed("approach", d.beside).kinds for t in self._all((k,))]
            found = sorted((t for t in found if t not in by), key=lambda t: min((_far(t, b) for b in by), default=0))[:1]
        if d.nth and found:
            axis = WAY.get(d.count_from or "left")
            found.sort(key=lambda t: (t.x * axis[0] + t.y * axis[1]) * -1)
            found = found[d.nth - 1:d.nth] if d.nth > 0 else found[-1:]
        for w in d.where:
            wx, wy = WAY[w]
            side = [t for t in found if (t.x - s.x) * wx + (t.y - s.y) * wy > 6]
            # "the right pot" when both are on the left: the one furthest to the right
            found = side or (sorted(found, key=lambda t: t.x * wx + t.y * wy)[-1:] if len(found) > 1 else [])
        best = []
        for t in found:
            if d.act == "launch" or max(abs(t.x - s.x), abs(t.y - s.y)) < 14:
                steps = 1
            else:
                path = route.walk(g, s, {c for x, y, w in spots(t) for c in _cells(x, y, w)},
                                  t if isinstance(t, Someone) else None, 8.0, self._inside(t))
                if path is None:
                    continue
                steps = len(path) + 1
            if len(d.where) == 1:           # "on the right" is more to the right than up or down
                wx, wy = WAY[d.where[0]]
                along, across = abs((t.x - s.x) * wx + (t.y - s.y) * wy), abs((t.x - s.x) * wy) + abs((t.y - s.y) * wx)
                steps += max(0.0, across - along) / CELL
            steps += 8 * (kinds.index(t.kind) if t.kind in kinds else 0)
            best.append((-steps if d.far else steps, t.id, t))
        if best:
            return min(best, key=lambda f: f[:2])[2]
        if found:
            raise _Over("failed", f"I can't get to {self._name()}")
        return None

    def _name(self) -> str:
        d = self.goal
        what = NAMES[d.kinds[0] if d.thing is None and d.kinds else d.thing][0] if d.thing or d.kinds else "that"
        return " ".join([f"the {what}", *(SAID[w] for w in d.where)])

    def _missing(self) -> _Over:
        what = self._name().removeprefix("the ")
        a = "any" if what.split()[0] in ("stairs", "dirt", "dust", "glowing") else "an" if what[0] in "aeiou" else "a"
        return _Over("failed", f"I can't see {a} {what}")

    def _again(self, t: Thing | Someone) -> Thing | Someone | None:
        s = self.eyes.state()
        now = next((o for o in (*s.things, *s.others) if o.id == t.id), None)
        if now is None and isinstance(t, Thing):        # a new number after the menu was open
            now = next((o for o in s.things if o.kind == t.kind and _far(o, t) < 12), None)
        return now

    # ---- walking ----------------------------------------------------------------------
    def _inside(self, t) -> tuple | None:
        return (t.x0, t.y0, t.x1, t.y1) if self.goal.how.way_of in ("onto", "shrink", "split") and isinstance(t, Thing) else None

    def _sides(self, t: Thing | Someone, ways: tuple[Way, ...] = tuple(WAY.values())) -> list[tuple[float, float, Way]]:
        """Where to stand to touch it, and the way to look from there."""
        s = self.eyes.state()
        x0, y0, x1, y1 = _box(t)
        opening = t.kind in ("door", "shutdoor", "stairs")
        x = min(max(s.x, x0 + 8), x1 - 8) if x1 - x0 > 20 and not opening else t.x
        y = min(max(s.y, y0 + 10), y1 - 6) if y1 - y0 > 20 and not opening else y1 - 6
        at = {(1, 0): (x0 - BESIDE, y), (-1, 0): (x1 + BESIDE, y), (0, 1): (x, y0 - BESIDE + 2), (0, -1): (x, y1 + BESIDE)}
        g, out = self.eyes.map(), []
        for w in ways:
            # The frame of a door looks like wall: then stand further back and walk straight at it.
            for back in (0, 8, 16):
                spot = (at[w][0] - w[0] * back, at[w][1] - w[1] * back, w)
                if any(route.fits(g, c) for c in _cells(*spot)):
                    out.append(spot)
                    break
            else:
                out.append((*at[w], w))
        return out

    def _go(self, spots: list[tuple[float, float, Way]], inside: tuple | None = None, limit: float = WALK_LIMIT_S) -> Way:
        """Walks to one of these places and returns the way that belongs to it."""
        by_cell = {c: (x, y, w) for x, y, w in reversed(spots) for c in _cells(x, y, w)}
        began = moved = way_seen = time.monotonic()
        place = self.eyes.state().place
        planned, path, changes, step, last, hits = 0.0, None, -1, (0, 0), None, 0
        while True:
            self._sleep(LOOK_EVERY_S)
            now, s, g = time.monotonic(), self.eyes.state(), self.eyes.map()
            if s.screen != "walk":
                raise _Over("stopped", "Something started in the game")
            if s.place != place:
                raise _Over("stopped", "You're in a new place")
            if now - began > limit:
                raise _Over("failed", "I couldn't get there")
            if not s.found:
                self._keys()
                moved = now
                continue
            for x, y, w in spots:
                if abs(s.x - x) <= AT and abs(s.y - y) <= AT:
                    self._keys()
                    return w
            if path is None or now - planned > REPLAN_S or changes != g.changes:
                path, planned, changes = route.walk(g, s, set(by_cell), inside=inside), now, g.changes
            if path is None:
                self._keys()
                moved = now
                if now - way_seen > NO_WAY_S:
                    raise _Over("failed", f"I can't get to {self._name()}")
                continue
            way_seen = now
            goal = by_cell[path[-1]]
            while len(path) > 1 and max(abs(path[0][0] * CELL - s.x), abs(path[0][1] * CELL - s.y)) <= 4:
                path.pop(0)
            x, y = (path[0][0] * CELL, path[0][1] * CELL) if len(path) > 1 else goal[:2]
            new = tuple(0 if abs(v) <= 2 else 1 if v > 0 else -1 for v in (x - s.x, y - s.y))
            if new != step or last is None or max(abs(s.x - last[0]), abs(s.y - last[1])) > 3:
                step, last, moved = new, (s.x, s.y), now
            elif step != (0, 0) and now - moved > BLOCKED_S:
                self._keys()
                # Pushing against the thing itself: this is as near as it gets.
                gx, gy, w = goal
                hits += max(abs(s.x - gx), abs(s.y - gy)) <= 14
                if hits > 2 or max(abs(s.x - gx), abs(s.y - gy)) <= 9 and abs((s.x - gx) * w[1]) + abs((s.y - gy) * w[0]) <= IN_LINE:
                    return w
                self.eyes.shut(s.x, s.y, step)
                last, moved, path = None, now, None
                continue
            if not self._push(step):
                raise _Over("stopped", "Stopped")

    def _march(self, way: Way, seconds: float, stop=lambda: False, blocked_s: float = BLOCKED_S) -> str:
        """Straight on: until something is in the way ("blocked"), a new place or a talk ("new"), or `stop`."""
        s = self.eyes.state()
        place, last, moved, end = s.place, (s.x, s.y), time.monotonic(), time.monotonic() + seconds
        self._keys(*self._down - set(BUTTON.values()), BUTTON[way])
        while time.monotonic() < end:
            self._sleep(LOOK_EVERY_S)
            s, now = self.eyes.state(), time.monotonic()
            if s.place != place or s.screen != "walk":
                return "new"
            if stop():
                return "stop"
            if max(abs(s.x - last[0]), abs(s.y - last[1])) > 3 or not s.found:
                last, moved = (s.x, s.y), now
            elif now - moved > blocked_s:
                return "blocked"
        return "time"

    # ---- items ------------------------------------------------------------------------
    def _button(self, item: str, wanted: str | None = None) -> str:
        """The button this item is on. Puts it there first when it isn't on one."""
        hud = self.eyes.state().hud
        if hud is None:
            if item == "sword":
                return SWORD_BUTTON
            raise _Over("failed", "I can't read the item buttons on this computer yet")
        self._until(lambda: any((self.eyes.state().hud or {}).get(b) for b in "ab"), WORD_S)
        hud = self.eyes.state().hud
        on = {hud.get("a"): "A", hud.get("b"): "B"}
        if item in on and wanted in (None, on[item]):
            return on[item]
        button = wanted or ("B" if on.get("sword") == "A" else "A")
        self._choose_item(item, button)
        return button

    def _menu(self) -> dict | None:
        return (self.eyes.state().hud or {}).get("menu")

    def _choose_item(self, item: str, button: str) -> None:
        self._keys()
        self._tap(START)
        if not self._until(lambda: self._menu() or self._talking(), MENU_S):
            raise _Over("failed", "The item menu didn't open")
        for _ in range(3):                      # it opens on the page used last
            if self._until(self._menu, 0.7):
                break
            self._tap(R)
        self._sleep(0.15)
        menu = self._menu()
        if not menu:
            self._tap(START)
            raise _Over("failed", "I can't find the items in the menu")
        if item not in menu["items"]:
            self._close_menu()
            raise _Over("failed", f"You don't have the {item} yet")
        row, column = MENU[item]
        for n in range(14):
            menu = self._menu()
            at = menu and menu["cursor"]
            if at is None:
                self._sleep(0.1)
                continue
            if tuple(at) == (row, column):
                break
            up_down, left_right = row - at[0], column - at[1]
            # The other way when a press did nothing: the bottles and "Save" aren't in line with the rest.
            tall = up_down and (not left_right or n % 4 != 3)
            self._tap("DPAD_DOWN" if up_down > 0 else "DPAD_UP") if tall else self._tap("DPAD_RIGHT" if left_right > 0 else "DPAD_LEFT")
            self._until(lambda: (self._menu() or {}).get("cursor") not in (at, None), 0.35)
        else:
            self._close_menu()
            raise _Over("failed", f"I couldn't choose the {item} in the menu")
        self._tap(button)
        self._sleep(0.25)
        self._close_menu()
        got = self._until(lambda: (self.eyes.state().hud or {}).get(button.lower()) == item, 0.8)
        if not got and (self.eyes.state().hud or {}).get(button.lower()):
            raise _Over("failed", f"The {item} didn't go on {button}")

    def _close_menu(self) -> None:
        self._tap(START)
        if not self._until(lambda: not self._menu() and self.eyes.state().screen == "walk" and self.eyes.state().found, MENU_S):
            raise _Over("stopped", "The menu is still open")

    # ---- the work ---------------------------------------------------------------------
    def _work(self) -> End:
        if self.eyes.state().screen != "walk":
            return "failed", "Finish the talk or menu first"
        self.report("working", self.goal.describe())
        try:
            return getattr(self, "_" + self.goal.how.way_of + "_it")()
        except _Over as over:
            return over.end

    def _here(self, ways: tuple[Way, ...] = tuple(WAY.values()), spots=None) -> tuple[Thing | Someone | None, Way | None]:
        """Finds the thing, gets the item ready, walks up and looks at it. (None, way): nothing like it is
        in sight, but the way to it was given, so it's whatever stops the hero there."""
        d = self.goal
        spots = spots or (lambda t: self._sides(t, ways))
        t = self._pick(spots)
        close = d.thing is None and not (d.where or d.nth or d.other or d.far or d.beside)
        if t is not None and close:
            s = self.eyes.state()
            if max(abs(t.x - s.x), abs(t.y - s.y)) > NEAR:
                t = None                    # "push it" isn't about something at the other end of the room
        if t is None:
            way = WAY[d.where[0]] if len(d.where) == 1 else WAY.get(d.way or "") if close and d.act != "throw" else None
            elsewhere = d.kinds and d.kinds[0] != "cracked" and self._all(d.kinds[:1])      # cracks are easily missed
            if not close and (way is None or elsewhere or d.act in PLAIN_TO_SEE):
                raise self._missing()
            self._ready_item()
            if way and self._march(way, FAR_WALK_S) == "new":
                raise _Over("stopped", "You're in a new place")
            self._keys()
            return None, way
        self._ready_item()
        self.person, self.at = t, (self.eyes.state().x, self.eyes.state().y)
        if isinstance(t, Someone):
            t = self._again(t) or t
            end = self._reach(t, 20.0 if t.kind == "enemy" else 16.0, WALK_LIMIT_S)
            if isinstance(end[0], str):
                raise _Over(*end)
            self._face(end)
            return t, end
        way = self._go(spots(t))
        s, (x0, y0, x1, y1) = self.eyes.state(), _box(t)
        gap = max(x0 - s.x, s.x - x1) if way[0] else max(y0 - s.y, s.y - y1)
        if way != (0, 0) and gap > BESIDE + 5:
            self._march(way, 0.8, lambda: _along(self.eyes.state(), s, way) >= gap - BESIDE, 0.25)
            self._keys()
        self._face(way)
        return t, way

    def _ready_item(self) -> None:
        item = self.goal.item
        self.key = self._button(item) if item else None

    def _r(self, *words: str) -> bool:
        """Presses R if the game offers one of these, or if its word can't be read."""
        self._until(lambda: self._word() in words, WORD_S)
        word = self._word()
        if word in words or word in (None, "roll"):
            self._tap(R)
            return True
        return False

    # reading, lifting, opening, fusing
    def _press_it(self) -> End:
        for _ in range(TRIES):
            self._here(((0, -1),))
            self._r("speak", "open")
            if self._until(self._talking, HAPPENS_S):
                return "done", "Here it is"
        return "failed", f"Nothing happens at {self._name()}"

    def _open_it(self) -> End:
        for _ in range(TRIES):
            t = self._pick(lambda t: self._sides(t, ((0, -1),) if t.kind == "chest" else tuple(WAY.values())))
            if t is not None and t.kind != "chest":
                return self._enter_it()
            self._here(((0, -1),))
            place = self.eyes.state().place
            self._r("open", "speak")
            if self._until(lambda: self._talking() or self.eyes.state().place != place, HAPPENS_S * 1.5):
                return "done", "It's open"
        return "failed", "It doesn't open"

    def _fuse_it(self) -> End:
        self._here()
        self._tap(L)
        if self._until(self._talking, HAPPENS_S):
            return "done", "Choose the matching piece"
        return "failed", "They have no kinstone to match"

    def _lift_it(self) -> End:
        if self._word() == "throw":
            return "done", "You're holding it already"
        for _ in range(TRIES):
            self._here()
            self._r("lift", "grab")
            if self.eyes.state().hud is None or self._until(lambda: self._word() == "throw" or self._talking(), HAPPENS_S):
                return "done", "Got it"
        return "failed", f"{self._name().capitalize()} doesn't come up"

    def _throw_it(self) -> End:
        if self._word() != "throw":
            state, text = self._lift_it()
            if state != "done":
                return state, text
            self._sleep(0.4)
        way = WAY.get(self.goal.way or "")
        if way:
            self._face(way)
        self._tap(R)
        return "done", "Thrown"

    # pushing and pulling
    def _push_it(self) -> End:
        way = WAY.get(self.goal.way or "")
        t, looking = self._here((way,) if way else tuple(WAY.values()))
        way = way or looking
        if way is None:
            return "failed", "Say which way to push"
        s = self.eyes.state()
        moved = lambda: _along(self.eyes.state(), s, way) >= 12     # noqa: E731
        self._march(way, 3.0, moved, blocked_s=2.5)
        self._keys()
        return ("done", "Pushed") if moved() or self._talking() else ("failed", "It doesn't move")

    def _pull_it(self) -> End:
        back = WAY.get(self.goal.way or "")
        t, looking = self._here(((-back[0], -back[1]),) if back else tuple(WAY.values()))
        if looking is None:
            return "failed", "Say which way to pull"
        back = back or (-looking[0], -looking[1])
        self._keys(R)
        self._sleep(0.25)
        self._keys(R, BUTTON[back])
        self._sleep(2.5 if t is not None and t.kind == "mushroom" else 1.6)
        self._keys()
        return "done", "Pulled"

    # walking onto or through something
    def _onto_it(self) -> End:
        d = self.goal
        if d.kinds and d.kinds[0] in ("hole", "minecart", "whirlwind", "lily", "stairs"):
            return self._enter_it()
        t = self._pick(lambda t: [(*_middle(t), (0, 0))])
        if t is None:
            raise self._missing()
        self.person, self.at = t, (self.eyes.state().x, self.eyes.state().y)
        if isinstance(t, Someone):
            return "failed", "That's somebody"
        self._go([(*_middle(t), (0, 0))], self._inside(t))
        return "done", "Got it" if d.act == "collect" else "You're on it"

    def _enter_it(self) -> End:
        d = self.goal
        for _ in range(TRIES):
            t = self._pick(self._sides)
            if t is None:
                if len(d.where) != 1 and not d.way:
                    raise self._missing()
                how = self._march(WAY[d.where[0] if d.where else d.way], FAR_WALK_S)
                return ("done", "Through") if how == "new" else ("failed", "There's no way through here")
            self.person, self.at = t, (self.eyes.state().x, self.eyes.state().y)
            place = self.eyes.state().place
            try:
                way = self._go(self._sides(t))
            except _Over as over:           # being taken along on the way there is what was asked for
                if over.end[0] == "stopped" and self.eyes.state().place != place:
                    return "done", "Through"
                raise
            deep = (t.x1 - t.x0) if way[0] else (t.y1 - t.y0)
            s = self.eyes.state()
            how = self._march(way, 3.0, lambda: _along(self.eyes.state(), s, way) > deep + 2 * BESIDE + 4, 1.0)
            self._keys()
            if how == "new" or how == "stop":
                return "done", "Through"
            if self._until(lambda: self.eyes.state().place != place or self._talking(), 0.6):
                return "done", "Through"
            if _along(self.eyes.state(), s, way) > deep / 2 + 2:
                return "done", "You're in"
            self.skip = self.skip | {t.id} if not (d.where or d.nth) else self.skip
        return "failed", "It doesn't let you in. It may be locked"

    def _shrink_it(self) -> End:
        if self._word() not in ("shrink", "grow"):
            t = self._pick(lambda t: [(*_middle(t), (0, 0)), *self._sides(t, ((0, -1),))])
            if t is None:
                raise self._missing()
            self.person, self.at = t, (self.eyes.state().x, self.eyes.state().y)
            way = self._go([(*_middle(t), (0, 0)), *self._sides(t, ((0, -1),))], self._inside(t))
            if way != (0, 0) and self._word() not in ("shrink", "grow"):
                self._march(way, 0.8, lambda: self._word() in ("shrink", "grow"))
                self._keys()
        if not self._r("shrink", "grow"):
            return "failed", "The game doesn't offer it here"
        self._sleep(1.0)
        return "done", "Done"

    def _approach_it(self) -> End:
        self._here()
        return "done", "Here it is"

    # items
    def _hit_it(self) -> End:
        _, way = self._here()
        self._tap(self.key)
        return "done", "Done"

    def _slash_it(self) -> End:
        way = self._moving()
        self._face(way)
        self._tap(self.key)
        return "done", "Done"

    def _bomb_it(self) -> End:
        _, way = self._here()
        s = self.eyes.state()
        self._tap(self.key)
        self._sleep(0.15)
        if way is None:
            return "done", "The bomb is down. Step back"
        for back in ((-way[0], -way[1]), (way[1], way[0]), (-way[1], -way[0])):
            self._march(back, 1.2, lambda: _along(self.eyes.state(), s, back) > 44)
            self._keys()
            if _along(self.eyes.state(), s, back) > 30:
                break
        self._sleep(1.6)
        return "done", "The bomb went off"

    def _shoot_it(self) -> End:
        d = self.goal
        if d.thing is None and d.way:
            self._ready_item()
            self._face(WAY[d.way])
            self._tap(self.key)
            return "done", "Shot"
        t = self._pick(lambda t: self._lines(t) or self._sides(t))
        if t is None:
            if len(d.where) != 1:
                raise self._missing()
            self._ready_item()
            self._face(WAY[d.where[0]])
            self._tap(self.key)
            return "done", "Shot"
        self._ready_item()
        self.person, self.at = t, (self.eyes.state().x, self.eyes.state().y)
        for _ in range(TRIES):
            t = self._again(t) or t
            s = self.eyes.state()
            way = _in_line(s, t)
            if way is None or not self._open_line(s.x, s.y, t):
                way = self._go(self._lines(t) or self._sides(t))
                now = self._again(t)
                if now is not None and isinstance(t, Someone) and _in_line(self.eyes.state(), now) is None:
                    continue                # it walked on
            self._face(way)
            self._tap(self.key)
            return "done", "Shot"
        return "failed", "It keeps moving away"

    def _lines(self, t: Thing | Someone) -> list[tuple[float, float, Way]]:
        """Where a shot straight ahead would hit it, nothing in between."""
        x, y = _middle(t)
        out = []
        for w in WAY.values():
            for far in range(28, SHOT_REACH + 1, 8):
                px, py = x - w[0] * far, y - w[1] * far
                if route.fits(self.eyes.map(), _cell(px, py)) and self._open_line(px, py, t):
                    out.append((px, py, w))
        return out

    def _open_line(self, x: float, y: float, t: Thing | Someone) -> bool:
        tx, ty = _middle(t)
        n = int(max(abs(tx - x), abs(ty - y)) // CELL)
        g = self.eyes.map()
        cells = (g.cells.get((int((x + (tx - x) * i / n) // CELL), int((y + (ty - y) * i / n) // CELL))) for i in range(1, n - 1))
        return all(c in ("free", "maybe", "hole") for c in cells)       # arrows fly over water and holes

    def _use_on_it(self) -> End:
        _, way = self._here()
        self._tap(self.key)
        if self.goal.act == "light" and way:        # the flame has to touch it
            self._march(way, 0.5)
            self._keys()
        self._sleep(0.4)
        return "done", "Done"

    def _suck_it(self) -> End:
        t, way = self._here()
        self._keys(self.key)
        for _ in range(2):
            end = time.monotonic() + JAR_S
            while time.monotonic() < end and not (isinstance(t, Thing) and self.eyes.state().screen == "walk" and self._again(t) is None):
                self._sleep(LOOK_EVERY_S)
            if way is None or t is None or self._again(t) is None or t.kind != "dust":
                break
            self._march(way, 0.4)
            self._keys(self.key)
        self._keys()
        return "done", "Done"

    def _dig_it(self) -> End:
        d = self.goal
        way = WAY.get(d.way or "")
        if d.thing or d.where or not way:
            _, looking = self._here((way,) if way else tuple(WAY.values()))
            way = way or looking
        else:
            self._ready_item()
        if way is None:
            return "failed", "Say which way to dig"
        began, still = self.eyes.state(), 0
        for _ in range(12):
            s = self.eyes.state()
            self._keys(BUTTON[way], self.key)
            self._sleep(0.12)
            self._keys(BUTTON[way])
            self._sleep(0.3)
            now = self.eyes.state()
            if now.place != s.place or now.screen != "walk":
                break
            still = 0 if _along(now, s, way) > 3 else still + 1
            if still >= 3:
                break
        self._keys()
        far = _along(self.eyes.state(), began, way)
        return ("done", "Dug through") if far > 6 or self.eyes.state().place != began.place else ("failed", "I can't dig here")

    def _launch_it(self) -> End:
        """The cane charges a hole; whoever drops in is thrown up."""
        t, way = self._here()
        if way is None or t is None:
            raise self._missing()
        self._tap(self.key)
        self._sleep(0.7)
        self._march(way, 1.2)
        self._keys()
        return "done", "Up you go"

    def _split_it(self) -> End:
        tiles = self._all(("splittile",))
        first = self._pick(lambda t: [(*_middle(t), (0, 0))])
        if first is None:
            raise self._missing()
        self._ready_item()
        self._go([(*_middle(first), (0, 0))], self._inside(first))
        self._keys(self.key)
        self._sleep(CHARGE_S)
        left = [t for t in tiles if t.id != first.id]
        while left:                             # the button stays down on the way to the others
            s = self.eyes.state()
            t = min(left, key=lambda t: _far(t, s))
            left.remove(t)
            for axis in (0, 1):
                gap = (_middle(t)[0] - s.x, _middle(t)[1] - s.y)[axis]
                if abs(gap) > AT:
                    way = tuple(int(axis == i) * (1 if gap > 0 else -1) for i in (0, 1))
                    self._march(way, abs(gap) / 40 + 0.5, lambda: _along(self.eyes.state(), s, way) >= abs(gap) - 2)
                    self._keys(self.key)
        self._keys()
        return "done", f"{len(tiles)} of you" if len(tiles) > 1 else "I only see one glowing tile"

    def _sail_it(self) -> End:
        """The jar blows, the lily pad goes the other way."""
        way = WAY.get(self.goal.way or "")
        if way is None:
            return "failed", "Say which way to sail"
        self._ready_item()
        self._face((-way[0], -way[1]))
        for _ in range(4):
            self._keys(self.key)
            self._sleep(1.0)
            self._keys()
            self._sleep(0.8)
        return "done", "Sailing"

    # moves with a direction
    def _moving(self) -> Way:
        way = WAY.get(self.goal.way or "")
        if way is None:
            raise _Over("failed", "Say which way")
        self._ready_item()
        return way

    def _go_way_it(self) -> End:
        how = self._march(self._moving(), FAR_WALK_S, blocked_s=0.7)
        self._keys()
        return "done", {"new": "Something new", "blocked": "This is as far as it goes"}.get(how, "Here we are")

    def _dash_it(self) -> End:
        way = self._moving()
        self._face(way)
        self._keys(self.key, BUTTON[way])
        self._march(way, 3.0, blocked_s=0.9)
        self._keys()
        return "done", "Done"

    def _roll_it(self) -> End:
        way = self._moving()
        self._keys(BUTTON[way])
        self._sleep(0.15)
        self._keys(BUTTON[way], R)
        self._sleep(0.08)
        self._keys(BUTTON[way])
        self._sleep(0.4)
        self._keys()
        return "done", "Done"

    def _cape(self, hold_s: float) -> End:
        way = self._moving() if self.goal.way else None
        self._ready_item()
        if way:
            self._keys(BUTTON[way])
            self._sleep(0.12)
        also = (BUTTON[way],) if way else ()
        self._keys(self.key, *also)
        self._sleep(hold_s)
        self._keys(*also)
        self._sleep(max(0.0, 0.6 - hold_s))
        self._keys()
        return "done", "Done"

    def _jump_it(self) -> End:
        way = WAY.get(self.goal.way or "")
        if way:
            try:
                self._ready_item()
            except _Over as over:           # without the cape: walk off the ledge
                if not over.end[1].startswith("You don't have"):
                    raise
                self._march(way, 2.0)
                self._keys()
                return "done", "Done"
        return self._cape(0.1)

    def _glide_it(self) -> End:
        return self._cape(1.5)

    def _tread_it(self) -> End:
        """Pushes on although nothing seems to move: in a barrel, against something heavy."""
        self._march(self._moving(), 4.0, blocked_s=9.0)
        self._keys()
        return "done", "Done"

    def _spin_it(self) -> End:
        self._ready_item()
        self._tap(self.key, int(CHARGE_S * 1000))
        return "done", "Done"

    def _thrust_it(self) -> End:
        self._ready_item()
        sword = self._button("sword")
        self._keys(self.key)
        self._sleep(0.12)
        self._keys(sword)
        self._sleep(0.1)
        self._keys()
        return "done", "Done"

    def _dive_it(self) -> End:
        self._tap("B")
        return "done", "Done"

    def _use_it(self) -> End:
        way = WAY.get(self.goal.way or "") or (WAY[self.goal.where[0]] if self.goal.where else None)
        self._ready_item()
        if way:
            self._face(way)
        if way and self.goal.item == "bombs":       # put it down, pick it up, throw it
            self._tap(self.key)
            self._sleep(0.25)
            self._r("lift")
            self._sleep(0.45)
            self._face(way)
            self._tap(R)
            return "done", "Thrown"
        held = {"gust jar": JAR_S, "shield": 3.0}.get(self.goal.item, 0.08)
        self._tap(self.key, int(held * 1000))
        return "done", "Done"

    def _retreat_it(self) -> End:
        s = self.eyes.state()
        foe = min(s.enemies, key=lambda e: _far(e, s), default=None)
        ways = sorted(WAY.values(), key=lambda w: (foe.x - s.x) * w[0] + (foe.y - s.y) * w[1]) if foe else [(0, 1), (0, -1)]
        for way in ways[:2]:
            self._march(way, 1.0)
            self._keys()
            if _along(self.eyes.state(), s, way) > 24:
                break
        return "done", "Done"

    def _hint_it(self) -> End:
        self._tap(SELECT)
        return "done", "Ezlo knows"

    def _equip_it(self) -> End:
        button = self._button(self.goal.item, self.goal.button)
        return "done", f"The {self.goal.item} is on {button}"


def _box(t: Thing | Someone) -> tuple[float, float, float, float]:
    return (t.x0, t.y0, t.x1, t.y1) if isinstance(t, Thing) else (t.x - 8, t.y - 10, t.x + 8, t.y + 6)


def _middle(t: Thing | Someone) -> tuple[float, float]:
    """Where the hero's feet are when he stands on it, or the height a shot at it flies."""
    return (t.x, t.y + 2) if isinstance(t, Thing) else (t.x, t.y)


def _cell(x: float, y: float) -> tuple[int, int]:
    return round(x / CELL), round(y / CELL)


def _cells(x: float, y: float, way: Way) -> set[tuple[int, int]]:
    """The points of whole cells beside a place to stand, never nearer to the thing than the place itself."""
    def near(v: float, w: int) -> set[int]:
        low, high = math.floor(v / CELL), math.ceil(v / CELL)
        return {low} if w > 0 else {high} if w < 0 else {low, high} if min(v - low * CELL, high * CELL - v) > 2 else {round(v / CELL)}
    return {(a, b) for a in near(x, way[0]) for b in near(y, way[1])}


def _far(a, b) -> float:
    return abs(a.x - b.x) + abs(a.y - b.y)


def _along(s, start, way: Way) -> float:
    """How far the hero got that way."""
    return (s.x - start.x) * way[0] + (s.y - start.y) * way[1]


def _in_line(s, t: Thing | Someone) -> Way | None:
    x, y = _middle(t)
    dx, dy = x - s.x, y - s.y
    if min(abs(dx), abs(dy)) > SHOT_LINE or not CLOSE * 2 < max(abs(dx), abs(dy)) <= SHOT_REACH + 20:
        return None
    return ((1 if dx > 0 else -1), 0) if abs(dx) > abs(dy) else (0, 1 if dy > 0 else -1)


assert all(not a.way_of or hasattr(DeedRunner, f"_{a.way_of}_it") for a in ACTS.values())
