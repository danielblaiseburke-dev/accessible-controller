"""Packs the films of turning_icons.js into one picture per console: web/everplay/turn/<console>.webp, 12 across, 12 down."""
import sys
from multiprocessing import Pool
from pathlib import Path

from PIL import Image

PX, SIZE, ACROSS, DOWN = 288, 144, 12, 12
out = Path(__file__).parent.parent / "voice_helper/web/everplay/turn"
out.mkdir(exist_ok=True)


def pack(film: Path) -> None:
    data, step = film.read_bytes(), PX * PX * 4
    sheet = Image.new("RGBa", (SIZE * ACROSS, SIZE * DOWN))
    for i in range(ACROSS * DOWN):      # the graphics chip counts lines from the bottom, and its colours are already times alpha
        pic = Image.frombytes("RGBa", (PX, PX), data[i * step:(i + 1) * step]).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        sheet.paste(pic.resize((SIZE, SIZE), Image.Resampling.LANCZOS), (i % ACROSS * SIZE, i // ACROSS * SIZE))
    sheet.convert("RGBA").save(out / f"{film.stem}.webp", quality=72, method=4)


if __name__ == "__main__":
    with Pool() as pool:
        pool.map(pack, sorted(Path(sys.argv[1]).glob("*.rgba")), chunksize=1)
