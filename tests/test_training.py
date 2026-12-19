import json

import numpy as np
import pytest

from face_helper.coach import build_prompt, parse_reply, summarise
from face_helper.features import (
    BLEND_NAMES, NUM_LANDMARKS, clip_length, cue_windows, frame_vector, labels_for_clip, normalise_landmarks,
)
from face_helper.learn import MovementModel, events, load_clips, observed_windows, train_from_sessions
from face_helper.mapping import parse_mapping
from face_helper.signals import Frame

RNG = np.random.default_rng(1)
BASE_LM = RNG.uniform(0.3, 0.7, (NUM_LANDMARKS, 3)).astype(np.float32)
BASE_LM[33, :2] = (0.4, 0.45)
BASE_LM[263, :2] = (0.6, 0.45)
TWITCH = list(range(61, 70))  # landmarks that move for the "twitch" movement


def test_cue_windows_follow_schedule():
    assert cue_windows() == [(2.0, 3.5), (5.5, 7.0)]
    assert clip_length() == 9.0


def test_labels_shift_for_reaction_and_skip_edges():
    t = np.array([0.5, 2.2, 2.5, 3.0, 3.9, 4.5])
    labels = labels_for_clip(t, [(2.0, 3.5)], "twitch", reaction_s=0.35, guard_s=0.25)
    assert labels == ["rest", None, None, "twitch", None, "rest"]


def test_normalise_landmarks_ignores_position_size_and_roll():
    a = normalise_landmarks(BASE_LM)
    moved = BASE_LM.copy()
    moved[:, :2] = (moved[:, :2] - 0.5) * 1.7 + 0.2   # bigger and shifted
    assert np.allclose(normalise_landmarks(moved), a, atol=1e-4)
    theta = np.radians(20)
    rot = np.array([[np.cos(theta), -np.sin(theta)], [np.sin(theta), np.cos(theta)]])
    rolled = BASE_LM.copy()
    rolled[:, :2] = (BASE_LM[:, :2] - 0.5) @ rot.T + 0.5
    assert np.allclose(normalise_landmarks(rolled), a, atol=1e-4)


def test_frame_vector_size():
    v = frame_vector(np.zeros(len(BLEND_NAMES)), np.zeros(3), BASE_LM)
    assert v.shape == (len(BLEND_NAMES) + 3 + 956,)


def _fake_session(folder, movements=("twitch", "brow"), clips_each=3, fps=30):
    folder.mkdir(parents=True)
    manifest = {"player": "p", "created": "now", "clips": []}
    n = 0
    for _ in range(clips_each):
        for move in movements:
            n += 1
            t = np.arange(0, 9.0, 1 / fps, dtype=np.float32)
            lm = np.repeat(BASE_LM[None], len(t), axis=0) + RNG.normal(0, 0.0008, (len(t), NUM_LANDMARKS, 3))
            blend = np.abs(RNG.normal(0, 0.02, (len(t), len(BLEND_NAMES))))
            for a, b in cue_windows():
                on = (t >= a + 0.4) & (t <= b + 0.3)
                if move == "twitch":   # tiny landmark shift only, no blendshape change
                    lm[np.ix_(on, TWITCH, [1])] -= 0.006
                else:
                    blend[on, BLEND_NAMES.index("browInnerUp")] += 0.5
            name = f"clip_{n:03d}"
            np.savez_compressed(folder / f"{name}.npz", t=t, blend=blend.astype(np.float32),
                                head=np.zeros((len(t), 3), np.float32), landmarks=lm.astype(np.float16),
                                face=np.ones(len(t), bool))
            manifest["clips"].append({"video": f"{name}.mp4", "features": f"{name}.npz", "movement": move,
                                      "prompt": move, "cues": [list(w) for w in cue_windows()], "duration_s": 9.0})
    (folder / "manifest.json").write_text(json.dumps(manifest))
    return folder


def test_training_learns_a_tiny_landmark_movement(tmp_path):
    session = _fake_session(tmp_path / "s1")
    model, report = train_from_sessions([session])
    assert set(model.classes) == {"rest", "twitch", "brow"}
    assert report["movements"]["twitch"]["hit_rate"] >= 0.8
    assert report["movements"]["brow"]["hit_rate"] >= 0.8
    assert report["false_triggers_per_min"] is not None and report["false_triggers_per_min"] < 3
    model.save(tmp_path / "m.npz")
    loaded = MovementModel.load(tmp_path / "m.npz")
    lm = BASE_LM.copy()
    lm[TWITCH, 1] -= 0.006
    f = Frame(t=0, scores={}, landmarks=lm)
    scores = loaded.scores_for(f)
    assert scores["learned:twitch"] > 0.6
    assert loaded.scores_for(Frame(t=0)) == {}


def test_coach_timings_replace_cue_guesses(tmp_path):
    session = _fake_session(tmp_path / "s1", movements=("twitch",), clips_each=1)
    (session / "clip_001.coach.json").write_text(json.dumps(
        {"cues": [{"performed": True, "onset_s": 2.4, "offset_s": 3.8}, {"performed": True, "onset_s": 5.9, "offset_s": 7.3}]}))
    clip = load_clips([session])[0]
    assert clip.windows == [(2.4, 3.8), (5.9, 7.3)]


def test_observed_windows_needs_times():
    assert observed_windows({"cues": [{"performed": False}]}) is None
    assert observed_windows({"cues": [{"performed": True, "onset_s": 1, "offset_s": 2}]}) == [(1.0, 2.0)]


def test_events():
    t = np.arange(10) / 10
    p = np.array([0, .7, .7, .7, .7, 0, .9, .9, 0, 0])
    assert events(p, t) == [0.3]


def test_coach_prompt_and_reply():
    clip = {"movement": "twitch", "prompt": "Twitch your left cheek", "cues": [[2, 3.5], [5.5, 7]], "duration_s": 9}
    text = build_prompt(clip)
    assert "Twitch your left cheek" in text and "2.0-3.5" in text
    reply = parse_reply('Here you go:\n```json\n{"cues": [{"cue": 1, "performed": true}], "reliability": "high"}\n```')
    assert reply["reliability"] == "high"
    with pytest.raises(ValueError):
        parse_reply("no json here")


def test_coach_summary():
    manifest = {"player": "p", "created": "today", "clips": [
        {"video": "clip_001.mp4", "movement": "twitch", "cues": [[2, 3.5], [5.5, 7]]}]}
    reviews = {"clip_001.mp4": {"cues": [{"performed": True, "onset_s": 2.5}, {"performed": False}],
                                "micro_patterns": [{"region": "left cheek", "description": "small lift"}],
                                "reliability": "medium", "suggestions": ["Try a longer hold"]}}
    md = summarise(manifest, reviews)
    assert "Done on 1 of 2 cues" in md and "0.5 s after" in md and "left cheek" in md


def test_learned_signal_in_mapping():
    m = parse_mapping({"gestures": {"g": {"signal": "learned:cheek_twitch", "button": "A"}}})
    assert m.gestures["g"].signal == "learned:cheek_twitch"


def test_recorder_writes_clip(tmp_path):
    pytest.importorskip("cv2")
    pytest.importorskip("imageio_ffmpeg")
    from face_helper.clips import Movement, SessionRecorder
    rec = SessionRecorder(tmp_path / "s", "p", fps=30)
    rec.start_clip(Movement("twitch", "Twitch"))
    img = np.zeros((120, 160, 3), np.uint8)
    for i in range(20):
        rec.on_image(img, Frame(t=i, scores={"jawOpen": 0.2}, landmarks=BASE_LM) if i % 2 else None)
    entry = rec.finish_clip(None)
    assert (tmp_path / "s" / entry["video"]).stat().st_size > 0
    data = np.load(tmp_path / "s" / entry["features"])
    assert data["landmarks"].shape == (20, NUM_LANDMARKS, 3) and data["face"].sum() == 10
    assert json.loads((tmp_path / "s" / "manifest.json").read_text())["clips"][0]["movement"] == "twitch"
