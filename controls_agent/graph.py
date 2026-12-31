"""The agent itself, as a LangGraph graph.

    find -> read -> judge --enough--> save
      ^               |
      +--- not yet ---+      (goes on to the next page, then to a new search for the buttons still missing)

It prefers being right to being quick: it stops when every button found is settled, or when it runs out of tries.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Callable, TypedDict

from langgraph.graph import END, START, StateGraph

from . import sources
from .consoles import CONSOLES, buttons, main_buttons, named_in, other_console, spoken, valid
from .model import MANUAL_PAGE
from .sources import Page

MAX_PAGES = 12        # pages the model reads for one game
MAX_SEARCHES = 7
FIRST_LOOK = 3        # comparing sources takes minutes, so it starts at this many
MIN_AGREED = 4        # a Game Boy has few buttons; a game with fewer than four agreed ones isn't settled
OFFICIAL = "archive.org"    # the game's own manual


class State(TypedDict, total=False):
    game: dict
    picture: bytes | None
    rivals: list[list[str]]     # what other games of the series add to this one's title
    alone: bool                 # no other console has a game of this name
    before: dict | None         # what the library has from one source only: it counts as one site's word
    searches: list[str]
    waiting: list[dict]         # pages found and not read yet
    seen: list[str]
    readings: list[dict]        # {url, site, controls: {button: [uses]}, print}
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


_NOTHING = re.compile(r"^(?:no\b|not (?:used|mentioned)|unused|none|nothing|n/?a|shoulder button)|\bnot mentioned\b|\b(?:does|do) (?:nothing|not explain)\b", re.I)


def tidy(uses: list) -> list[str]:
    out: list[str] = []
    for u in uses:
        for x in str(u).split(","):
            x = x.strip(" .")
            if x and len(x) <= 60 and not _NOTHING.match(x) and x.lower() not in {o.lower() for o in out}:
                out.append(x[0].upper() + x[1:])
    return out[:6]


# Button names that are also everyday words: "Select a command" says nothing about the Select button.
_WORDS = {"START", "SELECT", "OPTIONS", "CREATE", "SHARE", "MENU", "VIEW", "BACK", "MODE", "SHAKE", "POINTER", "TOUCHSCREEN", "ONE", "TWO",
          "BLACK", "WHITE", "CROSS"}


def _says(b: str, text: str, platform: int) -> bool:
    if named_in(b, text):
        return True
    # PlayStation and Xbox guides write the sticks as a round L and R.
    return b in {"LSTICK", "RSTICK"} and b[0] not in buttons(platform) and named_in(b[0], text)


_MOVING = re.compile(r"(?:move|walk|steer|run|go)(?: (?:the )?\w+)?(?: (?:up|down|left|right))?$", re.I)
_CLICK = {"LSTICK": ("LSTICK_CLICK", "L3"), "RSTICK": ("RSTICK_CLICK", "R3")}


def fold(controls: dict[str, list[str]]) -> dict[str, list[str]]:
    """Says the same thing the same way on every page. "D-pad left: move left" is about the whole D-pad, and a use that a page
    gives for a stick and for pressing it belongs to pressing it."""
    out = {b: list(u) for b, u in controls.items()}
    ways = [b for b in ("DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT") if b in out]
    whole: list[str] = []
    for b in ways:
        whole += ["Move" for u in out[b] if _MOVING.match(u)]
        out[b] = [u for u in out[b] if not _MOVING.match(u)]
    if len(ways) == 4:
        whole += [u for u in out[ways[0]] if all(u in out[b] for b in ways)]
        out.update({b: [u for u in out[b] if u not in whole] for b in ways})
    if whole:
        out["DPAD"] = tidy([*([] if any(_MOVING.match(u) for u in out.get("DPAD", [])) else whole[:1]), *out.get("DPAD", []), *whole])
    for stick, clicks in _CLICK.items():
        also = {_flat(u) for c in clicks for u in out.get(c, [])}
        if stick in out:
            out[stick] = [u for u in out[stick] if _flat(u) not in also]
    return {b: u for b, u in out.items() if u}


def _held(b: str, quote: str, platform: int) -> str:
    """"L2 + Triangle: character skill" is about the two together, also when the model named only one of them."""
    if "+" in b:
        return b
    cells = re.split(r"[|:;,.–—=]| or |/", quote)
    if any("+" not in x and _says(b, x, platform) for x in cells):
        return b
    for cell in cells:
        sides = [x for x in cell.split("+") if x.strip(" []()")]
        if len(sides) < 2:
            continue
        ids = [b if _says(b, x, platform) else next((y for y in buttons(platform) if _says(y, x, platform)), None) for x in sides]
        if b in ids and None not in ids and len(set(ids)) == len(ids):
            return "+".join(sorted(ids))
    return b


def keep_seen(found: dict, said: str, platform: int) -> dict[str, list[str]]:
    """The same for a scanned page looked at as a picture: most words of the quote have to be in the page's OCR."""
    have = set(re.findall(r"[a-z]{3,}", said.lower()))
    ok = []
    for c in found.get("controls", []):
        words = [w for w in re.findall(r"[a-z]{3,}", (str(c.get("quote", "")) + " " + " ".join(map(str, c.get("uses") or []))).lower())
                 if w not in {"button", "the", "and", "pad", "control", "with", "your"}]
        quoted = [w for w in re.findall(r"[a-z]{3,}", str(c.get("quote", "")).lower()) if w in words]
        if quoted and 2 * sum(w in have for w in quoted) >= len(quoted):
            ok.append(c)
    return keep_proven({**found, "controls": ok}, None, platform)


def keep_proven(found: dict, text: str | None, platform: int) -> dict[str, list[str]]:
    """Only buttons the console has, and whose quote is in the page beside the button's own name.
    This is what stops made-up answers. A picture has no text to check, so it is never "agree" alone."""
    out: dict[str, list[str]] = {}
    if not found.get("right_page"):
        return out
    for c in found.get("controls", []):
        b, uses = clean_button(str(c.get("button", ""))), tidy(c.get("uses") or [])
        if b in out or not uses or not valid(b, platform):
            continue
        if text is not None:
            near = _around(str(c.get("quote", "")), text)
            if near is None:
                continue
            quote, line = near
            # A quote that names a button must name this one. One that names none ("Jump", in a table)
            # is judged by its line.
            names = any(_says(x, quote, platform) for x in buttons(platform) if x not in _WORDS)
            if not all(_says(x, quote if names or named_in(b, quote) else line, platform) for x in b.split("+")):
                continue
            row = next((x for x in line.split("\n") if _flat(quote)[:12] in _flat(x)), quote)
            b = _held(b, row, platform)
            if b in out or not valid(b, platform):
                continue
        out[b] = uses
    return out


def _parent(b: str) -> str | None:
    head, _, way = b.rpartition("_")
    return head if way in {"UP", "DOWN", "LEFT", "RIGHT"} and head in {"C", "DPAD"} and "+" not in b else None


def _wins(lead: set[str], others: list[set[str]], sites: set[str]) -> bool:
    """More sites than any other use has among the sites that don't give this one, and at least two in five of all."""
    return all(len(lead) > len((w - lead) & sites) for w in others) and 5 * len(lead) >= 2 * len(sites | lead)


def settle(readings: list[dict], group: Callable[[str, list[str]], list[dict]], known: dict | None = None) -> dict:
    """What do separate sites agree on? The uses every site gives for a button are sorted into groups that mean the
    same. A use counts when two sites give it. A button counts when one such use has more sites than any
    rival use and at least 40% of those that name the button, or comes from the game's own manual and one more site: so
    two poor pages can't outvote the good ones. "known" keeps the answers already given, so the model is never asked the same question twice."""
    known = {} if known is None else known
    seen = {k for r in readings for k in r["controls"]}
    agreed: dict[str, str] = {}
    used: set[str] = set()
    sites_of: dict[str, set[str]] = {}
    for k in sorted(seen):
        own = [(r, r["controls"][k]) for r in readings if k in r["controls"]]
        sites_of[k] = {r["site"] for r, _ in own}
        # A page about one trick names a few buttons in passing: it can back a use, but not speak against one.
        sites = {r["site"] for r, _ in own if r.get("full", True)}
        # "C buttons: use items" speaks for C left too, but says nothing against another use of it.
        up = _parent(k)
        said = own + [(r, r["controls"][up]) for r in readings if up in r["controls"] and k not in r["controls"]
                      and not any(_parent(x) == up for x in r["controls"])]
        if len({r["site"] for r, _ in said}) < 2:
            continue
        uses: dict[str, dict] = {}
        for i, (r, us) in enumerate(said):
            for j, u in enumerate(us):
                x = uses.setdefault(_flat(u), {"text": u, "sites": set(), "urls": set(), "at": (i, j), "rank": j})
                x["sites"].add(r["site"])
                x["urls"].add(r["url"])
                x["rank"] = min(x["rank"], j)
        rows = list(uses.values())
        ask = (k, *sorted(uses))
        if ask not in known:
            known[ask] = [[r["text"] for r in rows]] if len(rows) == 1 else [
                [rows[n - 1]["text"] for n in g["numbers"] if 0 < n <= len(rows)] for g in group(k, [r["text"] for r in rows])]
        by_text = {r["text"]: r for r in rows}
        taken: set[str] = set()
        found, whos = [], []
        # A use the model left out of its groups still stands on its own.
        placed = {n for names in known[ask] for n in names}
        for names in [*known[ask], *([r["text"]] for r in rows if r["text"] not in placed)]:
            mine = [by_text[n] for n in dict.fromkeys(names) if n in by_text and n not in taken]
            taken |= {m["text"] for m in mine}
            who = set().union(*(m["sites"] for m in mine)) if mine else set()
            whos.append(who)
            if len(who) >= 2:
                best = max(mine, key=lambda m: (len(m["sites"]), -len(m["text"].split()), -m["rank"], -len(m["text"])))
                found.append((len(who), min(m["rank"] for m in mine), best["text"], who, set().union(*(m["urls"] for m in mine))))
        found.sort(key=lambda f: (-f[0] - (OFFICIAL in f[3]), f[1]))
        if found and (_wins(found[0][3], whos, sites) or OFFICIAL in found[0][3]):
            # A second use has to come from a site that also gives the main one, or it may be a mix-up shared by two sites.
            # And when many sites agree on the main one, two that add something else are more likely mistaken.
            found = [found[0], *(f for f in found[1:] if f[3] & found[0][3] and 3 * f[0] >= found[0][0])]
            text = ", ".join([found[0][2], *(f[2][0].lower() + f[2][1:] for f in found[1:3])])
            agreed[k] = text
            used |= set().union(*(f[4] for f in found[:3]))
    for k in [k for k in agreed if k.startswith("DPAD_") and "DPAD" in agreed and "+" not in k]:
        if re.match(r"(?:move|walk|steer)\b", agreed[k], re.I):
            del agreed[k]                   # "Move left" adds nothing to "Move"
            seen.discard(k)
    for stick, clicks in _CLICK.items():
        pressed = {_flat(x).removesuffix("attack") for c in clicks for x in agreed.get(c, "").split(",") if x}
        if stick in agreed and pressed:
            keep = [x.strip() for x in agreed[stick].split(",") if _flat(x) not in pressed]
            if keep:
                agreed[stick] = ", ".join([keep[0][0].upper() + keep[0][1:], *keep[1:]])
            else:
                del agreed[stick]
    if sum(b in agreed for b in ("C_LEFT", "C_DOWN", "C_RIGHT")) == 3:
        agreed.pop("C", None)
        seen.discard("C")
    left = sorted(seen - set(agreed))
    single = {k: next((r["url"], r["controls"][k]) for r in readings if k in r["controls"]) for k in left if len(sites_of[k]) == 1}
    return {"agreed": agreed, "sources": sorted(used), "disputed": [k for k in left if k not in single], "single": single}


def missing(s: dict, platform: int) -> list[str]:
    """The buttons still worth looking for. Combinations are extras: nobody has to press them to play."""
    want = [*main_buttons(platform), *(k for k in [*s.get("disputed", []), *s.get("single", {})] if "+" not in k)]
    return [b for b in dict.fromkeys(want) if b not in s.get("agreed", {})]


def _full(controls: dict, platform: int) -> bool:
    """True for a page that explains at least half of the main buttons."""
    main = main_buttons(platform)
    return 2 * sum(b in controls or (b == "C" and "C_LEFT" in controls) for b in main) >= len(main)


def _order(ids: list[str]) -> Callable[[str], tuple]:
    return lambda b: (b.count("+"), ids.index(b.split("+")[0]))


def build(model: Any, src: Any = sources, say: Callable[[str], None] = print):
    def note(st: State, line: str) -> list[str]:
        say(line)
        return [*st.get("log", []), line]

    def picture(st: State) -> dict:
        g, old = st["game"], st.get("before")
        first = [{"url": old["sources"][0], "site": Page(old["sources"][0], "", "").site, "controls": {b: tidy([a]) for b, a in old["controls"].items()},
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
        n = len(tried)
        own = g["name"].split(":", 1)[-1].strip()
        called = own if len(own) >= 10 else g["name"]       # people write "Wind Waker", not "The Legend of Zelda: The Wind Waker"
        gone = [spoken(b) for b in missing(st.get("result") or {}, g["platform"])]
        if not tried:
            try:
                hits += src.find_manuals(g["name"], console, short, g["platform"], bool(st.get("alone")))
            except Exception as e:          # the web search can still answer
                log = note({"log": log}, f"archive.org search failed: {type(e).__name__}")
            q = f"{g['name']} {console} controls list buttons"
        elif n == 1:
            q = f"{called} controls guide every button explained {short[0]}"
        elif n == 2:
            q = f"{called} {short[0]} instruction manual basic controls"
        elif n in (3, 5) and gone:
            some = gone[:4] if n == 3 else gone[-4:]
            q = f"{called} {console} what does {', '.join(some)} button do"
        elif n == 4:
            q = f"{called} {console} default controller layout"
        else:
            try:
                q = model.new_search(g["name"], console, tried)
            except Exception as e:
                q, log = tried[0], note({"log": log}, f"The model gave no new search: {type(e).__name__}")
        if src.same_search(q, tried):
            q = f"how to play {g['name']} {short[0]} button guide {n}"
        tried.append(q)
        try:
            hits += [h for h in src.web_search(q) if src.about(h["title"] + " " + h["about"], g["name"])]
        except Exception as e:
            log = note({"log": log}, f"Web search failed: {e if isinstance(e, sources.Unreadable) else type(e).__name__}")
        new = [h for h in hits if h["url"] not in st["seen"]]
        log = note({"log": log}, f"Search {len(tried)}: '{q}' gave {len(new)} new pages")
        return {"searches": tried, "waiting": new, "seen": st["seen"] + [h["url"] for h in new], "log": log}

    texts: dict[str, str] = {}          # what was read, to notice copies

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
            again = page.site in done
            if again and h["kind"] != "manual":
                continue                    # a second page of the same site proves nothing new
            pid, console = g["platform"], CONSOLES[g["platform"]][0]
            why = None if h["kind"] == "manual" else src.names_game(page, g["name"], st.get("rivals") or []) \
                or ("it is about this game on another console" if other_console(pid, page.title + " " + page.url + " " + page.text) else None)
            parts = src.passages(page.text)
            named = sum(named_in(b, "\n".join(parts)) for b in buttons(pid))
            if not why and named < MIN_AGREED:      # a review or a shop page: not worth minutes of the model's time
                why = f"it names only {named} buttons"
            if not why and not again and src.copied("\n".join(parts), list(texts.values())):
                why = "it is a copy of a page already read"
            if why:
                log = note({"log": log}, f"Skipped {h['url']}: {why}")
                continue
            tries += 1
            got: dict[str, list[str]] = {}
            total = 0
            try:
                for text in parts:
                    raw = model.read(g["name"], console, buttons(pid), page.title, text)
                    total += len(raw["controls"])
                    new = keep_proven(raw, text, pid)
                    for b, uses in new.items():
                        got[b] = tidy([*got.get(b, []), *uses])
                    lost = [c for c in raw["controls"] if clean_button(c["button"]) not in new]
                    if not raw["right_page"]:
                        say("    a part isn't about this game and console")
                    elif lost:
                        say("    not proven: " + "; ".join(f"{c['button']} \"{c['quote']}\" in {(_around(c['quote'], text) or ('', '?'))[1]!r}"
                                                           for c in lost)[:900])
                for address, said in page.pictures:
                    try:
                        scan = src.picture(address)
                    except sources.Unreadable as e:
                        say(f"    no picture of the manual page: {e}")
                        continue
                    raw = model.look(g["name"], console, buttons(pid), scan, MANUAL_PAGE)
                    new = keep_seen(raw, said, pid)
                    say(f"    manual page {address.rsplit('#', 1)[1]}: {len(new)} of {len(raw['controls'])} buttons read: "
                        + "; ".join(f"{b}: {', '.join(u)}" for b, u in new.items())[:600])
                    for b, uses in new.items():         # the control page says the main uses, so they come first
                        got[b] = tidy([*uses, *got.get(b, [])])
            except Exception as e:
                log = note({"log": log}, f"Couldn't understand {h['url']}: {type(e).__name__}")
                if not got:
                    break
            log = note({"log": log}, f"Read {h['url']}: {len(got)} of {total} buttons proven")
            got = fold(got)
            if len(got) >= 2:
                r = {"url": h["url"], "site": page.site, "controls": got, "print": src.fingerprint(page.text),
                     "full": _full(got, pid)}
                texts[h["url"]] = "\n".join(parts)
                rs = list(st["readings"])
                if again:       # another scan of the manual: it only fills what the first one couldn't be read for
                    first = next(x for x in rs if x["site"] == page.site)
                    r["controls"] = {b: u for b, u in got.items() if b not in first["controls"]}
                    if not r["controls"]:
                        break
                return {"readings": [*rs, r], "waiting": wait, "tries": tries, "log": log}
            break
        return {"waiting": wait, "tries": tries, "log": log}

    known: dict = {}

    def judge(st: State) -> dict:
        g, rs, old = st["game"], st["readings"], st.get("result")
        done = not st["waiting"] and len(st["searches"]) >= MAX_SEARCHES or st["tries"] >= MAX_PAGES
        if old and old.get("read") == len(rs):
            return {}                       # that page gave nothing new
        if len(rs) < FIRST_LOOK and not done and st["waiting"]:
            return {"result": {"agreed": {}, "sources": [], "disputed": [], "single": {}, "read": -1}}

        def group(b: str, uses: list[str]) -> list[dict]:
            try:
                return model.group(g["name"], CONSOLES[g["platform"]][0], b, uses)
            except Exception as e:
                say(f"    couldn't compare {b}: {type(e).__name__}")
                return []               # not compared means not confirmed
        s = settle(rs, group, known)
        s["read"] = len(rs)
        return {"result": s, "log": note(st, f"{len(s['agreed'])} buttons agreed, {len(s['disputed'])} disputed, "
                                             f"{len(s['single'])} with one source; still looking for: "
                                             + (", ".join(missing(s, g["platform"])) or "nothing"))}

    def onward(st: State) -> str:
        s = st["result"]
        settled = s.get("read", -1) >= 2 and len(s["agreed"]) >= MIN_AGREED and not missing(s, st["game"]["platform"])
        if settled or st["tries"] >= MAX_PAGES:
            return "save"
        if st["waiting"]:
            return "read"
        return "find" if len(st["searches"]) < MAX_SEARCHES else "save"

    def save(st: State) -> dict:
        s, g, rs = st["result"], st["game"], st["readings"]
        maybe: dict = {}
        if len(s["agreed"]) >= MIN_AGREED:
            controls, status, used = s["agreed"], "agree", s["sources"]
            left = sorted({*s["disputed"], *s["single"]})
            why = f"Left out, not confirmed by two sources: {', '.join(left)}" if left else None
            maybe = {b: {"says": ", ".join(uses[:3]), "source": url} for b, (url, uses) in s["single"].items()}
        elif any(r["url"] == "picture" or _full(r["controls"], g["platform"]) for r in rs):
            best = next((r for r in rs if r["url"] == "picture"), None) or next((r for r in rs if r["site"] == OFFICIAL and len(r["controls"]) >= MIN_AGREED), None) \
                or max(rs, key=lambda r: sum(b in r["controls"] for b in main_buttons(g["platform"])))
            controls, used = {b: ", ".join([u[0], *(x[0].lower() + x[1:] for x in u[1:3])]) for b, u in best["controls"].items()}, [best["url"]]
            status, why = "picture" if best["url"] == "picture" else "one source", "Not confirmed by a second source"
        else:
            return {"result": {}, "log": note(st, "Nothing usable was found")}
        order = _order(buttons(g["platform"]))
        return {"result": {**g, "controls": {k: controls[k] for k in sorted(controls, key=order)}, "sources": used,
                           "status": status, "note": why, **({"unconfirmed": maybe} if maybe else {}), "checked": date.today().isoformat(),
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
