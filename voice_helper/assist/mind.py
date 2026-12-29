"""Better ears and a better understanding, for AI Assist sentences only.

  ear     a speech engine that knows ordinary English (Zipformer GigaSpeech), told our words for each sentence
  reader  a small language model (SmolLM2 135M) taught to turn a sentence into steps: "throw pot left -"

Button words never come here: the app's own recogniser hears those. Both run in low-priority programs of
their own, for the same reasons as the vision models (brain.py), and two rather than one because each
brings its own version of the same runtime library, which Windows can't load side by side.
Their files are not part of the app's download, see files.py. Without them AI Assist works as before.
"""

from __future__ import annotations

import json
import os
import re
import struct
import sys
import threading
import time
import wave
from collections.abc import Callable
from pathlib import Path

import numpy as np

from .brain import BrainGone, Helper, send

EAR, READER = "--ai-ear", "--ai-reader"
HEARING = ("encoder.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt", "pieces.txt")
READING = ("sentences.onnx", "sentences.json")
RATE = 16000
OUR_WORDS = 1.5         # how much our own words are preferred
LONGEST = 60            # word pieces in an answer
SURE = 0.8              # the reader's least certain piece must be at least this certain


def _threads() -> int:
    return max(1, min(2, (os.cpu_count() or 2) // 2))


# ---- the models, in their own programs --------------------------------------------------------
class EarModel:
    def __init__(self, folder: str | Path):
        import sherpa_onnx
        encoder, decoder, joiner, tokens, pieces = (str(Path(folder) / f) for f in HEARING)
        self._rec = sherpa_onnx.OfflineRecognizer.from_transducer(
            encoder=encoder, decoder=decoder, joiner=joiner, tokens=tokens, num_threads=_threads(), sample_rate=RATE,
            decoding_method="modified_beam_search", hotwords_score=OUR_WORDS, modeling_unit="bpe", bpe_vocab=pieces)

    def hear(self, sound: np.ndarray, rate: int, words: list[str]) -> str:
        """sound: 16-bit. words: what is likely to be said."""
        ours = "/".join(re.sub(r"[^A-Z ]", "", w.upper()) for w in words)
        stream = self._rec.create_stream(hotwords=ours) if ours else self._rec.create_stream()
        stream.accept_waveform(rate, sound.astype(np.float32) / 32768)
        self._rec.decode_stream(stream)
        return stream.result.text.lower().strip()


class ReaderModel:
    def __init__(self, folder: str | Path):
        import onnxruntime as ort
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = _threads()
        opt.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self._net = ort.InferenceSession(str(Path(folder) / READING[0]), opt, providers=["CPUExecutionProvider"])
        words = json.loads((Path(folder) / READING[1]).read_text(encoding="utf-8"))
        self._pieces: list[str] = words["pieces"]           # number 0 ends an answer
        self._number = {p: i for i, p in enumerate(self._pieces)}
        self._rank = {tuple(m.split(" ")): i for i, m in enumerate(words["merges"])}
        layers, two, one, heads, _, size = self._net.get_inputs()[1].shape
        self._nothing = np.zeros((layers, two, one, heads, 0, size), np.float32)

    def _cut(self, text: str) -> list[int]:
        """Into word pieces, the way the model learned them (byte pair encoding)."""
        out: list[int] = []
        for word in re.findall(r" ?[a-z]+| ?[^\sa-z]+|\s", text):
            parts = list(word.replace(" ", "Ġ").replace("\n", "Ċ"))
            while len(parts) > 1:
                rank, i = min((self._rank.get(pair, len(self._rank)), i) for i, pair in enumerate(zip(parts, parts[1:])))
                if rank == len(self._rank):
                    break
                parts[i:i + 2] = [parts[i] + parts[i + 1]]
            out += [self._number[p] for p in parts if p in self._number]
        return out

    def read(self, text: str) -> tuple[str, float]:
        """The steps as the model writes them, and how sure it is of the piece it doubts most."""
        ids, memory, out, sure = self._cut(plain(text) + "\n=>"), self._nothing, [], 1.0
        while len(out) < LONGEST:
            scores, memory = self._net.run(None, {"ids": np.array([ids], np.int64), "past": memory})
            best = int(scores.argmax())
            sure = min(sure, float(1 / np.exp(scores - scores.max()).sum()))
            if best == 0:
                return "".join(self._pieces[i] for i in out).replace("Ġ", " ").strip(), sure
            out.append(best)
            ids = [best]
        return "", 0.0                  # it never came to an end


def plain(text: str) -> str:
    return " ".join(re.sub(r"[^a-z ]", "", text.lower().replace("-", " ")).split())


def serve_ear(folder: str) -> None:
    model = EarModel(folder)
    model.hear(np.zeros(RATE, np.int16), RATE, ["go"])      # the first time is slow: get it over with
    _serve(lambda ask, data: {"text": model.hear(np.frombuffer(data, np.int16), ask["rate"], ask["words"])})


def serve_reader(folder: str) -> None:
    model = ReaderModel(folder)
    model.read("open the door")
    _serve(lambda ask, data: dict(zip(("steps", "sure"), model.read(ask["text"]))))


def _serve(answer: Callable[[dict, bytes], dict]) -> None:
    source, sink = sys.stdin.buffer, sys.stdout.buffer
    send(sink, {"ready": True})
    while len(head := source.read(8)) == 8:
        a, b = struct.unpack("<II", head)
        ask, data = source.read(a), source.read(b)
        if len(ask) < a or len(data) < b:
            return
        send(sink, answer(json.loads(ask), data))


def _packed(ask: dict, data: bytes = b"") -> bytes:
    raw = json.dumps(ask).encode()
    return struct.pack("<II", len(raw), len(data)) + raw + data


# ---- the app's side ---------------------------------------------------------------------------
class Mind:
    """Starts the two programs in the background and asks them. None as an answer: do without."""

    def __init__(self, folder: Path, log: Callable[..., None] = lambda *a, **k: None):
        self.folder = folder
        self._log = log
        self._helpers: dict[str, Helper] = {}
        self._starting = threading.Lock()
        self._closed = False

    def have(self, files: tuple[str, ...]) -> bool:
        return all((self.folder / f).is_file() for f in files)

    def start(self, reader: bool = True) -> None:
        """Returns at once; the programs need a few seconds. reader: for games it was taught."""
        threading.Thread(target=self._start, args=(reader,), daemon=True, name="assist-mind").start()

    def _start(self, reader: bool) -> None:
        with self._starting:
            for flag, files, wanted in ((EAR, HEARING, True), (READER, READING, reader)):
                old = self._helpers.get(flag)
                if self._closed or not wanted or old is not None and old.alive or not self.have(files):
                    continue
                began = time.monotonic()
                try:
                    self._helpers[flag] = Helper(flag, self.folder)
                    self._log("assist_mind", part=flag, ready_s=round(time.monotonic() - began, 2))
                except (BrainGone, OSError) as exc:
                    self._log("assist_mind", part=flag, error=repr(exc))
            if self._closed:
                self._kill()

    @property
    def hears(self) -> bool:
        return self._ready(EAR)

    @property
    def reads(self) -> bool:
        return self._ready(READER)

    def _ready(self, flag: str) -> bool:
        helper = self._helpers.get(flag)
        return helper is not None and helper.alive

    def hear(self, sound: bytes, rate: int, words: list[str]) -> str | None:
        answer = self._ask(EAR, _packed({"rate": rate, "words": words}, sound))
        return None if answer is None else answer["text"]

    def read(self, text: str) -> tuple[str, float] | None:
        answer = self._ask(READER, _packed({"text": text}))
        return None if answer is None else (answer["steps"], answer["sure"])

    def _ask(self, flag: str, question: bytes) -> dict | None:
        helper = self._helpers.get(flag)
        if helper is None or not helper.alive:
            return None
        began = time.monotonic()
        try:
            answer = helper.ask(question)
        except BrainGone:
            self._log("assist_mind", part=flag, error="stopped")
            return None
        self._log("assist_mind", part=flag, took_ms=round((time.monotonic() - began) * 1000), answer=answer)
        return answer

    def rest(self) -> None:
        """This game doesn't need them: gives their memory back."""
        if self._helpers:
            threading.Thread(target=self._rest, daemon=True).start()

    def _rest(self) -> None:
        with self._starting:
            self._kill()

    def close(self) -> None:
        self._closed = True
        self._kill()

    def _kill(self) -> None:
        for helper in list(self._helpers.values()):
            helper.close()
        self._helpers.clear()


def check(folder: str = "", recording: str = "") -> int:
    """--ai-sentence folder sound.wav: both programs on one 16-bit recording, exactly as the app uses them.
    Without the two: only whether the speech library is in this build and loads."""
    if not folder:
        import sherpa_onnx
        print(f"[OK] AI Assist hearing: {sherpa_onnx.OfflineRecognizer.__name__}", flush=True)
        return 0
    from .speech import likely_words
    with wave.open(recording) as f:
        sound, rate = f.readframes(f.getnframes()), f.getframerate()
    mind = Mind(Path(folder), lambda kind, **k: print(k, flush=True))
    mind._start(True)
    heard = mind.hear(sound, rate, likely_words("assist", True))
    steps = mind.read(heard.replace("assist", "", 1)) if heard else None
    mind.close()
    print(f"HEARD {heard}\nSTEPS {steps}", flush=True)
    return 0 if heard and steps else 1
