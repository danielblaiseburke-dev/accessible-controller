"""Learn a game's controls from a picture of its own controls screen.

The player grabs the game window (or picks a photo) showing the game's controls page.
Claude reads it into button -> action pairs with context (on foot, menus, riding...) and
suggests spoken words and combos. The player reviews everything before it is saved.

Two providers: Groq (free tier, doesn't train on what is sent) and Claude (paid, most
accurate). The player's own keys are kept in the settings folder (vision.json), never in
the download or the repository. GROQ_API_KEY / ANTHROPIC_API_KEY also work.
"""

from __future__ import annotations

import base64
import io
import json
import re
import sys
import time
from pathlib import Path

from .config import ConfigError, VALID_BUTTONS

MODEL = "claude-opus-5-5"
MAX_SIDE = 1800            # long images are scaled down before sending
WORD_RE = re.compile(r"^[a-z']{2,20}$")

BUTTON_IDS = sorted(VALID_BUTTONS)

SCHEMA = {
    "type": "object",
    "properties": {
        "readable": {"type": "boolean"},
        "summary": {"type": "string"},
        "controls": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "button": {"type": "string", "enum": BUTTON_IDS + ["UNKNOWN"]},
                "shown_as": {"type": "string"},
                "action": {"type": "string"},
                "context": {"type": "string"},
                "how": {"type": "string", "enum": ["press", "hold", "repeat", "toggle"]},
                "with_buttons": {"type": "array", "items": {"type": "string", "enum": BUTTON_IDS}},
                "word": {"type": "string"},
            },
            "required": ["button", "shown_as", "action", "context", "how", "with_buttons", "word"],
            "additionalProperties": False,
        }},
        "combos": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "word": {"type": "string"},
                "does": {"type": "string"},
                "buttons": {"type": "array", "items": {"type": "string", "enum": BUTTON_IDS}},
                "mode": {"type": "string", "enum": ["tap", "hold"]},
                "context": {"type": "string"},
            },
            "required": ["word", "does", "buttons", "mode", "context"],
            "additionalProperties": False,
        }},
    },
    "required": ["readable", "summary", "controls", "combos"],
    "additionalProperties": False,
}

SYSTEM = """You read video game control screens for an accessibility app. A player who can't use their hands \
plays by voice: each spoken word presses a controller button. Your reading becomes the app's understanding of \
what every button and button combination does in this game.

Buttons in the app are named by their position on an Xbox-style pad. The player's controller labels those \
positions as listed in the request. Map each control on the screen to the position-based id, using the labels, \
the button colours and where the button sits on any pictured controller. For a stick direction use \
LSTICK_UP/DOWN/LEFT/RIGHT or RSTICK_...; pressing a stick in is LEFT_THUMB or RIGHT_THUMB. When a single \
entry needs two or more buttons together (e.g. "ZL + R"), put the first in "button" and the others in \
"with_buttons". Use UNKNOWN only when the button truly can't be told.

For each control: "shown_as" is the text or icon as printed; "action" is a short name for what it does \
(1 to 4 words, e.g. "Jump", "Open map"); "context" is when it applies, from headings or the screen \
(e.g. "On foot", "Menus", "Riding", "Combat"; use "General" if none); "how" is press, hold, repeat or toggle \
as the screen says or implies; "word" is one easy spoken English word for it, letters only, lower case, \
distinct from the other words and not a number or direction.

Then suggest up to 6 "combos": useful actions that need two or more buttons at once (the multi-button \
controls you found, or clear pairings the screen describes), each with a one-word spoken "word", what it \
"does", its "buttons" and whether to tap or hold them. Never invent controls that aren't on the screen. \
If the picture isn't a controls screen or can't be read, set readable to false and explain in summary."""


# ---- providers and keys -----------------------------------------------------------------
PROVIDERS = {
    "groq": {"name": "Groq (free)", "model": "qwen/qwen3.8-27b", "prefix": "gsk_",
             "url": "https://api.groq.com/openai/v1/chat/completions",
             "get_key": "https://console.groq.com/keys"},
    "anthropic": {"name": "Claude (paid, most accurate)", "model": MODEL, "prefix": "sk-ant-",
                  "get_key": "https://console.anthropic.com/settings/keys"},
}


class KeyStore:
    """The player's own vision keys and provider choice, in the settings folder (vision.json)."""

    def __init__(self, root: Path):
        self.file = root / "vision.json"

    def _load(self) -> dict:
        try:
            d = json.loads(self.file.read_text(encoding="utf-8"))
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self, d: dict) -> None:
        self.file.parent.mkdir(parents=True, exist_ok=True)
        self.file.write_text(json.dumps(d), encoding="utf-8")

    def get(self, provider: str | None = None) -> str | None:
        d = self._load()
        return (d.get("keys") or {}).get(provider or self.provider()) or None

    def provider(self) -> str:
        d = self._load()
        p = d.get("provider")
        if p in PROVIDERS:
            return p
        keys = d.get("keys") or {}
        return "groq" if keys.get("groq") or not keys.get("anthropic") else "anthropic"

    def set(self, key: str, provider: str = "groq") -> None:
        key = key.strip()
        if provider not in PROVIDERS:
            raise ConfigError("Unknown provider.")
        pre = PROVIDERS[provider]["prefix"]
        if not key.startswith(pre) or len(key) < 30:
            raise ConfigError(f"That doesn't look like a {PROVIDERS[provider]['name'].split(' (')[0]} key (it starts with {pre}).")
        d = self._load()
        d.setdefault("keys", {})[provider] = key
        d["provider"] = provider
        self._save(d)

    def use(self, provider: str) -> None:
        if provider not in PROVIDERS:
            raise ConfigError("Unknown provider.")
        d = self._load()
        d["provider"] = provider
        self._save(d)

    def forget(self, provider: str | None = None) -> None:
        d = self._load()
        (d.get("keys") or {}).pop(provider or self.provider(), None)
        self._save(d)

    def status(self) -> dict:
        import os
        d = self._load()
        keys = d.get("keys") or {}
        cur = self.provider()
        env = {"groq": bool(os.environ.get("GROQ_API_KEY")), "anthropic": bool(os.environ.get("ANTHROPIC_API_KEY"))}
        return {"provider": cur, "ready": bool(keys.get(cur) or env[cur]),
                "providers": [{"id": k, "name": v["name"], "saved": bool(keys.get(k)), "get_key": v["get_key"],
                               "hint": (keys[k][:6] + "…" + keys[k][-4:]) if keys.get(k) else ""}
                              for k, v in PROVIDERS.items()]}


# ---- pictures --------------------------------------------------------------------------------
def prepare_image(data: bytes) -> tuple[bytes, str]:
    """Scale big pictures down and send them as PNG or JPEG."""
    try:
        from PIL import Image
    except ImportError:  # Pillow missing: send as is if it's a type the API takes
        kind = "image/png" if data[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
        return data, kind
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception as exc:
        raise ConfigError("That file isn't a picture the app can read.") from exc
    img = img.convert("RGB")
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=88)
    return out.getvalue(), "image/jpeg"


def list_windows() -> list[dict]:
    """Visible top-level windows with a title (Windows only)."""
    if sys.platform != "win32":
        return []
    import ctypes
    from ctypes import wintypes
    user32 = ctypes.windll.user32
    out = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def each(hwnd, _):
        if not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd):
            return True
        n = user32.GetWindowTextLengthW(hwnd)
        if n == 0:
            return True
        buf = ctypes.create_unicode_buffer(n + 1)
        user32.GetWindowTextW(hwnd, buf, n + 1)
        title = buf.value.strip()
        r = wintypes.RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(r))
        if title and r.right - r.left > 200 and r.bottom - r.top > 150 and "Accessible Controller" not in title \
                and title not in ("Program Manager", "Windows Input Experience"):
            out.append({"id": int(hwnd), "title": title[:120]})
        return True

    user32.EnumWindows(each, 0)
    return out


def grab_window(hwnd: int) -> bytes:
    """Bring a window to the front, take its picture, return PNG bytes."""
    if sys.platform != "win32":
        raise ConfigError("Window pictures work on Windows. Use a photo instead.")
    import ctypes
    from ctypes import wintypes
    from PIL import ImageGrab
    user32 = ctypes.windll.user32
    try:
        user32.SetProcessDPIAware()
    except Exception:
        pass
    if not user32.IsWindow(hwnd):
        raise ConfigError("That window has closed.")
    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    user32.SetForegroundWindow(hwnd)
    time.sleep(0.7)
    r = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    img = ImageGrab.grab(bbox=(r.left, r.top, r.right, r.bottom), all_screens=True)
    out = io.BytesIO()
    img.save(out, "PNG")
    return out.getvalue()


# ---- reading -----------------------------------------------------------------------------------
def _client(keys: KeyStore):
    try:
        import anthropic
    except ImportError as exc:
        raise ConfigError("This copy of the app can't reach Claude (the anthropic library is missing).") from exc
    key = keys.get("anthropic")
    return anthropic, (anthropic.Anthropic(api_key=key) if key else anthropic.Anthropic())


def label_lines(labels: dict[str, str]) -> str:
    return "\n".join(f"- {b}: labelled \"{labels[b]}\" on this controller" for b in sorted(labels))


def _prompt(game: str, controller: str, labels: dict[str, str]) -> str:
    return (f"Game: {game or 'unknown'}\nController: {controller}\n"
            f"Button ids and how this controller labels them:\n{label_lines(labels)}\n\n"
            "Read every control on this screen.")


def read_controls(image: bytes, media_type: str, game: str, controller: str, labels: dict[str, str],
                  keys: KeyStore, client=None, provider: str | None = None, opener=None) -> dict:
    """Read a controls screen with the chosen provider. Returns the cleaned reading."""
    provider = provider or keys.provider()
    if provider == "groq":
        return read_with_groq(image, media_type, game, controller, labels, keys, opener)
    return read_with_claude(image, media_type, game, controller, labels, keys, client)


def read_with_groq(image: bytes, media_type: str, game: str, controller: str, labels: dict[str, str],
                   keys: KeyStore, opener=None) -> dict:
    import os
    import urllib.error
    import urllib.request
    key = keys.get("groq") or os.environ.get("GROQ_API_KEY")
    if not key:
        raise ConfigError("Add your free Groq key first.")
    p = PROVIDERS["groq"]
    schema_text = json.dumps(SCHEMA, separators=(",", ":"))
    body = {
        "model": p["model"],
        "messages": [
            {"role": "system", "content": SYSTEM + "\n\nAnswer with JSON only, matching this JSON schema:\n" + schema_text},
            {"role": "user", "content": [
                {"type": "text", "text": _prompt(game, controller, labels)},
                {"type": "image_url", "image_url": {"url": f"data:{media_type};base64,"
                                                           + base64.standard_b64encode(image).decode("ascii")}},
            ]},
        ],
        "response_format": {"type": "json_object"},
        "temperature": 0.2,
        "max_completion_tokens": 8000,
    }
    req = urllib.request.Request(p["url"], data=json.dumps(body).encode("utf-8"), method="POST", headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "AccessibleController"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=120) as r:
            out = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = json.loads(exc.read().decode("utf-8")).get("error", {}).get("message", "")
        except Exception:
            pass
        if exc.code == 401:
            raise ConfigError("Groq didn't accept the key. Check it under Learn.") from exc
        if exc.code == 429:
            raise ConfigError("Groq's free limit is used up for now. Try again later, or switch to Claude.") from exc
        raise ConfigError(f"Groq said no ({exc.code}). {detail}"[:300]) from exc
    except (urllib.error.URLError, OSError, ValueError) as exc:
        raise ConfigError("Couldn't reach Groq. Check the internet connection.") from exc
    try:
        text = out["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError) as exc:
        raise ConfigError("Groq's answer couldn't be read. Try again.") from exc
    return clean_reading(_json_from(text))


def _json_from(text: str) -> dict:
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    if text.startswith("```"):
        text = text.strip("`").split("\n", 1)[-1]
    start, end = text.find("{"), text.rfind("}")
    try:
        return json.loads(text[start:end + 1])
    except ValueError as exc:
        raise ConfigError("The answer couldn't be read. Try again.") from exc


def read_with_claude(image: bytes, media_type: str, game: str, controller: str, labels: dict[str, str],
                     keys: KeyStore, client=None) -> dict:
    if client is None:
        anthropic, client = _client(keys)
    else:
        anthropic = None
    prompt = _prompt(game, controller, labels)
    try:
        resp = client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
            system=SYSTEM,
            messages=[{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": media_type,
                                             "data": base64.standard_b64encode(image).decode("ascii")}},
                {"type": "text", "text": prompt},
            ]}],
        )
    except Exception as exc:
        raise ConfigError(_explain(exc, anthropic)) from exc
    if resp.stop_reason == "refusal":
        raise ConfigError("Claude couldn't read this picture. Try a clearer picture of the controls screen.")
    if resp.stop_reason == "max_tokens":
        raise ConfigError("The controls list was too long to finish. Try a picture of one part of the screen.")
    text = next((b.text for b in resp.content if b.type == "text"), "")
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise ConfigError("Claude's answer couldn't be read. Try again.") from exc
    return clean_reading(data)


def _explain(exc: Exception, anthropic) -> str:
    if anthropic is not None:
        if isinstance(exc, anthropic.AuthenticationError):
            return "Claude didn't accept the API key. Check it under Learn."
        if isinstance(exc, anthropic.PermissionDeniedError):
            return "That API key can't use this model. Check its workspace in the Claude Console."
        if isinstance(exc, anthropic.RateLimitError):
            return "Claude is busy right now. Try again in a minute."
        if isinstance(exc, anthropic.APIConnectionError):
            return "Couldn't reach Claude. Check the internet connection."
        if isinstance(exc, anthropic.APIStatusError):
            return f"Claude said no ({exc.status_code}): {getattr(exc, 'message', '')}"[:300]
    msg = str(exc)
    if "api_key" in msg.lower() or "auth" in msg.lower():
        return "Add your Claude API key first."
    return f"Couldn't read the picture: {msg}"[:300]


def clean_reading(data: dict) -> dict:
    """Keep only well-formed entries and unique, speakable words."""
    controls, used = [], set()
    for c in data.get("controls", []) if isinstance(data, dict) else []:
        b = str(c.get("button", "")).upper()
        action = str(c.get("action", "")).strip()[:40]
        if not action:
            continue
        word = str(c.get("word", "")).strip().lower()
        if not WORD_RE.match(word) or word in used:
            word = ""
        used.add(word)
        controls.append({
            "button": b if b in VALID_BUTTONS else "UNKNOWN",
            "shown_as": str(c.get("shown_as", ""))[:30], "action": action,
            "context": (str(c.get("context", "")).strip() or "General")[:30],
            "how": c.get("how") if c.get("how") in ("press", "hold", "repeat", "toggle") else "press",
            "with_buttons": [x for x in c.get("with_buttons", []) if x in VALID_BUTTONS and x != b][:3],
            "word": word,
        })
    combos = []
    for c in data.get("combos", []) if isinstance(data, dict) else []:
        word = str(c.get("word", "")).strip().lower()
        buttons = [x for x in dict.fromkeys(c.get("buttons", [])) if x in VALID_BUTTONS]
        if not WORD_RE.match(word) or word in used or len(buttons) < 2:
            continue
        used.add(word)
        combos.append({"word": word, "does": str(c.get("does", ""))[:80], "buttons": buttons[:4],
                       "mode": "hold" if c.get("mode") == "hold" else "tap",
                       "context": (str(c.get("context", "")).strip() or "General")[:30]})
    return {"readable": bool(data.get("readable", True)) if isinstance(data, dict) else False,
            "summary": str(data.get("summary", ""))[:400] if isinstance(data, dict) else "",
            "controls": controls, "combos": combos[:6]}


# ---- saving what was learned -------------------------------------------------------------------
HOW_TO_MODE = {"hold": "hold", "toggle": "hold", "repeat": "repeat"}


def apply_reading(config: dict, picks: dict, reference: dict) -> dict:
    """Write the player's chosen entries into a profile config.

    picks = {"controls": [entries to keep, possibly edited], "combos": [...]}.
    Every kept control is remembered under [learned]; actions become labels, contexts become
    groups, words are added where free, and combos keep a description of what they do.
    """
    cfg = json.loads(json.dumps(config))
    buttons = cfg.setdefault("buttons", {})
    labels = cfg.setdefault("labels", {})
    groups = cfg.setdefault("groups", {})
    modes = cfg.setdefault("modes", {})
    combos = cfg.setdefault("combos", {})
    learned = cfg.setdefault("learned", {"controls": [], "references": []})
    taken = set(buttons) | set(combos) | _special_words(cfg)
    added_words, added_combos = [], []
    for c in picks.get("controls", []):
        b = str(c.get("button", "")).upper()
        entry = {k: c.get(k) for k in ("button", "shown_as", "action", "context", "how", "with_buttons")}
        entry["action"] = str(entry.get("action") or "").strip()[:40]
        if not entry["action"]:
            continue
        learned["controls"] = [x for x in learned["controls"]
                               if not (x.get("button") == b and x.get("context") == entry.get("context")
                                       and x.get("action") == entry["action"])] + [entry]
        if b not in VALID_BUTTONS or c.get("with_buttons"):
            # Multi-button entries are kept as knowledge; they become combos if picked as one.
            continue
        if b not in labels or c.get("overwrite", True):
            labels[b] = entry["action"][:30]
        if entry.get("context") and entry["context"] != "General":
            groups[b] = entry["context"][:40]
        if HOW_TO_MODE.get(entry.get("how")) and not b.startswith(("DPAD_", "LSTICK_", "RSTICK_")):
            modes[b] = HOW_TO_MODE[entry["how"]]
        w = str(c.get("word") or "").strip().lower()
        if w and WORD_RE.match(w) and w not in taken:
            buttons[w] = b
            taken.add(w)
            added_words.append(w)
    for c in picks.get("combos", []):
        w = str(c.get("word") or "").strip().lower()
        bs = [x for x in c.get("buttons", []) if x in VALID_BUTTONS]
        if not WORD_RE.match(w) or w in taken or len(bs) < 2:
            continue
        combos[w] = {"buttons": bs, "mode": "hold" if c.get("mode") == "hold" else "tap",
                     "group": str(c.get("context") or "")[:40] if c.get("context") != "General" else "",
                     "does": str(c.get("does") or "")[:80], "source": "official"}
        taken.add(w)
        added_combos.append(w)
    learned["references"] = (learned.get("references", []) + [reference])[-12:]
    return {"config": cfg, "words": added_words, "combos": added_combos}


def _special_words(cfg: dict) -> set[str]:
    h, m, r, l = (cfg.get(k, {}) for k in ("hold", "movement", "repeat", "listening"))
    words = {h.get("word", "go"), m.get("step_word", "step"), r.get("word", "skip"),
             l.get("sleep_word", "sleep"), l.get("wake_word", "wake"), l.get("app_word", "controller")}
    words |= set(h.get("stop_words", ["stop"])) | set(cfg.get("phrases", {})) | set(cfg.get("end_words", {}))
    words |= {w for own in cfg.get("button_words", {}).values() for ws in own.values() for w in ws}
    words |= {cfg.get("special", {}).get(x, x) for x in ("hold", "repeat", "release")}
    return {w for w in words if w}
