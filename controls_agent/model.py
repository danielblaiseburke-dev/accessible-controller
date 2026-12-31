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
- "quote" is copied word for word from the text, at most 15 words. It contains the button's name as the text writes it, and
  what the button does.
- "uses" says what the button does: 1 to 5 separate uses, the one the player needs most often first, each 1 to 5 plain words of your own, such as "Jump" or
  "Open the map". Use one entry for each thing it does. What it does while playing (moving, talking, fighting) comes
  before what it does in a menu, a list of items or a mini-game.
- List every button the text explains, each once, with its normal gameplay use. Leave out what a button does only in menus or
  mini-games when the text also gives a gameplay use. Leave out a button that does nothing.
- "L or R" and "L/R" are two buttons with the same use: list both. Join buttons with "+" only when they are pressed together,
  such as "ZL+B": "L2 + Triangle: special attack" is about L2+TRIANGLE, not about L2.
- When the text lists several consoles or several control schemes, use only the column for the console asked about, and
  the default scheme.
- "button" is one of the buttons listed for the console. Use those exact ids: the control pad or directional pad is DPAD,
  and the left stick is LSTICK.
- "right_page" is true when the text gives this game's controls for this console, even if it also mentions
  other games or consoles. It is false when the text is about another game, or only another console, or only about
  a controller, or gives keyboard keys instead of buttons."""

GROUP = """Several sources each say what one controller button does in the same game. Below is the numbered list of what they say.
Put the numbers that describe the same action of the player into one group. "Jump" and "Leap" are the same. "Fire" and
"Shoot the main weapon" are the same. A general description and an example of it are the same: "Interact" and "Talk, open",
"Dodge" and "Roll", "Perform actions" and "Pick up items". The same thing done with another verb is the same: "Use the sub
weapon" and "Throw the sub weapon", "Go back" and "Cancel". Different actions are never the same, even if both are likely for this button: "Use an item" and "Talk",
"Jump" and "Punch", "Open the menu" and "Open the map". Every number goes into exactly one group; a number that nothing
matches is a group of its own. "use" names the group's action in 1 to 5 plain words."""

SEARCH = """You help find a web page that lists a video game's controller buttons. The searches so far did not find
enough pages that agree. Write one new, different search of at most 10 words. Name the game and the console."""


MANUAL_PAGE = """This is a page of the game's instruction manual. It may draw the console or the controller, with a line from each
button to a caption: follow the line to see which button a caption belongs to. Read "quote" from the caption. Leave a button out
when you can't tell which caption is its own. right_page is false when the page doesn't explain buttons."""


class ModelTrouble(Exception):
    pass


def _schema(name: str, props: dict) -> dict:
    return {"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": {
        "type": "object", "properties": props, "required": list(props), "additionalProperties": False}}}


def _rows(props: dict) -> dict:
    return {"type": "array", "maxItems": 26, "items": {"type": "object", "properties": props, "required": list(props),
                                                      "additionalProperties": False}}


def _found(ids: list[str]) -> dict:
    one = "(" + "|".join(ids) + ")"
    return _rows({"button": {"type": "string", "pattern": f"^{one}(\\+{one})?$"}, "quote": {"type": "string", "maxLength": 140},
                  "uses": {"type": "array", "minItems": 1, "maxItems": 5, "items": {"type": "string", "maxLength": 45}}})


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

    def look(self, game: str, console: str, ids: list[str], picture: bytes,
             about: str = "This picture should show the game's controls. right_page is false if it doesn't.") -> dict:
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
                                     + about}],
            "controls", {"controls": _found(ids), "right_page": {"type": "boolean"}})

    def group(self, game: str, console: str, button: str, uses: list[str]) -> list[dict]:
        """Which of these uses are the same thing? [{"use": name, "numbers": [1, 3]}]"""
        lines = "\n".join(f"{i}. {u}" for i, u in enumerate(uses, 1))
        one = {"use": {"type": "string", "maxLength": 50},
               "numbers": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": len(uses)}}}
        return self.ask(GROUP, f"Game: {game}\nConsole: {console}\nButton: {button}\n{lines}", "groups", {"groups": {
            "type": "array", "maxItems": len(uses), "items": {"type": "object", "properties": one, "required": list(one),
                                                             "additionalProperties": False}}})["groups"]

    def new_search(self, game: str, console: str, tried: list[str]) -> str:
        return self.ask(SEARCH, f"Game: {game}\nConsole: {console}\nSearches so far:\n" + "\n".join(tried),
                        "search", {"search": {"type": "string"}})["search"].strip()
