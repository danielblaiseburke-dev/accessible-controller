"""Microphone -> Vosk (limited word list) -> recognised words."""

from __future__ import annotations

import json
import queue
from collections.abc import Callable, Iterator
from pathlib import Path


def list_microphones() -> str:
    import sounddevice as sd
    return str(sd.query_devices())


def listen(
    model_path: str | Path,
    vocabulary: list[str],
    sample_rate: int = 16000,
    device: int | str | None = None,
    stop: Callable[[], bool] = lambda: False,
) -> Iterator[tuple[str, str]]:
    """Yields ("partial", text) and ("final", text) as speech is recognised."""
    import sounddevice as sd
    from vosk import KaldiRecognizer, Model, SetLogLevel

    SetLogLevel(-1)
    if not Path(model_path).is_dir():
        raise FileNotFoundError(
            f"Speech model not found at '{model_path}'. Download it as described in docs/STAGE1_SETUP.md."
        )
    model = Model(str(model_path))
    # Limiting Vosk to our words makes it faster and far less likely to mishear.
    grammar = json.dumps(vocabulary + ["[unk]"])
    rec = KaldiRecognizer(model, sample_rate, grammar)

    audio: queue.Queue[bytes] = queue.Queue()

    def on_audio(indata, frames, time_info, status):  # runs on the audio thread
        audio.put(bytes(indata))

    # 100 ms blocks: small enough for quick reactions.
    with sd.RawInputStream(samplerate=sample_rate, blocksize=sample_rate // 10, device=device,
                           dtype="int16", channels=1, callback=on_audio):
        last_partial = ""
        while not stop():
            try:
                data = audio.get(timeout=0.5)
            except queue.Empty:
                continue
            if rec.AcceptWaveform(data):
                text = json.loads(rec.Result()).get("text", "")
                last_partial = ""
                yield "final", text
            else:
                text = json.loads(rec.PartialResult()).get("partial", "")
                if text != last_partial:
                    last_partial = text
                    yield "partial", text
