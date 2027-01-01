"""Stage 3 first test: does app-made mouse movement reach a Steam game on this Mac?

Run it from the repository folder:

    python3 scripts/mac_mouse_check.py            # 5 s to click into the game, then 8 s of test
    python3 scripts/mac_mouse_check.py --keys     # also taps W a few times

What to watch: after the countdown the camera in the game should turn right, then
left, then look up and down, smoothly. If the pointer moves on the desktop but the
game camera doesn't, the game ignores app-made mouse movement. Note the game's name.

macOS asks to allow Terminal (or Python) under System Settings > Privacy & Security >
Accessibility the first time. Allow it, then run the check again.
"""

from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voice_helper.mac_output import QuartzMouse  # noqa: E402

STEPS = [("right", 1.0, 0.0), ("left", -1.0, 0.0), ("up", 0.0, -1.0), ("down", 0.0, 1.0)]


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--wait", type=float, default=5.0, help="seconds to click into the game first")
    p.add_argument("--speed", type=float, default=600.0, help="pixels a second")
    p.add_argument("--each", type=float, default=2.0, help="seconds for each direction")
    p.add_argument("--keys", action="store_true", help="also tap W (walk forward) three times")
    args = p.parse_args(argv)

    try:
        mouse = QuartzMouse()
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 3

    for left in range(int(args.wait), 0, -1):
        print(f"Click into the game window now... {left}")
        time.sleep(1)

    start = mouse._where()
    rate, posted, worst = 120, 0, 0.0
    for name, sx, sy in STEPS:
        print(f"Turning {name}")
        end = time.monotonic() + args.each
        frac_x = frac_y = 0.0
        while time.monotonic() < end:
            t0 = time.perf_counter()
            fx = frac_x + sx * args.speed / rate
            fy = frac_y + sy * args.speed / rate
            dx, dy = int(fx), int(fy)
            frac_x, frac_y = fx - dx, fy - dy
            mouse.move(dx, dy)
            posted += 1
            worst = max(worst, time.perf_counter() - t0)
            time.sleep(1 / rate)

    if args.keys:
        try:
            from pynput.keyboard import Controller
            kb = Controller()
            for _ in range(3):
                print("Tapping W")
                kb.press("w")
                time.sleep(0.4)
                kb.release("w")
                time.sleep(0.4)
        except Exception as exc:
            print(f"Couldn't press keys: {exc}", file=sys.stderr)

    end_pos = mouse._where()
    moved = math.hypot(end_pos.x - start.x, end_pos.y - start.y)
    print(f"Sent {posted} mouse moves. Slowest send took {worst * 1000:.2f} ms.")
    print(f"Pointer ended {moved:.0f} px from where it started (games that lock the pointer show about 0).")
    print("Did the game camera turn right, left, up and down? Tell Everplay's chat the game and the answer.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
