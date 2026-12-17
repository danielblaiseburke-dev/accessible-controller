"""Controller outputs: a virtual Xbox pad on Windows, or a printout for testing."""

from __future__ import annotations

import threading
import time

from .commands import Action, Hold, ReleaseAll, Tap

DPAD = {"DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"}


class BasePad:
    """Shared press/hold/release logic. Subclasses only set button state."""

    def __init__(self, tap_ms: int = 120):
        self.tap_ms = tap_ms
        self._lock = threading.Lock()
        self._held: set[str] = set()

    # Subclasses implement these two.
    def _set(self, button: str, down: bool) -> None:
        raise NotImplementedError

    def _commit(self) -> None:
        pass

    def apply(self, action: Action) -> None:
        if isinstance(action, ReleaseAll):
            self.release_all()
        elif isinstance(action, Hold):
            self.hold(action.button)
        elif isinstance(action, Tap):
            self.tap(action.button)

    def tap(self, button: str) -> None:
        with self._lock:
            if button in DPAD:  # saying another direction stops walking
                self._release_dpad_except(button)
            self._set(button, True)
            self._commit()
        timer = threading.Timer(self.tap_ms / 1000, self._release_tap, args=(button,))
        timer.daemon = True
        timer.start()

    def _release_tap(self, button: str) -> None:
        with self._lock:
            if button not in self._held:  # a hold on the same button wins
                self._set(button, False)
                self._commit()

    def hold(self, button: str) -> None:
        with self._lock:
            if button in DPAD:  # only one direction at a time
                self._release_dpad_except(button)
            self._set(button, True)
            self._held.add(button)
            self._commit()

    def _release_dpad_except(self, button: str) -> None:
        for other in self._held & (DPAD - {button}):
            self._set(other, False)
            self._held.discard(other)

    def release_all(self) -> None:
        with self._lock:
            for b in list(self._held):
                self._set(b, False)
            self._held.clear()
            self._commit()


class PrintPad(BasePad):
    """Dry run: prints what the controller would do. Works on any computer."""

    def _set(self, button: str, down: bool) -> None:
        print(f"  [{time.strftime('%H:%M:%S')}] {'PRESS  ' if down else 'release'} {button}", flush=True)


class XboxPad(BasePad):
    """Virtual Xbox 360 controller through ViGEmBus (Windows only)."""

    def __init__(self, tap_ms: int = 120):
        super().__init__(tap_ms)
        try:
            import vgamepad as vg
        except Exception as exc:  # ImportError, or ViGEmBus missing
            raise RuntimeError(
                "Could not start the virtual controller. On Windows, install ViGEmBus "
                "and the 'vgamepad' package (see docs/STAGE1_SETUP.md). "
                "To try the helper without it, run with --dry-run."
            ) from exc
        self._vg = vg
        self._pad = vg.VX360Gamepad()

    def _set(self, button: str, down: bool) -> None:
        flag = getattr(self._vg.XUSB_BUTTON, f"XUSB_GAMEPAD_{button}")
        if down:
            self._pad.press_button(button=flag)
        else:
            self._pad.release_button(button=flag)

    def _commit(self) -> None:
        self._pad.update()


SPECIAL_KEYS = {"up", "down", "left", "right", "enter", "backspace", "space", "tab", "esc", "shift"}


class KeyboardPad(BasePad):
    """Presses keyboard keys instead of controller buttons (macOS, or Windows without ViGEmBus).

    The game window must have focus. On macOS, allow the Terminal (or Python) under
    System Settings > Privacy & Security > Accessibility.
    """

    def __init__(self, keymap: dict[str, str], tap_ms: int = 120, controller=None):
        super().__init__(tap_ms)
        if not keymap:
            raise RuntimeError("The config file has no [keyboard] section, so --keyboard has nothing to press.")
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
