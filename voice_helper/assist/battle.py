"""Wins a battle in FireRed or LeafGreen from the picture: opens FIGHT and uses the moves asked for,
in turn, until the battle is over.

Every press is checked on the picture before the next one: the black arrow shows what is selected.
"""

from __future__ import annotations

import time

import numpy as np

FIGHT_SPOTS = ((128, 120), (184, 120), (128, 136), (184, 136))      # FIGHT, BAG, POKéMON, RUN: left, top of the arrow
MOVE_SPOTS = ((8, 120), (80, 120), (8, 136), (80, 136))             # moves 1-4
SHAPE = np.array([[1 if i < min(j + 1, 9 - j) else -1 for i in range(5)] for j in range(9)])      # a triangle pointing right
HEALTH = (slice(84, 95), slice(172, 224))       # the player's own bar
LOW = 0.2
QUIET_S = 12.0          # nothing at all happens: give up
NEXT_TEXT_S = 0.7       # between presses that move the battle's texts on
OVER_S = 1.0            # walking about again for this long: the battle is over
TIME_LIMIT_S = 600.0


def arrow(picture: np.ndarray, spots) -> int | None:
    """Which of the four choices the arrow points at (0-3)."""
    dark = np.pad((picture.astype(int).sum(2) < 300).astype(int) * 2 - 1, 4, constant_values=-1)

    def like(x: int, y: int) -> int:        # how well the arrow's shape fits here, or a pixel or two beside it
        return max(int((dark[4 + y + j:13 + y + j, 4 + x + i:9 + x + i] * SHAPE).sum())
                   for i in (0, 1, 2) for j in (1, 2, 3, 4, 5))
    fits = [like(x, y) for x, y in spots]
    best = int(np.argmax(fits))
    return best if fits[best] >= 37 and sorted(fits)[-2] < 37 else None


def health(picture: np.ndarray) -> float | None:
    """How full the player's own bar is (0-1), or None when it can't be seen."""
    part = picture[HEALTH].astype(int)
    r, g, b = part[..., 0], part[..., 1], part[..., 2]
    green, yellow, red = (g > r + 50) & (g > 150), (r > 180) & (g > 140) & (b < 90), (r > 150) & (g < 110) & (b < 110)
    longest = [int(k.sum(1).max()) for k in (green, yellow, red)]
    if max(longest) == 0:
        return None
    return min(1.0, max(longest) / 48)


def fight(hand, eyes, goal) -> tuple[str, str]:
    """hand: the Runner (press, wait). Returns its last report."""
    began = changed = last_text = time.monotonic()
    turn = 0
    moves = goal.moves or (1,)
    skipped: set[int] = set()
    chosen_at = 0.0
    opened = 0.0            # when A was pressed on FIGHT
    shown = ""
    walking = None
    if eyes.state().screen == "walk":
        return "failed", "There's no battle right now"
    while True:
        now = time.monotonic()
        s, picture = eyes.state(), eyes.picture
        if s.screen != shown:
            shown, changed = s.screen, now
        if now - began > TIME_LIMIT_S or now - changed > QUIET_S:
            return "failed", "The battle isn't moving on. Over to you"
        if s.screen == "walk":
            walking = walking or now
            if now - walking > OVER_S:
                return "done", "The battle is over"
            if not hand.wait(0.05):
                break
            continue
        walking = None
        if s.screen in ("prompt", "talk"):
            return "stopped", "The game is asking you something"
        pressed = True
        if s.screen == "fight_menu":
            if now - max(chosen_at, opened) < 1.0:
                pressed = hand.wait(0.03)           # the last press hasn't shown on the picture yet
            else:
                full = health(picture)
                if full is not None and full <= LOW and not goal.keep_going:
                    return "stopped", "Health is low. Over to you"
                on = _select(hand, eyes, FIGHT_SPOTS, 0)
                if on:
                    pressed, opened, chosen_at = hand.press("A"), time.monotonic(), 0.0
                else:                               # False: the screen changed, look again
                    pressed = on is not None and hand.wait(0.05)
        elif s.screen == "move_menu":
            if chosen_at and now - chosen_at > 1.5:         # still here: that move can't be used
                skipped.add(moves[(turn - 1) % len(moves)])
                chosen_at = 0.0
                if skipped >= set(moves):
                    return "stopped", "Those moves can't be used any more"
            if not chosen_at:
                while moves[turn % len(moves)] in skipped:
                    turn += 1
                want = moves[turn % len(moves)]
                on = _select(hand, eyes, MOVE_SPOTS, want - 1)
                if on is None:
                    pressed = False
                elif on:
                    pressed = hand.press("A")
                    turn, chosen_at = turn + 1, time.monotonic()
                elif eyes.state().screen == "move_menu":
                    return "failed", f"There's no move {want}"
            pressed = pressed and hand.wait(0.1)
        else:                                               # the battle's own texts and moves
            chosen_at = 0.0
            if now - last_text > NEXT_TEXT_S:
                last_text = now
                pressed = hand.press("B")                   # B moves texts on and never chooses anything
            pressed = pressed and hand.wait(0.05)
        if not pressed:
            break
    return "stopped", "Stopped"


def _select(hand, eyes, spots, want: int) -> bool | None:
    """Moves the arrow to a choice. False if it can't get there, None once the player has taken over."""
    screen = eyes.state().screen
    for _ in range(8):
        now = arrow(eyes.picture, spots)
        if now == want:
            return True
        if eyes.state().screen != screen:
            return False
        if now is not None:
            if now % 2 != want % 2:
                button = "DPAD_RIGHT" if want % 2 else "DPAD_LEFT"
            else:
                button = "DPAD_DOWN" if want > now else "DPAD_UP"
            if not hand.press(button):
                return None
        if not hand.wait(0.2):
            return None
    return False
