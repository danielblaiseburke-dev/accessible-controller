"""Does one small thing in FireRed or LeafGreen: walks to it and uses it, or finds its way in the menus.

What to do comes from errands.py, the menus from menus.py. Like the rest of AI Assist it only looks at
the picture and only presses the controller's buttons.
"""

from __future__ import annotations

import time

from . import route
from .battle import FIGHT_SPOTS, MOVE_SPOTS, _select
from .errands import BALLS, Errand
from .menus import CANCEL, Menus, NotThere, alike, best, marked, plain, says
from ..progress.reader import ReaderGone
from .runner import BLOCKED_S, IN_BATTLE, LOOK_EVERY_S, NO_PROGRESS_S, PAD, TIME_LIMIT_S, TURN_S, Runner
from .scene import DOWN, LEFT, RIGHT, STEP, UP, Person
from .speech import Goal

WAY = {"left": LEFT, "right": RIGHT, "up": UP, "down": DOWN}
BACK = {LEFT: RIGHT, RIGHT: LEFT, UP: DOWN, DOWN: UP}
SAID = {"left": " on the left", "right": " on the right", "up": " above you", "down": " below you"}
CALLED = {"center": "a Pokémon Center", "mart": "a shop", "gym": "a gym", "door": "a door", "exit": "a way out", "stairs": "any stairs",
          "pad": "a teleporter", "sign": "a sign", "pc": "a computer", "shelf": "a bookshelf", "tv": "a TV", "map": "a map", "bin": "a trash can",
          "switch": "a switch", "ball": "an item", "tree": "a small tree", "rock": "a cracked rock", "boulder": "a boulder",
          "waterfall": "a waterfall", "water": "any water"}
WARP_S = 1.6            # pushing on against a door before trying another way
HAPPENS_S = 1.3         # for a text to appear after A
TEXT_S = 0.45           # between presses that move texts on
WALKING_S = 0.6         # walking about this long: the texts and menus are really over
TEXTS_LIMIT_S = 40.0
WALK_LIMIT_S = 25.0
IN_MENUS = ("buy", "item", "teach", "order", "save", "open", "choose", "catch", "send", "move")
MENU_S = 2.5            # for a menu to open

End = tuple[str, str]


class _Over(Exception):
    """This is how it ended."""

    def __init__(self, state: str, text: str):
        super().__init__(text)
        self.end = (state, text)


class ErrandRunner(Runner):
    goal: Errand

    def __init__(self, pad, eyes, goal: Errand, report, skip: frozenset[int] = frozenset(), reader=None):
        super().__init__(pad, eyes, goal, report, skip)
        self.reader = reader
        self.menus = Menus(lambda: eyes.picture, self._tap, self._sleep, reader)

    # ---- small steps: every one of them raises _Over once the player has taken over -------------
    def _sleep(self, seconds: float) -> None:
        if not self.wait(seconds):
            raise _Over("stopped", "Stopped")

    def _tap(self, button: str) -> None:
        if not self.press(button):
            raise _Over("stopped", "Stopped")

    def _push(self, way: int | None) -> None:
        self._hold(way)
        self._sleep(LOOK_EVERY_S)

    def _walking(self) -> bool:
        """Out in the world: no text, no menu, no battle. The vision model takes the bag for a room, so look for menus too."""
        return self.eyes.state().screen == "walk" and not self.menus.open()

    # ---- the work ---------------------------------------------------------------------------
    def _work(self) -> End:
        e = self.goal
        if self.reader is None and e.act in IN_MENUS:
            return "failed", "The files for reading the menus aren't on this computer"
        self.report("working", e.describe())
        try:
            return getattr(self, f"_do_{e.act}")(e)
        except _Over as over:
            return over.end
        except NotThere as no:
            return "failed", str(no)
        except ReaderGone:
            return "failed", "I can't read the menus right now"

    def _on_foot(self) -> None:
        s = self.eyes.state()
        if s.screen in IN_BATTLE:
            raise _Over("failed", "You're in a battle")
        if not self._walking():
            raise _Over("failed", "Finish the talk or menu first")

    # ---- which one is meant ------------------------------------------------------------------
    def _spots(self, kind: str, x: int, y: int, inside: bool) -> dict[tuple[int, int], int]:
        """Where to stand for a thing -> which way to face."""
        m = self.eyes.map()
        out = {}
        for d, (dx, dy) in STEP.items():
            near = (x - dx, y - dy)
            if inside and kind in ("door", "center", "mart", "gym") and d != UP:
                continue                                    # doors are walked into from below
            out[near] = d
            if not inside and m.at(*near) == "counter":     # a PC behind a counter
                out[(near[0] - dx, near[1] - dy)] = d
        return out

    def _find(self, kinds: tuple[str, ...], inside: bool = False, spots=None, afloat: bool = False):
        """(kind, x, y, route) of the one that is meant; how to get to it."""
        e, s, m = self.goal, self.eyes.state(), self.eyes.map()
        seen = [(k, x, y) for (x, y), k in m.things.items() if abs(x - s.x) <= 7 and abs(y - s.y) <= 5]
        there = [t for t in seen if t[0] in kinds]
        doors = [t for t in seen if t[0] == "door"]
        if not there and kinds[0] in ("center", "mart", "gym") and len(doors) == 1:
            there, kinds = doors, (*kinds, "door")          # the only building in sight
        if e.where:
            dx, dy = STEP[WAY[e.where]]
            there = [t for t in there if (t[1] - s.x) * dx + (t[2] - s.y) * dy > 0]
        found = []
        for k, x, y in there:
            way = route.to(m, s, spots(x, y) if spots else self._spots(k, x, y, inside), afloat, through={(x, y)} if inside else set())
            if way is None:
                continue
            off = 0.0
            if e.where:             # "on the left" is more to the left than up or down
                off = max(0, (abs(y - s.y) if dx else abs(x - s.x)) - (abs(x - s.x) if dx else abs(y - s.y)))
            facing = STEP.get(s.facing)
            front = facing and (s.x + facing[0], s.y + facing[1]) == (x, y)
            found.append((way.cost + 6 * kinds.index(k) + off - 3 * bool(front), x, y, k, way))
        found.sort(key=lambda f: f[:3])
        if e.other and len(found) > 1:
            found = found[1:]
        if not found:
            what = CALLED.get(kinds[0], "that") + (SAID[e.where] if e.where else "")
            raise _Over("failed", f"I can't get to {what} from here" if there else f"I can't see {what}")
        _, x, y, k, way = found[0]
        return k, x, y, way

    def _go_there(self, x: int, y: int, goals, afloat: bool = False, inside: bool = False) -> int:
        """Walks to the nearest of these squares and faces the right way. Returns that way."""
        m = self.eyes.map()
        place = self.eyes.state().place
        began = moved = pushing = time.monotonic()
        last = None
        while True:
            now, s = time.monotonic(), self.eyes.state()
            if s.screen in IN_BATTLE or s.place != place:
                self._hold(None)
                raise _Over("stopped", "A battle started" if self._battle_soon() else "You're in a new place")
            if s.screen != "walk":
                raise _Over("stopped", "Something started in the game")
            if (s.x, s.y) != last:
                last, moved = (s.x, s.y), now
            if now - moved > NO_PROGRESS_S or now - began > TIME_LIMIT_S:
                raise _Over("failed", "I couldn't get there")
            way = route.to(m, s, goals, afloat, through={(x, y)} if inside else set())
            if way is None:
                self._push(None)
                pushing = now
            elif way.steps:
                if s.moving or self._holding != PAD[way.steps[0]]:
                    pushing = now
                self._push(way.steps[0])
                if now - pushing > BLOCKED_S:
                    self._hold(None)
                    self.eyes.shut(s.x, s.y, way.steps[0])
            elif s.moving:
                self._push(None)
            elif s.facing != way.face and not (self._holding == PAD[way.face] and now - pushing > TURN_S):
                if self._holding != PAD[way.face]:
                    pushing = now
                self._push(way.face)
            else:
                self._push(None)
                return way.face

    def _battle_soon(self) -> bool:
        """The picture has jumped: is it a battle? They take a moment to show."""
        end = time.monotonic() + 3.0
        steady = 0
        while time.monotonic() < end:
            screen = self.eyes.state().screen
            if screen in IN_BATTLE:
                return True
            steady = steady + 1 if screen == "walk" and not self.eyes.lost else 0
            if steady > 25:
                return False
            self._sleep(0.03)
        return False

    # ---- going in and out ----------------------------------------------------------------------
    def _do_enter(self, e: Errand) -> End:
        self._on_foot()
        kind, x, y, way = self._find(e.kinds, inside=True)
        place = self.eyes.state().place
        ends = ("done", "You're outside" if kind == "exit" else "You're there")
        here = self.eyes.state()
        if (here.x, here.y) != (x, y):
            face = self._go_there(x, y, self._spots(kind, x, y, True), inside=True)
            if self._through(face, place, (x, y), WARP_S):
                return ("stopped", "A battle started") if self._battle_soon() else ends
        # Standing on it now. Some are left by walking on, towards where there is no floor: down, mostly.
        m = self.eyes.map()
        for d in sorted((DOWN, UP, LEFT, RIGHT), key=lambda d: m.at(x + STEP[d][0], y + STEP[d][1]) in route.OPEN):
            s = self.eyes.state()
            if s.place == place and (s.x, s.y) != (x, y):
                break
            if self._through(d, place, None, 0.8):
                return ("stopped", "A battle started") if self._battle_soon() else ends
        return "failed", "That doesn't go anywhere"

    def _through(self, d: int, place: int, onto: tuple[int, int] | None, seconds: float) -> bool:
        """Pushes that way until the picture jumps to another place. Stops on the square `onto`."""
        until = time.monotonic() + seconds
        start = self.eyes.state()
        while time.monotonic() < until:
            s = self.eyes.state()
            if s.place != place:
                self._hold(None)
                return True
            if s.screen != "walk":
                self._hold(None)
                raise _Over("stopped", "The game is telling you something")
            if onto is None and (s.x, s.y) != (start.x, start.y):
                break
            if (s.x, s.y) == onto:
                self._hold(None)
                return bool(self.menus.until(lambda: self.eyes.state().place != place, 0.6))
            self._push(d)
        self._hold(None)
        return False

    # ---- things that are used with A ---------------------------------------------------------------
    def _use(self, kinds: tuple[str, ...], afloat: bool = False, spots=None) -> tuple[int, int, int]:
        """Goes there and presses A. Raises when nothing happens."""
        self._on_foot()
        for _ in range(2):
            _, x, y, _ = self._find(kinds, afloat=afloat, spots=spots)
            face = self._go_there(x, y, spots(x, y) if spots else self._spots("", x, y, False), afloat)
            for _ in range(2):
                self._tap("A")
                if self.menus.until(lambda: self.eyes.state().screen != "walk", HAPPENS_S):
                    return x, y, face
            self.eyes.map().things.pop((x, y), None)            # nothing there after all
        raise _Over("failed", "Nothing happens")

    def _read_on(self, button: str = "A", stop=()) -> str:
        """Presses the texts away until the player can walk again. Returns the last of what they said.
        stop: words that mean the player should take over."""
        began, free, said = time.monotonic(), 0.0, ""
        while time.monotonic() - began < TEXTS_LIMIT_S:
            now = time.monotonic()
            s = self.eyes.state()
            if s.screen in ("battle", "fight_menu", "move_menu"):
                return said
            if self._walking():
                free = free or now
                if now - free > WALKING_S:
                    return said
                self._sleep(0.05)
                continue
            free = 0.0
            if stop:
                text = plain(self.menus.text())
                said = text or said
                for word, end in stop:
                    if says(text, word):
                        raise _Over(*end)
            self._tap(button)
            self._sleep(TEXT_S)
        raise _Over("stopped", "The game is still talking. Over to you")

    def _do_read(self, e: Errand) -> End:
        self._use(e.kinds)
        return "done", "Here it is"

    def _do_pick(self, e: Errand) -> End:
        x, y, _ = self._use(("ball",))
        self._read_on("B")
        return "done", "Got it"

    def _do_go(self, e: Errand) -> End:
        self._on_foot()
        k, x, y, _ = self._find(e.kinds)
        self._go_there(x, y, self._spots(k, x, y, False))
        return "done", "Here it is"

    def _gone(self, x: int, y: int, kind: str) -> bool:
        """After the screen has been looked at again."""
        self._sleep(0.6)
        return self.eyes.map().things.get((x, y)) != kind

    def _do_cut(self, e: Errand) -> End:
        x, y, _ = self._use(("tree",))
        self._read_on("A")
        return ("done", "Cut down") if self._gone(x, y, "tree") else ("failed", "It can't be cut yet")

    def _do_smash(self, e: Errand) -> End:
        x, y, _ = self._use(e.kinds[:1])
        self._read_on("A")
        return ("done", "Smashed") if self._gone(x, y, "rock") else ("failed", "It can't be smashed yet")

    def _do_climb(self, e: Errand) -> End:
        self._use(("waterfall",), afloat=True, spots=lambda x, y: {(x, y + 1): UP, (x, y - 1): DOWN})
        self._read_on("A")
        return "done", "Up the waterfall"

    def _do_nurse(self, e: Errand) -> End:
        self._on_foot()
        self._talk_to("nurse", "I can't see a nurse. Go into a Pokémon Center first")
        self._read_on("A")
        return "done", "Your Pokémon are healed"

    def _talk_to(self, kind: str, nobody: str) -> None:
        s, m = self.eyes.state(), self.eyes.map()
        self.target = None
        if route.choose(m, s, kind) is None:        # taken for somebody else: whoever stands behind a counter, then
            served = [(r.cost, p.id) for p in s.others for r in (route.find(m, s, p),)
                      if r and any(m.at(p.x + i, p.y + j) == "counter" for i, j in STEP.values())]
            if not served:
                raise _Over("failed", nobody)
            self.target = min(served)[1]
        goal, self.goal = self.goal, Goal(kind=kind)
        report, self.report = self.report, lambda *_: None
        try:
            state, text = self._walk()
        finally:
            self.goal, self.report = goal, report
        if state != "done":
            raise _Over(state, text)
        self._sleep(0.3)

    # ---- pushing ------------------------------------------------------------------------------------
    def _do_push(self, e: Errand) -> End:
        self._on_foot()
        ways = [WAY[e.way]] if e.way else [UP, DOWN, LEFT, RIGHT]

        def behind(x: int, y: int) -> dict:
            return {(x - STEP[d][0], y - STEP[d][1]): d for d in ways}
        kind, x, y, _ = self._find(("boulder",), spots=behind)
        d = self._go_there(x, y, behind(x, y))
        done, strong = 0, False
        for _ in range(e.count or 1):
            while not self._shove(d):
                if strong:
                    return ("done", "That's as far as it goes") if done else ("failed", "It won't move that way")
                self._tap("A")              # asks a Pokémon to use STRENGTH, once in every place
                strong = True
                if not self.menus.until(lambda: self.eyes.state().screen != "walk", HAPPENS_S):
                    return "failed", "It won't move"
                self._read_on("A")
            done += 1
        return "done", "Pushed"

    def _shove(self, d: int) -> bool:
        """Pushes until the player has taken one step."""
        s = self.eyes.state()
        start, until = (s.x, s.y), time.monotonic() + 1.0
        while time.monotonic() < until:
            s = self.eyes.state()
            if (s.x, s.y) != start:
                self._hold(None)
                self.menus.until(lambda: not self.eyes.state().moving, 1.0)
                self._sleep(0.25)
                return True
            self._push(d)
        self._hold(None)
        return False

    # ---- walking a way, on land and on water ------------------------------------------------------------
    def _afloat(self) -> bool:
        """On the water: nearly everything around is water."""
        s, m = self.eyes.state(), self.eyes.map()
        wet = sum(m.at(s.x + i, s.y + j) in ("water", "maybe") for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j)
        return wet >= 6

    def _do_walk(self, e: Errand) -> End:
        self._on_foot()
        d = WAY[e.way]
        s = self.eyes.state()
        start, place = (s.x, s.y), s.place
        dx, dy = STEP[d]
        began = moved = time.monotonic()
        last = start
        while time.monotonic() - began < WALK_LIMIT_S:
            s, now = self.eyes.state(), time.monotonic()
            if s.place != place:
                self._hold(None)
                return ("stopped", "A battle started") if self._battle_soon() else ("done", "You're in a new place")
            if s.screen != "walk":
                self._hold(None)
                return "stopped", "A battle started" if s.screen in IN_BATTLE else "Something started in the game"
            steps = (s.x - start[0]) * dx + (s.y - start[1]) * dy
            if e.count and steps >= e.count:
                self._hold(None)
                return "done", "Here you are"
            if (s.x, s.y) != last or s.moving:
                last, moved = (s.x, s.y), now
            elif now - moved > BLOCKED_S:
                self._hold(None)
                return ("done", "That's as far as it goes") if steps else ("failed", "Something is in the way")
            self._push(d)
        self._hold(None)
        return "done", "Here you are"

    def _shore(self, way: int | None, tried: set[tuple[int, int, int]]) -> dict[tuple[int, int], int]:
        """Where to stand to go onto the water -> which way it is."""
        m, s = self.eyes.map(), self.eyes.state()
        for kinds in (("water",), ("maybe",)):
            shore = {}
            for (x, y), kind in list(m.squares.items()):
                for d, (dx, dy) in STEP.items():
                    if kind in kinds and way in (None, d) and m.at(x - dx, y - dy) in ("free", "grass") and (x - dx, y - dy, d) not in tried:
                        shore[(x - dx, y - dy)] = d
            if shore and route.to(m, s, shore):
                return shore
        return {}

    def _do_surf(self, e: Errand) -> End:
        self._on_foot()
        if not self._afloat():
            tried: set[tuple[int, int, int]] = set()
            for _ in range(3):
                shore = self._shore(WAY[e.way] if e.way else None, tried)
                if not shore:
                    return "failed", "You can't surf yet" if tried else "I can't see any water to surf on" + (SAID[e.way] if e.way else "")
                face = self._go_there(0, 0, shore)
                s = self.eyes.state()
                tried.add((s.x, s.y, face))
                self._tap("A")
                if self.menus.until(lambda: self.eyes.state().screen != "walk", HAPPENS_S):
                    break
            else:
                return "failed", "You can't surf yet"
            before = (self.eyes.state().x, self.eyes.state().y)
            self._read_on("A")
            self._sleep(0.3)
            s = self.eyes.state()
            if (s.x, s.y) == before:
                return "failed", "You can't surf yet"
            if not e.way:
                return "done", "You're on the water"
        elif not e.way:
            return "failed", "You're on the water already. Say which way"
        return self._do_walk(e)

    # ---- the menus --------------------------------------------------------------------------------------
    def _out(self) -> None:
        """Closes every menu and text."""
        self._read_on("B")

    def _start(self, *names: str) -> None:
        """Opens START and goes into one of its rows."""
        self._on_foot()
        self._hold(None)
        for _ in range(2):
            self._tap("START")
            if self.menus.until(self.menus.open, MENU_S / 2):
                break
        else:
            raise NotThere("The menu doesn't open")
        self._sleep(0.2)
        if self.menus.choose(*names) is None:
            self._tap("B")
            raise NotThere(f"I can't find {names[0]} in the menu")

    def _party(self) -> None:
        if self.menus.until(lambda: marked(self.eyes.picture) is not None, MENU_S) is not True:
            raise NotThere("I can't see your Pokémon")
        self._sleep(0.3)

    def _pick_member(self, target: str, slot: int) -> int:
        self._party()
        place = self.menus.member(target, slot)
        if not self.menus.mark(place):
            raise NotThere("I can't choose that Pokémon")
        self._tap("A")
        self._sleep(0.3)
        return place

    def _tidy(self, exc: NotThere) -> None:
        """Something wasn't there: leave the menus as they were found."""
        if self.eyes.state().screen in IN_BATTLE and not self.menus.open():
            raise exc
        end = time.monotonic() + 8
        while time.monotonic() < end and self.menus.open() and self.eyes.state().screen != "fight_menu":
            self._tap("B")
            self._sleep(0.5)
        raise exc

    def _battle_menu(self) -> bool:
        """In a battle, with FIGHT, BAG, POKéMON and RUN to choose from. Texts before it are pressed away."""
        if self.eyes.state().screen not in IN_BATTLE:
            return False
        end = time.monotonic() + 12
        while time.monotonic() < end:
            screen = self.eyes.state().screen
            if screen == "fight_menu":
                return True
            if screen == "walk":
                return False
            self._tap("B")
            self._sleep(TEXT_S)
        raise _Over("failed", "The battle isn't ready for that yet")

    def _battle_choice(self, number: int) -> None:
        if not _select(self, self.eyes, FIGHT_SPOTS, number):
            raise _Over("failed", "I can't choose that right now")
        self._tap("A")
        self._sleep(0.4)

    def _do_open(self, e: Errand) -> End:
        if self._battle_menu():
            if e.name not in ("bag", "pokemon"):
                return "failed", "Not in a battle"
            self._battle_choice(1 if e.name == "bag" else 2)
        elif e.name == "menu":
            self._on_foot()
            self._tap("START")
        else:
            self._start(e.name)
        return "done", "Here it is"

    def _do_close(self, e: Errand) -> End:
        if self.eyes.state().screen in IN_BATTLE:
            self._tap("B")
        else:
            self._out()
        return "done", "Closed"

    def _do_save(self, e: Errand) -> End:
        self._start("SAVE")
        end = time.monotonic() + 25
        while time.monotonic() < end:
            text = plain(self.menus.text())
            if says(text, "DIFFERENTGAME"):
                return "stopped", "Another player's game is saved here. Choose yourself"
            if says(text, "SAVEDTHEGAME") and "LIKETO" not in text and not self.menus.open():
                self._out()
                return "done", "Saved"
            if self._walking():
                self._sleep(0.5)
                if self._walking():
                    return "failed", "It didn't save"
            if self.menus.open():
                if self.menus.choose("YES", exact=True) is None:
                    self._sleep(0.2)
            elif not says(text, "DONTTURNOFF"):
                self._tap("A")
            self._sleep(TEXT_S)
        return "failed", "It didn't save"

    def _do_choose(self, e: Errand) -> End:
        screen = self.eyes.state().screen
        if screen == "fight_menu" and marked(self.eyes.picture) is None:
            spot = e.count - 1 if e.count else best(e.name, ["FIGHT", "BAG", "POKEMON", "RUN"])
            if spot is None or not 0 <= spot < 4:
                return "failed", f"I can't see {e.name}"
            self._battle_choice(spot)
            return "done", "Chosen"
        if screen == "move_menu":
            return self._attack(e)
        if marked(self.eyes.picture) is not None and len(self._arrowless()) == 0:
            self._pick_member(e.name, e.count)
            return "done", "Chosen"
        if not self.menus.open():
            return "failed", "There's nothing to choose from right now"
        row = self.menus.choose(e.name, number=e.count)
        return ("done", "Chosen") if row else ("failed", f"I can't see {e.name or 'that one'}")

    def _arrowless(self) -> list:
        """The rows of a small menu in front of the party, if there is one."""
        return self.menus.rows()[0]

    # ---- the bag -----------------------------------------------------------------------------------------
    def _bag(self) -> None:
        """Opens it, from a battle too."""
        if self._battle_menu():
            self._battle_choice(1)
        else:
            self._start("BAG")
        if self.menus.until(self.menus.pocket, MENU_S) is None and self.menus.pocket() is None:
            raise NotThere("I can't see the bag")

    def _item(self, name: str, pockets: tuple[int, ...]) -> str:
        for pocket in pockets:
            if self.menus.to_pocket(pocket):
                row = self.menus.move_to(name)
                if row is not None:
                    return row
        raise NotThere(f"There's no {name} in your bag")

    def _do_item(self, e: Errand) -> End:
        fighting = self.eyes.state().screen in IN_BATTLE
        key = best(e.name, ["bicycle", "old rod", "good rod", "super rod", "poke flute", "town map", "item finder", "silph scope", "vs seeker",
                            "tea", "coin case", "fame checker", "rod", "teachy tv"], 0.8) is not None
        try:
            self._bag()
            row = self._item(e.name, (1, 0, 2) if key else (0, 1, 2))
            self._tap("A")
            self._sleep(0.3)
            if self.menus.choose("USE", exact=True) is None:
                raise NotThere(f"{row} can't be used here")
            self._sleep(0.5)
            if self.menus.until(lambda: marked(self.eyes.picture) is not None or self._walking() or self.eyes.state().screen == "talk", 2.0) \
                    and marked(self.eyes.picture) is not None:
                if not (e.target or e.slot):
                    return "stopped", "On which Pokémon? Say choose, and its name or number"
                self._pick_member(e.target, e.slot)
        except NotThere as exc:
            self._tidy(exc)
        no = (("EFFECT", ("failed", "It won't have any effect")), ("TIMEANDPLACE", ("failed", "That can't be used here")),
              ("CANTBEUSED", ("failed", "That can't be used here")))
        self._sleep(0.5)
        try:
            self._read_on("B", no)
        except _Over as over:
            if over.end[0] == "failed" and not fighting:
                self._out()
            raise
        return "done", f"Used the {e.name}"

    def _do_teach(self, e: Errand) -> End:
        try:
            self._start("BAG")
            self.menus.until(lambda: self.menus.pocket() is not None, MENU_S)
            self._item("tm case", (1,))
            self._tap("A")
            self._sleep(0.3)
            if self.menus.choose("OPEN", exact=True) is None:
                raise NotThere("The TM case doesn't open")
            self._sleep(0.6)
            if self.menus.choose(e.name) is None:
                raise NotThere(f"There's no {e.name} in your TM case")
            if self.menus.choose("USE", exact=True) is None:
                raise NotThere(f"{e.name} can't be used here")
            end = time.monotonic() + 15
            while marked(self.eyes.picture) is None and time.monotonic() < end:     # "Booted up a TM...", "Teach it?"
                if self.menus.choose("YES", exact=True) is None:
                    self._tap("A")
                self._sleep(TEXT_S)
            self._pick_member(e.target, e.slot)
        except NotThere as exc:
            self._tidy(exc)
        who = e.target or "it"
        self._sleep(0.4)
        try:
            self._read_on("B", (("CANTLEARN", ("failed", f"{who} can't learn that")), ("NOTCOMPATIBLE", ("failed", f"{who} can't learn that")),
                                ("ALREADYKNOWS", ("failed", f"{who} knows that already")), ("CANTBELEARNED", ("failed", f"{who} can't learn that")),
                                ("TRYINGTO", ("stopped", f"{who} knows four moves already. Choose one to forget")),
                                ("DELETED", ("stopped", f"{who} knows four moves already. Choose one to forget"))))
        except _Over as over:
            if over.end[0] == "failed":
                self._out()
            raise
        return "done", f"Learned {e.name}"

    def _do_catch(self, e: Errand) -> End:
        if not self._battle_menu():
            return "failed", "There's no battle right now"
        try:
            self._bag()
            if not self.menus.to_pocket(2):
                raise NotThere("I can't find your Poké Balls")
            row = self.menus.move_to(e.name) if e.name else self.menus.move_to(number=1)
            if row is None and e.name in ("poke ball", "") or row and alike("CANCEL", row) > 0.8:
                raise NotThere("You have no Poké Balls left")
            if row is None:
                raise NotThere(f"There's no {e.name} in your bag")
            self._tap("A")
            self._sleep(0.3)
            if self.menus.choose("USE", exact=True) is None:
                raise NotThere("It can't be thrown now")
        except NotThere as exc:
            self._tidy(exc)
        return "done", f"Threw {'an' if e.name[:1] == 'u' else 'a'} {e.name or BALLS[0]}"

    # ---- the party ---------------------------------------------------------------------------------------
    def _do_order(self, e: Errand) -> End:
        try:
            self._start("POKEMON")
            self._party()
            if e.name:                      # "swap Raichu and Onix"
                words = _who(e.name)
                a, b = self.menus.member(**words), self.menus.member(e.target, e.slot)
            else:                           # "put Lapras first"; which one is in target or count
                a, b = self.menus.member(e.target, e.count), 0
            if a == b:
                raise NotThere("It's there already" if not e.name else "That's the same Pokémon")
            if not self.menus.mark(a):
                raise NotThere("I can't choose that Pokémon")
            self._tap("A")
            self._sleep(0.3)
            if self.menus.choose("SWITCH", exact=True) is None:
                raise NotThere("I can't switch them")
            self._sleep(0.3)
            if not self.menus.mark(b):
                raise NotThere("I can't choose that Pokémon")
            self._tap("A")
            self._sleep(1.2)
        except NotThere as exc:
            self._tidy(exc)
        self._out()
        return "done", "Switched"

    def _do_send(self, e: Errand) -> End:
        if marked(self.eyes.picture) is None:
            if not self._battle_menu():
                return "failed", "There's no battle right now"
            self._battle_choice(2)
        try:
            place = self._pick_member(e.target, e.slot)
            if self.menus.choose("SHIFT", "SEND OUT", exact=True) is None:
                raise NotThere("It can't come out now")
        except NotThere as exc:
            self._tidy(exc)
        self._sleep(0.4)
        text = plain(self.menus.text())
        for word, said in (("NOENERGY", "It has no energy left to battle"), ("ALREADY", "It's in the battle already"), ("CANTBE", "You can't switch right now")):
            if says(text, word):
                self._tidy(NotThere(said))
        return "done", f"Sent out {e.target or f'Pokémon {place + 1}'}"

    def _do_run(self, e: Errand) -> End:
        if not self._battle_menu():
            return "failed", "There's no battle right now"
        self._battle_choice(3)
        end, walking = time.monotonic() + 12, 0.0
        while time.monotonic() < end:
            screen = self.eyes.state().screen
            if screen == "walk":
                walking = walking or time.monotonic()
                if time.monotonic() - walking > 1.0:
                    return "done", "You got away"
            elif screen == "fight_menu":
                return "failed", "You couldn't get away"
            else:
                walking = 0.0
                self._tap("B")
            self._sleep(0.3)
        return "stopped", "You're still in the battle"

    # ---- moves --------------------------------------------------------------------------------------------
    def _attack(self, e: Errand) -> End:
        names = [t for t, *_ in self.reader.lines(self.eyes.picture, [(x + 7, y - 1, x + 72, y + 15) for x, y in MOVE_SPOTS])]
        spot = e.count - 1 if e.count else best(e.name, names)
        if spot is None or not 0 <= spot < 4 or not names[spot]:
            self._tap("B")
            return "failed", f"This Pokémon doesn't know {e.name or 'that move'}"
        if not _select(self, self.eyes, MOVE_SPOTS, spot):
            return "failed", "I can't choose that move"
        self._tap("A")
        return "done", f"Used {names[spot].title()}"

    def _do_move(self, e: Errand) -> End:
        if self._battle_menu():
            self._battle_choice(0)
            if not self.menus.until(lambda: self.eyes.state().screen == "move_menu", MENU_S):
                return "stopped", "The battle goes on"
            self._sleep(0.15)
            return self._attack(e)
        # out in the world: whoever knows it
        try:
            self._start("POKEMON")
            self._party()
            for place in range(len(self.menus.party())):
                if not self.menus.mark(place):
                    break
                self._tap("A")
                self._sleep(0.3)
                if self.menus.choose(e.name, exact=True) is not None:
                    break
                self._tap("B")
                self._sleep(0.3)
            else:
                raise NotThere(f"None of your Pokémon can use {e.name} here")
        except NotThere as exc:
            self._tidy(exc)
        if e.name == "fly":
            return "done", "Choose the town with the arrows, then say A"
        self._sleep(0.5)
        self._read_on("A", (("CANTBEUSED", ("failed", "That can't be used here")), ("BADGE", ("failed", "You need another badge for that"))))
        return "done", f"Used {e.name}"

    # ---- shopping ------------------------------------------------------------------------------------------
    def _do_buy(self, e: Errand) -> End:
        if not self.menus.open():
            self._on_foot()
            self._talk_to("clerk", "I can't see a shop assistant. Go into a shop first")
        end = time.monotonic() + 8
        while not self.menus.open() and time.monotonic() < end:
            self._tap("A")
            self._sleep(0.6)
        try:
            self.menus.choose("BUY", exact=True)
            self._sleep(0.8)
            row = self.menus.choose(e.name)
            if row is None:
                raise NotThere(f"They don't sell {e.name} here")
            self._sleep(0.3)
            if says(plain(self.menus.text()), "ENOUGHMONEY"):
                raise NotThere("You don't have enough money")
            for button, times in (("DPAD_RIGHT", (e.count - 1) // 10), ("DPAD_UP", (e.count - 1) % 10)):
                for _ in range(times):
                    self._tap(button)
                    self._sleep(0.16)
            many = self._how_many()
            if many not in (None, e.count):
                self._tap("B")
                raise NotThere(f"You can't afford {e.count}")
            self._tap("A")
            self._sleep(0.4)
            if not self.menus.until(lambda: self.menus.choose("YES", exact=True), 3.0):
                raise NotThere("The shop didn't take it")
        except NotThere as exc:
            self._shop_out()
            raise exc
        self._sleep(0.5)
        self._shop_out()
        return "done", f"Bought {e.count} {row.title()}"

    def _how_many(self) -> int | None:
        """The number beside the arrows, as in "×05"."""
        for text, left, top, *_ in self.reader.lines(self.eyes.picture):
            digits = "".join(c for c in text.replace("O", "0") if c.isdigit())
            if 130 <= left < 175 and 70 <= top < 104 and len(digits) >= 2:
                return int(digits[:2])
        return None

    def _shop_out(self) -> None:
        self._read_on("B")


def _who(said: str) -> dict:
    from .errands import _who as who
    return who(said)


assert CANCEL == 6 and Person
