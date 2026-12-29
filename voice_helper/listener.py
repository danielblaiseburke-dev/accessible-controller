"""Microphone -> Vosk (limited word list) -> recognised words."""

from __future__ import annotations

import json
import queue
import threading
from collections import deque
from collections.abc import Callable, Iterator
from pathlib import Path

from .wordlist import Phrases, grammar, mark_talk

BLOCK_MS = 50    # audio is handed to the recogniser in pieces this long
REPLAY_S = 8     # how much of the current utterance is kept, for AI Assist sentences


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


_model = None                       # (path, model): loaded once, shared by the listener and can_hear
_model_lock = threading.Lock()


def load_model(path: str | Path):
    global _model
    from vosk import Model, SetLogLevel
    with _model_lock:
        if _model is None or _model[0] != str(path):
            SetLogLevel(-1)
            _model = (str(path), Model(str(path)))
        return _model[1]


def can_hear(model_path: str | Path, word: str) -> bool | None:
    """Whether the speech model knows a word: it can never hear one it doesn't. None: no way to tell."""
    try:
        if not Path(model_path).is_dir():
            return None
        return load_model(model_path).vosk_model_find_word(word) >= 0
    except Exception:       # no speech engine on this computer
        return None


class OpenEar:
    """Hears an AI Assist sentence with an open vocabulary, on a thread of its own: it takes several
    times longer than the fixed sentences, and "stop" must never wait for it."""

    kind = "free"

    def __init__(self, recogniser):
        self._rec = recogniser
        self._audio: queue.Queue[bytes | None] = queue.Queue()
        self._parts: list[str] = []
        self._thread = threading.Thread(target=self._work, daemon=True, name="open-ear")
        self._thread.start()

    def feed(self, data: bytes | None) -> None:         # None: that's all
        self._audio.put(data)

    def _work(self) -> None:
        while (data := self._audio.get()) is not None:
            if self._rec.AcceptWaveform(data):
                self._parts.append(json.loads(self._rec.Result()).get("text", ""))
        self._parts.append(json.loads(self._rec.FinalResult()).get("text", ""))

    def finish(self, wait_s: float = 3.0) -> str:
        """Everything heard. It can't be fed any more afterwards."""
        self._audio.put(None)
        self._thread.join(wait_s)
        return " ".join(p for p in self._parts if p)


class SentenceEar:
    """The same with the better ear (assist/mind.py), which hears the whole sentence at once when it's over.
    If that one is gone by then, `instead` makes an OpenEar to hear the same sound."""

    kind = "clear"

    def __init__(self, hear: Callable[[bytes], str | None], instead: Callable[[], OpenEar]):
        self._hear, self._instead = hear, instead
        self._sound: list[bytes] = []

    def feed(self, data: bytes | None) -> None:
        if data is not None:
            self._sound.append(data)

    def finish(self) -> str:
        sound = b"".join(self._sound)
        text = self._hear(sound)
        if text is None:
            self.kind = OpenEar.kind
            ear = self._instead()
            ear.feed(sound)
            text = ear.finish()
        return text


def listen(
    model_path: str | Path,
    vocabulary: list[str],
    sample_rate: int = 16000,
    device: int | str | None = None,
    stop: Callable[[], bool] = lambda: False,
    on_level: Callable[[float], None] | None = None,
    vocab_fn: Callable[[], list[str] | None] | None = None,
    on_words: Callable[[list[dict]], None] | None = None,
    better_ear: Callable[[], Callable[[bytes], str | None] | None] = lambda: None,
) -> Iterator[tuple[str, str]]:
    """Yields ("partial", text) and ("final", text) as speech is recognised.

    Everyday words that aren't commands come out as "[talk]" (see wordlist.py). on_words gets the
    recogniser's own confidence for each command in a final result: [{"word": "up", "conf": 0.98}].

    During an AI Assist sentence that is none of the fixed ones, ("free", text) comes just before
    ("final", text): the same speech with an open vocabulary. better_ear() gives what hears it, sound in
    and text out, or None for Vosk itself. What a better ear heard comes as ("clear", text), and also when
    the sentence is a fixed one.

    With vocab_fn, the word list is checked between audio blocks and the recogniser is
    rebuilt (quickly: the model stays loaded) when it changes, e.g. app-steering mode.
    """
    import sounddevice as sd
    from vosk import KaldiRecognizer

    if not Path(model_path).is_dir():
        raise FileNotFoundError(
            f"Speech model not found at '{model_path}'. Download it as described in docs/STAGE1_SETUP.md."
        )
    model = load_model(model_path)
    # Limiting Vosk to our words makes it faster and far less likely to mishear.
    def recogniser(words):
        # No word list = open dictation (filling a text box by voice); otherwise only our words.
        if words is None:
            return KaldiRecognizer(model, sample_rate)
        r = KaldiRecognizer(model, sample_rate, grammar(words))
        r.SetWords(on_words is not None)
        return r

    current = list(vocabulary) if vocabulary is not None else None
    commands = set(current or ())
    rec = recogniser(current)
    ear: OpenEar | SentenceEar | None = None      # only during an AI Assist sentence

    def open_ear() -> OpenEar | SentenceEar:
        hear, vosk = better_ear(), lambda: OpenEar(recogniser(None))
        return SentenceEar(hear, vosk) if hear else vosk()

    def clean(text: str) -> str:
        return text if current is None or isinstance(current, Phrases) else mark_talk(text, commands)

    audio: queue.Queue[bytes] = queue.Queue()
    spoken: deque[bytes] = deque(maxlen=REPLAY_S * 1000 // BLOCK_MS)   # this utterance so far
    ended = b""     # the utterance that ended with the block before this one

    def on_audio(indata, frames, time_info, status):  # runs on the audio thread
        audio.put(bytes(indata))

    with sd.RawInputStream(samplerate=sample_rate, blocksize=sample_rate * BLOCK_MS // 1000, device=device,
                           dtype="int16", channels=1, callback=on_audio):
        while not stop():
            try:
                data = audio.get(timeout=0.5)
            except queue.Empty:
                continue
            if vocab_fn is not None:
                wanted = vocab_fn()
                if wanted != current:
                    current = wanted if wanted is None or isinstance(wanted, Phrases) else list(wanted)
                    commands = set(current or ())
                    rec = recogniser(current)
                    if ear is not None:
                        ear.feed(None)
                    ear = open_ear() if isinstance(current, Phrases) else None
                    yield "reset", ""
                    if isinstance(current, Phrases):
                        # The sentence began before we knew it was one: hear it again from its start.
                        data = ended + b"".join(spoken) + data
                        spoken.clear()
            if on_level is not None:
                on_level(_level(data))
            spoken.append(data)
            ended = b""
            if ear is not None:
                ear.feed(data)
            if rec.AcceptWaveform(data):
                ended = b"".join(spoken)
                spoken.clear()
                result = json.loads(rec.Result())
                if ear is not None:
                    text = result.get("text", "")
                    if text not in commands or text and ear.kind == SentenceEar.kind:
                        heard = ear.finish()
                        yield ear.kind, heard
                    else:
                        ear.feed(None)
                    ear = open_ear()
                if on_words is not None and current is not None:
                    words = [{"word": w["word"], "conf": round(w["conf"], 2)}
                             for w in result.get("result", []) if w["word"] in commands]
                    if words:
                        on_words(words)
                yield "final", clean(result.get("text", ""))
            else:
                # Yield every partial, repeats included: the tracker counts how long a
                # guess stays the same before acting on it.
                yield "partial", clean(json.loads(rec.PartialResult()).get("partial", ""))
