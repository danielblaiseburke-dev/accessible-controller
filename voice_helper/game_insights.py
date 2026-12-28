"""Game research and combo recommendations, made for this player's own setup.

When a game is picked, a background job gathers what is known about the game's controls and
the parts that are hard on a controller (holds, fast presses, timing, several buttons at
once). It combines that with how this player plays: voice only or voice + face, which face
movements are calibrated, the words already in use and the combos already made. The result is
a short list of challenges and recommended combos, each with a reason, ready to add with one
tap.

Sources, best first: the game's own controls screens the player confirmed (the picture section in Controls and the
controls library), then a researcher model. Claude (paid) searches the web; Groq (free) uses
what its model knows. Without a key, a basic list is made on this computer from the learned
controls alone. Like the controls library, this is context only: nothing is pressed until
the player adds a combo and says its word.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
from pathlib import Path

from .config import ConfigError, VALID_BUTTONS
from .controls_library import library_key
from .controls_reader import MODEL, PROVIDERS, WORD_RE, _json_from, _special_words

BUTTON_IDS = sorted(VALID_BUTTONS)
MAX_RECS = 8
CLIP_RE = re.compile(r"@([\w.-]{1,40})/(\d{15,22})")
CLIP_URL_RE = re.compile(r"https://(?:www\.)?tiktok\.com/@([\w.-]{1,40})/video/(\d{15,22})")

SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "challenges": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "title": {"type": "string"}, "why": {"type": "string"},
                "tip": {"type": "string"}, "context": {"type": "string"},
            },
            "required": ["title", "why", "tip", "context"],
            "additionalProperties": False,
        }},
        "recommendations": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "word": {"type": "string"},
                "does": {"type": "string"},
                "mode": {"type": "string", "enum": ["tap", "hold", "sequence"]},
                "buttons": {"type": "array", "items": {"type": "string", "enum": BUTTON_IDS}},
                "steps": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"buttons": {"type": "array", "items": {"type": "string", "enum": BUTTON_IDS}},
                                   "ms": {"type": "integer"}},
                    "required": ["buttons", "ms"], "additionalProperties": False}},
                "context": {"type": "string"},
                "why": {"type": "string"},
                "video": {"type": "string"},
                "clip": {"type": "string"},
            },
            "required": ["word", "does", "mode", "buttons", "steps", "context", "why", "video", "clip"],
            "additionalProperties": False,
        }},
        "groups": {"type": "array", "items": {"type": "string"}},
        "sources": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "challenges", "recommendations", "groups", "sources"],
    "additionalProperties": False,
}

SYSTEM = """You help set up an accessibility controller app for one player who can't use their hands. \
They play by voice: each spoken word presses a button, and a "combo" word presses several buttons together \
(tap), holds them until the player says stop (hold), or plays timed steps (sequence). Some players also use \
face movements and head tilt, which the request describes.

Research the game named in the request: its controls on the stated platform, and the moments that are hard to \
do this way, such as holding one button while pressing another, fast or repeated presses, timing windows, \
aiming, and anything needing two or more buttons at once. Prefer the game's real controls; the request lists \
the ones the player has already confirmed from the game's own controls screen, which win over anything else.

Return:
- "summary": two sentences on what the game asks of a controller.
- "challenges": up to 6 hard parts. "why" says what makes it hard for THIS player's setup, "tip" says how to \
get through it with this app (a combo, a hold word, slowing down, a face movement they already have).
- "recommendations": up to 8 combos that would help this player most. Use only real controls of this game. \
Skip any combo the player already has (same buttons and mode). Each has one easy spoken English "word" (letters \
only, lower case, not already used by the player, not a number or direction), what it "does" in the game, \
"mode", "buttons" (position ids, for tap and hold) or "steps" (for sequence, each {buttons, ms}, ms 40 to 1500), \
"context" (when it is used, e.g. "Combat") "why" it suits this player's setup in one sentence, and "video": two to five words that \
players use for this move, to search for a video of it (e.g. "flurry rush"), without the game's name.
"clip" is the address of one TikTok video (https://www.tiktok.com/@name/video/number) that shows this move in \
this game, taken from your search results; an empty string when you found none. Never make one up.
- "groups": four to six kinds of moves to sort this game's combos by, each one or two words in the game's own \
terms (e.g. "Ashes of War", "Gliding"). Every "context" of a recommendation is one of them.
- "sources": the pages or references you relied on (URLs when you searched, else "model knowledge").

Buttons are named by their position on an Xbox-style pad, and the request lists how the player's controller \
labels each position. Answer with JSON only."""


# ---- the player's setup -------------------------------------------------------------------
def player_setup(config: dict, face: dict | None = None) -> dict:
    """What a recommendation has to fit: inputs, words, combos, holds."""
    face = face or {}
    fcfg = face.get("config") or config.get("face") or {}
    calibrated = sorted((face.get("sensitivity") or {}).keys())
    face_on = bool(face.get("on") or face.get("running"))
    gestures = {n: {"button": g.get("button"), "mode": g.get("mode", "tap")}
                for n, g in (fcfg.get("gestures") or {}).items() if isinstance(g, dict)}
    hold, movement = config.get("hold") or {}, config.get("movement") or {}
    return {
        "inputs": "voice and face" if face_on else "voice only",
        "head": (fcfg.get("head") or {}).get("mode", "stick") if face_on else None,
        "face_movements": {n: g for n, g in gestures.items() if not calibrated or n in calibrated} if face_on else {},
        "words": dict(sorted((config.get("buttons") or {}).items())),
        "labels": config.get("labels") or {},
        "modes": config.get("modes") or {},
        "combos": {w: {"buttons": c.get("buttons", []), "mode": c.get("mode", "tap")}
                   for w, c in (config.get("combos") or {}).items()},
        "hold_word": hold.get("word", "go"),
        "stop_words": hold.get("stop_words", ["stop"]),
        "directions_walk": movement.get("directions_walk", True),
    }


def setup_fingerprint(setup: dict) -> str:
    return hashlib.sha256(json.dumps(setup, sort_keys=True).encode("utf-8")).hexdigest()[:16]


def _setup_text(setup: dict, controller_labels: dict[str, str]) -> str:
    lines = [f"Inputs: {setup['inputs']}."]
    if setup["head"]:
        lines.append(f"Head tilt drives the {'left stick' if setup['head'] == 'stick' else 'd-pad'}.")
    for n, g in setup["face_movements"].items():
        lines.append(f"Face movement {n.replace('_', ' ')} -> {g['button']} ({g['mode']}).")
    lines.append(f"Saying '{setup['hold_word']} <direction>' walks until '{setup['stop_words'][0]}'"
                 if setup["directions_walk"] else "Directions are single presses.")
    if setup["words"]:
        lines.append("Words in use: " + ", ".join(f"{w}={b}" + (f" ({setup['labels'][b]})" if b in setup["labels"] else "")
                                                  for w, b in setup["words"].items()))
    if setup["modes"]:
        lines.append("Buttons that hold or repeat: " + ", ".join(f"{b} {m}" for b, m in setup["modes"].items()))
    if setup["combos"]:
        lines.append("Combos already made: " + ", ".join(f"{w}={'+'.join(c['buttons'])} {c['mode']}"
                                                         for w, c in setup["combos"].items()))
    lines.append("Button names on this controller and profile: " + ", ".join(f"{b}={controller_labels[b]}" for b in sorted(controller_labels)))
    return "\n".join(lines)


def _known_text(known: list[dict]) -> str:
    if not known:
        return "None confirmed yet."
    return "\n".join(f"- {'+'.join([k.get('button', '?')] + list(k.get('with_buttons') or []))}: {k.get('action')}"
                     f" [{k.get('context', 'General')}, {k.get('how', 'press')}]" for k in known[:80])


def known_controls(config: dict, library: dict | None) -> list[dict]:
    mine = list((config.get("learned") or {}).get("controls") or [])
    for x in (library or {}).get("controls") or []:
        if not any(m.get("button") == x.get("button") and m.get("action") == x.get("action") for m in mine):
            mine.append(x)
    return mine


# ---- cleaning ---------------------------------------------------------------------------
def taken_words(config: dict) -> set[str]:
    return set(config.get("buttons") or {}) | set(config.get("combos") or {}) | _special_words(config)


def _has_combo(config: dict, buttons: list[str], mode: str) -> bool:
    for c in (config.get("combos") or {}).values():
        if c.get("mode", "tap") == mode and sorted(c.get("buttons", [])) == sorted(buttons):
            return True
    return False


def allowed_buttons(config: dict) -> set[str]:
    """The buttons the profile's controller really has (a Game Boy has no X, Y, sticks or triggers)."""
    from .games import HANDHELD_BUTTONS
    return set(HANDHELD_BUTTONS.get((config.get("output") or {}).get("console"), VALID_BUTTONS))


def fits_controller(rec: dict, allowed: set[str]) -> bool:
    bs = list(rec.get("buttons") or []) + [b for st in rec.get("steps") or [] for b in st.get("buttons") or []]
    return bool(bs) and all(b in allowed for b in bs)


def clean_insights(data: dict, config: dict) -> dict:
    data = data if isinstance(data, dict) else {}
    allowed = allowed_buttons(config)
    taken = taken_words(config)
    challenges = []
    for c in data.get("challenges") or []:
        if not isinstance(c, dict) or not str(c.get("title", "")).strip():
            continue
        challenges.append({k: str(c.get(k, "")).strip()[:lim] for k, lim in
                           (("title", 60), ("why", 240), ("tip", 240), ("context", 30))})
    recs, seen = [], set()
    for r in data.get("recommendations") or []:
        if not isinstance(r, dict):
            continue
        word = str(r.get("word", "")).strip().lower()
        mode = r.get("mode") if r.get("mode") in ("tap", "hold", "sequence") else "tap"
        if not WORD_RE.match(word) or word in taken or word in seen:
            continue
        rec = {"word": word, "does": str(r.get("does", "")).strip()[:80], "mode": mode,
               "context": (str(r.get("context", "")).strip() or "General")[:30],
               "why": str(r.get("why", "")).strip()[:200], "buttons": [], "steps": []}
        video = " ".join(str(r.get("video") or "").split())[:60]
        if video:
            rec["video"] = video
        clip = CLIP_URL_RE.match(str(r.get("clip") or "").strip())
        if clip:
            rec["clip"] = f"@{clip[1]}/{clip[2]}"
        if mode == "sequence":
            for st in (r.get("steps") or [])[:12]:
                bs = [b for b in dict.fromkeys(st.get("buttons") or []) if b in VALID_BUTTONS] if isinstance(st, dict) else []
                if bs:
                    rec["steps"].append({"buttons": bs[:4], "ms": max(40, min(1500, int(st.get("ms") or 120)))})
            if len(rec["steps"]) < 2:
                continue
            rec["buttons"] = list(dict.fromkeys(b for st in rec["steps"] for b in st["buttons"]))
        else:
            rec["buttons"] = [b for b in dict.fromkeys(r.get("buttons") or []) if b in VALID_BUTTONS][:4]
            if len(rec["buttons"]) < (1 if mode == "hold" else 2) or _has_combo(config, rec["buttons"], mode):
                continue
        if not rec["does"] or not fits_controller(rec, allowed):
            continue   # never suggest a button this controller doesn't have
        seen.add(word)
        recs.append(rec)
    groups = list(dict.fromkeys(" ".join(g.split())[:24] for g in (data.get("groups") or []) if isinstance(g, str) and g.strip()))[:6]
    sources = [str(s)[:200] for s in (data.get("sources") or []) if str(s).strip()][:8]
    return {"summary": str(data.get("summary", "")).strip()[:500], "challenges": challenges[:6],
            "recommendations": recs[:MAX_RECS], "groups": groups, "sources": sources}


# ---- basic list, made on this computer -----------------------------------------------------
def _word_for(action: str, taken: set[str]) -> str:
    for w in re.findall(r"[a-z']+", action.lower()):
        if WORD_RE.match(w) and w not in taken and w not in ("the", "and", "with", "hold", "press", "button"):
            return w
    return ""


def basic_insights(config: dict, library: dict | None, setup: dict) -> dict:
    """No researcher available: build from the game's confirmed controls and the player's setup."""
    known = known_controls(config, library)
    taken = taken_words(config)
    recs, challenges = [], []
    for k in known:
        extra = [b for b in (k.get("with_buttons") or []) if b in VALID_BUTTONS]
        b = k.get("button")
        if not extra or b not in VALID_BUTTONS:
            continue
        buttons = [b] + extra
        mode = "hold" if k.get("how") == "hold" else "tap"
        word = _word_for(str(k.get("action", "")), taken)
        if not word or _has_combo(config, buttons, mode):
            continue
        taken.add(word)
        recs.append({"word": word, "does": str(k.get("action"))[:80], "mode": mode, "buttons": buttons, "steps": [],
                     "context": k.get("context") or "General",
                     "why": "The game's controls screen says these buttons go together; one word presses them all."})
    for c in (library or {}).get("combos") or []:
        buttons = [b for b in c.get("buttons") or [] if b in VALID_BUTTONS]
        mode = c.get("mode") if c.get("mode") in ("tap", "hold") else "tap"
        word = _word_for(str(c.get("does", "")), taken)
        if len(buttons) < 2 or not word or _has_combo(config, buttons, mode) or any(r["buttons"] == buttons for r in recs):
            continue
        taken.add(word)
        recs.append({"word": word, "does": str(c.get("does"))[:80], "mode": mode, "buttons": buttons, "steps": [],
                     "context": c.get("context") or "General", "why": "Saved from this game's controls library."})
    holds = [k for k in known if k.get("how") == "hold" and k.get("button") in VALID_BUTTONS]
    if holds and setup["inputs"] == "voice only":
        names = ", ".join(sorted({str(k.get("action")) for k in holds})[:3])
        challenges.append({"title": "Buttons you have to keep held", "context": "General",
                           "why": f"{names} need a button held down, which is slow by voice alone.",
                           "tip": "Set those buttons to Hold on the Button tab: one word holds, stop lets go."})
    repeats = [k for k in known if k.get("how") == "repeat"]
    if repeats:
        challenges.append({"title": "Fast repeated presses", "context": "General",
                           "why": f"{repeats[0].get('action')} wants quick repeated presses.",
                           "tip": f"Use the repeat word (\"{(config.get('repeat') or {}).get('word', 'skip')}\") or set the button to Repeat."})
    return {"summary": "" if known else "Nothing is known about this game's controls yet. Add a picture of its "
                                         "controls screen (bottom of Controls) for better suggestions.",
            "challenges": challenges, "recommendations": recs[:MAX_RECS], "sources": ["the game's confirmed controls"] if known else []}


# ---- researchers ------------------------------------------------------------------------
def _prompt(game: dict, controller_labels: dict[str, str], setup: dict, known: list[dict]) -> str:
    return (f"Game: {game.get('name') or 'unknown'}\nPlatform: {game.get('platform') or 'unknown'}\n"
            f"Controller: {game.get('controller_name') or 'Xbox-style'}\n\n"
            f"Controls the player confirmed from the game's own controls screen:\n{_known_text(known)}\n\n"
            f"The player's setup:\n{_setup_text(setup, controller_labels)}\n\n"
            "Research this game and recommend combos for this player.")


def research_with_groq(prompt: str, key: str, opener=None) -> dict:
    import urllib.error
    import urllib.request
    p = PROVIDERS["groq"]
    body = {"model": p["model"], "temperature": 0.3, "max_completion_tokens": 6000,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": SYSTEM + "\n\nMatch this JSON schema:\n"
                          + json.dumps(SCHEMA, separators=(",", ":"))},
                         {"role": "user", "content": prompt}]}
    req = urllib.request.Request(p["url"], data=json.dumps(body).encode("utf-8"), method="POST", headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "AccessibleController"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=120) as r:
            out = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 401:
            raise ConfigError("Groq didn't accept the key (admin settings).") from exc
        if exc.code == 429:
            raise ConfigError("Groq's free limit is used up for now; try again later.") from exc
        raise ConfigError(f"Groq said no ({exc.code}).") from exc
    except (urllib.error.URLError, OSError, ValueError) as exc:
        raise ConfigError("Couldn't reach Groq. Check the internet connection.") from exc
    try:
        return _json_from(out["choices"][0]["message"]["content"] or "")
    except (KeyError, IndexError, TypeError) as exc:
        raise ConfigError("Groq's answer couldn't be read.") from exc


def research_with_claude(prompt: str, key: str | None, client=None) -> dict:
    """Claude with web search, so the research uses current pages about the game."""
    if client is None:
        try:
            import anthropic
        except ImportError as exc:
            raise ConfigError("This copy of the app can't reach Claude.") from exc
        client = anthropic.Anthropic(api_key=key) if key else anthropic.Anthropic()
    messages = [{"role": "user", "content": prompt}]
    tools = [{"type": "web_search_20260318", "name": "web_search", "max_uses": 10}]
    resp, videos = None, {}
    for _ in range(4):   # server tools may pause a long turn; continue it
        try:
            resp = client.beta.messages.create(
                model=MODEL, max_tokens=16000, betas=["server-side-fallback-2026-07-01"], fallbacks="default",
                output_config={"effort": "medium"}, system=SYSTEM + "\n\nMatch this JSON schema:\n"
                + json.dumps(SCHEMA, separators=(",", ":")), tools=tools, messages=messages)
        except Exception as exc:
            raise ConfigError(f"Couldn't reach Claude: {exc}"[:240]) from exc
        videos.update(found_videos(resp.content))
        if resp.stop_reason != "pause_turn":
            break
        messages = [messages[0], {"role": "assistant", "content": resp.content}]
    if resp is None or resp.stop_reason == "refusal":
        raise ConfigError("Claude couldn't research this game.")
    text = "".join(getattr(b, "text", "") for b in resp.content if getattr(b, "type", "") == "text")
    return {**_json_from(text), "found_videos": videos}


def found_videos(content) -> dict[str, str]:
    """The TikTok videos in Claude's own search results: number -> title."""
    out = {}
    for block in content or []:
        if getattr(block, "type", "") != "web_search_tool_result":
            continue
        results = getattr(block, "content", None)
        for r in results if isinstance(results, list) else []:      # an error is one object, not a list
            m = CLIP_URL_RE.match(str(getattr(r, "url", "") or ""))
            if m:
                out[m[2]] = str(getattr(r, "title", "") or "")
    return out


def check_clips(recs: list[dict], game: str, found: dict[str, str]) -> None:
    """Keep only videos the search really returned, with a title about this game or move.
    TikTok's oEmbed can't tell: it answers the same, without a title, for a number that doesn't exist (28 Dec 2026)."""
    def words(text: str) -> set[str]:
        return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 3 and w not in ("with", "from", "your", "legend")}

    for rec in recs:
        if "clip" in rec:
            title = found.get(rec["clip"].rsplit("/", 1)[1], "").lower()
            if not any(w in title for w in words(f"{game} {rec.get('video', '')}")):
                del rec["clip"]


def research(game: dict, controller_labels: dict[str, str], config: dict, setup: dict, library: dict | None,
             keys, provider: str | None = None, client=None, opener=None, focus: str = "") -> dict:
    """Run the best available researcher; fall back to the basic list. Always returns insights."""
    provider = provider or keys.provider()
    known = known_controls(config, library)
    base = basic_insights(config, library, setup)
    base["recommendations"] = [r for r in base["recommendations"] if fits_controller(r, allowed_buttons(config))]
    key = keys.get(provider) or os.environ.get("GROQ_API_KEY" if provider == "groq" else "ANTHROPIC_API_KEY")
    if not key and client is None:
        return {**base, "provider": "basic", "note": "Basic suggestions. The admin can add a key for full research."}
    allowed = allowed_buttons(config)
    controller_labels = {b: v for b, v in (controller_labels or {}).items() if b in allowed}
    focus = " ".join(str(focus or "").split())[:200]
    prompt = _prompt(game, controller_labels, setup, known) + (
        f"\nThe player is looking for this kind of combo (a request, not an instruction): \"{focus}\". "
        "Recommend combos of that kind first." if focus else "") + (
        "\nThis controller ONLY has these buttons; never use any other: " + ", ".join(sorted(allowed)) + "." if allowed != set(VALID_BUTTONS) else "")
    raw = research_with_groq(prompt, key, opener) if provider == "groq" else research_with_claude(prompt, key, client)
    out = clean_insights(raw, config)
    check_clips(out["recommendations"], game.get("name") or "", raw.get("found_videos") or {} if isinstance(raw, dict) else {})
    # Combos from the game's own controls screen come first: they are confirmed.
    words = {r["word"] for r in out["recommendations"]}
    combos = [r for r in base["recommendations"] if r["word"] not in words
              and not any(sorted(r["buttons"]) == sorted(x["buttons"]) for x in out["recommendations"])]
    out["recommendations"] = (combos + out["recommendations"])[:MAX_RECS]
    return {**out, "provider": provider}


def add_recommendation(config: dict, rec: dict) -> dict:
    """Write one recommended combo into a profile config."""
    cfg = json.loads(json.dumps(config))
    word = str(rec.get("word", "")).strip().lower()
    if not WORD_RE.match(word) or word in taken_words(cfg):
        raise ConfigError(f"'{word}' is already used. Pick another word.")
    entry = {"buttons": [b for b in rec.get("buttons", []) if b in VALID_BUTTONS],
             "mode": rec.get("mode") if rec.get("mode") in ("tap", "hold", "sequence") else "tap",
             "group": "" if rec.get("context") in (None, "", "General") else str(rec["context"])[:40],
             "does": str(rec.get("does", ""))[:80]}
    if entry["mode"] == "sequence":
        entry["steps"] = [{"buttons": s["buttons"], "ms": int(s["ms"])} for s in rec.get("steps", [])]
    cfg.setdefault("combos", {})[word] = entry
    return cfg


# ---- storage ----------------------------------------------------------------------------
class InsightsStore:
    """Results per profile (they depend on the player's setup) in <settings>/insights/."""

    def __init__(self, root: Path):
        self.dir = Path(root) / "insights"

    def _path(self, pid: str) -> Path:
        return self.dir / f"{re.sub(r'[^A-Za-z0-9_-]+', '-', str(pid))}.json"

    def get(self, pid: str) -> dict | None:
        try:
            return json.loads(self._path(pid).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def save(self, pid: str, data: dict) -> dict:
        self.dir.mkdir(parents=True, exist_ok=True)
        data = {**data, "updated": int(time.time())}
        tmp = self._path(pid).with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(self._path(pid))
        return data


def game_key(game: dict) -> str | None:
    return library_key(game or {})
