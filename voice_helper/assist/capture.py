"""Takes the game's picture from the mGBA window, at the console's own size (Windows).

Only what is visible on screen is used, exactly as a person would see it.
"""

from __future__ import annotations

import sys

import numpy as np

W, H = 240, 160
MENU_BAR = range(16, 90)        # possible heights in pixels, at any display scaling


class NoPicture(Exception):
    """The game can't be seen; the text tells the player why."""


def find_picture(client: np.ndarray) -> tuple[int, int, int, int]:
    """Where the game is inside mGBA's window: (left, top, width, height).

    Below the menu bar mGBA centres the picture and keeps its 3:2 shape."""
    h, w = client.shape[:2]
    spare = round(h - w * H / W)                    # what a full-width picture leaves over
    bar = 0
    if abs(spare) > 1:
        right = client[:min(h, MENU_BAR[-1] + 1), w * 2 // 3:].astype(int)      # the bar is empty there: one plain light colour
        plain = (abs(right - right[2, -4]).sum(2) < 12).all(1)
        bar = next((y for y in range(3, len(plain)) if not plain[y]), 0)
        if bar not in MENU_BAR or right[2, -4].sum() < 12:
            bar = spare if spare in MENU_BAR else 0
    scale = min(w / W, (h - bar) / H)
    pw, ph = round(W * scale), round(H * scale)
    return (w - pw) // 2, bar + (h - bar - ph) // 2, pw, ph


def shrink(client: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    """The game's own 240 x 160 pixels: the middle of each enlarged one."""
    left, top, w, h = box
    xs = left + ((np.arange(W) + 0.5) * w / W).astype(int)
    ys = top + ((np.arange(H) + 0.5) * h / H).astype(int)
    return client[ys[:, None], xs]


class Window:
    """One mGBA window. Call it to get the picture as it is now."""

    def __init__(self, hwnd: int):
        import ctypes
        from ctypes import wintypes
        if sys.platform != "win32":
            raise NoPicture("AI Assist only works on Windows for now")
        self.hwnd = wintypes.HWND(hwnd)
        self.u, self.g = ctypes.WinDLL("user32"), ctypes.WinDLL("gdi32")
        self.u.GetDC.restype = self.g.CreateCompatibleDC.restype = self.g.CreateDIBSection.restype = ctypes.c_void_p
        self.g.SelectObject.restype = ctypes.c_void_p
        self.u.GetForegroundWindow.restype = self.u.GetAncestor.restype = ctypes.c_void_p
        self._size: tuple[int, int] | None = None
        self._box: tuple[int, int, int, int] | None = None
        self._dc = self._bitmap = None

    @property
    def in_front(self) -> bool:
        return self.u.GetForegroundWindow() == self.hwnd.value

    def __call__(self) -> np.ndarray:
        import ctypes
        from ctypes import wintypes
        aware = getattr(self.u, "SetThreadDpiAwarenessContext", None)
        if aware is not None:                       # real pixels, whatever the display scaling
            aware.restype = ctypes.c_void_p
            aware(ctypes.c_void_p(-4))
        if not self.u.IsWindow(self.hwnd):
            raise NoPicture("mGBA was closed")
        if not self.in_front:
            raise NoPicture("Put mGBA in front first")
        r, at = wintypes.RECT(), wintypes.POINT(0, 0)
        self.u.GetClientRect(self.hwnd, ctypes.byref(r))
        self.u.ClientToScreen(self.hwnd, ctypes.byref(at))
        if r.right < W or r.bottom < H:
            raise NoPicture("The mGBA window is too small")
        client = self._copy(at.x, at.y, r.right, r.bottom)
        if self._box is None or self._size != (r.right, r.bottom):
            self._size, self._box = (r.right, r.bottom), find_picture(client)
        return shrink(client, self._box)[:, :, 2::-1].copy()        # Windows gives blue first

    def _copy(self, x: int, y: int, w: int, h: int) -> np.ndarray:
        import ctypes
        if self._dc is None or self._size != (w, h):
            self.close()
            screen = self.u.GetDC(None)
            self._dc = self.g.CreateCompatibleDC(ctypes.c_void_p(screen))
            head = np.array([40, w, -h, 1 | 32 << 16, 0, 0, 0, 0, 0, 0], np.int32)      # BITMAPINFOHEADER, top row first
            bits = ctypes.c_void_p()
            self._bitmap = self.g.CreateDIBSection(ctypes.c_void_p(self._dc), head.ctypes.data_as(ctypes.c_void_p), 0,
                                                   ctypes.byref(bits), None, 0)
            self.u.ReleaseDC(None, ctypes.c_void_p(screen))
            if not self._bitmap:
                raise NoPicture("Windows doesn't let me see the game")
            self.g.SelectObject(ctypes.c_void_p(self._dc), ctypes.c_void_p(self._bitmap))
            self._bits = np.ctypeslib.as_array(ctypes.cast(bits, ctypes.POINTER(ctypes.c_uint8)), (h, w, 4))
        screen = self.u.GetDC(None)
        ok = self.g.BitBlt(ctypes.c_void_p(self._dc), 0, 0, w, h, ctypes.c_void_p(screen), x, y, 0x00CC0020)
        self.g.GdiFlush()
        self.u.ReleaseDC(None, ctypes.c_void_p(screen))
        if not ok:
            raise NoPicture("Windows doesn't let me see the game")
        return self._bits

    def close(self) -> None:
        import ctypes
        if self._bitmap:
            self.g.DeleteDC(ctypes.c_void_p(self._dc))
            self.g.DeleteObject(ctypes.c_void_p(self._bitmap))
        self._dc = self._bitmap = None
