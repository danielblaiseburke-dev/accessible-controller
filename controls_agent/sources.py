"""Where the agent reads: official manual scans on archive.org, and pages found by web search.

Pages are fetched by us, never around a block: a site whose robots.txt turns away this agent,
or the assistants that read a page for a person, is skipped and so is one that answers "no".
"""

from __future__ import annotations

import hashlib
import html
import ipaddress
import os
import re
import socket
from dataclasses import dataclass
from functools import lru_cache
from html.parser import HTMLParser
from urllib.parse import quote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import requests

AGENT = "EverplayControlsBot/1.0"
SAME_KIND = ["EverplayControlsBot", "Claude-User", "ChatGPT-User", "Perplexity-User"]
SKIP = ("youtube.com", "youtu.be", "reddit.com", "facebook.com", "x.com", "twitter.com", "tiktok.com",
        "instagram.com", "amazon.", "ebay.", "pinterest.")
MAX_PAGE = 3_000_000
PASSAGE = 6500


# Sites that run a copied game in the browser. Their button lists are filler text or keyboard keys.
_PLAY_SITE = re.compile(r"emulator\s?js|ejs_player|play[^.\n]{0,60}\bin (?:your |the )?browser|\bunblocked\b|"
                        r"\bROMs? (?:download|file)|download[^.\n]{0,30}\bROMs?\b", re.I)


def play_site(source: str) -> bool:
    return _PLAY_SITE.search(source) is not None


class Unreadable(Exception):
    pass


@dataclass
class Page:
    url: str
    title: str
    text: str

    @property
    def site(self) -> str:
        """The part of the address one owner controls, so two pages of one site count once."""
        parts = (urlsplit(self.url).hostname or "").lower().split(".")
        keep = 3 if len(parts) > 2 and len(parts[-1]) == 2 and parts[-2] in {"co", "com", "org", "net", "ac"} else 2
        return ".".join(parts[-keep:])


def _public(url: str) -> None:
    u = urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.port not in (None, 443):
        raise Unreadable("only ordinary https pages are read")
    if os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"):
        return                      # the proxy does the look-up, and decides
    try:
        found = {i[4][0] for i in socket.getaddrinfo(u.hostname, 443)}
    except OSError as e:
        raise Unreadable("the site can't be found") from e
    if any(not ipaddress.ip_address(a).is_global for a in found):
        raise Unreadable("not a public address")


def _get(url: str) -> requests.Response:
    for _ in range(5):
        _public(url)
        try:
            r = requests.get(url, headers={"User-Agent": AGENT, "Accept-Language": "en"}, timeout=25,
                             stream=True, allow_redirects=False)
        except requests.RequestException as e:
            raise Unreadable(type(e).__name__) from e
        if r.is_redirect:
            url = urljoin(url, r.headers["Location"])
            continue
        return r
    raise Unreadable("too many redirects")


def _body(r: requests.Response) -> str:
    raw = b""
    try:
        for chunk in r.iter_content(65536):
            raw += chunk
            if len(raw) > MAX_PAGE:
                break
    except requests.RequestException as e:
        raise Unreadable(type(e).__name__) from e
    enc = r.encoding if "charset" in r.headers.get("Content-Type", "").lower() else "utf-8"
    try:
        return raw.decode(enc or "utf-8", "replace")
    except LookupError:
        return raw.decode("utf-8", "replace")


def robots_allow(text: str, url: str) -> bool:
    p = RobotFileParser()
    p.parse(text.splitlines())
    return all(p.can_fetch(a, url) for a in SAME_KIND)


@lru_cache(maxsize=256)
def _robots(host: str) -> str | None:
    """The site's robots.txt; "" when it has none; None when it can't be read (then we stay out)."""
    try:
        r = _get(f"https://{host}/robots.txt")
        if r.status_code in (404, 410):
            return ""
        return _body(r) if r.status_code == 200 else None
    except Unreadable:
        return None


class _Text(HTMLParser):
    """Page text that keeps table rows on one line and reads the button pictures' names."""
    DROP = {"script", "style", "noscript", "svg", "nav", "footer", "form", "template"}
    LINE = {"p", "div", "li", "tr", "br", "h1", "h2", "h3", "h4", "h5", "table", "section", "dt", "dd"}

    def __init__(self):
        super().__init__()
        self.out: list[str] = []
        self.title = ""
        self._drop = 0
        self._cell = 0
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in self.DROP:
            self._drop += 1
        elif tag == "title":
            self._in_title = True
        elif tag in ("td", "th"):
            self._cell += 1
            self.out.append(" | ")
        elif tag == "img" and not self._drop:
            alt = (dict(attrs).get("alt") or "").strip()
            if 0 < len(alt) <= 40:
                self.out.append(f" [{alt}] ")
        elif tag in self.LINE:
            self.out.append(" " if self._cell else "\n")

    def handle_endtag(self, tag):
        if tag in self.DROP:
            self._drop = max(0, self._drop - 1)
        elif tag == "title":
            self._in_title = False
        elif tag in ("td", "th"):
            self._cell = max(0, self._cell - 1)
        elif tag == "tr":
            self._cell = 0
            self.out.append("\n")
        elif tag in self.LINE:
            self.out.append(" " if self._cell else "\n")

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif not self._drop:
            self.out.append(re.sub(r"\s+", " ", data))


def html_text(source: str) -> tuple[str, str]:
    p = _Text()
    p.feed(source)
    lines = (re.sub(r"\s+", " ", x).strip(" |") for x in "".join(p.out).split("\n"))
    return re.sub(r"\s+", " ", html.unescape(p.title)).strip(), "\n".join(x for x in lines if x)


_BUTTONISH = re.compile(
    r"\b(?:[ABXYLRZC]|ZL|ZR|L[123B]|R[123B]|LT|RT|START|SELECT)\b(?=\s*(?:button|trigger|\||\]|:|-|–|=))|"
    r"\b(?:button|trigger|d-?pad|control pad|control stick|analog(?:ue)? stick|joystick|left stick|right stick|"
    r"circle|triangle|square|cross|options|touchpad|press|hold)\b", re.I)
_TOPIC = re.compile(r"\b(?:controls?|controller|button layout|basic controls|how to play)\b", re.I)


def passage(text: str, size: int = PASSAGE) -> str:
    """The parts of a long page that talk about buttons, in their own order."""
    if len(text) <= size:
        return text
    step = 900
    parts = [text[i:i + step] for i in range(0, len(text), step)]
    score = [len(_BUTTONISH.findall(p)) + 2 * min(3, len(_TOPIC.findall(p))) for p in parts]
    smooth = [s + 0.5 * (score[i - 1] if i else 0) + 0.5 * (score[i + 1] if i + 1 < len(score) else 0)
              for i, s in enumerate(score)]
    best = sorted(sorted(range(len(parts)), key=lambda i: -smooth[i])[:size // step])
    out, last = "", None
    for i in best:
        out += ("" if last is None or i == last + 1 else "\n[...]\n") + parts[i]
        last = i
    return out


def fingerprint(text: str) -> str:
    """Changes only when the button text changes, not when an advert or a date does."""
    lines = [re.sub(r"\W+", " ", x).strip().lower() for x in text.splitlines() if _BUTTONISH.search(x)]
    return hashlib.sha256("\n".join(lines).encode()).hexdigest()[:16]


def read_page(url: str) -> Page:
    u = urlsplit(url)
    host = (u.hostname or "").lower()
    if any(s in host for s in SKIP):
        raise Unreadable("not a page of text")
    rules = _robots(host)
    if rules is None:
        raise Unreadable("its rules for bots can't be read")
    if not robots_allow(rules, url):
        raise Unreadable("the site asks AI readers to stay out")
    r = _get(url)
    if r.status_code != 200:
        raise Unreadable(f"the site answered {r.status_code}")
    kind = r.headers.get("Content-Type", "")
    if "html" not in kind and "text/plain" not in kind:
        raise Unreadable("not a page of text")
    if (urlsplit(r.url).hostname or "") != host:
        other = _robots(urlsplit(r.url).hostname or "")
        if other is None or not robots_allow(other, r.url):
            raise Unreadable("the site asks AI readers to stay out")
    raw = _body(r)
    if play_site(raw):
        raise Unreadable("it runs copied games, so its button list can't be trusted")
    title, text = html_text(raw) if "html" in kind else ("", raw)
    if len(text) < 200:
        raise Unreadable("the page has no text without a browser")
    return Page(r.url, title, text)


# ---- finding pages ----------------------------------------------------------------------
def _words(s: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9]+", s.lower().replace("é", "e"))
            if w not in {"the", "of", "a", "and", "version", "edition"}]


def about(title: str, game: str) -> bool:
    have, want = set(_words(title)), _words(game)
    return sum(w in have for w in want) >= max(1, round(0.75 * len(want)))


_MANUAL_WORDS = set("""manual manuals instruction instructions booklet book scan scans scanned game nintendo sony sega
    microsoft pal ntsc usa us uk eu europe eur en eng english pt fr de es it jp version color full hq dpi 300dpi 400dpi
    600dpi 800dpi pdf owner s player guide complete hd boy advance""".split())


def other_words(title: str, known: list[str]) -> set[str]:
    return set(_words(title)) - _MANUAL_WORDS - {w for k in known for w in _words(k)}


def same_search(q: str, tried: list[str]) -> bool:
    return any(set(_words(q)) == set(_words(t)) for t in tried)


def find_manuals(game: str, console: str, short: list[str]) -> list[dict]:
    """Scanned manuals on archive.org whose text has been read by its OCR."""
    q = "title:(" + " AND ".join(_words(game)[:6]) + ") AND title:(manual OR instruction OR booklet) AND mediatype:texts"
    r = requests.get("https://archive.org/advancedsearch.php", timeout=30, headers={"User-Agent": AGENT},
                     params={"q": q, "fl[]": ["identifier", "title", "language"], "rows": 15, "output": "json"})
    r.raise_for_status()
    out = []
    for d in r.json()["response"]["docs"]:
        title = str(d.get("title", ""))
        flat = re.sub(r"[^a-z0-9]", "", (title + d["identifier"]).lower())
        here = any(re.sub(r"[^a-z0-9]", "", n.lower()) in flat for n in [console, *short])
        if about(title, game) and here:
            english = str(d.get("language", "eng")).lower()[:2] == "en"
            out.append({"url": f"https://archive.org/details/{quote(d['identifier'])}", "title": title, "kind": "manual",
                        "rank": (len(other_words(title, [game, console, *short])), 0 if english else 1)})
    # "Golden Sun: The Lost Age" has words "Golden Sun" doesn't: the fewest extra words is the right game.
    out = [x for x in sorted(out, key=lambda x: x["rank"]) if x["rank"][0] <= 1]
    return [{k: x[k] for k in ("url", "title", "kind")} for x in out[:2]]


def read_manual(url: str) -> Page:
    ident = url.rstrip("/").rsplit("/", 1)[1]
    r = requests.get(f"https://archive.org/metadata/{ident}", timeout=30, headers={"User-Agent": AGENT})
    if r.status_code != 200:
        raise Unreadable(f"archive.org answered {r.status_code}")
    meta = r.json()
    name = next((f["name"] for f in meta.get("files", []) if f["name"].endswith("_djvu.txt")), None)
    if not name:
        raise Unreadable("the scan has no readable text")
    t = _get(f"https://archive.org/download/{ident}/{quote(name)}")
    if t.status_code != 200:
        raise Unreadable(f"archive.org answered {t.status_code}")
    return Page(url, str(meta.get("metadata", {}).get("title", ident)), _body(t))


def web_search(query: str, limit: int = 8) -> list[dict]:
    """Firecrawl's search. Works without a key (a small daily allowance) or with a free one."""
    key = os.environ.get("FIRECRAWL_API_KEY", "").strip()
    r = requests.post("https://api.firecrawl.dev/v2/search", json={"query": query[:480], "limit": limit}, timeout=70,
                      headers={"User-Agent": AGENT, **({"Authorization": f"Bearer {key}"} if key else {})})
    if r.status_code != 200:
        raise Unreadable(f"the web search answered {r.status_code}")
    data = r.json().get("data") or {}
    hits = data.get("web", []) if isinstance(data, dict) else data
    return [{"url": re.sub(r"[?#]?:~:.*$", "", h["url"]), "title": h.get("title") or "", "about": h.get("description") or "", "kind": "web"}
            for h in hits if str(h.get("url", "")).startswith("https://")]
