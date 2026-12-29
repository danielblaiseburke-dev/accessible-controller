"""Draws the app icon (a sound-wave on a warm rounded square) as a Windows .ico. Needs Pillow."""

import sys

from PIL import Image, ImageDraw


def draw(size: int) -> Image.Image:
    s = size * 4  # draw large, then shrink for smooth edges
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    top, bottom = (240, 147, 111), (201, 87, 58)
    for y in range(s):
        t = y / s
        color = tuple(round(a + (b - a) * t) for a, b in zip(top, bottom))
        d.line([(0, y), (s, y)], fill=color + (255,))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.28, fill=255)
    img.putalpha(mask)
    bars = [0.38, 0.62, 0.46, 0.80, 0.30]
    w = s * 0.085
    gap = s * 0.135
    x0 = s / 2 - gap * 2
    for i, h in enumerate(bars):
        x = x0 + i * gap
        half = s * h / 2 * 0.75
        d.rounded_rectangle([x - w / 2, s / 2 - half, x + w / 2, s / 2 + half], radius=w / 2, fill=(255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "icon.ico"
    big = draw(256)
    big.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print(f"Wrote {out}")
