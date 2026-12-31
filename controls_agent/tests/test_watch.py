"""A whole look-up against a stand-in model server and a stand-in LangSmith, to see what would be sent."""
import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from PIL import Image

from controls_agent import watch
from controls_agent.graph import build
from controls_agent.model import Model
from controls_agent.tests.test_agent import GAME, GOOD, FakeSources, text_for

KEY = "lsv2_tr_0123456789abcdef0123456789abcdef"


@pytest.fixture
def server(monkeypatch):
    sent = []

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            self.reply({"version": "0.13.0", "batch_ingest_config": {"use_multipart_endpoint": True, "size_limit": 100,
                        "size_limit_bytes": 20971520, "scale_up_qsize_trigger": 1000, "scale_up_nthreads_limit": 4,
                        "scale_down_nempty_trigger": 4}})

        def do_POST(self):
            if self.headers.get("Transfer-Encoding") == "chunked":
                body = b""
                while n := int(self.rfile.readline().split(b";")[0], 16):
                    body += self.rfile.read(n)
                    self.rfile.readline()
                self.rfile.readline()
            else:
                body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if "chat" not in self.path:
                if self.headers.get("Content-Encoding") == "zstd":
                    import zstandard
                    body = zstandard.ZstdDecompressor().stream_reader(io.BytesIO(body)).read()
                sent.append((self.path, body))
                return self.reply({})
            rows = [{"button": b, "quote": f"{b} button: {a}", "uses": [a]} for b, a in GOOD.items()]
            self.reply({"id": "1", "object": "chat.completion", "created": 0, "model": "local", "choices": [
                {"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": json.dumps(
                    {"controls": rows, "right_page": True, "groups": [], "search": "one more search"})}}]})

        def reply(self, d):
            out = json.dumps(d).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def log_message(self, *a):
            pass

    s = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{s.server_port}"
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    monkeypatch.setenv("CONTROLS_MODEL_URL", url + "/v1")
    monkeypatch.setenv("LANGSMITH_ENDPOINT", url)
    monkeypatch.setenv("LANGSMITH_API_KEY", KEY)
    yield sent
    s.shutdown()


def look_up(picture=None):
    w = watch.Watch()
    src = FakeSources({"https://one.com/a": GOOD, "https://two.com/a": GOOD})
    src.read_page = lambda url: type(FakeSources({url: GOOD}).read_page(url))(url, url, text_for(GOOD) + "\nmail me@site.com")
    out = build(Model(), src, say=lambda s: None).invoke(
        {"game": GAME, "picture": picture}, {"recursion_limit": 99, **w.config(GAME, "Game Boy Advance", bool(picture))})
    w.finish()
    return out["result"]


def test_the_steps_are_sent_and_private_things_are_not(server):
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), "red").save(buf, "PNG")
    assert look_up(buf.getvalue())["status"] == "agree"
    body = b"".join(b for _, b in server).decode("utf-8", "replace")
    for step in ("Metroid Fusion (Game Boy Advance)", '"find"', '"read"', '"judge"', '"save"', "ChatOpenAI", "everplay-controls-agent",
                 "A button: Jump", "one.com"):
        assert step in body, step
    for private in (KEY, "base64,", "iVBOR", "\\x89PNG", "me@site.com"):
        assert private not in body, private


def test_without_a_key_nothing_is_sent(server, monkeypatch):
    monkeypatch.setenv("LANGSMITH_API_KEY", "")
    assert look_up()["status"] == "agree" and not server


def test_a_broken_langsmith_does_not_stop_the_look_up(server, monkeypatch):
    monkeypatch.setenv("LANGSMITH_ENDPOINT", "http://127.0.0.1:9")
    assert look_up()["status"] == "agree"
