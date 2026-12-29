"""AI Assist's parts that behave differently on Windows: the vision program, and taking the picture
of a real window. The two models here are tiny made-up ones that know nothing about any game."""

import base64
import subprocess
import sys
import time
import zlib

import pytest

np = pytest.importorskip("numpy")

from voice_helper.assist.brain import Brain, BrainGone, ready

SCREEN = (
    "eNp9UsFO20AQ9dhbZzUBYrYQ5UDVylUve+JcqWqaqgcsISG4cUEb7yRYOLa1dprAiU/hU3rgwOdw49oxCaKKKlaa3Z03b9/uG62U"
    "X58EHiIsFUxjPCU7T+mYTKG7KMyS6iHcQUf3UF4RVTab1QMGfOwhTBEq5U+rODgxFr8hbxWYuPvjNzkzpZOyzPU+bl2RKyi/qC9N"
    "RcNoGLVyEXbqxmWW5VcI7mHncl5YRxbBKFjEwdl8jLucoLghVyqYxMHxPGdikJcL9F2twMXhr2VlCotfECYICwSn3jVZTnUc/iyL"
    "1DQrG9n61e8RZkrMSkuxPLJUNFlzzYr+JFViYtJ/UBXWqSMq9JGUUWcEVTL0Nob03h6bdb0bwejFZSI872Gkdxh69tfmTNnmvPXH"
    "6Z/re62l4MvZa/IJNlS767X3ov5Zggz5OMySgefdfv/fk/QBkwST2HESveIr9vmH9hsMsC9BKfQlcAQYyDvg6RHGH3HVW9XHPaZE"
    "awpydDl64z4+91bt4BbX5boetnjb3Q1cjAR60fZfVcZpxA=="
)
PEOPLE = (
    "eNrj4LC6wMRlycWWmZuYnlosxFioxBWUmlKanOqbmpinxc/FkliRWuzA6MDkwLyAkR0owJGdmlqQkplbLMGwgJGJi5+LsZCLsUqI"
    "qdBAidm3NAckkM0F5Akx5isxO6akCLEVpOYX5KRqcQswOjFWebEwAIHWPEYORg5mDh6QWLbXBEagmH3/oa92Z8/42AJp27S0NHsG"
    "PMDY2BhFPUjs7JkztkA+Vn17SjDVg8zAZX6UEjxIJLjEOBiFhLiYOBiBmJmLmeMAE5B4wJwkzsWYD5QQAErzwKWZOHicWLgYBHgB"
    "vUZDfA=="
)


@pytest.fixture
def folder(tmp_path):
    pytest.importorskip("onnxruntime")
    assert not ready(tmp_path)
    for name, model in (("screen.onnx", SCREEN), ("people.onnx", PEOPLE)):
        (tmp_path / name).write_bytes(zlib.decompress(base64.b64decode(model)))
    assert ready(tmp_path)
    return tmp_path


def test_the_vision_program_answers(folder):
    picture = np.full((160, 240, 3), 200, np.uint8)
    picture[8:24, 32:48] = 0                        # one dark square
    brain = Brain(folder)
    try:
        seen = brain.look(picture)
        assert seen["screen"] == "walk" and seen["face"] == 3
        assert [(x, y) for y, r in enumerate(seen["squares"]) for x, k in enumerate(r) if k == 1 and 0 < y < 10] == [(2, 1)]
        assert [p[0] for p in seen["people"]] == ["player", "woman"]    # the second box on her is dropped
        assert seen["people"][0][1:] == pytest.approx((114, 67.2, 126, 86.4), abs=0.1)
        assert "people" not in brain.look(picture, people=False)
        began = time.perf_counter()
        for _ in range(20):
            brain.look(picture)
        assert time.perf_counter() - began < 4
        assert brain.alive
    finally:
        brain.close()
    assert not brain.alive
    with pytest.raises(BrainGone):
        brain.look(picture)


def test_a_broken_model_is_reported(folder):
    (folder / "people.onnx").write_bytes(b"not a model")
    with pytest.raises(BrainGone):
        Brain(folder)


@pytest.mark.skipif(sys.platform != "win32", reason="Windows only")
def test_takes_the_picture_of_a_window(tmp_path):
    import tkinter
    from voice_helper import roms
    from voice_helper.assist.capture import NoPicture, Window
    art = np.random.default_rng(3).integers(0, 2, (160, 240, 3), np.uint8) * 200 + 20
    big = art.repeat(2, 0).repeat(2, 1)
    root = tkinter.Tk()
    root.title("mGBA - test")
    root.geometry("480x350+40+40")
    root.resizable(False, False)
    bar = tkinter.Frame(root, height=30, width=480, bg="#f0f0f0")
    bar.pack()
    image = tkinter.PhotoImage(data=b"P6 480 320 255\n" + big.tobytes(), format="ppm")
    tkinter.Label(root, image=image, borderwidth=0, highlightthickness=0).pack()
    try:
        grab = None
        for i in range(60):
            root.update()
            hwnd = next((h for h, _ in roms.mgba_windows()), None)
            grab = grab or (Window(hwnd) if hwnd else None)
            # Not when it is in front already: the Alt key would open its menu, and nothing would move on.
            if i in (10, 30) and grab and not grab.in_front:
                roms.bring_to_front(hwnd)
            time.sleep(0.03)
        assert grab.in_front
        picture = grab()
        assert picture.shape == (160, 240, 3) and (abs(picture.astype(int) - art).max(2) < 12).mean() > 0.98
        began = time.perf_counter()
        for _ in range(60):
            grab()
        print("one picture: %.1f ms" % ((time.perf_counter() - began) / 60 * 1000))
        # The script that collects pictures for teaching sees the same.
        run = subprocess.Popen(["powershell", "-ExecutionPolicy", "Bypass", "-File", "scripts/collect_screens.ps1",
                                "-Out", str(tmp_path), "-Minutes", "0.05"], stdout=subprocess.PIPE, text=True)
        for _ in range(1200):
            root.update()
            time.sleep(0.03)
            if run.poll() is not None:
                break
        print(run.stdout.read())
        saved = sorted(tmp_path.glob("*.png"))
        assert len(saved) == 1                  # the picture never changed
        from PIL import Image
        assert (np.asarray(Image.open(saved[0]).convert("RGB")) == picture).mean() > 0.98
        other = tkinter.Toplevel(root)          # something else in front: not the game's picture
        other.geometry("300x200+600+40")
        for _ in range(20):
            other.update()
            other.focus_force()
            time.sleep(0.05)
        with pytest.raises(NoPicture):
            grab()
    finally:
        root.destroy()
    with pytest.raises(NoPicture):
        grab()
