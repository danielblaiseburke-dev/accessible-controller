"""Microphone -> Vosk (limited word list) -> recognised words."""

from __future__ import annotations

import json
import queue
from collections.abc import Callable, Iterator
from pathlib import Path


def list_microphones() -> str:
    import sounddevice as sd
    return str(sd.query_devices())


def input_devices() -> list[dict]:
    """Microphones for the app's picker: [{"index": 1, "name": "...", "default": True}]."""
    import sounddevice as sd
    try:
        default_in = sd.default.device[0]
    except Exception:
        default_in = -1
    hostapis = sd.query_hostapis()
    # Windows lists each mic once per audio system (MME, DirectSound, WASAPI...); keep the default system's.
    try:
        preferred = sd.query_devices(default_in)["hostapi"] if default_in is not None and default_in >= 0 else None
    except Exception:
        preferred = None
    out = []
    for i, d in enumerate(sd.query_devices()):
        if d.get("max_input_channels", 0) <= 0:
            continue
        if preferred is not None and d.get("hostapi") != preferred:
            continue
        out.append({"index": i, "name": d["name"], "default": i == default_in,
                    "api": hostapis[d["hostapi"]]["name"] if hostapis else ""})
    return out


def _level(block: bytes) -> float:
    """Loudness of a 16-bit block, 0..1 (for the app's microphone meter)."""
    import array
    import math
    a = array.array("h", block)
    if not a:
        return 0.0
    rms = math.sqrt(sum(x * x for x in a[::4]) / max(1, len(a[::4])))
    return min(1.0, rms / 6000)


def listen(
    model_path: str | Path,
    vocabulary: list[str],
    sample_rate: int = 16000,
    device: int | str | None = None,
    stop: Callable[[], bool] = lambda: False,
    on_level: Callable[[float], None] | None = None,
    vocab_fn: Callable[[], list[str] | None] | None = None,
) -> Iterator[tuple[str, str]]:
    """Yields ("partial", text) and ("final", text) as speech is recognised.

    With vocab_fn, the word list is checked between audio blocks and the recogniser is
    rebuilt (quickly: the model stays loaded) when it changes, e.g. app-steering mode.
    """
    import sounddevice as sd
    from vosk import KaldiRecognizer, Model, SetLogLevel

    SetLogLevel(-1)
    if not Path(model_path).is_dir():
        raise FileNotFoundError(
            f"Speech model not found at '{model_path}'. Download it as described in docs/STAGE1_SETUP.md."
        )
    model = Model(str(model_path))
    # Limiting Vosk to our words makes it faster and far less likely to mishear.
    def recogniser(words):
        # No word list = open dictation (filling a text box by voice); otherwise only our words.
        if words is None:
            return KaldiRecognizer(model, sample_rate)
        return KaldiRecognizer(model, sample_rate, json.dumps(list(words) + ["[unk]"]))

    current = list(vocabulary) if vocabulary is not None else None
    rec = recogniser(current)

    audio: queue.Queue[bytes] = queue.Queue()

    def on_audio(indata, frames, time_info, status):  # runs on the audio thread
        audio.put(bytes(indata))

    # 100 ms blocks: small enough for quick reactions.
    with sd.RawInputStream(samplerate=sample_rate, blocksize=sample_rate // 10, device=device,
                           dtype="int16", channels=1, callback=on_audio):
        while not stop():
            try:
                data = audio.get(timeout=0.5)
            except queue.Empty:
                continue
            if vocab_fn is not None:
                wanted = vocab_fn()
                if wanted != current:
                    current = list(wanted) if wanted is not None else None
                    rec = recogniser(current)
                    yield "reset", ""
            if on_level is not None:
                on_level(_level(data))
            if rec.AcceptWaveform(data):
                text = json.loads(rec.Result()).get("text", "")
                yield "final", text
            else:
                # Yield every partial, repeats included: the tracker counts how long a
                # guess stays the same before acting on it.
                yield "partial", json.loads(rec.PartialResult()).get("partial", "")
