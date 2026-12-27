"""Reads what The Minish Cap itself writes on the screen: the word beside the R button ("Open", "Lift"...),
the items on A and B, and the item menu.

The small pictures it compares with are in hud.npz, beside the vision models: on this computer only.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

FILE = "hud.npz"
CORNER = (slice(0, 36), slice(168, 240))    # the part of the picture with the three buttons
SURE_WORD = 0.85
SURE_ICON = 0.86
ICON = (slice(14, 29), 16)                  # rows, width; the column is with each icon
PAGE = (slice(3, 14), slice(6, 52))         # "ITEMS", along the top of the menu

COLUMNS, ROWS = (65, 101, 138, 174), (46, 70, 94)
BOTTLES = (65, 90, 115, 140)
# Every item has its own place in the menu.
MENU = {"sword": (0, 0), "gust jar": (0, 1), "cane": (0, 2), "boomerang": (0, 3),
        "shield": (1, 0), "mitts": (1, 1), "lantern": (1, 2), "bombs": (1, 3),
        "boots": (2, 0), "cape": (2, 1), "ocarina": (2, 2), "bow": (2, 3), "bottle": (3, 0)}
SPOTS = {**{(r, c): (y, x) for r, y in enumerate(ROWS) for c, x in enumerate(COLUMNS)},
         **{(3, c): (118, x) for c, x in enumerate(BOTTLES)}, (3, 4): (118, 181)}


class Reader:
    def __init__(self, file: str | Path):
        with np.load(file) as z:
            self.words = [(str(n), w, k) for n, w, k in zip(z["words"], z["white"], z["black"])]
            self.icons = [(str(n), str(b), int(x), p.astype(np.int16), m)
                          for n, b, x, p, m in zip(z["items"], z["buttons"], z["columns"], z["icons"], z["same"])]
            self.page = z["page"].astype(np.int16)

    def read(self, picture: np.ndarray) -> dict:
        p = picture.astype(np.int16)
        if (abs(p[PAGE] - self.page).sum(2) < 60).mean() > 0.85:
            return {"menu": {"cursor": _cursor(p), "items": _items(p)}}
        return {"r": self._word(p[CORNER]), "a": self._icon(p, "a"), "b": self._icon(p, "b")}

    def _word(self, corner: np.ndarray) -> str | None:
        white, black = corner.min(2) >= 232, corner.max(2) <= 32
        sure, word = max((min(white[w].mean(), black[k].mean()), n) for n, w, k in self.words)
        return word if sure > SURE_WORD else None

    def _icon(self, p: np.ndarray, button: str) -> str | None:
        found = [((abs(p[ICON[0], x:x + ICON[1]] - art).sum(2) < 70)[same].mean(), n)
                 for n, b, x, art, same in self.icons if b == button]
        sure, name = max(found, default=(0, ""))
        return name if sure > SURE_ICON else None


def _cursor(p: np.ndarray) -> list[int] | None:
    """The orange (over "Save": green) corners around the chosen place."""
    r, g, b = p[..., 0], p[..., 1], p[..., 2]
    mark = ((r > 180) & (g < 150) & (b < 110)) | ((g > 150) & (r < 120) & (b < 130))
    best = (3, None)                            # at least this much of every corner
    for spot, (y, x) in SPOTS.items():
        half = 23 if spot == (3, 4) else 10
        least = min(int(mark[y + dy - 4:y + dy + 4, x + dx - 4:x + dx + 5].sum()) for dy in (-9, 9) for dx in (-half, half))
        best = max(best, (least, list(spot)), key=lambda f: f[0])
    return best[1]


def _items(p: np.ndarray) -> list[str]:
    """What the player has: an empty place is plain grey (or pale blue when it is in use)."""
    out = []
    for name, spot in MENU.items():
        y, x = SPOTS[spot]
        if (p[y - 7:y + 8, x - 7:x + 8].max(2) < 70).sum() >= 14:       # the dark outline of a drawing
            out.append(name)
    return out
