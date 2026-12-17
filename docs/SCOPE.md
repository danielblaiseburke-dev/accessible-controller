# Scope of work (draft v0.1, 2026-12-16)

The living version of this document is a Claude Doc in the project; this copy tracks it in the repo.

## Goal
Let a player with little or no hand use play PC and console games using only their voice.

## Core features
1. Offline, low-latency command recognition (target under 200 ms) with a small per-game vocabulary.
2. Discrete actions: press, hold, release, double-tap, macros.
3. Continuous control modes for sticks and triggers ("walk forward" ... "stop", "look left").
4. Shareable game profiles, switchable by voice.
5. Overlay and audio feedback, with "undo" and "release all" safety words.
6. Wake word and mute word so normal talking does not trigger inputs.

## Output targets
| Target | Path | Phase |
|---|---|---|
| Windows PC | Virtual Xbox 360 controller (ViGEmBus via vgamepad), keyboard/mouse fallback | 1 |
| Switch | Raspberry Pi Pico (RP2040) USB HID gamepad bridge | 3 |
| Xbox | Bridge into the Xbox Adaptive Controller | 3 |
| PS5 | Bridge into the PlayStation Access controller | 4 |
| Linux / macOS | uinput / hardware bridge | 4 |

## Proposed stack
Python MVP; Vosk (grammar-constrained) for speech, benchmark whisper.cpp and Picovoice; vgamepad for output; RP2040 + TinyUSB or GP2040-CE for the bridge.

## Out of scope for now
Cloud speech, eye/head tracking, anti-cheat guarantees, bypassing console controller authentication.

## Risks
ViGEmBus is end-of-life; speech latency; recognition accuracy across voices and noise; anti-cheat; cost of adaptive console hardware.
