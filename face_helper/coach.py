"""Optional cloud coach: GPT-6.3 Astra watches and listens to the recorded training clips.

Only recorded clips are sent, never the live camera, and only when asked with
`coach`. Live play always stays on the computer. For each clip the coach reports
whether and when the movement happened, which small face patterns it saw, movements
during rest, signs of tiredness, and what to try next. Those timings also sharpen the
labels used to train the player's own model (see learn.py).

API: OpenAI Responses API with the server-side video_read tool, which needs an MP4
uploaded through the Files API (purpose "user_data"). Needs OPENAI_API_KEY.
"""

from __future__ import annotations

import json
import os
import re
import statistics
from pathlib import Path

DEFAULT_MODEL = "gpt-6.3-astra"

PROMPT = """You are helping set up a hands-free game controller for a player with very limited \
movement. The camera faces the player. In this {duration:.0f}-second clip the player was asked to \
make this movement: "{prompt}" (name: {movement}). The screen asked for it during these windows, in \
seconds from the start: {cues}. The rest of the time they were asked to relax. People usually start \
a little after each cue. The clip also has the microphone sound.

Watch closely for small movements (mouth corners, lips, jaw, cheeks, eyebrows, eyelids, nose, head). \
Answer with JSON only, no other text, in exactly this shape:
{{
  "cues": [{{"cue": 1, "performed": true, "onset_s": 2.4, "offset_s": 3.6, "confidence": 0.9}}],
  "micro_patterns": [{{"region": "left mouth corner", "description": "...", "consistent": true}}],
  "unintended_movements": [{{"time_s": 0.8, "description": "..."}}],
  "fatigue_or_effort": "...",
  "audio_notes": "...",
  "reliability": "high | medium | low",
  "suggestions": ["..."]
}}
One entry in "cues" per window, in order. Use null for times you cannot see. \
Describe only what is visible or audible; do not guess at feelings or intentions."""


def build_prompt(clip: dict) -> str:
    cues = ", ".join(f"{a:.1f}-{b:.1f}" for a, b in clip["cues"])
    return PROMPT.format(duration=clip.get("duration_s", 9), prompt=clip["prompt"],
                         movement=clip["movement"], cues=cues)


def parse_reply(text: str) -> dict:
    """The coach's JSON, even if it wrapped it in a code block or added a sentence."""
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("The coach did not answer with JSON.")
    data = json.loads(m.group(0))
    if not isinstance(data.get("cues", []), list):
        raise ValueError("The coach's JSON has no list of cues.")
    return data


def make_client():
    if not os.environ.get("OPENAI_API_KEY"):
        raise RuntimeError("Set OPENAI_API_KEY first (an OpenAI API key with access to GPT-6.3 Astra).")
    try:
        from openai import OpenAI
    except ImportError as exc:
        raise RuntimeError("The coach needs the 'openai' package: pip install openai") from exc
    return OpenAI()


def review_clip(client, video: Path, clip: dict, model: str = DEFAULT_MODEL) -> dict:
    uploaded = client.files.create(file=open(video, "rb"), purpose="user_data")
    try:
        response = client.responses.create(
            model=model,
            tools=[{"type": "video_read", "execution": "server"}],
            input=[{
                "role": "user",
                "content": [
                    {"type": "input_video_reference", "execution": "server", "file_id": uploaded.id},
                    {"type": "input_text", "text": build_prompt(clip)},
                ],
            }],
        )
        return parse_reply(response.output_text)
    finally:
        try:
            client.files.delete(uploaded.id)  # don't leave the player's video on the server
        except Exception:
            pass


def summarise(manifest: dict, reviews: dict[str, dict]) -> str:
    """Markdown summary per movement, from all reviewed clips of a session."""
    by_move: dict[str, list[tuple[dict, dict]]] = {}
    for clip in manifest["clips"]:
        if clip["video"] in reviews:
            by_move.setdefault(clip["movement"], []).append((clip, reviews[clip["video"]]))
    lines = [f"# Coach report: {manifest['player']}, session {manifest['created']}", ""]
    for move, items in by_move.items():
        cues = [c for _, r in items for c in r.get("cues", [])]
        done = [c for c in cues if c.get("performed")]
        delays = []
        for clip, r in items:
            for i, c in enumerate(r.get("cues", [])):
                if c.get("performed") and isinstance(c.get("onset_s"), (int, float)) and i < len(clip["cues"]):
                    delays.append(c["onset_s"] - clip["cues"][i][0])
        rel = [r.get("reliability", "?") for _, r in items]
        lines += [f"## {move}", "",
                  f"- Done on {len(done)} of {len(cues)} cues" +
                  (f", typically {statistics.median(delays):.1f} s after the cue" if delays else ""),
                  f"- Coach's reliability per clip: {', '.join(rel)}"]
        patterns = {p.get("region", "?") + ": " + p.get("description", "")
                    for _, r in items for p in r.get("micro_patterns", [])}
        if patterns:
            lines.append("- Patterns seen: " + "; ".join(sorted(patterns)))
        extra = [f"{clip['video']} at {u.get('time_s')} s: {u.get('description', '')}"
                 for clip, r in items for u in r.get("unintended_movements", [])]
        if extra:
            lines.append("- Movement during rest: " + "; ".join(extra))
        effort = {r.get("fatigue_or_effort", "") for _, r in items} - {""}
        if effort:
            lines.append("- Effort and tiredness: " + " / ".join(sorted(effort)))
        tips = {s for _, r in items for s in r.get("suggestions", [])}
        if tips:
            lines.append("- Suggestions: " + " ".join(f"({i}) {s}" for i, s in enumerate(sorted(tips), 1)))
        lines.append("")
    return "\n".join(lines)


def coach_session(session: Path, client, model: str = DEFAULT_MODEL, say=print, redo: bool = False) -> Path:
    manifest = json.loads((session / "manifest.json").read_text(encoding="utf-8"))
    reviews = {}
    for clip in manifest["clips"]:
        out = session / (Path(clip["video"]).stem + ".coach.json")
        if out.is_file() and not redo:
            reviews[clip["video"]] = json.loads(out.read_text(encoding="utf-8"))
            continue
        video = session / clip["video"]
        if not video.is_file():
            say(f"  {clip['video']}: no video file, skipped")
            continue
        say(f"  Reviewing {clip['video']} ({clip['movement']})...")
        try:
            review = review_clip(client, video, clip, model)
        except Exception as exc:
            say(f"    failed: {exc}")
            continue
        out.write_text(json.dumps(review, indent=2), encoding="utf-8")
        reviews[clip["video"]] = review
    report = session / "coach_report.md"
    report.write_text(summarise(manifest, reviews), encoding="utf-8")
    return report
