"""The agent's language model: any server that speaks the OpenAI chat format.

By default that is an open model (Qwen3.5 9B, Apache 2.0) running on the same machine, so there
is no key and no bill. CONTROLS_MODEL_URL, CONTROLS_MODEL and CONTROLS_MODEL_KEY point it at
another server, for example Groq's free plan.
"""

from __future__ import annotations

import base64
import io
import json
import os

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

LOCAL = "http://127.0.0.1:8091/v1"

READ = """You read text about a video game and list what each controller button does.
Rules:
- Use only what the text says. Never use what you remember about the game.
- "quote" is copied word for word from the text, at most 12 words: the button's name and what it does.
- "action" says what the button does in 1 to 6 plain words of your own, such as "Jump" or "Open the map". When it does
  several things, name the main two, such as "Jump, swim". What it does while playing (moving, talking, fighting)
  comes before what it does in a menu, a list of items or a mini-game.
- List the normal gameplay controls. Give each button once, with its main action. Leave out menus and mini-games
  when the text also gives gameplay controls.
- When the text lists several consoles, use only the column for the console asked about.
- "button" is one of the buttons listed for the console, or several joined by "+" when held together, such as "ZL+B".
  Use those exact ids: the control pad or directional pad is DPAD, and the left stick is LSTICK.
- "right_page" is true when the text gives this game's controls for this console, even if it also mentions
  other games or consoles. It is false when the text is about another game or only another console."""

COMPARE = """Two sources each say what a controller button does in the same game. For every button, say whether they
agree. They agree when at least one use is the same, even if the words differ or one lists more uses than the other:
"Jump" and "Leap, swim" agree, "Dash, cancel" and "Go back" agree. They disagree when no use is the same: "Jump" and
"Attack". "action" is only the use both sources give, in 1 to 6 plain words."""

SEARCH = """You help find a web page that lists a video game's controller buttons. The searches so far did not find
enough pages that agree. Write one new, different search of at most 10 words. Name the game and the console."""


class ModelTrouble(Exception):
    pass


def _schema(name: str, props: dict) -> dict:
    return {"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": {
        "type": "object", "properties": props, "required": list(props), "additionalProperties": False}}}


def _rows(props: dict) -> dict:
    return {"type": "array", "maxItems": 20, "items": {"type": "object", "properties": props, "required": list(props),
                                                      "additionalProperties": False}}


def _found(ids: list[str]) -> dict:
    one = "(" + "|".join(ids) + ")"
    return _rows({"button": {"type": "string", "pattern": f"^{one}(\\+{one})?$"}, "quote": {"type": "string", "maxLength": 140},
                  "action": {"type": "string", "maxLength": 60}})


class Model:
    def __init__(self):
        url = os.environ.get("CONTROLS_MODEL_URL") or LOCAL
        extra = {"chat_template_kwargs": {"enable_thinking": False}} if url == LOCAL else {}
        self.chat = ChatOpenAI(base_url=url, model=os.environ.get("CONTROLS_MODEL") or "local",
                               api_key=os.environ.get("CONTROLS_MODEL_KEY") or "none", temperature=0,
                               max_tokens=2500, timeout=900, max_retries=2, extra_body=extra)

    def ask(self, system: str, content, name: str, props: dict) -> dict:
        r = self.chat.bind(response_format=_schema(name, props)).invoke(
            [SystemMessage(system), HumanMessage(content)])
        try:
            d = json.loads(r.text)
        except ValueError as e:
            raise ModelTrouble("the model's answer was cut short") from e
        if not isinstance(d, dict) or any(k not in d for k in props):
            raise ModelTrouble("the model's answer was incomplete")
        return d

    def _buttons(self, ids: list[str]) -> str:
        return "Buttons on this console: " + ", ".join(ids)

    def read(self, game: str, console: str, ids: list[str], title: str, text: str) -> dict:
        return self.ask(READ, f"Game: {game}\nConsole: {console}\n{self._buttons(ids)}\n\nPage title: {title}\n"
                              f"Text of the page:\n<page>\n{text}\n</page>", "controls", {
            "controls": _found(ids), "right_page": {"type": "boolean"}})

    def look(self, game: str, console: str, ids: list[str], picture: bytes) -> dict:
        """Reads a picture of the game's own controls screen."""
        from PIL import Image, ImageOps
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(picture))).convert("RGB")
        im.thumbnail((1280, 1280))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=88)
        url = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
        return self.ask(READ.replace("text", "picture"), [
            {"type": "image_url", "image_url": {"url": url}},
            {"type": "text", "text": f"Game: {game}\nConsole: {console}\n{self._buttons(ids)}\n"
                                     "This picture should show the game's controls. right_page is false if it doesn't."}],
            "controls", {"controls": _found(ids), "right_page": {"type": "boolean"}})

    def compare(self, game: str, pairs: dict[str, list[str]]) -> dict[str, dict]:
        lines = "\n".join(f"{b}: first says \"{x[0]}\"; second says \"{x[1]}\"" for b, x in pairs.items())
        d = self.ask(COMPARE, f"Game: {game}\n{lines}", "compare", {"buttons": _rows(
            {"button": {"type": "string", "enum": list(pairs)}, "agree": {"type": "boolean"}, "action": {"type": "string"}})})
        return {x["button"]: x for x in d["buttons"]}

    def new_search(self, game: str, console: str, tried: list[str]) -> str:
        return self.ask(SEARCH, f"Game: {game}\nConsole: {console}\nSearches so far:\n" + "\n".join(tried),
                        "search", {"search": {"type": "string"}})["search"].strip()
