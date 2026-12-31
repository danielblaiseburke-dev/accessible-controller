"""Takes the app's crash reports and usage, and writes them to Cloud Logging as Google wants them: errors show up in
Error Reporting, grouped, with an email for a new one if that is switched on there. Reached only as /report on the app's address."""

import json
import re

from flask import Flask, request

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024
ERROR = "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent"


def text(value, most: int) -> str:
    return re.sub(r"[^\n\x20-\uffff]", " ", str(value or ""))[:most]


def line(one: dict, agent: str) -> dict:
    out = {"app": "everplay-test", "version": text(one.get("version"), 20), "visit": text(one.get("visit"), 12), "at": text(one.get("at"), 30), "phone": agent}
    name = text(one.get("name"), 80)
    if one.get("kind") == "error":
        what = text(one.get("text"), 4000) or name
        return {**out, "severity": "ERROR", "@type": ERROR, "message": what, "serviceContext": {"service": "everplay-test", "version": out["version"]},
                "context": {"httpRequest": {"userAgent": agent}, "reportLocation": {"filePath": "app", "lineNumber": 1, "functionName": name}}, "doing": text(one.get("doing"), 80)}
    data = one.get("data") if isinstance(one.get("data"), dict) else {}
    return {**out, "severity": "INFO", "message": name, "event": name, "data": {text(k, 40): v if isinstance(v, (bool, int, float)) else text(v, 300) for k, v in list(data.items())[:12]}}


@app.post("/report")
def report():
    items = request.get_json(silent=True)
    if not isinstance(items, list) or len(items) > 10 or not all(isinstance(i, dict) for i in items):
        return "", 400
    agent = text(request.headers.get("User-Agent"), 300)
    for one in items:
        print(json.dumps(line(one, agent)), flush=True)
    return "", 204
