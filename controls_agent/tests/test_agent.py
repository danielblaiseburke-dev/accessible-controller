import gzip
import json

import pytest

from controls_agent import sources
from controls_agent.consoles import CONSOLES, find_console, named_in, valid
from controls_agent.graph import build, changed, enough, keep_proven, settle
from controls_agent.library import Library, find_game, merge
from controls_agent.sources import Page, Unreadable

GAME = {"igdb": 1, "name": "Metroid Fusion", "platform": 24}
GOOD = {"A": "Jump", "B": "Fire", "L": "Aim diagonally", "R": "Arm missiles", "START": "Map"}


def text_for(controls):
    return "Metroid Fusion controls\n" + "\n".join(f"{b} button: {a}" for b, a in controls.items())


class FakeModel:
    def __init__(self, pages):
        self.pages, self.asked = pages, 0

    def read(self, game, console, ids, title, text):
        self.asked += 1
        return {"right_page": True, "controls": [
            {"button": b, "quote": f"{b} button: {a}", "action": a} for b, a in self.pages[title].items()]}

    def look(self, game, console, ids, picture):
        return {"right_page": True, "controls": [{"button": b, "quote": "", "action": a} for b, a in GOOD.items()]}

    def compare(self, game, pairs):
        return {b: {"button": b, "agree": x.lower() in y.lower() or y.lower() in x.lower(), "action": x}
                for b, (x, y) in pairs.items()}

    def new_search(self, game, console, tried):
        return f"another search {len(tried)}"


class FakeSources:
    fingerprint = staticmethod(sources.fingerprint)
    passage = staticmethod(sources.passage)
    about = staticmethod(sources.about)
    same_search = staticmethod(sources.same_search)

    def __init__(self, pages, per_search=99):
        self.pages, self.per, self.n = pages, per_search, 0

    def find_manuals(self, *a):
        return []

    def web_search(self, q):
        urls = list(self.pages)[self.n:self.n + self.per]
        self.n += len(urls)
        return [{"url": u, "title": "Metroid Fusion controls", "about": "", "kind": "web"} for u in urls]

    def read_page(self, url):
        if self.pages[url] is None:
            raise Unreadable("no")
        return Page(url, url, text_for(self.pages[url]))


def run(pages, picture=None, per=99):
    m = FakeModel(pages)
    out = build(m, FakeSources(pages, per), say=lambda s: None).invoke({"game": GAME, "picture": picture})
    return out["result"], m


def test_two_sites_agree_and_it_stops_there():
    r, m = run({"https://one.com/a": GOOD, "https://two.com/a": GOOD, "https://three.com/a": GOOD})
    assert r["status"] == "agree" and list(r["controls"]) == ["A", "B", "START", "L", "R"]
    assert m.asked == 2 and r["sources"] == ["https://one.com/a", "https://two.com/a"] and len(r["prints"]) == 2


def test_two_pages_of_one_site_are_one_source():
    r, _ = run({"https://www.one.com/a": GOOD, "https://guides.one.com/b": GOOD})
    assert r["status"] == "one source"


def test_disputed_and_single_buttons_are_left_out():
    r, _ = run({"https://one.com/a": {**GOOD, "SELECT": "Pause"}, "https://two.com/a": {**GOOD, "START": "Shoot"}})
    assert r["status"] == "agree" and "START" not in r["controls"] and "SELECT" not in r["controls"]
    assert "SELECT, START" in r["note"]


def test_it_searches_again_when_the_first_pages_fail():
    r, _ = run({"https://one.com/a": None, "https://two.com/a": GOOD, "https://three.com/a": GOOD}, per=1)
    assert r["status"] == "agree"


def test_nothing_found_saves_nothing():
    assert run({"https://one.com/a": None})[0] == {}


def test_a_picture_alone_is_marked_and_a_page_confirms_it():
    assert run({}, picture=b"x")[0]["status"] == "picture"
    r, _ = run({"https://one.com/a": GOOD}, picture=b"x")
    assert r["status"] == "agree" and "picture" in r["sources"]


def test_made_up_and_impossible_buttons_are_thrown_away():
    page = "A button: jump. ZR: shoot. B button: run"
    found = {"right_page": True, "controls": [
        {"button": "A", "quote": "A button: jump", "action": "jump"},
        {"button": "ZR", "quote": "ZR: shoot", "action": "Shoot"},          # not on a Game Boy Advance
        {"button": "L", "quote": "L button: aim", "action": "Aim"}]}        # not in the page
    assert keep_proven(found, page, 24) == {"A": "Jump"}
    assert keep_proven({**found, "right_page": False}, page, 24) == {}


def test_a_quote_has_to_sit_beside_the_buttons_name():
    page = "A Button | Jump | Uncurl\nB Button | Fire the beam\nL\nAim diagonally"
    row = lambda b, q: {"right_page": True, "controls": [{"button": b, "quote": q, "action": "x"}]}
    assert keep_proven(row("A", "Jump | Uncurl"), page, 24) and keep_proven(row("L", "Aim diagonally"), page, 24)
    assert keep_proven(row("A", "Leap over gaps"), "Leap over gaps | A\nRun fast | B", 24)
    assert not keep_proven(row("B", "Leap over gaps"), "Leap over gaps | A\nRun fast | B", 24)
    assert keep_proven(row("RB", "Attack (Right) | RB"), "Attack (Right) | R1 | RB", 169)
    assert not keep_proven(row("RB", "Attack (Right) | RB"), "Attack (Right) | R1 | LB\nGuard | L1 | RB", 169)
    assert not keep_proven(row("R", "Fire the beam"), page, 24) and not keep_proven(row("A", "Fire the beam"), page, 24)


@pytest.mark.parametrize("button,text,yes", [
    ("A", "press a button", False), ("A", "a Button | Jump", True), ("A", "press A", True), ("DPAD_DOWN", "D-Pad Down: whistle", True),
    ("DPAD_UP", "D-Pad Down: whistle", False), ("ZL+B", "Hold ZL and press B", True), ("LSTICK", "Left Stick", True),
    ("CROSS", "X Button", True), ("DPAD_UP", "D-Pad \u2191", True), ("DPAD_UP", "D-Pad \u2193", False), ("C_UP", "Up C Button", True), ("L", "ZL", False), ("ZR", "R", False)])
def test_button_names(button, text, yes):
    assert named_in(button, text) is yes


def test_buttons_held_together():
    assert valid("ZL+B", 130) and not valid("ZL+CROSS", 130) and not valid("A+A", 130)


def test_settle_needs_different_sites():
    a = {"site": "a", "url": "a", "controls": GOOD}
    assert not enough(settle([a, {**a, "url": "a2"}], lambda p: {}))


def test_the_same_question_is_asked_once():
    asked, known = [], {}
    a = {"site": "a", "url": "a", "controls": {"A": "Jump"}}
    b = {"site": "b", "url": "b", "controls": {"A": "Attack"}}

    def no(pairs):
        asked.append(pairs)
        return {k: {"agree": False, "action": ""} for k in pairs}
    settle([a, b], no, known)
    assert settle([a, b], no, known)["disputed"] == ["A"] and len(asked) == 1


def test_looking_again_never_loses_confirmed_buttons(tmp_path, monkeypatch):
    from controls_agent import __main__ as cli
    lib = Library(tmp_path / "c.json")
    lib.put({**GAME, "controls": {"A": "Jump", "SELECT": "Pause"}, "sources": ["x"], "status": "agree", "note": None})
    new = {**GAME, "controls": {"A": "Leap", "B": "Fire"}, "sources": ["y"], "status": "agree", "note": "n"}
    monkeypatch.setattr(cli, "Model", lambda: None)
    monkeypatch.setattr(cli, "build", lambda m, say: type("G", (), {"invoke": lambda *a: {"result": dict(new)}})())
    cli.look_up(lib, GAME)
    assert lib.get(1, 24)["controls"] == {"A": "Jump", "B": "Fire", "SELECT": "Pause"} and lib.get(1, 24)["sources"] == ["x", "y"]
    new.update(status="one source")
    cli.look_up(lib, GAME)
    assert lib.get(1, 24)["status"] == "agree"


def reading(site, **controls):
    return {"site": site, "url": site, "controls": controls}


def test_two_poor_pages_cannot_outvote_the_others():
    says = lambda pairs: {k: {"agree": x == y, "action": x} for k, (x, y) in pairs.items()}
    good, poor = "Use the item", "Open menu"
    two = [reading("a", SELECT=poor), reading("b", SELECT=poor)]
    assert settle(two, says)["agreed"] == {"SELECT": poor}
    assert settle([*two, reading("c", SELECT=good), reading("d", SELECT=good)], says)["disputed"] == ["SELECT"]
    r = settle([*two, *(reading(x, SELECT=good) for x in "cde")], says)
    assert r["agreed"] == {"SELECT": good} and r["sources"] == ["c", "d", "e"]


def test_what_the_library_had_from_one_site_counts_as_that_site():
    before = {"controls": {**GOOD, "SELECT": "Item"}, "sources": ["https://wiki.org/x"], "status": "one source"}
    out = build(FakeModel({"https://one.com/a": GOOD}), FakeSources({"https://one.com/a": GOOD}), say=lambda s: None).invoke(
        {"game": GAME, "picture": None, "before": before})["result"]
    assert out["status"] == "agree" and "https://wiki.org/x" in out["sources"] and "SELECT" in out["note"]


@pytest.mark.parametrize("page,yes", [
    ("<script src=EmulatorJS/loader.js>", True), ("Play Pokemon LeafGreen online in your browser", True), ("GBA ROM download", True),
    ("Please enable JavaScript in your browser. Play online with friends.", False), ("A button: Jump", False)])
def test_sites_that_run_copied_games(page, yes):
    assert sources.play_site(page) is yes


def test_every_console_can_be_found_and_library_buttons_exist():
    for pid, (name, short, _) in CONSOLES.items():
        assert find_console(name) == pid and all(find_console(s) == pid for s in short)
    with pytest.raises(ValueError):
        find_console("toaster")
    with open("library/controls.json", encoding="utf-8") as f:
        for g in json.load(f)["games"]:
            assert all(valid(b, g["platform"]) for b in g["controls"]), g["name"]


def test_find_game(tmp_path):
    c = tmp_path / "g.gz"
    c.write_bytes(gzip.compress(json.dumps({"games": [
        [1, "Pokémon Emerald Version", 2004, [24], "", 900], [2, "Pokémon Emerald Hack", 2010, [24], "", 1],
        [3, "Pokémon Emerald Version", 2004, [130], "", 5]]}).encode()))
    assert find_game(c, "pokemon emerald", 24)["igdb"] == 1
    with pytest.raises(LookupError):
        find_game(c, "Halo", 24)


def test_library_replaces_and_keeps(tmp_path):
    lib = Library(tmp_path / "x" / "c.json")
    lib.put({**GAME, "status": "one source"})
    lib.put({**GAME, "status": "agree"})
    assert [g["status"] for g in Library(lib.path).data["games"]] == ["agree"]


def test_two_lookups_that_finish_together_both_stay(tmp_path):
    before, mine, now = (Library(tmp_path / n) for n in ("b.json", "m.json", "n.json"))
    for x in (before, mine, now):
        x.put({**GAME, "status": "old"})
    mine.put({**GAME, "igdb": 2, "status": "agree"})
    now.put({**GAME, "igdb": 3, "status": "agree"})
    assert merge(now, before.path, mine.path) == 1
    assert sorted(g["igdb"] for g in Library(now.path).data["games"]) == [1, 2, 3]


def test_a_sequels_manual_is_not_this_games(monkeypatch):
    docs = [{"identifier": "gs2-gba", "title": "Golden Sun - The Lost Age - Manual (Game Boy Advance) (PT-PT)"},
            {"identifier": "gs1-gba", "title": "Golden Sun - Manual (Game Boy Advance) (PT-PT)"}]
    reply = type("R", (), {"raise_for_status": lambda s: None, "json": lambda s: {"response": {"docs": docs}}})()
    monkeypatch.setattr(sources.requests, "get", lambda *a, **k: reply)
    assert [m["url"] for m in sources.find_manuals("Golden Sun", "Game Boy Advance", ["gba"])] == ["https://archive.org/details/gs1-gba"]


def test_robots_rules():
    assert sources.robots_allow("User-agent: *\nDisallow: /private", "https://a.com/x")
    assert not sources.robots_allow("User-agent: *\nDisallow: /", "https://a.com/x")
    assert not sources.robots_allow("User-agent: Claude-User\nDisallow: /", "https://a.com/x")


@pytest.mark.parametrize("url", ["http://a.com/", "https://127.0.0.1/", "https://localhost/", "https://a.com:8080/"])
def test_private_addresses_are_refused(url, monkeypatch):
    monkeypatch.delenv("HTTPS_PROXY", raising=False)
    monkeypatch.delenv("https_proxy", raising=False)
    with pytest.raises(Unreadable):
        sources._public(url)


def test_page_text_keeps_tables_and_button_pictures():
    title, text = sources.html_text("<title>T</title><nav>menu</nav><table><tr><td><img alt='A Button'></td>"
                                    "<td><p>Jump</p></td></tr><tr><th>B</th><td>Run</td></tr></table><script>x</script>")
    assert title == "T" and text.splitlines() == ["[A Button] | Jump", "B | Run"]


def test_passage_finds_the_controls_in_a_long_page():
    long = "story words " * 2000 + "\nControls\nA button: Jump\nB button: Attack\n" + "more story " * 2000
    p = sources.passage(long)
    assert "A button: Jump" in p and len(p) < 8000


def test_changes_need_new_button_text():
    src = FakeSources({"https://one.com/a": GOOD})
    old = {"prints": {"https://one.com/a": sources.fingerprint(text_for(GOOD) + "\nUpdated today, 5 comments")}}
    assert changed(old, src) is False
    src.pages["https://one.com/a"] = {**GOOD, "A": "Spin"}
    assert changed(old, src) is True
    assert changed({"prints": {"https://gone.com/": "x"}}, src) is None
