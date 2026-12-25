"""Train and run the player's own movement model, on the computer, from recorded clips.

Small and fast on purpose: PCA (the main ways the face changes) + a softmax classifier,
numpy only. It learns movements the 52 named blendshapes don't capture well, from
her own examples, and runs in well under a millisecond per frame.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .features import BLEND_NAMES, frame_to_arrays, frame_vector
from .signals import LEARNED_PREFIX

REST = "rest"


@dataclass
class MovementModel:
    classes: list[str]          # "rest" first, then movement names
    mean: np.ndarray
    std: np.ndarray
    components: np.ndarray      # k x d
    W: np.ndarray               # k x c
    b: np.ndarray               # c

    def proba(self, X: np.ndarray) -> np.ndarray:
        Z = ((X - self.mean) / self.std) @ self.components.T
        return _softmax(Z @ self.W + self.b)

    def scores_for(self, frame) -> dict[str, float]:
        """learned:<movement> -> probability, for one camera frame."""
        if frame.landmarks is None:
            return {}
        p = self.proba(frame_vector(*frame_to_arrays(frame))[None, :])[0]
        return {LEARNED_PREFIX + c: float(p[i]) for i, c in enumerate(self.classes) if c != REST}

    def save(self, path: str | Path) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(path, classes=np.array(self.classes), mean=self.mean, std=self.std,
                            components=self.components, W=self.W, b=self.b)

    @classmethod
    def load(cls, path: str | Path) -> MovementModel:
        d = np.load(path, allow_pickle=False)
        return cls([str(c) for c in d["classes"]], d["mean"], d["std"], d["components"], d["W"], d["b"])


def _softmax(z: np.ndarray) -> np.ndarray:
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def fit(X: np.ndarray, y: list[str], k: int = 24, l2: float = 1e-3, iters: int = 400, seed: int = 0) -> MovementModel:
    classes = [REST] + sorted(set(y) - {REST})
    idx = np.array([classes.index(v) for v in y])
    mean = X.mean(axis=0)
    std = X.std(axis=0) + 1e-3
    Xs = (X - mean) / std
    k = int(min(k, Xs.shape[0] - 1, Xs.shape[1]))
    _, _, vt = np.linalg.svd(Xs, full_matrices=False)
    comps = vt[:k].astype(np.float32)
    Z = Xs @ comps.T
    Z_scale = Z.std(axis=0) + 1e-6
    comps = comps / Z_scale[:, None]          # fold scaling into the components
    Z = Z / Z_scale
    n, c = Z.shape[0], len(classes)
    Y = np.eye(c)[idx]
    counts = Y.sum(axis=0)
    weights = (n / (c * np.maximum(counts, 1)))[idx]   # balance rest vs movements
    rng = np.random.default_rng(seed)
    W = rng.normal(0, 0.01, (Z.shape[1], c))
    b = np.zeros(c)
    lr, m_w, v_w, m_b, v_b = 0.05, 0, 0, 0, 0
    for step in range(1, iters + 1):   # Adam, full batch
        P = _softmax(Z @ W + b)
        G = (P - Y) * weights[:, None] / n
        gW = Z.T @ G + l2 * W
        gb = G.sum(axis=0)
        m_w = 0.9 * m_w + 0.1 * gW
        v_w = 0.999 * v_w + 0.001 * gW**2
        m_b = 0.9 * m_b + 0.1 * gb
        v_b = 0.999 * v_b + 0.001 * gb**2
        W -= lr * (m_w / (1 - 0.9**step)) / (np.sqrt(v_w / (1 - 0.999**step)) + 1e-8)
        b -= lr * (m_b / (1 - 0.9**step)) / (np.sqrt(v_b / (1 - 0.999**step)) + 1e-8)
    return MovementModel(classes, mean.astype(np.float32), std.astype(np.float32), comps, W.astype(np.float32), b.astype(np.float32))


# --- loading recorded sessions ------------------------------------------------------------

@dataclass
class ClipData:
    clip_id: str
    movement: str
    t: np.ndarray
    X: np.ndarray
    labels: list[str | None]
    windows: list[tuple[float, float]]   # windows used for the labels (after reaction shift)


def load_clips(session_dirs: list[Path]) -> list[ClipData]:
    from .features import REACTION_S, labels_for_clip

    clips = []
    for sdir in session_dirs:
        manifest = json.loads((sdir / "manifest.json").read_text(encoding="utf-8"))
        for clip in manifest["clips"]:
            data = np.load(sdir / clip["features"], allow_pickle=False)
            t, blend, head, lm, ok = data["t"], data["blend"], data["head"], data["landmarks"], data["face"]
            X = np.stack([frame_vector(blend[i], head[i], lm[i] if ok[i] else None) for i in range(len(t))]) \
                if len(t) else np.zeros((0, len(BLEND_NAMES) + 3 + 956), np.float32)
            windows = [tuple(w) for w in clip["cues"]]
            reaction = REACTION_S
            coach_path = sdir / (Path(clip["video"]).stem + ".coach.json")
            if coach_path.is_file():   # the coach saw when it really happened: use that
                seen = observed_windows(json.loads(coach_path.read_text(encoding="utf-8")))
                if seen is not None:
                    windows, reaction = seen, 0.0
            labels = labels_for_clip(t, windows, clip["movement"], reaction_s=reaction)
            labels = [lab if ok[i] else None for i, lab in enumerate(labels)]
            clips.append(ClipData(f"{sdir.name}/{clip['video']}", clip["movement"], t, X, labels,
                                  [(a + reaction, b + reaction) for a, b in windows]))
    return clips


def observed_windows(coach: dict) -> list[tuple[float, float]] | None:
    """When the coach says the movement actually started and stopped, if it said so for every cue."""
    out = []
    for cue in coach.get("cues", []):
        if cue.get("performed") and isinstance(cue.get("onset_s"), (int, float)) \
                and isinstance(cue.get("offset_s"), (int, float)) and cue["offset_s"] > cue["onset_s"]:
            out.append((float(cue["onset_s"]), float(cue["offset_s"])))
    return out or None


def _stack(clips: list[ClipData]) -> tuple[np.ndarray, list[str]]:
    X, y = [], []
    for c in clips:
        keep = [i for i, lab in enumerate(c.labels) if lab is not None]
        X.append(c.X[keep])
        y.extend(c.labels[i] for i in keep)
    return (np.concatenate(X) if X else np.zeros((0, 1))), y


# --- checking how well it works -----------------------------------------------------------

def events(p: np.ndarray, t: np.ndarray, on: float = 0.6, min_frames: int = 3) -> list[float]:
    """Times when a probability track turns on (held above `on` for min_frames)."""
    out, run = [], 0
    for i, v in enumerate(p):
        run = run + 1 if v >= on else 0
        if run == min_frames:
            out.append(float(t[i]))
    return out


def evaluate(clips: list[ClipData], folds: int = 5, **fit_args) -> dict:
    """Hold out whole clips, train on the rest, and count hits and false triggers.

    hit: the movement was detected during a cue window (+0.5 s). false trigger: any
    movement detected outside every cue window.
    """
    n = len(clips)
    folds = max(2, min(folds, n))
    result: dict[str, dict] = {}
    false_triggers, rest_seconds = 0, 0.0
    for f in range(folds):
        test = [c for i, c in enumerate(clips) if i % folds == f]
        train = [c for i, c in enumerate(clips) if i % folds != f]
        X, y = _stack(train)
        if len(set(y)) < 2:
            continue
        model = fit(X, y, **fit_args)
        for c in test:
            if c.movement not in model.classes or len(c.t) == 0:
                continue
            P = model.proba(c.X)
            col = model.classes.index(c.movement)
            hits = events(P[:, col], c.t)
            r = result.setdefault(c.movement, {"cues": 0, "hits": 0, "delays_s": []})
            for a, b in c.windows:
                r["cues"] += 1
                inside = [h for h in hits if a - 0.3 <= h <= b + 0.5]
                if inside:
                    r["hits"] += 1
                    r["delays_s"].append(round(inside[0] - a, 2))
            any_move = P[:, 1:].max(axis=1)
            for h in events(any_move, c.t):
                if not any(a - 0.3 <= h <= b + 0.8 for a, b in c.windows):
                    false_triggers += 1
            dur = float(c.t[-1] - c.t[0]) if len(c.t) > 1 else 0.0
            rest_seconds += max(0.0, dur - sum(b - a for a, b in c.windows))
    for r in result.values():
        r["hit_rate"] = round(r["hits"] / r["cues"], 2) if r["cues"] else 0.0
        r["median_delay_s"] = float(np.median(r["delays_s"])) if r["delays_s"] else None
        del r["delays_s"]
    return {
        "movements": result,
        "false_triggers_per_min": round(false_triggers / (rest_seconds / 60), 2) if rest_seconds else None,
    }


def train_from_sessions(session_dirs: list[Path], **fit_args) -> tuple[MovementModel, dict]:
    clips = load_clips(session_dirs)
    if not clips:
        raise ValueError("No recorded clips found. Run 'record' first.")
    movements = {c.movement for c in clips}
    report = evaluate(clips, **fit_args) if len(clips) >= 4 else {"movements": {}, "false_triggers_per_min": None}
    X, y = _stack(clips)
    if len(set(y)) < 2:
        raise ValueError("Need clips with both rest and movement frames. Record more clips.")
    model = fit(X, y, **fit_args)
    report["clips"] = len(clips)
    report["movements_trained"] = sorted(movements)
    return model, report
