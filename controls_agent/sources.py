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
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from html.parser import HTMLParser
from urllib.parse import quote, unquote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import requests

from .consoles import other_console

AGENT = "EverplayControlsBot/1.0"
SAME_KIND = ["EverplayControlsBot", "Claude-User", "ChatGPT-User", "Perplexity-User"]
SKIP = ("youtube.com", "youtu.be", "reddit.com", "facebook.com", "x.com", "twitter.com", "tiktok.com",
        "instagram.com", "amazon.", "ebay.", "pinterest.")
MAX_PAGE = 3_000_000
PASSAGE = 6500


# Sites that run a copied game in the browser. Their button lists are filler text or keyboard keys.
_PLAY_SITE = re.compile(r"emulator\s?js|ejs_player|play[^.\n]{0,60}\bin (?:your |the )?browser|\bunblocked\b|"
                        r"\bROMs? (?:download|file)|download[^.\n]{0,30}\bROMs?\b|(?:stick|keyboard)[^.\n]{0,30} works as the D-?pad|"
                        r"on-screen (?:gamepad|controls)|<title>[^<]{0,80}\b(?:play\b[^<]{0,60}\bonline|online emulator)", re.I)


# Known ones, and those met during this look-up: their pages in other languages don't always give it away.
_PLAYERS = {"nagori.games", "retropulsar.com", "emugamers.com", "rwemulator.com", "classicgamebase.com", "myemulator.onl", "ported2browser.sbs",
            "retrogamesnexus.com", "retrogamespace.com", "youconsoles.com", "classicemu.com", "emurom.net", "playeretro.com"}


def site_of(url: str) -> str:
    """The part of the address one owner controls, so two pages of one site count once."""
    parts = (urlsplit(url).hostname or "").lower().split(".")
    keep = 3 if len(parts) > 2 and len(parts[-1]) == 2 and parts[-2] in {"co", "com", "org", "net", "ac"} else 2
    return ".".join(parts[-keep:])


def play_site(source: str) -> bool:
    return _PLAY_SITE.search(source) is not None


class Unreadable(Exception):
    pass


@dataclass
class Page:
    url: str
    title: str
    text: str
    pictures: tuple[tuple[str, str], ...] = ()      # a manual's control pages: (address of the scan, what its OCR says)

    @property
    def site(self) -> str:
        return site_of(self.url)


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


def _body(r: requests.Response, most: int = MAX_PAGE) -> str:
    raw = b""
    try:
        for chunk in r.iter_content(65536):
            raw += chunk
            if len(raw) > most:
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


_BUTTON_FILE = re.compile(r"(?:button|btn|stick|pad|trigger|bumper|dpad|key|icon|switch|xbox|ps\d|playstation|gamepad|controller|"
                          r"(?:^|[-_ ])(?:[abxylrz]|zl|zr|l[123]|r[123]|lb|rb|lt|rt|cross|circle|square|triangle)(?:[-_ ]|$))", re.I)


def _picture_name(a: dict) -> str:
    """What a small picture shows: its description, or else a file name that names a button."""
    alt = (a.get("alt") or a.get("title") or a.get("aria-label") or "").strip()
    if 0 < len(alt) <= 40:
        return alt
    src = next((v for k in ("data-src", "data-lazy-src", "src") if (v := a.get(k)) and not v.startswith("data:")), "")
    stem = unquote(urlsplit(src).path.rsplit("/", 1)[-1]).rsplit(".", 1)[0]
    stem = re.sub(r"[-_ ]?\d{2,4}x\d{2,4}|[-_ ]?\d+px[-_ ]?", "", stem)
    return re.sub(r"[-_]+", " ", stem).strip() if len(stem) <= 40 and _BUTTON_FILE.search(stem) else ""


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
            name = _picture_name(dict(attrs))
            if name:
                self.out.append(f" [{name}] ")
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


_ENGLISH = re.compile(r"\b(?:the|to|and|you|your|of|with|is|when)\b", re.I)
_FOREIGN = re.compile(r"\b(?:le|les|des|vous|est|une|dans|der|die|das|und|sie|mit|den|el|los|las|una|para|con|il|di|che|per|gli|"
                      r"os|um|uma|com|botão|bouton|knop|het|een|van)\b", re.I)


def english(text: str) -> bool:
    return len(_FOREIGN.findall(text)) <= max(3, len(_ENGLISH.findall(text)))


def passages(text: str, most: int = 2) -> list[str]:
    """The button parts of a page in pieces the model can read carefully: a manual spreads them over many pages."""
    p = passage(text, PASSAGE * most)
    if len(p) <= PASSAGE * 1.15:
        return [p]
    cut = p.rfind("\n", 0, len(p) // 2 + 300)
    cut = cut if cut > len(p) // 4 else len(p) // 2
    return [p[:cut], p[max(0, cut - 200):]]


def passage(text: str, size: int = PASSAGE) -> str:
    """The parts of a long page that talk about buttons, in their own order."""
    if len(text) <= size:
        return text if english(text) else ""
    step = 900
    parts = [p for i in range(0, len(text), step) if english(p := text[i:i + step])]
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
    if site_of(url) in _PLAYERS:
        raise Unreadable("the site runs copied games, so its button lists can't be trusted")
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
        _PLAYERS.add(site_of(url))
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
    if ":" in game and len("".join(own := _words(game.split(":", 1)[1]))) >= 8 and all(w in have for w in own):
        return True
    return sum(w in have for w in want) >= max(1, round(0.75 * len(want)))


_MANUAL_WORDS = set("""manual manuals instruction instructions booklet book scan scans scanned game nintendo sony sega
    microsoft pal ntsc usa us uk eu europe eur en eng english pt fr de es it jp version color full hq dpi 300dpi 400dpi
    600dpi 800dpi pdf owner s player guide complete hd boy advance""".split())


def other_words(title: str, known: list[str]) -> set[str]:
    return set(_words(title)) - _MANUAL_WORDS - {w for k in known for w in _words(k)}


def same_search(q: str, tried: list[str]) -> bool:
    return any(set(_words(q)) == set(_words(t)) for t in tried)


# Collections on archive.org with one scanned manual per game, read by its OCR.
MANUALS = {
    24: ["NintendoGameBoyAdvanceManuals", "manual-game-boy-advance-golden-sun-en-de-fr-es-it"], 4: ["N64Manuals", "N64-manuals"],
    22: ["NintendoGameBoyColorManuals"], 33: ["NintendoGameBoyManuals"], 19: ["SNESManuals"], 18: ["NESManuals"],
    20: ["NintendoDSManuals"], 21: ["NintendoGameCubeManuals"], 5: ["wii-manuals_202508"], 12: ["xbox-360-manuals"],
    7: ["SonyPlaystationManuals"], 38: ["SonyPSPManuals"], 46: ["persona-4-golden"],
}
_OFFICIAL = ("nintendo-manuals-official-webpage", {24: "gameboy_advance_games/", 20: "ds_games/", 37: "3ds_games/", 5: "wii_games/", 41: "wiiu_games/"})


def _manual_file(names: list[str], game: str) -> str | None:
    """The file whose name is this game's. File names run words together, so letters are compared, and a longer
    title ("Golden Sun - The Lost Age") is another game."""
    want = "".join(_words(game))
    best: tuple[int, str] | None = None
    for n in names:
        stem = n.rsplit("/", 1)[-1].removesuffix("_djvu.txt")
        if re.search(r"[-_ (](?:fr|es|de|it|pt|jp|nl)\)?$", stem, re.I) and not re.search(r"[-_ (]en[-_,]", stem, re.I):
            continue
        stem = re.sub(r"\([^)]*\)|\.pdf$|^manual[-_ ]+(?:nintendo[-_ ]?(?:64|ds|3ds|wii)?|gameboyadvance|3ds|wii|ds|gba)?|^(?:3ds|agb|wii|ntr)[-_ ]"
                      r"|(?:[-_ ](?:en|de|fr|es|it))+$|usa.*$", "", stem, flags=re.I)
        have = "".join(_words(re.sub(r"([a-z])([A-Z])", r"\1 \2", stem)))
        # "Super Mario World - Super Mario Advance 2" is still Super Mario World: up to one more title is allowed
        if have == want:
            return n
        if sorted(have) == sorted(want) and (best is None or best[0] > 0):
            best = (0, n)                       # "Legend of Zelda, The - ..." in another order
        elif len(want) >= 12 and want in have and "advance" in have.replace(want, ""):
            best = best or (1, n)
    return best[1] if best else None


@lru_cache(maxsize=32)
def _files(item: str) -> tuple[str, ...]:
    r = requests.get(f"https://archive.org/metadata/{item}/files", timeout=40, headers={"User-Agent": AGENT})
    r.raise_for_status()
    return tuple(f["name"] for f in r.json().get("result", []) if f["name"].endswith("_djvu.txt"))


def collected_manuals(game: str, platform: int) -> list[dict]:
    out = []
    where = [(i, "") for i in MANUALS.get(platform, [])]
    if platform in _OFFICIAL[1]:
        where.append((_OFFICIAL[0], _OFFICIAL[1][platform]))
    for item, folder in where:
        try:
            name = _manual_file([n for n in _files(item) if n.startswith(folder)], game)
        except (requests.RequestException, ValueError):
            continue
        if name:
            out.append({"url": f"https://archive.org/details/{item}/{quote(name.removesuffix('_djvu.txt'))}", "title": f"{game} manual", "kind": "manual"})
    return out


# How Nintendo writes the console in a product code: "[AGB-BPGE-USA-2]"
_CODE = {24: "agb", 22: "cgb", 33: "dmg", 4: "nus", 19: "sns", 21: "dol", 20: "ntr", 37: "ctr", 5: "rvl"}


def find_manuals(game: str, console: str, short: list[str], platform: int = 0, alone: bool = False) -> list[dict]:
    """Scanned manuals on archive.org whose text has been read by its OCR: the big collections, then single ones.
    "alone": no other console has a game of this name, so a manual that names no console is the right one."""
    out = collected_manuals(game, platform)
    q = "title:(" + " AND ".join(_words(game)[:6]) + ") AND title:(manual OR instruction OR booklet) AND mediatype:texts"
    r = requests.get("https://archive.org/advancedsearch.php", timeout=30, headers={"User-Agent": AGENT},
                     params={"q": q, "fl[]": ["identifier", "title", "language"], "rows": 15, "output": "json"})
    r.raise_for_status()
    more = []
    for d in r.json()["response"]["docs"]:
        title = str(d.get("title", ""))
        flat = re.sub(r"[^a-z0-9]", "", (title + d["identifier"]).lower())
        here = any(re.sub(r"[^a-z0-9]", "", n.lower()) in flat for n in [console, *short]) \
            or re.search(rf"\b{_CODE.get(platform, '-')}-", title.lower()) is not None \
            or alone and not other_words(title, [game]) and not other_console(platform, title)
        lang = d.get("language", "eng")
        english = any(str(x).lower()[:2] == "en" for x in (lang if isinstance(lang, list) else [lang]))
        if not about(title, game) or not here or not english or re.search(r"manual-(?:pt|fr|es|de|it)-|\((?:PT|FR|ES|DE|IT)\b", title + d["identifier"]):
            continue
        more.append({"url": f"https://archive.org/details/{quote(d['identifier'])}", "title": title, "kind": "manual",
                     "rank": len(other_words(re.sub(r"\[[^\]]*\]", " ", title), [game, console, *short]))})
    # "Golden Sun: The Lost Age" has words "Golden Sun" doesn't: the fewest extra words is the right game.
    more = [x for x in sorted(more, key=lambda x: x["rank"]) if x["rank"] <= 1]
    return (out + [{k: x[k] for k in ("url", "title", "kind")} for x in more])[:3]


def read_manual(url: str) -> Page:
    ident, _, inner = url.split("/details/", 1)[1].partition("/")
    if inner:
        name, title = unquote(inner) + "_djvu.txt", unquote(inner)
    else:
        r = requests.get(f"https://archive.org/metadata/{ident}", timeout=30, headers={"User-Agent": AGENT})
        if r.status_code != 200:
            raise Unreadable(f"archive.org answered {r.status_code}")
        meta = r.json()
        name = next((f["name"] for f in meta.get("files", []) if f["name"].endswith("_djvu.txt")), None)
        title = str(meta.get("metadata", {}).get("title", ident))
    if not name:
        raise Unreadable("the scan has no readable text")
    stem = f"https://archive.org/download/{ident}/{quote(name.removesuffix('_djvu.txt'))}"
    t = _get(stem + "_djvu.txt")
    if t.status_code != 200:
        raise Unreadable(f"archive.org answered {t.status_code}")
    text, pictures = _body(t), ()
    try:
        x = _get(stem + "_djvu.xml")
        if x.status_code == 200:
            pictures = tuple((f"{stem}.pdf#{n}", said) for n, said in control_pages(_body(x, 25_000_000)))
    except Unreadable:
        pass                        # the text alone will do
    return Page(url, title, text, pictures)


_CONTROL_TITLE = re.compile(r"\b(?:controls?|controller (?:functions?|layout)|control functions?|button functions?|basic (?:controls|operation|moves)|"
                            r"using the (?:game ?boy|controller)|how to play|game controls)\b", re.I)


def control_pages(xml: str, most: int = 2) -> list[tuple[int, str]]:
    """The scanned pages that show the controls. A manual draws the console with lines to its buttons, and the OCR
    loses which line belongs to which button, so these pages are looked at as pictures."""
    out = []
    for n, page in enumerate(re.split(r"<OBJECT\b", xml)[1:]):
        said = html.unescape(" ".join(re.findall(r"<WORD\b[^>]*>([^<]*)</WORD>", page)))
        if len(said) < 40 or not english(said) or re.search(r"\bcontents\b", said[:200], re.I):
            continue
        score = min(12, len(_BUTTONISH.findall(said))) + 3 * min(2, len(_TOPIC.findall(said))) + (8 if _CONTROL_TITLE.search(said[:160]) else 0)
        kinds = len({m.lower() for m in re.findall(r"\b(?:start|select|control (?:pad|stick)|[ABLRXYZ](?= button))\b", said, re.I)})
        out.append((score + 2 * kinds, n, said))
    return [(n, said) for score, n, said in sorted(out, key=lambda x: (-x[0], x[1]))[:most] if score >= 10]


@lru_cache(maxsize=1)
def _pdf(url: str) -> bytes:
    r = _get(url)
    if r.status_code != 200:
        raise Unreadable(f"the scan answered {r.status_code}")
    raw = b""
    for chunk in r.iter_content(1 << 20):
        raw += chunk
        if len(raw) > 300_000_000:
            raise Unreadable("the scan is too big")
    return raw


def picture(url: str) -> bytes:
    """One page of a scanned manual: "https://.../Golden Sun.pdf#6" is its seventh page."""
    import io

    import pypdfium2
    address, _, n = url.rpartition("#")
    try:
        pdf = pypdfium2.PdfDocument(_pdf(address))
        page = pdf[int(n)]
        buf = io.BytesIO()
        page.render(scale=1400 / max(page.get_size())).to_pil().convert("RGB").save(buf, "JPEG", quality=88)
    except (pypdfium2.PdfiumError, IndexError, requests.RequestException) as e:
        raise Unreadable(f"the scan can't be opened: {type(e).__name__}") from e
    return buf.getvalue()


def copied(text: str, others: list[str]) -> bool:
    """Sites reprint each other's guides. Two copies of one text are one source."""
    def runs(t: str) -> set[tuple[str, ...]]:
        w = re.findall(r"[a-z0-9]+", t.lower())
        return {tuple(w[i:i + 6]) for i in range(len(w) - 5)}
    mine = runs(text)
    return any(len(mine & o) > 0.3 * max(1, min(len(mine), len(o))) for o in map(runs, others) if mine and o)


_NOT_CONTROLS = re.compile(r"\b(?:debug|trainer|cheat ?beacon|update history|patch notes|LAN play|mods?|mod ?menu|rom ?hack|3dsport|decomp\w*|config|cheats?)\b", re.I)


def names_game(page: Page, game: str, rivals: list[list[str]] = ()) -> str | None:
    """Why this page isn't about the game, or None when it is. A search also brings pages about the console's
    controller, and about the sequel."""
    flat = lambda t: re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower())
    head = page.title + " " + unquote(urlsplit(page.url).path)
    have, want = flat(head) + " " + flat(page.text[:300]), _words(game)
    # "Wind Waker controls" is enough for The Legend of Zelda: The Wind Waker.
    wants = [want] + ([w] if ":" in game and len("".join(w := _words(game.split(":", 1)[1]))) >= 8 else [])
    if not any(sum(w in have for w in x) >= max(1, round(0.75 * len(x))) for x in wants):
        return "its title doesn't name this game"
    if _NOT_CONTROLS.search(re.sub(r"[-_]", " ", page.title + " " + unquote(urlsplit(page.url).path).rstrip("/").rsplit("/", 1)[-1])) and not _NOT_CONTROLS.search(game):
        return "it isn't about the game's normal controls"
    said = set(_words(page.title)) or set(_words(head))
    if any(set(r) <= said for r in rivals):
        return "it is about another game of the series"
    # "Crash Bandicoot 2 slide" is the sequel, though it leaves out "Cortex Strikes Back". Remakes often play differently.
    text = " ".join(_words(head))
    if any(r[0].isdigit() and re.search(rf"\b{re.escape(' '.join(want))} {r[0]}\b", text) for r in rivals):
        return "it is about another game of the series"
    if (other := re.search(r"\b(?:trilogy|collection|remake|remastered)\b", text)) and other[0] not in want:
        return "it is about a remake"
    return None


def web_search(query: str, limit: int = 20) -> list[dict]:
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
