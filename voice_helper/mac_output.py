"""Keys and mouse output for the pure Mac version (Stage 3).

The game sees an ordinary keyboard and mouse, so no Apple gamepad permission is
needed, only Accessibility for the app that runs Everplay.

* Right stick (head turning the camera in 3D games) -> smooth mouse movement.
* Left stick (head leaning to walk) -> walking keys, in one of three modes:
    on_off    lean past half way holds the direction key
    walk_run  small lean holds the walk key with the direction, big lean runs
    pulse     the direction key is pressed and released many times a second,
              so a half lean gives about half speed
* [keyboard] entries can name mouse buttons: mouse_left, mouse_right, mouse_middle.
"""

from __future__ import annotations

import math
import threading
import time
from dataclasses import dataclass

from .pad import KeyboardPad, SPECIAL_KEYS

MOUSE_BUTTONS = {"mouse_left", "mouse_right", "mouse_middle"}
WALK_MODES = {"on_off", "walk_run", "pulse"}


@dataclass(frozen=True)
class MouseSettings:
    speed: float = 900.0      # pixels a second at full head turn
    rate_hz: int = 120        # how often the mouse is moved
    invert_y: bool = False
    dead_zone: float = 0.05   # ignore tiny head turns


@dataclass(frozen=True)
class WalkSettings:
    mode: str = "walk_run"
    dead_zone: float = 0.2    # lean less than this: stand still
    run_at: float = 0.7       # walk_run: lean past this runs
    walk_key: str = ""        # walk_run: the game's walk key ("" = no walk key, small lean just walks)
    sprint_key: str = ""      # walk_run: held with the direction when running ("" = none)
    pulse_hz: float = 10.0    # pulse: presses a second


class QuartzMouse:
    """Moves and clicks the real mouse through macOS Quartz events.

    Movement is posted at the HID level with the delta fields set, because games
    that lock the pointer read the deltas, not the position.
    """

    def __init__(self):
        try:
            import Quartz  # pyobjc-framework-Quartz
        except Exception as exc:
            raise RuntimeError("Mouse output needs pyobjc-framework-Quartz (macOS only): "
                               "pip install pyobjc-framework-Quartz") from exc
        self.Q = Quartz
        self._down: set[str] = set()

    def _where(self):
        Q = self.Q
        return Q.CGEventGetLocation(Q.CGEventCreate(None))

    def move(self, dx: int, dy: int) -> None:
        Q = self.Q
        loc = self._where()
        b = Q.CGDisplayBounds(Q.CGMainDisplayID())
        x = min(max(loc.x + dx, b.origin.x), b.origin.x + b.size.width - 1)
        y = min(max(loc.y + dy, b.origin.y), b.origin.y + b.size.height - 1)
        if "mouse_left" in self._down:
            kind, btn = Q.kCGEventLeftMouseDragged, Q.kCGMouseButtonLeft
        elif "mouse_right" in self._down:
            kind, btn = Q.kCGEventRightMouseDragged, Q.kCGMouseButtonRight
        else:
            kind, btn = Q.kCGEventMouseMoved, Q.kCGMouseButtonLeft
        ev = Q.CGEventCreateMouseEvent(None, kind, (x, y), btn)
        Q.CGEventSetIntegerValueField(ev, Q.kCGMouseEventDeltaX, int(dx))
        Q.CGEventSetIntegerValueField(ev, Q.kCGMouseEventDeltaY, int(dy))
        Q.CGEventPost(Q.kCGHIDEventTap, ev)

    def button(self, which: str, down: bool) -> None:
        Q = self.Q
        kinds = {
            "mouse_left": (Q.kCGEventLeftMouseDown, Q.kCGEventLeftMouseUp, Q.kCGMouseButtonLeft),
            "mouse_right": (Q.kCGEventRightMouseDown, Q.kCGEventRightMouseUp, Q.kCGMouseButtonRight),
            "mouse_middle": (Q.kCGEventOtherMouseDown, Q.kCGEventOtherMouseUp, Q.kCGMouseButtonCenter),
        }
        press, release, btn = kinds[which]
        ev = Q.CGEventCreateMouseEvent(None, press if down else release, self._where(), btn)
        Q.CGEventPost(Q.kCGHIDEventTap, ev)
        if down:
            self._down.add(which)
        else:
            self._down.discard(which)


class KeysMousePad(KeyboardPad):
    """Keyboard keys plus smooth mouse camera and stepped walking speed."""

    def __init__(self, keymap: dict[str, str], tap_ms: int = 120, mouse: MouseSettings | None = None,
                 walk: WalkSettings | None = None, controller=None, mouse_backend=None,
                 clock=time.monotonic, start_thread: bool = True):
        self.mouse_cfg = mouse or MouseSettings()
        self.walk_cfg = walk or WalkSettings()
        if self.walk_cfg.mode not in WALK_MODES:
            raise RuntimeError(f"Unknown walking mode '{self.walk_cfg.mode}'.")
        self._mouse_map = {b: k for b, k in keymap.items() if k in MOUSE_BUTTONS}
        keys_only = {b: k for b, k in keymap.items() if k not in MOUSE_BUTTONS}
        if not keys_only and not self._mouse_map:
            raise RuntimeError("The config file has no [keyboard] section, so keys and mouse mode has nothing to press.")
        super().__init__(keys_only or {"__NONE__": "a"}, tap_ms, controller=controller)
        self._keys.pop("__NONE__", None)
        self._extra = {}
        for name in (self.walk_cfg.walk_key, self.walk_cfg.sprint_key):
            if not name:
                continue
            if name in SPECIAL_KEYS:
                self._extra[name] = self._special[name]
            elif len(name) == 1:
                self._extra[name] = name
            else:
                raise RuntimeError(f"Unknown walking key '{name}'.")
        self._mouse = mouse_backend if mouse_backend is not None else QuartzMouse()
        self._clock = clock
        self._frac = [0.0, 0.0]
        self._walk_down: set[object] = set()   # keys the walking logic holds right now
        self._stop = threading.Event()
        self._thread = None
        if start_thread:
            self._thread = threading.Thread(target=self._run, name="mac-mouse", daemon=True)
            self._thread.start()

    # ---- buttons -----------------------------------------------------------
    def _set(self, button: str, down: bool) -> None:
        which = self._mouse_map.get(button)
        if which is not None:
            self._mouse.button(which, down)
            return
        super()._set(button, down)

    # ---- sticks ------------------------------------------------------------
    def _analog_changed(self) -> None:
        # Right stick never presses keys here: it moves the mouse in the ticker.
        # Left stick: on_off uses the shared "strongest direction" keys; the other modes
        # are driven by the ticker too.
        if self.walk_cfg.mode != "on_off":
            return
        want, have = self._strongest("LSTICK", self._analog), self._analog_dir
        if want == have:
            return
        if have and have not in self._held:
            self._press(have, False)
        if want:
            self._press(want, True)
        self._analog_dir = want

    def tick(self, dt: float) -> None:
        """One step of mouse movement and walking. Called by the thread; tests call it directly."""
        with self._lock:
            rx, ry = self._analog_r
            lx, ly = self._analog
        self._tick_mouse(rx, ry, dt)
        if self.walk_cfg.mode != "on_off":
            self._tick_walk(lx, ly)

    def _tick_mouse(self, x: float, y: float, dt: float) -> None:
        m = self.mouse_cfg
        if math.hypot(x, y) < m.dead_zone:
            self._frac = [0.0, 0.0]
            return
        sign = 1.0 if m.invert_y else -1.0          # stick up = +1, screen up = smaller y
        fx = self._frac[0] + x * m.speed * dt
        fy = self._frac[1] + sign * y * m.speed * dt
        dx, dy = int(fx), int(fy)
        self._frac = [fx - dx, fy - dy]
        if dx or dy:
            self._mouse.move(dx, dy)

    def _walk_keys_for(self, x: float, y: float) -> set[object]:
        w = self.walk_cfg
        mag = min(1.0, math.hypot(x, y))
        if mag < w.dead_zone:
            return set()
        if abs(x) >= abs(y):
            button = "LSTICK_RIGHT" if x > 0 else "LSTICK_LEFT"
        else:
            button = "LSTICK_UP" if y > 0 else "LSTICK_DOWN"
        key = self._keys.get(button)
        if key is None:
            return set()
        if w.mode == "walk_run":
            if mag < w.run_at:
                return {key, self._extra[w.walk_key]} if w.walk_key else {key}
            return {key, self._extra[w.sprint_key]} if w.sprint_key else {key}
        # pulse: share of each period the key is down grows with the lean
        duty = (mag - w.dead_zone) / max(1e-6, 1.0 - w.dead_zone)
        if duty >= 0.95:
            return {key}
        period = 1.0 / max(1.0, w.pulse_hz)
        phase = (self._clock() % period) / period
        return {key} if phase < duty else set()

    def _tick_walk(self, x: float, y: float) -> None:
        want = self._walk_keys_for(x, y)
        for key in self._walk_down - want:
            self._kb.release(key)
        for key in want - self._walk_down:
            self._kb.press(key)
        self._walk_down = want

    def _run(self) -> None:
        period = 1.0 / max(10, self.mouse_cfg.rate_hz)
        last = self._clock()
        while not self._stop.wait(period):
            now = self._clock()
            try:
                self.tick(min(0.1, now - last))
            except Exception:
                pass
            last = now

    # ---- stop --------------------------------------------------------------
    def _let_go_walk(self) -> None:
        for key in self._walk_down:
            try:
                self._kb.release(key)
            except Exception:
                pass
        self._walk_down = set()

    def release_all(self) -> None:
        super().release_all()
        self._let_go_walk()
        self._frac = [0.0, 0.0]

    def close(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=1)
        self._let_go_walk()
        for which in list(getattr(self._mouse, "_down", ())):
            try:
                self._mouse.button(which, False)
            except Exception:
                pass
