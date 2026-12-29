"""--train: the player says each word a few times; we measure how well it is recognised,
tune the waiting time to their voice, and keep the recordings for a personal model later.

Vosk's small model can't be retrained in minutes, so "training" here means calibrating:
how long the recogniser's first guess stays wrong for this voice (-> confirm_ms), and
which words it mixes up (-> suggested extra words). Recordings are saved so a
personal model can be trained from them in a later stage.
"""

from __future__ import annotations

import json
import queue
import time
import wave
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from .config import Config
from .settings import set_value
from .wordlist import TALK, UNKNOWN, grammar, mark_talk

BLOCK_MS = 100
MIN_CONFIRM_MS = 150    # shorter waits pressed the wrong button about twice as often in tests


@dataclass
class Sample:
    target: str
    final: str          # what Vosk settled on ("" if nothing)
    correct: bool
    first_guess: str    # first word Vosk guessed while the word was being said
    wrong_ms: int       # how long the early guess was wrong before it became right


def analyse(target: str, partials: list[str], final: str) -> Sample:
    """`partials` = the partial text after each 100 ms block, in order."""
    final_words = [w for w in final.split() if w not in (UNKNOWN, TALK)]
    guesses = []
    for text in partials:
        words = [w for w in text.split() if w not in (UNKNOWN, TALK)]
        if words:
            guesses.append(words[0])
    wrong = 0
    for g in guesses:
        if g == target:
            break
        wrong += 1
    return Sample(
        target=target,
        final=" ".join(final_words),
        correct=target in final_words,
        first_guess=guesses[0] if guesses else "",
        wrong_ms=wrong * BLOCK_MS if target in guesses else (len(guesses) * BLOCK_MS),
    )


def recommend_confirm_ms(samples: list[Sample]) -> int:
    """Long enough to outlast the early wrong guesses we saw on correct words, within 150-600 ms."""
    waits = [s.wrong_ms for s in samples if s.correct and s.first_guess and s.first_guess != s.target]
    if not waits:
        return MIN_CONFIRM_MS
    longest = max(waits)
    return int(min(600, max(MIN_CONFIRM_MS, ((longest + 99) // 100) * 100 + 100)))


def summarise(samples: list[Sample]) -> tuple[list[str], list[str]]:
    """Returns (report lines, words that need an easier alternative)."""
    lines, weak = [], []
    by_word: dict[str, list[Sample]] = {}
    for s in samples:
        by_word.setdefault(s.target, []).append(s)
    lines.append(f"{'word':<10}{'right':>8}{'early guess wrong':>20}   heard instead")
    for word, ss in by_word.items():
        right = sum(s.correct for s in ss)
        early = sum(1 for s in ss if s.first_guess and s.first_guess != word)
        instead = Counter(s.final or "(nothing)" for s in ss if not s.correct)
        lines.append(f"{word:<10}{f'{right}/{len(ss)}':>8}{f'{early}/{len(ss)}':>20}   "
                     + (", ".join(f"{w} x{n}" for w, n in instead.most_common()) or "-"))
        if right / len(ss) < 0.8:
            weak.append(word)
    return lines, weak


def default_words(cfg: Config) -> list[str]:
    main, seen = [], set()
    for word, button in cfg.buttons.items():  # button words come before aliases
        if button not in seen:
            main.append(word)
            seen.add(button)
    stop = "stop" if "stop" in cfg.stop_words else sorted(cfg.stop_words)[0]
    extra = [w for w in (cfg.hold_word, cfg.step_word, cfg.repeat_word) if w] + [stop]
    extra += list(cfg.combos)
    return main + extra


# Pacing (Daniel 22 Dec: "It's fast, 25% slower"; "right right right PAUSE left"):
TAKE_GAP_S = 0.5       # between two takes of the same word (was 0.4 s: 25% slower)
PREVIEW_S = 2.0        # before each new word: show it ("Get ready: left") without listening


def record_samples(cfg: Config, model_path: str, mic, rec_dir: Path, words: list[str], rounds: int,
                   on_prompt=lambda word, n, rounds: None, on_result=lambda sample, n: None,
                   should_stop=lambda: False, on_preview=lambda word: None) -> list[Sample]:
    """Ask for each word `rounds` times; returns what was recognised. Saves each take as a WAV.
    Each new word is shown first for PREVIEW_S (a pause; nothing is recorded), then its takes."""
    import sounddevice as sd
    from vosk import KaldiRecognizer, Model, SetLogLevel

    SetLogLevel(-1)
    if not Path(model_path).is_dir():
        raise FileNotFoundError(f"Speech model not found at '{model_path}'.")
    rec = KaldiRecognizer(Model(str(model_path)), cfg.sample_rate, grammar(cfg.vocabulary))
    rec_dir.mkdir(parents=True, exist_ok=True)
    audio: queue.Queue[bytes] = queue.Queue()

    def on_audio(indata, frames, time_info, status):
        audio.put(bytes(indata))

    samples: list[Sample] = []
    commands = set(cfg.vocabulary)
    with sd.RawInputStream(samplerate=cfg.sample_rate, blocksize=cfg.sample_rate * BLOCK_MS // 1000,
                           device=mic, dtype="int16", channels=1, callback=on_audio):
        for word in words:
            if should_stop():
                return samples
            on_preview(word)
            end = time.time() + PREVIEW_S
            while time.time() < end and not should_stop():
                time.sleep(0.1)
            for n in range(1, rounds + 1):
                if should_stop():
                    return samples
                time.sleep(TAKE_GAP_S)
                while not audio.empty():
                    audio.get_nowait()
                rec.Reset()
                on_prompt(word, n, rounds)
                partials, chunks, final = [], [], ""
                started = None
                deadline = time.time() + 6
                while time.time() < deadline and not should_stop():
                    try:
                        data = audio.get(timeout=0.5)
                    except queue.Empty:
                        continue
                    chunks.append(data)
                    if rec.AcceptWaveform(data):
                        final = mark_talk(json.loads(rec.Result()).get("text", ""), commands)
                        if final.strip():
                            break
                    else:
                        p = mark_talk(json.loads(rec.PartialResult()).get("partial", ""), commands)
                        if p.strip() and started is None:
                            started = len(chunks)
                        if started is not None:
                            partials.append(p)
                if not final.strip():
                    final = mark_talk(json.loads(rec.FinalResult()).get("text", ""), commands)
                s = analyse(word, partials, final)
                samples.append(s)
                on_result(s, n)
                with wave.open(str(rec_dir / f"{word}_{n}.wav"), "wb") as w:
                    w.setnchannels(1)
                    w.setsampwidth(2)
                    w.setframerate(cfg.sample_rate)
                    w.writeframes(b"".join(chunks))
    return samples


def training_dir(settings_file: Path) -> Path:
    return settings_file.parent / "training" / datetime.now().strftime("%Y-%m-%d_%H%M%S")


def run_training(cfg: Config, model_path: str, mic, settings_file: Path, rounds: int = 5,
                 words: list[str] | None = None) -> int:
    if not Path(model_path).is_dir():
        print(f"Speech model not found at '{model_path}'.")
        return 4
    words = words or default_words(cfg)
    unknown = [w for w in words if w not in cfg.vocabulary]
    if unknown:
        print(f"Not in the word list: {', '.join(unknown)}")
        return 2

    rec_dir = training_dir(settings_file)
    print(f"Training: {len(words)} words, {rounds} times each. Say each word when asked, at a normal volume.")
    print("Ctrl+C stops early and keeps what was recorded.\n")
    samples: list[Sample] = []

    def prompt(word, n, total):
        print(f"  Say  \"{word.upper()}\"   ({n}/{total}) ... ", end="", flush=True)

    def result(s, n):
        samples.append(s)
        print("OK" if s.correct else f"heard \"{s.final or 'nothing'}\"")

    try:
        record_samples(cfg, model_path, mic, rec_dir, words, rounds, prompt, result)
    except KeyboardInterrupt:
        print("\nStopped early.")

    if not samples:
        return 1
    lines, weak = summarise(samples)
    confirm = recommend_confirm_ms(samples)
    set_value(settings_file, "settings", "confirm_ms", str(confirm))
    lines += ["", f"Set confirm_ms = {confirm} in your settings file (waits out early wrong guesses for your voice)."]
    if weak:
        lines.append("Often misheard: " + ", ".join(weak) + ". Add an easier extra word for each under [aliases],")
        lines.append('for example  press = "a"  or  cancel = "b", then run --train again with --words to check it.')
    lines.append(f"Recordings kept in {rec_dir}")
    report = "\n".join(lines)
    rec_dir.mkdir(parents=True, exist_ok=True)
    (rec_dir / "report.txt").write_text(report + "\n", encoding="utf-8")
    print("\n" + report)
    return 0
