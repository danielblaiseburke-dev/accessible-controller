"""LangSmith: every look-up becomes one trace, so each step, model answer and time can be seen.

Off unless LANGSMITH_API_KEY is set. A picture never leaves with a trace, and neither does anything that looks
like a key or an e-mail address. If LangSmith is down or full, the look-up carries on without it.
"""

from __future__ import annotations

import os
import re
from typing import Any

from langchain_core.tracers.langchain import LangChainTracer
from langsmith import Client

PROJECT = "everplay-controls-agent"
_SECRET = re.compile(r"\b(?:lsv2_\w+|gsk_\w+|sk-[\w-]{12,}|fc-\w{12,}|gh[opsu]_\w+|github_pat_\w+)|"
                     r"Bearer\s+\S+|[\w.+-]+@[\w-]+\.[\w.-]+")


def clean(x: Any) -> Any:
    if isinstance(x, (bytes, bytearray)):
        return "(picture left out)"
    if isinstance(x, str):
        if x.startswith("data:image") or '"data:image' in x:
            return "(picture left out)"
        return _SECRET.sub("(left out)", x)
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [clean(v) for v in x]
    if hasattr(x, "content") and hasattr(x, "type"):        # a chat message
        return {"type": x.type, "content": clean(x.content)}
    return x


class Watch:
    def __init__(self):
        key = os.environ.get("LANGSMITH_API_KEY", "").strip()
        self.client = Client(api_url=os.environ.get("LANGSMITH_ENDPOINT") or None, api_key=key, hide_inputs=clean,
                             hide_outputs=clean, omit_traced_runtime_info=True) if key else None

    def config(self, game: dict, console: str, picture: bool) -> dict:
        """What LangGraph needs to record this look-up."""
        if not self.client:
            return {}
        return {"callbacks": [LangChainTracer(project_name=os.environ.get("LANGSMITH_PROJECT") or PROJECT, client=self.client)],
                "run_name": f"{game['name']} ({console})", "tags": [console, *(["picture"] if picture else [])],
                "metadata": {"igdb": game["igdb"], "platform": game["platform"],
                             "github_run": os.environ.get("GITHUB_RUN_ID", "")}}

    def finish(self) -> None:
        """The program ends right after a look-up, so wait for the last steps to be sent."""
        if self.client:
            try:
                self.client.flush(timeout=20)
            except Exception as e:
                print(f"  LangSmith didn't take the trace: {type(e).__name__}")
