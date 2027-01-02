"""Controller outputs: a virtual Xbox or PlayStation pad on Windows, keyboard keys, or a printout."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable

from .commands import Action, Hold, Release, ReleaseAll, Repeat, Sequence, Tap
from .config import DIRECTION_GROUPS

DPAD = DIRECTION_GROUPS["DPAD"]


def _group_of(button: str) -> set[str] | None:
    for group in DIRECTION_GROUPS.values():
        if button in group:
            return group
    return None


def stick_xy(down: set[str], prefix: str) -> tuple[float, float]:
    """Full tilt towards whichever direction of this stick is held. Up = +1 (Xbox convention)."""
    x = (1.0 if f"{prefix}_RIGHT" in down else 0.0) - (1.0 if f"{prefix}_LEFT" in down else 0.0)
    y = (1.0 if f"{prefix}_UP" in down else 0.0) - (1.0 if f"{prefix}_DOWN" in down else 0.0)
    return x, y


RELEASE_GAP_S = 0.03   # between sequence steps


class BasePad:
    """Shared press/hold/release logic. Subclasses only set button state.

    `down` is every button currently pressed; `held` the ones held until "stop".
    Listeners (the app window) are told whenever `down` changes.
    """

    def __init__(self, tap_ms: int = 120):
        self.tap_ms = tap_ms
        self._lock = threading.Lock()
        self._held: set[str] = set()
        self._down: set[str] = set()
        self._repeat_stop: threading.Event | None = None
        self.repeating: str | None = None
        self.listeners: list[Callable[[set[str], set[str]], None]] = []
        self._analog = (0.0, 0.0)          # left stick from head tracking, -1..1, up = +1
        self._analog_dir: str | None = None
        self._analog_r = (0.0, 0.0)        # right stick (camera) from head tracking in 3D games
        self._analog_r_dir: str | None = None

    # Subclasses implement these two.
    def _set(self, button: str, down: bool) -> None:
        raise NotImplementedError

    def _commit(self) -> None:
        pass

    def close(self) -> None:
        pass

    def _press(self, button: str, down: bool) -> None:
        self._set(button, down)
        if down:
            self._down.add(button)
        else:
            self._down.discard(button)

    def _done(self) -> None:
        self._commit()
        down, held = set(self._down), set(self._held)
        for listener in list(self.listeners):
            try:
                listener(down, held)
            except Exception:
                pass

    def apply(self, action: Action) -> None:
        if isinstance(action, ReleaseAll):
            self.release_all()
        elif isinstance(action, Release):
            if self.repeating == action.button:
                self._stop_repeat()
            self.release(action.button)
        elif isinstance(action, Hold):
            self.hold(action.button, action.ms)
        elif isinstance(action, Tap):
            if action.times > 1:
                self.presses(action.button, action.ms, action.times, action.gap_ms)
            else:
                self.tap(action.button, ms=action.ms)
        elif isinstance(action, Repeat):
            self.repeat(action.button, action.every_ms, action.times)
        elif isinstance(action, Sequence):
            self.sequence(action.steps)
        # Sleep / Wake are handled by whoever is listening, not the pad.

    def repeat(self, button: str, every_ms: int, times: int = 0) -> None:
        """Tap `button` every `every_ms` until release_all (the stop word), or `times` presses if set."""
        self._stop_repeat()
        stop = threading.Event()
        self._repeat_stop = stop
        self.repeating = button
        interval = max(every_ms, self.tap_ms + 30) / 1000

        busy = button in self._down   # it was just pressed ("a four"): leave a gap so each press counts

        def run() -> None:
            count = 0
            if busy:
                stop.wait(interval)
            while not stop.is_set():
                self.tap(button, release_dpad=False)
                count += 1
                if times and count >= times:
                    break
                stop.wait(interval)
            if self._repeat_stop is stop:   # finished by itself: no longer repeating
                self._repeat_stop = None
                self.repeating = None

        threading.Thread(target=run, daemon=True).start()

    def sequence(self, steps) -> None:
        """Play steps in order in the background; the stop word cancels the rest."""
        self._stop_repeat()
        stop = threading.Event()
        self._repeat_stop = stop

        steps = list(steps)

        def carried(i: int) -> set[str]:
            """Directions of step i that the next step uses again together with another button
            ("walk right", then "right + roll"): they stay down, so the walk doesn't stop in between."""
            if i + 1 >= len(steps):
                return set()
            here, nxt = set(steps[i][0]), set(steps[i + 1][0])
            return {b for b in here & nxt if _group_of(b) is not None} if nxt - here else set()

        def run() -> None:
            kept: set[str] = set()
            try:
                for i, (buttons, ms) in enumerate(steps):
                    if stop.is_set():
                        return
                    if buttons:
                        with self._lock:
                            for b in buttons:
                                if b not in kept:
                                    self._press(b, True)
                            self._done()
                    stop.wait(ms / 1000)
                    if buttons:
                        kept = carried(i)
                        with self._lock:
                            for b in buttons:
                                if b not in self._held and b not in kept:
                                    self._press(b, False)
                            self._done()
                        stop.wait(RELEASE_GAP_S)   # let go briefly, so the same button twice counts as two presses
                    else:
                        kept = set()
            finally:
                if kept and stop.is_set():   # cut short by another command: don't leave a direction down
                    with self._lock:
                        for b in kept:
                            if b not in self._held:
                                self._press(b, False)
                        self._done()
                if self._repeat_stop is stop:
                    self._repeat_stop = None

        threading.Thread(target=run, daemon=True).start()

    def _stop_repeat(self) -> None:
        if self._repeat_stop is not None:
            self._repeat_stop.set()
            self._repeat_stop = None
        self.repeating = None

    def presses(self, button: str, ms: int, times: int, gap_ms: int) -> None:
        """Several presses in a row, gap_ms apart; the stop word cancels the rest."""
        stop = threading.Event()
        self._timed_stops().add(stop)
        length = (ms or self.tap_ms) / 1000

        def run() -> None:
            for i in range(times):
                if stop.is_set():
                    break
                self.tap(button, release_dpad=i == 0, ms=ms)
                stop.wait(length + gap_ms / 1000)
            self._timed_stops().discard(stop)

        threading.Thread(target=run, daemon=True).start()

    def _timed_stops(self) -> set:
        if not hasattr(self, "_timed"):
            self._timed = set()
        return self._timed

    def tap(self, button: str, release_dpad: bool = True, ms: int = 0) -> None:
        with self._lock:
            if button in self._held and not _group_of(button):
                # Already held (e.g. "run" holds B in Mario): a tap must still reach the game as a new
                # press ("fire" throws a fireball while running), so let go briefly, then hold again.
                self._press(button, False)
                self._done()
                timer = threading.Timer(max(40, ms or self.tap_ms) / 1000, self._repress_held, args=(button,))
                timer.daemon = True
                timer.start()
                return
            if release_dpad and _group_of(button):  # saying another direction stops walking
                self._release_group_except(button)
            self._press(button, True)
            self._done()
        timer = threading.Timer((ms or self.tap_ms) / 1000, self._release_tap, args=(button,))
        timer.daemon = True
        timer.start()

    def _repress_held(self, button: str) -> None:
        with self._lock:
            if button in self._held:     # unless "stop" came in between
                self._press(button, True)
                self._done()

    def _release_tap(self, button: str) -> None:
        with self._lock:
            if button not in self._held:  # a hold on the same button wins
                self._press(button, False)
                self._done()

    def hold(self, button: str, ms: int = 0) -> None:
        """Keep a button down until "stop", or for `ms` if set."""
        with self._lock:
            if _group_of(button):  # only one direction per stick / d-pad at a time
                self._release_group_except(button)
            self._press(button, True)
            self._held.add(button)
            self._done()
        gens = self.__dict__.setdefault("_hold_gen", {})
        gens[button] = gens.get(button, 0) + 1   # a newer hold of this button outlives this one's timer
        if ms:
            stop = threading.Event()
            self._timed_stops().add(stop)
            gen = gens[button]

            def let_go() -> None:
                if not stop.wait(ms / 1000) and button in self._held and gens.get(button) == gen:
                    self.release(button)
                self._timed_stops().discard(stop)

            threading.Thread(target=let_go, daemon=True).start()

    def _release_group_except(self, button: str) -> None:
        group = _group_of(button) or set()
        for other in self._held & (group - {button}):
            self._press(other, False)
            self._held.discard(other)

    def release(self, button: str) -> None:
        """Let go of one button (a face gesture held only while the face holds it)."""
        with self._lock:
            self._press(button, False)
            self._held.discard(button)
            self._done()

    def change(self, press: set[str], release: set[str]) -> None:
        """Several buttons in one go, two directions at once included. They stay down until released."""
        with self._lock:
            for b in release:
                self._press(b, False)
                self._held.discard(b)
            for b in press:
                self._press(b, True)
            self._done()

    def set_stick(self, x: float, y: float) -> None:
        """Analog left stick (head tracking), -1..1, up = +1. A spoken stick direction wins."""
        x, y = max(-1.0, min(1.0, x)), max(-1.0, min(1.0, y))
        with self._lock:
            if (x, y) == self._analog:
                return
            self._analog = (x, y)
            self._analog_changed()
            self._done()

    def set_right_stick(self, x: float, y: float) -> None:
        """Analog right stick (head steering the camera in 3D games), -1..1, up = +1.
        A spoken right-stick direction wins, as on the left stick."""
        x, y = max(-1.0, min(1.0, x)), max(-1.0, min(1.0, y))
        with self._lock:
            if (x, y) == self._analog_r:
                return
            self._analog_r = (x, y)
            self._analog_changed()
            self._done()

    @property
    def stick(self) -> tuple[float, float]:
        return self._analog

    @property
    def right_stick(self) -> tuple[float, float]:
        return self._analog_r

    @staticmethod
    def _strongest(prefix: str, xy: tuple[float, float]) -> str | None:
        x, y = xy
        if max(abs(x), abs(y)) < 0.5:
            return None
        if abs(x) >= abs(y):
            return f"{prefix}_RIGHT" if x > 0 else f"{prefix}_LEFT"
        return f"{prefix}_UP" if y > 0 else f"{prefix}_DOWN"

    def _analog_changed(self) -> None:
        # Outputs without an analog stick (keys, printout): press the strongest direction.
        for attr, prefix, xy in (("_analog_dir", "LSTICK", self._analog), ("_analog_r_dir", "RSTICK", self._analog_r)):
            want, have = self._strongest(prefix, xy), getattr(self, attr)
            if want == have:
                continue
            if have and have not in self._held:
                self._press(have, False)
            if want:
                self._press(want, True)
            setattr(self, attr, want)

    def _left_xy(self) -> tuple[float, float]:
        digital = stick_xy(self._down, "LSTICK")
        return digital if digital != (0.0, 0.0) else self._analog

    def _right_xy(self) -> tuple[float, float]:
        digital = stick_xy(self._down - ({self._analog_r_dir} if self._analog_r_dir else set()), "RSTICK")
        return digital if digital != (0.0, 0.0) else self._analog_r

    def release_all(self) -> None:
        self._stop_repeat()
        for stop in list(self._timed_stops()):
            stop.set()
        with self._lock:
            for b in list(self._held | self._down):
                self._press(b, False)
            self._held.clear()
            self._analog, self._analog_dir = (0.0, 0.0), None
            self._analog_r, self._analog_r_dir = (0.0, 0.0), None
            self._done()

    @property
    def down(self) -> set[str]:
        return set(self._down)

    @property
    def held(self) -> set[str]:
        return set(self._held)


class PrintPad(BasePad):
    """Dry run: prints what the controller would do. Works on any computer."""

    def __init__(self, tap_ms: int = 120, quiet: bool = False):
        super().__init__(tap_ms)
        self.quiet = quiet

    def _set(self, button: str, down: bool) -> None:
        if not self.quiet:
            print(f"  [{time.strftime('%H:%M:%S')}] {'PRESS  ' if down else 'release'} {button}", flush=True)


class _StatePad(BasePad):
    """Keeps the full set of pressed buttons and rebuilds the whole report on each change."""

    def _set(self, button: str, down: bool) -> None:
        pass  # BasePad._press already tracks self._down; _commit sends it

    def _analog_changed(self) -> None:
        pass  # real analog stick: _commit sends self._analog


class XboxPad(_StatePad):
    """Virtual Xbox 360 controller through ViGEmBus (Windows only)."""

    def __init__(self, tap_ms: int = 120):
        super().__init__(tap_ms)
        try:
            import vgamepad as vg
            self._pad = vg.VX360Gamepad()
        except Exception as exc:  # ImportError, or ViGEmBus missing
            raise RuntimeError(
                "The ViGEmBus driver isn't installed or isn't running. Install it once, "
                "or pick 'Keyboard keys' or 'Show presses only' under Controls > Console."
            ) from exc
        self._vg = vg

    def _commit(self) -> None:
        vg, pad, down = self._vg, self._pad, self._down
        pad.reset()
        for b in down:
            flag = getattr(vg.XUSB_BUTTON, f"XUSB_GAMEPAD_{b}", None)
            if flag is not None:
                pad.press_button(button=flag)
        pad.left_trigger(255 if "LEFT_TRIGGER" in down else 0)
        pad.right_trigger(255 if "RIGHT_TRIGGER" in down else 0)
        pad.left_joystick_float(*self._left_xy())
        pad.right_joystick_float(*self._right_xy())
        pad.update()


DS4_NAMES = {
    "A": "CROSS", "B": "CIRCLE", "X": "SQUARE", "Y": "TRIANGLE",
    "START": "OPTIONS", "BACK": "SHARE",
    "LEFT_SHOULDER": "SHOULDER_LEFT", "RIGHT_SHOULDER": "SHOULDER_RIGHT",
    "LEFT_TRIGGER": "TRIGGER_LEFT", "RIGHT_TRIGGER": "TRIGGER_RIGHT",
    "LEFT_THUMB": "THUMB_LEFT", "RIGHT_THUMB": "THUMB_RIGHT",
}

DS4_HAT = {  # (up, down, left, right) -> hat direction name
    (True, False, False, False): "NORTH", (False, True, False, False): "SOUTH",
    (False, False, True, False): "WEST", (False, False, False, True): "EAST",
}


class PlayStationPad(_StatePad):
    """Virtual DualShock 4 through ViGEmBus (Windows only). Games show PlayStation buttons."""

    def __init__(self, tap_ms: int = 120):
        super().__init__(tap_ms)
        try:
            import vgamepad as vg
            self._pad = vg.VDS4Gamepad()
        except Exception as exc:
            raise RuntimeError(
                "The ViGEmBus driver isn't installed or isn't running, so the virtual "
                "PlayStation controller can't start. Install it once."
            ) from exc
        self._vg = vg

    def _commit(self) -> None:
        vg, pad, down = self._vg, self._pad, self._down
        pad.reset()
        for b in down:
            name = DS4_NAMES.get(b)
            if name:
                pad.press_button(button=getattr(vg.DS4_BUTTONS, f"DS4_BUTTON_{name}"))
        if "GUIDE" in down:
            pad.press_special_button(special_button=vg.DS4_SPECIAL_BUTTONS.DS4_SPECIAL_BUTTON_PS)
        hat = DS4_HAT.get(tuple(f"DPAD_{d}" in down for d in ("UP", "DOWN", "LEFT", "RIGHT")), "NONE")
        pad.directional_pad(direction=getattr(vg.DS4_DPAD_DIRECTIONS, f"DS4_BUTTON_DPAD_{hat}"))
        pad.left_trigger(255 if "LEFT_TRIGGER" in down else 0)
        pad.right_trigger(255 if "RIGHT_TRIGGER" in down else 0)
        lx, ly = self._left_xy()
        rx, ry = self._right_xy()
        pad.left_joystick_float(lx, -ly)  # DS4: 0 is up
        pad.right_joystick_float(rx, -ry)
        pad.update()


SPECIAL_KEYS = {"up", "down", "left", "right", "enter", "backspace", "space", "tab", "esc", "shift",
                "ctrl", "alt", "cmd", "caps_lock"}


class KeyboardPad(BasePad):
    """Presses keyboard keys instead of controller buttons (macOS, or Windows without ViGEmBus).

    The game window must have focus. On macOS, allow the Terminal (or Python) under
    System Settings > Privacy & Security > Accessibility.
    """

    def __init__(self, keymap: dict[str, str], tap_ms: int = 120, controller=None):
        super().__init__(tap_ms)
        if not keymap:
            raise RuntimeError("The config file has no [keyboard] section, so keyboard mode has nothing to press.")
        if controller is None:
            try:
                from pynput.keyboard import Controller, Key
            except Exception as exc:
                raise RuntimeError("Keyboard mode needs the 'pynput' package: pip install pynput") from exc
            controller = Controller()
            self._special = {name: getattr(Key, name) for name in SPECIAL_KEYS}
        else:
            self._special = {name: name for name in SPECIAL_KEYS}
        self._kb = controller
        self._keys = {}
        for button, key in keymap.items():
            if key in SPECIAL_KEYS:
                self._keys[button] = self._special[key]
            elif len(key) == 1:
                self._keys[button] = key
            else:
                raise RuntimeError(f"Unknown key '{key}' for {button} in [keyboard].")

    def _set(self, button: str, down: bool) -> None:
        key = self._keys.get(button)
        if key is None:
            return  # this button has no key in [keyboard]
        if down:
            self._kb.press(key)
        else:
            self._kb.release(key)


def make_pad(output: str, tap_ms: int, keyboard: dict[str, str] | None = None,
             mouse=None, walking=None, dsu=None) -> BasePad:
    if output == "pico":
        from .pico_output import PicoPad
        return PicoPad(tap_ms)
    if output == "dsu":
        from .dsu_output import DsuPad
        return DsuPad(tap_ms, dsu)
    if output == "keyboard_mouse":
        from .mac_output import KeysMousePad
        return KeysMousePad(keyboard or {}, tap_ms, mouse=mouse, walk=walking)
    if output == "virtual_xbox":
        return XboxPad(tap_ms)
    if output == "virtual_playstation":
        return PlayStationPad(tap_ms)
    if output == "keyboard":
        return KeyboardPad(keyboard or {}, tap_ms)
    return PrintPad(tap_ms, quiet=True)
