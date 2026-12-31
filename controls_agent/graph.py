"""The agent itself, as a LangGraph graph.

    find -> read -> judge --enough--> save
      ^               |
      +--- not yet ---+      (goes on to the next page, then thinks of a new search)

It stops when two separate sites agree on the game's main buttons, or when it runs out of tries.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Callable, TypedDict

from langgraph.graph import END, START, StateGraph

from . import sources
from .consoles import CONSOLES, buttons, named_in, valid
from .sources import Page

MAX_PAGES = 7         # pages the model reads for one game
MAX_SEARCHES = 3
PLENTY = 6            # with this many agreed after three pages, more reading adds little
MIN_AGREED = 4        # a Game Boy has few buttons; a game with fewer than four agreed ones isn't settled


class State(TypedDict, total=False):
    game: dict
    picture: bytes | None
    before: dict | None         # what the library has from one source only: it counts as one site's word
    searches: list[str]
    waiting: list[dict]         # pages found and not read yet
    seen: list[str]
    readings: list[dict]        # {url, site, controls: {button: action}, print}
    tries: int
    result: dict
    log: list[str]


def clean_button(b: str) -> str:
    parts = [re.sub(r"[\s-]+", "_", p.strip().upper()) for p in b.split("+")]
    return parts[0] if len(parts) == 1 else "+".join(sorted(parts))


def _flat(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def _around(quote: str, text: str) -> tuple[str, str] | None:
    """The quote as the page has it, and its whole line (with the line above when it starts one).
    None if the page doesn't say it."""
    want = _flat(quote)
    if len(want) < 4:
        return None
    where = [i for i, ch in enumerate(text) if ch.isascii() and ch.isalnum()]
    at = "".join(text[i].lower() for i in where).find(want)
    if at < 0:
        # A table read without its middle column: "Attack | RB" from "Attack | R1 | RB".
        parts = [_flat(x) for x in quote.split("|")]
        for row in text.splitlines() if len(parts) > 1 and all(parts) and max(map(len, parts)) >= 4 else []:
            cells = [_flat(x) for x in row.split("|")]
            if all(x in cells for x in parts):
                return quote, row[:240]
        return None
    start, end = where[at], where[at + len(want) - 1] + 1
    line = text.rfind("\n", 0, start) + 1
    if not text[line:start].strip():
        line = text.rfind("\n", 0, max(0, line - 1)) + 1
    stop = text.find("\n", end)
    return text[start:end], text[max(line, start - 120):min(len(text) if stop < 0 else stop, end + 120)]


def keep_proven(found: dict, text: str | None, platform: int) -> dict[str, str]:
    """Only buttons the console has, and whose quote is in the page beside the button's own name.
    This is what stops made-up answers. A picture has no text to check, so it is never "agree" alone."""
    out: dict[str, str] = {}
    if not found.get("right_page"):
        return out
    for c in found.get("controls", []):
        b, act = clean_button(str(c.get("button", ""))), str(c.get("action", "")).strip(" .")
        if b in out or not act or len(act) > 60 or not valid(b, platform):
            continue
        if text is not None:
            near = _around(str(c.get("quote", "")), text)
            if near is None:
                continue
            quote, line = near
            # A quote that names a button must name this one. One that names none ("Jump", in a table)
            # is judged by its line.
            names = any(named_in(x, quote) for x in buttons(platform))
            if not named_in(b, quote if names else line):
                continue
        out[b] = act[0].upper() + act[1:]
    return out


def settle(readings: list[dict], compare: Callable[[dict], dict], known: dict | None = None) -> dict:
    """Which buttons do separate sites agree on? It takes two sites, and more than half of all the sites that
    name the button, so two poor pages can't outvote the good ones. "known" keeps the answers already given,
    so the model is never asked the same question twice."""
    known = {} if known is None else known
    seen = {k for r in readings for k in r["controls"]}
    for i, a in enumerate(readings):
        for b in readings[i + 1:]:
            if a["site"] == b["site"]:
                continue
            ask = {}
            for k in a["controls"]:
                if k in b["controls"] and (k, a["url"], b["url"]) not in known:
                    x, y = a["controls"][k], b["controls"][k]
                    if _flat(x) == _flat(y):
                        known[k, a["url"], b["url"]] = {"agree": True, "action": x}
                    else:
                        ask[k] = [x, y]
            answers = compare(ask) if ask else {}
            for k in ask:
                known[k, a["url"], b["url"]] = answers.get(k) or {}
    agreed: dict[str, str] = {}
    used: set[str] = set()
    for k in sorted(seen):
        have = [r for r in readings if k in r["controls"]]
        best: tuple[int, str, set[str]] = (0, "", set())
        for a in have:
            sites, urls, act = {a["site"]}, {a["url"]}, ""
            for b in have:
                v = known.get((k, a["url"], b["url"])) or known.get((k, b["url"], a["url"])) or {}
                said = str(v.get("action", "")).strip(" .")
                if v.get("agree") is True and 0 < len(said) <= 60:
                    sites.add(b["site"])
                    urls.add(b["url"])
                    act = act or said
            if len(sites) > best[0]:
                best = (len(sites), act, urls)
        n, act, urls = best
        if n >= 2 and 2 * n > len({r["site"] for r in have}):
            agreed[k] = act[0].upper() + act[1:]
            used |= urls
    count = {k: sum(k in r["controls"] for r in readings) for k in seen}
    return {"agreed": agreed, "sources": sorted(used),
            "disputed": sorted(k for k in seen - set(agreed) if count[k] > 1),
            "single": {k: next(r["controls"][k] for r in readings if k in r["controls"])
                       for k in sorted(seen - set(agreed)) if count[k] == 1}}


def enough(s: dict, pages: int = 2) -> bool:
    n = len(s["agreed"])
    most = n >= 0.6 * (n + len(s["disputed"]) + len(s["single"]))
    return n >= MIN_AGREED and most or n >= PLENTY and pages >= 3


def _order(ids: list[str]) -> Callable[[str], tuple]:
    return lambda b: (b.count("+"), ids.index(b.split("+")[0]))


def build(model: Any, src: Any = sources, say: Callable[[str], None] = print):
    def note(st: State, line: str) -> list[str]:
        say(line)
        return [*st.get("log", []), line]

    def picture(st: State) -> dict:
        g, old = st["game"], st.get("before")
        first = [{"url": old["sources"][0], "site": Page(old["sources"][0], "", "").site, "controls": old["controls"],
                  "print": (old.get("prints") or {}).get(old["sources"][0], "")}] if old else []
        if not st.get("picture"):
            return {"readings": first, "waiting": [], "seen": [], "searches": [], "tries": 0}
        got = keep_proven(model.look(g["name"], CONSOLES[g["platform"]][0], buttons(g["platform"]), st["picture"]), None, g["platform"])
        r = [{"url": "picture", "site": "picture", "controls": got, "print": ""}] if got else []
        return {"readings": r + first, "waiting": [], "seen": [], "searches": [], "tries": 0,
                "log": note(st, f"Picture: {len(got)} buttons read")}

    def find(st: State) -> dict:
        g, tried, log = st["game"], list(st["searches"]), st.get("log", [])
        console, short, _ = CONSOLES[g["platform"]]
        hits: list[dict] = []
        if not tried:
            try:
                hits += src.find_manuals(g["name"], console, short)
            except Exception as e:          # the web search can still answer
                log = note({"log": log}, f"archive.org search failed: {type(e).__name__}")
            q = f"{g['name']} {console} controls list buttons"
        else:
            q = model.new_search(g["name"], console, tried)
            if src.same_search(q, tried):
                q = f"how to play {g['name']} {short[0]} button guide {len(tried)}"
        tried.append(q)
        try:
            hits += [h for h in src.web_search(q) if src.about(h["title"] + " " + h["about"], g["name"])]
        except Exception as e:
            log = note({"log": log}, f"Web search failed: {e if isinstance(e, sources.Unreadable) else type(e).__name__}")
        new = [h for h in hits if h["url"] not in st["seen"]]
        log = note({"log": log}, f"Search {len(tried)}: '{q}' gave {len(new)} new pages")
        return {"searches": tried, "waiting": new, "seen": st["seen"] + [h["url"] for h in new], "log": log}

    def read(st: State) -> dict:
        g, wait, tries, log = st["game"], list(st["waiting"]), st["tries"], st.get("log", [])
        done = {r["site"] for r in st["readings"]}
        while wait:
            h = wait.pop(0)
            try:
                page = src.read_manual(h["url"]) if h["kind"] == "manual" else src.read_page(h["url"])
            except sources.Unreadable as e:
                log = note({"log": log}, f"Skipped {h['url']}: {e}")
                continue
            except Exception as e:
                log = note({"log": log}, f"Skipped {h['url']}: {type(e).__name__}")
                continue
            if page.site in done:
                continue                    # a second page of the same site proves nothing new
            text = src.passage(page.text)
            named = sum(named_in(b, text) for b in buttons(g["platform"]))
            if named < MIN_AGREED:          # a review or a shop page: not worth minutes of the model's time
                log = note({"log": log}, f"Skipped {h['url']}: it names only {named} buttons")
                continue
            tries += 1
            try:
                raw = model.read(g["name"], CONSOLES[g["platform"]][0], buttons(g["platform"]), page.title, text)
                got = keep_proven(raw, text, g["platform"])
            except Exception as e:
                log = note({"log": log}, f"Couldn't understand {h['url']}: {type(e).__name__}")
                break
            log = note({"log": log}, f"Read {h['url']}: {len(got)} of {len(raw['controls'])} buttons proven"
                                      + ("" if raw["right_page"] else ", but it isn't about this game and console"))
            lost = [f"{c['button']} \"{c['quote']}\"" for c in raw["controls"] if clean_button(c["button"]) not in got]
            if lost:
                say("    not proven: " + "; ".join(lost)[:600])
            if len(got) >= 2:
                r = {"url": h["url"], "site": page.site, "controls": got, "print": src.fingerprint(page.text)}
                return {"readings": st["readings"] + [r], "waiting": wait, "tries": tries, "log": log}
            break
        return {"waiting": wait, "tries": tries, "log": log}

    known: dict = {}

    def judge(st: State) -> dict:
        g = st["game"]
        s = settle(st["readings"], lambda pairs: model.compare(g["name"], pairs), known)
        return {"result": s, "log": note(st, f"{len(s['agreed'])} buttons agreed, {len(s['disputed'])} disputed, "
                                             f"{len(s['single'])} with one source")}

    def onward(st: State) -> str:
        if enough(st["result"], len(st["readings"])) or st["tries"] >= MAX_PAGES:
            return "save"
        if st["waiting"]:
            return "read"
        return "find" if len(st["searches"]) < MAX_SEARCHES else "save"

    def save(st: State) -> dict:
        s, g, rs = st["result"], st["game"], st["readings"]
        if len(s["agreed"]) >= MIN_AGREED:
            controls, status, used = s["agreed"], "agree", s["sources"]
            left = sorted({*s["disputed"], *s["single"]})
            why = f"Left out, not confirmed by two sources: {', '.join(left)}" if left else None
        elif rs:
            best = next((r for r in rs if r["url"] == "picture"), None) or max(rs, key=lambda r: len(r["controls"]))
            controls, used = best["controls"], [best["url"]]
            status, why = "picture" if best["url"] == "picture" else "one source", "Not confirmed by a second source"
        else:
            return {"result": {}, "log": note(st, "Nothing usable was found")}
        order = _order(buttons(g["platform"]))
        return {"result": {**g, "controls": {k: controls[k] for k in sorted(controls, key=order)}, "sources": used,
                           "status": status, "note": why, "checked": date.today().isoformat(),
                           "prints": {r["url"]: r["print"] for r in rs if r["print"] and r["url"] in used}}}

    b = StateGraph(State)
    for name, fn in [("picture", picture), ("find", find), ("read", read), ("judge", judge), ("save", save)]:
        b.add_node(name, fn)
    b.add_edge(START, "picture")
    b.add_edge("picture", "find")
    b.add_edge("find", "read")
    b.add_edge("read", "judge")
    b.add_conditional_edges("judge", onward, ["read", "find", "save"])
    b.add_edge("save", END)
    return b.compile()


def changed(entry: dict, src: Any = sources) -> bool | None:
    """Did the button text on this game's pages change? None when no page could be read. No model, no search."""
    answers = []
    for url, old in (entry.get("prints") or {}).items():
        try:
            page = src.read_manual(url) if url.startswith("https://archive.org/details/") else src.read_page(url)
        except Exception:
            continue
        answers.append(src.fingerprint(page.text) != old)
    return any(answers) if answers else None
