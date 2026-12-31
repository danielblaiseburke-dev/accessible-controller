import gzip
import json

import pytest

from controls_agent import sources
from controls_agent.consoles import CONSOLES, find_console, named_in, other_console, valid
from controls_agent.graph import build, changed, fold, keep_proven, keep_seen, settle, tidy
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
            {"button": b, "quote": f"{b} button: {a}", "uses": [a]} for b, a in (x.split(" button: ") for x in text.splitlines()[1:])]}

    def look(self, game, console, ids, picture):
        return {"right_page": True, "controls": [{"button": b, "quote": "", "uses": [a]} for b, a in GOOD.items()]}

    def group(self, game, console, button, uses):
        out = {}
        for i, u in enumerate(uses, 1):
            out.setdefault(u.split()[0].lower(), []).append(i)
        return [{"use": k, "numbers": v} for k, v in out.items()]

    def new_search(self, game, console, tried):
        return f"another search {len(tried)}"


class FakeSources:
    fingerprint = staticmethod(sources.fingerprint)
    passages = staticmethod(sources.passages)
    names_game = staticmethod(sources.names_game)
    copied = staticmethod(lambda text, others: False)      # every stand-in page reads the same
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
        return Page(url, "Metroid Fusion", text_for(self.pages[url]))


def run(pages, picture=None, per=99):
    m = FakeModel(pages)
    out = build(m, FakeSources(pages, per), say=lambda s: None).invoke({"game": GAME, "picture": picture}, {"recursion_limit": 99})
    return out["result"], m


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
        {"button": "A", "quote": "A button: jump", "uses": ["jump"]},
        {"button": "ZR", "quote": "ZR: shoot", "uses": ["Shoot"]},          # not on a Game Boy Advance
        {"button": "L", "quote": "L button: aim", "uses": ["Aim"]}]}        # not in the page
    assert keep_proven(found, page, 24) == {"A": ["Jump"]}
    assert keep_proven({**found, "right_page": False}, page, 24) == {}


def test_a_quote_has_to_sit_beside_the_buttons_name():
    page = "A Button | Jump | Uncurl\nB Button | Fire the beam\nL\nAim diagonally"
    row = lambda b, q: {"right_page": True, "controls": [{"button": b, "quote": q, "uses": ["fly"]}]}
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


def by_word(button, uses):
    return FakeModel({}).group("", "", button, uses)


FULL = {**GOOD, "SELECT": "Items", "DPAD": "Move"}


def test_it_stops_when_every_button_is_settled():
    r, m = run({f"https://{x}.com/a": FULL for x in ("one", "two", "three", "four", "five")})
    assert r["status"] == "agree" and list(r["controls"]) == ["DPAD", "A", "B", "START", "SELECT", "L", "R"]
    assert m.asked == 3 and len(r["sources"]) == 3 and len(r["prints"]) == 3


def test_it_reads_on_while_a_button_is_missing():
    r, m = run({**{f"https://{x}.com/a": GOOD for x in ("one", "two", "three")}, "https://four.com/a": FULL, "https://five.com/a": FULL})
    assert m.asked == 5 and r["controls"]["SELECT"] == "Items"


def reading(site, **controls):
    return {"site": site, "url": site, "controls": {k: v if isinstance(v, list) else [v] for k, v in controls.items()}}


def test_two_pages_of_one_site_never_agree():
    a = reading("a", A="Jump", B="Fire")
    assert settle([a, {**a, "url": "a2"}], by_word)["agreed"] == {}


def test_the_same_question_is_asked_once():
    asked, known = [], {}

    def ask(b, uses):
        asked.append(b)
        return by_word(b, uses)
    two = [reading("a", A="Jump"), reading("b", A="Attack")]
    settle(two, ask, known)
    assert settle(two, ask, known)["disputed"] == ["A"] and asked == ["A"]


def test_two_poor_pages_cannot_outvote_the_others():
    good, poor = "Use the item", "Open menu"
    two = [reading("a", SELECT=poor), reading("b", SELECT=poor)]
    assert settle(two, by_word)["agreed"] == {"SELECT": poor}
    assert settle([*two, reading("c", SELECT=good), reading("d", SELECT=good)], by_word)["disputed"] == ["SELECT"]
    assert settle([*two, *(reading(x, SELECT=x + " something else") for x in "cdef")], by_word)["disputed"] == ["SELECT"]
    r = settle([*two, *(reading(x, SELECT=good) for x in "cde")], by_word)
    assert r["agreed"] == {"SELECT": good} and r["sources"] == ["c", "d", "e"]


def test_the_games_manual_and_one_site_settle_a_button():
    r = settle([reading("archive.org", B="Punch"), reading("a", B="Jump"), reading("b", B="Jump"), reading("c", B=["Dive", "Punch"]), reading("d", B="Run")], by_word)
    assert r["agreed"]["B"] == "Punch"


def test_only_shared_uses_are_kept():
    r = settle([reading("a", A=["Talk", "Run"]), reading("b", A=["Lift", "Talk"]), reading("c", A=["Swim"])], by_word)
    assert r["agreed"] == {"A": "Talk"}


def test_c_buttons_as_a_group_speak_for_each():
    r = settle([reading("a", C="Use items"), reading("b", C_LEFT="Use items", C_DOWN="Use items", C_RIGHT="Use items", C_UP="Look"),
                reading("c", C_UP="Look")], by_word)
    assert r["agreed"] == {"C_LEFT": "Use items", "C_DOWN": "Use items", "C_RIGHT": "Use items", "C_UP": "Look"}


def test_what_the_library_had_from_one_site_counts_as_that_site():
    before = {"controls": {**GOOD, "SELECT": "Item"}, "sources": ["https://wiki.org/x"], "status": "one source"}
    out = build(FakeModel({"https://one.com/a": GOOD}), FakeSources({"https://one.com/a": GOOD}), say=lambda s: None).invoke(
        {"game": GAME, "picture": None, "before": before}, {"recursion_limit": 99})["result"]
    assert out["status"] == "agree" and "https://wiki.org/x" in out["sources"] and out["unconfirmed"]["SELECT"]["says"] == "Item"


@pytest.mark.parametrize("button,quote,page,platform,kept", [
    ("Y", "Cancels the item selected.", "Y BUTTON\nCancels the item selected.", 19, "Y"),
    ("A", "Select a command", "A Button | Select a command", 24, "A"),
    ("TRIANGLE", "Character skill | [L2] + [triangle]", "Character skill | [L2] + [triangle]", 167, "L2+TRIANGLE"),
    ("L2", "Character skill | [L2]", "Skill | [L2]\nCharacter skill | [L2] + [triangle]", 167, "L2+TRIANGLE"),
    ("LSTICK", "Move | [L]", "Move | [L]\nJump | [cross]", 167, "LSTICK"), ("LSTICK", "Move | [L]", "Move | [L]", 130, None),
    ("DPAD", "+Control Pad: move", "+Control Pad: move", 24, "DPAD"), ("DPAD_LEFT", "\u2190 - Switch weapon", "\u2190 - Switch weapon", 169, "DPAD_LEFT")])
def test_ways_pages_write_buttons(button, quote, page, platform, kept):
    found = {"right_page": True, "controls": [{"button": button, "quote": quote, "uses": ["Do it"]}]}
    assert list(keep_proven(found, page, platform)) == ([kept] if kept else [])


def test_a_manuals_control_page_is_found_and_checked():
    word = lambda s: "".join(f'<WORD coords="1">{w}</WORD>' for w in s.split())
    xml = "".join(f"<OBJECT data='x'>{word(p)}</OBJECT>" for p in (
        "Thank you for buying this game and enjoy the story of the hero",
        "CONTROLS Press the A Button to jump and the B Button to attack with your sword. START pauses and SELECT opens the map",
        "The story of the kingdom and the hero who saved it from the dark"))
    assert [n for n, _ in sources.control_pages(xml)] == [1]
    found = {"right_page": True, "controls": [{"button": "B", "quote": "Attack with sword", "uses": ["Attack"]},
                                              {"button": "A", "quote": "Teleport far away", "uses": ["Teleport"]}]}
    assert keep_seen(found, "attack with your sword", 24) == {"B": ["Attack"]}


def test_a_page_about_one_trick_does_not_speak_against():
    trick = {**reading("t", A="Rotate"), "full": False}
    assert settle([reading("a", A="Jump"), reading("b", A="Jump"), trick, {**trick, "site": "u"}, {**trick, "site": "v", "controls": {"A": ["Glue"]}}],
                  by_word)["agreed"]["A"] == "Jump"


def test_a_use_the_model_forgets_still_counts():
    r = settle([reading("a", B="Jump"), reading("b", B="Jump"), reading("c", B="Roll")], lambda b, uses: [{"use": "Roll", "numbers": [2]}])
    assert r["agreed"] == {"B": "Jump"}


def test_copied_guides_are_one_source():
    a = "Press the A button to jump over a pit and hold the B button to run faster than the enemies behind you."
    assert sources.copied("Intro. " + a, [a]) and not sources.copied(a, ["The A button makes the hero jump. Use B to run away from an enemy quickly."])


def test_a_manuals_page_is_drawn_from_its_pdf(monkeypatch):
    import io

    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (300, 400), "white").save(buf, "PDF", save_all=True, append_images=[Image.new("RGB", (400, 300), "red")])
    monkeypatch.setattr(sources, "_pdf", lambda url: buf.getvalue())
    im = Image.open(io.BytesIO(sources.picture("https://archive.org/download/x/y.pdf#1")))
    assert im.width > im.height and im.getpixel((50, 50))[0] > 200 and im.getpixel((50, 50))[1] < 60
    with pytest.raises(Unreadable):
        sources.picture("https://archive.org/download/x/y.pdf#7")


def test_directions_and_stick_presses_are_folded():
    assert fold({"DPAD_LEFT": ["Move left"], "DPAD_RIGHT": ["Move right", "Enter pipes"]}) == {"DPAD_RIGHT": ["Enter pipes"], "DPAD": ["Move"]}
    assert fold({"RSTICK": ["Camera", "Melee"], "RSTICK_CLICK": ["Melee"]})["RSTICK"] == ["Camera"]
    assert fold({"DPAD_UP": ["Climb"], "DPAD": ["Walk"]}) == {"DPAD_UP": ["Climb"], "DPAD": ["Walk"]}
    r = settle([reading(x, RSTICK=["Melee"], RSTICK_CLICK=["Melee attack"], LSTICK=["Move"], LSTICK_CLICK=["Sprint"]) for x in "ab"], by_word)
    assert "RSTICK" not in r["agreed"] and r["agreed"]["LSTICK"] == "Move"


def test_a_rare_extra_use_is_dropped():
    many = [reading(x, L1=["Transform weapon"]) for x in "abcde"] + [reading(x, L1=["Transform weapon", "Firearm"]) for x in "fg"]
    assert settle(many, by_word)["agreed"]["L1"] == "Transform weapon"
    assert settle(many[3:], by_word)["agreed"]["L1"] == "Transform weapon, firearm"


def test_sequels_and_remakes_are_other_games():
    more = [["2", "cortex", "strikes", "back"]]
    why = lambda t: sources.names_game(Page("https://a.com/" + t.lower().replace(" ", "-"), t, ""), "Crash Bandicoot", more)
    assert why("Crash Bandicoot 2 slide high jump") and why("Crash Bandicoot N Sane Trilogy controls")
    assert why("Crash Bandicoot controls") is None


def test_uses_are_tidied():
    assert tidy(["jump, swim.", "Jump", "no function"]) == ["Jump", "Swim"]


@pytest.mark.parametrize("title,url,why", [
    ("Hollow Knight controls", "https://a.com/x", False), ("Hollow Knight: Silksong controls", "https://a.com/x", True),
    ("Nintendo 64 controller", "https://a.com/n64", True), ("Controls", "https://a.com/hollow-knight/controls", False)])
def test_pages_about_something_else(title, url, why):
    assert bool(sources.names_game(Page(url, title, ""), "Hollow Knight", [["silksong"]])) is why


def test_pages_about_another_console():
    assert other_console(24, "Super Mario World (SNES) controls") and not other_console(24, "for SNES and Game Boy Advance")
    assert not other_console(24, "Controls") and not other_console(167, "PS4 and PC")


@pytest.mark.parametrize("game,file", [
    ("Golden Sun", "Golden Sun (USA, Europe)"), ("The Legend of Zelda: The Minish Cap", "Legend of Zelda, The - The Minish Cap (USA)"),
    ("Super Mario World", "Manual_GameBoyAdvance_SuperMarioWorldSuperMarioAdvance2_EN_DE_FR_ES_IT"), ("Kirby's Dream Land", None)])
def test_the_right_manual_in_a_collection(game, file):
    names = [n + "_djvu.txt" for n in ("Golden Sun - The Lost Age (USA, Europe)", "Golden Sun (USA, Europe)", "Kirby's Dream Land 2 (USA)",
             "Legend of Zelda, The - The Minish Cap (USA)", "Manual_GameBoyAdvance_SuperMarioWorldSuperMarioAdvance2_EN_DE_FR_ES_IT")]
    assert sources._manual_file(names, game) == (file and file + "_djvu.txt")


def test_foreign_parts_of_a_manual_are_dropped():
    assert sources.passages("Botão A: Selecciona um comando para o jogador com os menus. " * 4) == [""]
    assert len(sources.passages("Press the A Button to jump. You can swim with it.\n" * 400)) == 2


@pytest.mark.parametrize("page,yes", [
    ("<script src=EmulatorJS/loader.js>", True), ("Play Pokemon LeafGreen online in your browser", True), ("GBA ROM download", True),
    ("Please enable JavaScript in your browser. Play online with friends.", False), ("A button: Jump", False),
    ("<title>Splatoon 3: the ins and outs of playing online</title>", False), ("<title>Play Golden Sun online</title>", True)])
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
            {"identifier": "gs1-pt", "title": "Golden Sun - Manual (Game Boy Advance) (PT-PT)"},
            {"identifier": "gs1-gba", "title": "Golden Sun - Manual [AGB-AGSE-USA]"}]
    reply = type("R", (), {"raise_for_status": lambda s: None, "json": lambda s: {"result": [], "response": {"docs": docs}}})()
    monkeypatch.setattr(sources.requests, "get", lambda *a, **k: reply)
    assert [m["url"] for m in sources.find_manuals("Golden Sun", "Game Boy Advance", ["gba"], 24) if "/gs" in m["url"]] == ["https://archive.org/details/gs1-gba"]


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
