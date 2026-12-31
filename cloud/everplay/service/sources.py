"""What the Admin page reads (Daniel, 31 Dec): Firebase Crashlytics, New Relic and PostHog.

Each reader answers plain numbers for the phone, or {"off": reason} when its keys aren't set yet, so the
page can say which tool still needs connecting. Answers are kept for five minutes, which keeps every tool
well inside its free tier. No reader sends anything; they only read.
"""

from __future__ import annotations

import json
import os
import time
import urllib.request

CACHE_SECONDS = 300
_cache: dict[str, tuple[float, dict]] = {}


def cached(name: str, fn):
    hit = _cache.get(name)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    try:
        val = fn()
    except Exception as e:     # a tool that is down or refuses must not take the page with it
        val = {"error": f"{type(e).__name__}: {str(e)[:160]}"}
    _cache[name] = (time.time(), val)
    return val


def post_json(url: str, body: dict, headers: dict) -> dict:
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


# PostHog (US cloud, free up to 1 million events a month): how the app is used, and the AI agents' jobs.
POSTHOG_HOST = os.environ.get("POSTHOG_HOST", "https://us.posthog.com")


def hogql(query: str) -> list[list]:
    key, project = os.environ.get("POSTHOG_PERSONAL_KEY", ""), os.environ.get("POSTHOG_PROJECT", "")
    r = post_json(f"{POSTHOG_HOST}/api/projects/{project}/query/", {"query": {"kind": "HogQLQuery", "query": query}},
                  {"Authorization": f"Bearer {key}"})
    return r.get("results", [])


def posthog_on() -> bool:
    return bool(os.environ.get("POSTHOG_PERSONAL_KEY") and os.environ.get("POSTHOG_PROJECT"))


def analytics() -> dict:
    if not posthog_on():
        return {"off": "PostHog isn't connected yet"}
    def run():
        act = hogql("select uniqIf(distinct_id, timestamp > now() - interval 1 day), uniqIf(distinct_id, timestamp > now() - interval 7 day), "
                    "uniq(distinct_id) from events where timestamp > now() - interval 30 day")
        d1, d7, d30 = (act[0] if act else [0, 0, 0])
        screens = hogql("select properties.screen, count() c from events where event = 'screen' and timestamp > now() - interval 7 day "
                        "group by properties.screen order by c desc limit 6")
        games = hogql("select properties.game, count() c, uniq(distinct_id) from events where event = 'game_start' and timestamp > now() - interval 7 day "
                      "group by properties.game order by c desc limit 6")
        days = hogql("select toDate(timestamp) d, uniq(distinct_id) from events where timestamp > now() - interval 14 day group by d order by d")
        return {"active": {"day": d1, "week": d7, "month": d30},
                "screens": [{"name": s or "other", "views": c} for s, c in screens],
                "games": [{"game": g or "other", "starts": c, "people": p} for g, c, p in games],
                "days": [{"day": str(d), "people": n} for d, n in days]}
    return cached("analytics", run)


def agents() -> dict:
    """Jobs the AI agents report as an 'agent_job' event: {agent, ok, ms, error?}."""
    if not posthog_on():
        return {"off": "PostHog isn't connected yet"}
    def run():
        rows = hogql("select properties.agent a, count() n, countIf(properties.ok = true) good, avg(toFloat(properties.ms)) ms, max(timestamp) last "
                     "from events where event = 'agent_job' and timestamp > now() - interval 7 day group by a order by n desc limit 12")
        fails = hogql("select properties.agent, properties.error, count() c from events where event = 'agent_job' and properties.ok = false "
                      "and timestamp > now() - interval 7 day group by properties.agent, properties.error order by c desc limit 5")
        return {"agents": [{"agent": a or "other", "jobs": n, "success": round(100 * g / n) if n else 0, "avgMs": round(ms or 0), "last": str(last)}
                           for a, n, g, ms, last in rows],
                "failures": [{"agent": a or "other", "error": (e or "")[:120], "count": c} for a, e, c in fails]}
    return cached("agents", run)


# New Relic (free: 100 GB a month, one full user): crashes and errors from the app's mobile agent.
def nrql(query: str) -> list[dict]:
    key, account = os.environ.get("NEW_RELIC_API_KEY", ""), os.environ.get("NEW_RELIC_ACCOUNT", "")
    gql = "query($a: Int!, $q: Nrql!) { actor { account(id: $a) { nrql(query: $q) { results } } } }"
    r = post_json("https://api.newrelic.com/graphql", {"query": gql, "variables": {"a": int(account), "q": query}}, {"API-Key": key})
    return r["data"]["actor"]["account"]["nrql"]["results"]


def new_relic() -> dict:
    if not (os.environ.get("NEW_RELIC_API_KEY") and os.environ.get("NEW_RELIC_ACCOUNT")):
        return {"off": "New Relic isn't connected yet"}
    def run():
        crashes = nrql("SELECT count(*) AS 'count', uniqueCount(deviceUuid) AS 'users' FROM MobileCrash SINCE 7 days ago "
                       "FACET crashException LIMIT 8")
        errors = nrql("SELECT count(*) AS 'count', uniqueCount(deviceUuid) AS 'users' FROM MobileHandledException SINCE 7 days ago "
                      "FACET exceptionMessage LIMIT 5")
        def rows(rs, key):
            return [{"title": str(r.get(key) or r.get("facet") or "unknown")[:140], "count": r.get("count", 0), "users": r.get("users", 0)} for r in rs]
        return {"crashes": rows(crashes, "crashException"), "errors": rows(errors, "exceptionMessage")}
    return cached("newrelic", run)


# Crashlytics: read from its daily BigQuery export (free: 10 GB stored, 1 TB of queries a month).
CRASH_TABLE = os.environ.get("CRASHLYTICS_TABLE", "")       # project.firebase_crashlytics.app_everplay_phone_ANDROID


def bigquery_rows(sql: str) -> list[dict]:
    from google.cloud import bigquery
    return [dict(r) for r in bigquery.Client().query(sql).result()]


def crashlytics() -> dict:
    if not CRASH_TABLE:
        return {"off": "Crashlytics' BigQuery export isn't linked yet"}
    def run():
        rows = bigquery_rows(f"""
            SELECT issue_title, ANY_VALUE(issue_subtitle) AS sub, COUNT(*) AS events,
                   COUNT(DISTINCT installation_uuid) AS users, MAX(app_display_version) AS version
            FROM `{CRASH_TABLE}`
            WHERE is_fatal AND event_timestamp > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY)
            GROUP BY issue_title ORDER BY users DESC, events DESC LIMIT 8""")
        return {"issues": [{"title": (r["issue_title"] or "unknown")[:140], "detail": (r["sub"] or "")[:140],
                            "count": r["events"], "users": r["users"], "version": r["version"]} for r in rows]}
    return cached("crashlytics", run)
