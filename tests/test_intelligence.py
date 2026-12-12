"""Endpoints and plumbing added for the Research Intelligence dashboard."""
import json
import socket
import sys
import types

import pytest

from backend.events import EventSink
from backend.models import App, McpServer, Run, RunEvent
from backend.security import normalize_domain, ensure_public, RateLimiter
from backend.store import save_record
from tests.conftest import make_rec

MCP = {"registry_official": ["com.acme/mcp"], "registry_community": ["io.github.someone/acme-mcp"],
       "details": {"com.acme/mcp": {"repo": "https://github.com/acme/mcp", "remotes": ["https://mcp.acme.com/sse"]}}}


def seed(Session):
    with Session() as s:
        a = make_rec("acme", "Acme", "CRM and Sales", 1)
        a.update(domains=["acme.com"], mcp=MCP, in_composio=True, composio_toolkits=["acme"])
        a["auth_methods"]["evidence"] = [{"url": "https://blog.example.org/acme", "quote": "Acme uses OAuth"}]
        a["access_tier"].update(grounded=False, confidence_score=0.4, score_parts={"grounded": 0, "agreement": 0},
                                score_caps=["quote not found on the cited page"])
        save_record(s, a, pass_name="pass2")
        b = make_rec("beta", "Beta Docs", "Docs", 2, buildability={"value": "blocked"},
                     auth_methods={"value": ["api_key"]}, official_mcp={"value": "unknown"},
                     access_tier={"value": "paid_plan", "confidence": "low"})
        b.update(domains=["beta.com"], mcp={"registry_official": [], "registry_community": []})
        save_record(s, b, pass_name="pass2")


# ---------------------------------------------------------------- integrations

def test_integrations_filter_sort_page_and_export(client, Session):
    seed(Session)
    page = client.get("/integrations").json()
    assert page["total"] == 2 and page["items"][0]["slug"] == "acme"
    acme = page["items"][0]
    assert acme["mcp_official"] == 1 and acme["mcp_community"] == 1 and acme["in_composio"] is True
    assert acme["min_confidence"] == 0.4 and acme["evidence"] == 10
    assert [r["slug"] for r in client.get("/integrations?auth_method=api_key").json()["items"]] == ["beta"]
    assert [r["slug"] for r in client.get("/integrations?official_mcp=unknown").json()["items"]] == ["beta"]
    assert [r["slug"] for r in client.get("/integrations?mcp=official").json()["items"]] == ["acme"]
    assert [r["slug"] for r in client.get("/integrations?mcp=none").json()["items"]] == ["beta"]
    assert [r["slug"] for r in client.get("/integrations?sort=buildability&desc=true").json()["items"]] == ["beta", "acme"]
    p = client.get("/integrations?limit=1&offset=1").json()
    assert p["total"] == 2 and [r["slug"] for r in p["items"]] == ["beta"]
    assert client.get("/integrations?sort=nope").status_code == 422
    assert client.get("/integrations?auth_method=telepathy").status_code == 422
    csv = client.get("/integrations/export.csv?category=Docs")
    assert csv.headers["content-type"].startswith("text/csv")
    lines = csv.text.strip().splitlines()
    assert lines[0].startswith("slug,name,category") and len(lines) == 2 and lines[1].startswith("beta,")


def test_old_apps_endpoint_still_works(client, Session):
    seed(Session)
    assert client.get("/apps").json()["total"] == 2
    d = client.get("/apps/acme").json()
    assert d["domains"] == ["acme.com"] and {m["kind"] for m in d["mcp_servers"]} == {"official", "community"}


# ---------------------------------------------------------------- evidence and MCP

def test_evidence_search_marks_official_sources_and_issues(client, Session):
    seed(Session)
    all_ev = client.get("/evidence?limit=500").json()
    assert all_ev["total"] == 20
    community = client.get("/evidence?official=false").json()["items"]
    assert [(e["app_slug"], e["field"], e["host"]) for e in community] == [("acme", "auth_methods", "blog.example.org")]
    bad = client.get("/evidence?issue=any").json()["items"]
    assert {(e["app_slug"], e["field"]) for e in bad} == {("acme", "access_tier")}
    assert set(bad[0]["issues"]) == {"failed_grounding", "second_model_disagrees"}
    assert client.get("/evidence?q=oauth").json()["total"] == 1
    assert client.get("/evidence?grounded=false").json()["total"] == 1


def test_mcp_servers_are_stored_and_listed_without_execution_claims(client, Session):
    seed(Session)
    servers = client.get("/mcp-servers").json()
    assert servers["total"] == 2
    off = client.get("/mcp-servers?kind=official").json()["items"][0]
    assert off["name"] == "com.acme/mcp" and off["namespace"] == "com.acme"
    assert off["repository"] == "https://github.com/acme/mcp" and off["endpoints"] == ["https://mcp.acme.com/sse"]
    assert off["verification"] == "registry_official"
    com = client.get("/mcp-servers?kind=community").json()["items"][0]
    assert com["verification"] == "registry_listed"
    # a later lookup replaces the entries; a failed lookup (None) keeps them
    with Session() as s:
        save_record(s, {**make_rec("acme", "Acme"), "mcp": None}, pass_name="live")
        assert s.query(McpServer).count() == 2
        save_record(s, {**make_rec("acme", "Acme"), "mcp": {"registry_official": [], "registry_community": []}})
        assert s.query(McpServer).count() == 0


# ---------------------------------------------------------------- overview and analytics

def test_overview_and_analytics_come_from_the_data(client, Session):
    seed(Session)
    o = client.get("/overview").json()
    assert o["apps"] == 2 and o["categories"] == 2
    assert o["runs"]["total"] == 2 and o["runs"]["completion_rate"] == 1.0
    assert o["mcp"] == {"apps_with_official": 1, "apps_with_community": 1, "official_servers": 1,
                        "community_servers": 1, "agent_says_official": 0}
    assert o["claims"]["current"] == 20 and o["claims"]["failed_verification"] == 1
    assert {b["key"]: b["count"] for b in o["buildability"]} == {"ready": 1, "blocked": 1}
    a = client.get("/analytics").json()
    assert {b["key"]: b["count"] for b in a["auth_methods"]} == {"oauth2": 1, "api_key": 1}
    assert sum(b["count"] for b in a["confidence_histogram"]) == 1  # only scored claims
    assert client.get("/analytics?category=Docs").json()["apps"] == 1


# ---------------------------------------------------------------- run events and the live stream

def _fake_pipeline(monkeypatch, fail_at=None):
    def research_app(app, verbose=False, return_pages=False, on_event=None):
        on_event("discovery", "started", "finding pages")
        on_event("docs_search", "started", "q")
        on_event("docs_search", "completed", "kept 1 page(s)", pages=[{"url": "https://x.com"}])
        on_event("discovery", "completed", "1 page(s) selected")
        on_event("extraction", "started", "model m")
        if fail_at == "extraction":
            raise RuntimeError("Groq quota spent")
        on_event("extraction", "completed", "10 of 10")
        return make_rec("linear", "Linear", "Custom", 901), []

    mod = types.ModuleType("research.run")
    mod.research_app = research_app
    monkeypatch.setitem(sys.modules, "research.run", mod)

    def verify(app, rec, pages, on_event=None, **kw):
        on_event("scoring", "completed", "0 claims routed", to_review=[])
        rec["mcp"] = MCP
        return rec

    monkeypatch.setattr("verification.engine.verify_record", verify)


def test_live_run_writes_stage_events_in_order(client, Session, monkeypatch):
    _fake_pipeline(monkeypatch)
    rid = client.post("/research", json={"name": "Linear", "domain": "https://www.linear.app"}).json()["id"]
    body = client.get(f"/runs/{rid}/events").json()
    assert body["run"]["status"] == "done" and body["run"]["app_slug"] == "linear"
    assert [(e["stage"], e["status"]) for e in body["events"]] == [
        ("input", "completed"), ("discovery", "started"), ("docs_search", "started"), ("docs_search", "completed"),
        ("discovery", "completed"), ("extraction", "started"), ("extraction", "completed"), ("scoring", "completed"),
        ("store", "started"), ("store", "completed")]
    assert [e["seq"] for e in body["events"]] == list(range(1, 11))
    assert client.get(f"/runs/{rid}/events?after=8").json()["events"][0]["stage"] == "store"
    with Session() as s:  # the domain was normalised before it was stored or fetched
        assert s.query(App).filter_by(slug="linear").one().domains == ["linear.app"]
        assert s.query(McpServer).count() == 2


def test_failure_marks_open_stages_failed_and_can_be_retried(client, Session, monkeypatch):
    _fake_pipeline(monkeypatch, fail_at="extraction")
    rid = client.post("/research", json={"name": "Linear", "domain": "linear.app"}).json()["id"]
    evs = client.get(f"/runs/{rid}/events").json()["events"]
    assert evs[-1]["stage"] == "extraction" and evs[-1]["status"] == "failed"
    assert "Groq quota spent" in evs[-1]["message"]
    assert client.get(f"/runs/{rid}").json()["status"] == "failed"
    _fake_pipeline(monkeypatch)
    r = client.post(f"/runs/{rid}/retry")
    assert r.status_code == 202
    new = client.get(f"/runs/{r.json()['id']}").json()
    assert new["status"] == "done" and new["params"]["retry_of"] == rid
    assert client.post(f"/runs/{new['id']}/retry").status_code == 409
    assert client.post("/runs/999/retry").status_code == 404
    runs = client.get("/runs?app=linear").json()
    assert runs["total"] == 2 and runs["items"][0]["event_count"] > 0


def _sse(text):
    out = []
    for block in text.strip().split("\n\n"):
        ev = {}
        for line in block.splitlines():
            if line.startswith(":"):
                continue
            k, _, v = line.partition(": ")
            ev[k] = v
        if "data" in ev:
            out.append((ev.get("event"), ev.get("id"), json.loads(ev["data"])))
    return out


def test_sse_stream_replays_events_then_closes(client, Session, monkeypatch):
    _fake_pipeline(monkeypatch)
    rid = client.post("/research", json={"name": "Linear", "domain": "linear.app"}).json()["id"]
    with client.stream("GET", f"/runs/{rid}/stream") as r:
        assert r.headers["content-type"].startswith("text/event-stream")
        events = _sse(r.read().decode())
    stages = [e for e in events if e[0] == "stage"]
    assert len(stages) == 10 and stages[0][1] == "1" and stages[-1][2]["stage"] == "store"
    assert events[-1][0] == "run" and events[-1][2]["status"] == "done"
    with client.stream("GET", f"/runs/{rid}/stream", headers={"Last-Event-ID": "8"}) as r:
        resumed = [e for e in _sse(r.read().decode()) if e[0] == "stage"]
    assert [e[2]["seq"] for e in resumed] == [9, 10]
    assert client.get("/runs/999/stream").status_code == 404


def test_event_sink_survives_a_storage_error_and_tracks_open_stages(Session):
    with Session() as s:
        save_record(s, make_rec())
        run = s.query(Run).first()
    sink = EventSink(run.id, Session)
    sink("a", "started")
    sink("b", "started")
    sink("b", "completed")
    sink.fail_open("boom")
    with Session() as s:
        rows = s.query(RunEvent).order_by(RunEvent.seq).all()
    assert [(r.stage, r.status) for r in rows] == [("a", "started"), ("b", "started"), ("b", "completed"), ("a", "failed")]

    def broken():
        raise RuntimeError("db down")

    EventSink(run.id, broken)("a", "started")  # logged, not raised
    with pytest.raises(ValueError):
        sink("a", "exploded")


# ---------------------------------------------------------------- reviews

def test_review_history_lists_decisions_newest_first(client, Session):
    seed(Session)
    q = client.get("/review/queue").json()
    for i in q:
        client.post(f"/claims/{i['claim']['id']}/review", json={"action": "approve", "reviewer": "sk", "note": "ok"})
    h = client.get("/reviews").json()
    assert h["total"] == len(q) == 2 and h["items"][0]["reviewer"] == "sk"
    assert {i["app_slug"] for i in h["items"]} == {"acme", "beta"}


# ---------------------------------------------------------------- security

@pytest.mark.parametrize("raw,ok", [
    ("Linear.app", "linear.app"), ("https://www.notion.so/", "notion.so"), ("github.com/linear", "github.com/linear"),
    ("localhost", None), ("127.0.0.1", None), ("169.254.169.254", None), ("[::1]", None), ("db.internal", None),
    ("x.com:22", None), ("user@x.com", None), ("nodot", None), ("x.com/<script>", None),
])
def test_research_domain_validation(raw, ok):
    if ok:
        assert normalize_domain(raw) == ok
    else:
        with pytest.raises(ValueError):
            normalize_domain(raw)


def test_domain_resolving_to_private_address_is_refused(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.delenv("RESEARCH_SKIP_DNS_CHECK")
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(0, 0, 0, "", ("10.1.2.3", 443))])
    with pytest.raises(HTTPException) as e:
        ensure_public("evil.example")
    assert e.value.status_code == 422
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(0, 0, 0, "", ("93.184.216.34", 443))])
    ensure_public("example.com")


def test_research_endpoint_rejects_bad_domains_and_rate_limits(client, Session, monkeypatch):
    _fake_pipeline(monkeypatch)
    assert client.post("/research", json={"name": "X", "domain": "localhost"}).status_code == 422
    lim = RateLimiter(2, 60)
    monkeypatch.setattr("backend.security.research_limiter", lim)
    assert client.post("/research", json={"name": "A one", "domain": "a.com"}).status_code == 202
    assert client.post("/research", json={"name": "B two", "domain": "b.com"}).status_code == 202
    r = client.post("/research", json={"name": "C three", "domain": "c.com"})
    assert r.status_code == 429 and int(r.headers["retry-after"]) > 0


def test_config_status_reports_booleans_not_secrets(client, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "gsk_supersecret")
    monkeypatch.setenv("REVIEW_THRESHOLD", "7")
    body = client.get("/config/status").json()
    assert body["llm"]["groq"] is True and "supersecret" not in json.dumps(body)
    assert "REVIEW_THRESHOLD must be between 0 and 1" in body["problems"]


def test_pipeline_stage_list(client):
    keys = [s["key"] for s in client.get("/pipeline/stages").json()]
    assert keys[0] == "input" and keys[-1] == "store" and "grounding" in keys and "mcp_discovery" in keys


# ---------------------------------------------------------------- discovery fallback (README promise)

def test_discovery_probes_official_pages_when_search_keys_are_missing(monkeypatch):
    from research import discover as D

    def no_key(*a, **k):
        raise RuntimeError("COMPOSIO_API_KEY is not set (see .env.example)")

    monkeypatch.setattr(D.ct, "search", no_key)
    monkeypatch.setattr(D, "fetch", lambda url: ("A page about the Acme API. " * 20) if url.endswith(("acme.com", "/docs")) else "")
    events = []
    pages = D.discover({"id": "acme", "name": "Acme", "hint": "acme.com", "domains": ["acme.com"]},
                       on_event=lambda *a, **k: events.append(a[:2]))
    assert {p["found_by"] for p in pages} == {"hint", "probe"}
    assert ("docs_search", "skipped") in events and ("mcp_discovery", "skipped") in events
    assert events[0] == ("discovery", "started") and events[-1] == ("discovery", "completed")


def test_timestamps_are_utc_aware_even_on_sqlite(client, monkeypatch):
    """SQLite drops the zone; the API must still say UTC so browsers do not read it as local time."""
    _fake_pipeline(monkeypatch)
    r = client.post("/research", json={"name": "Zeta", "domain": "zeta.example.com"})
    run = client.get(f"/runs/{r.json()['id']}").json()
    assert run["started_at"].endswith(("Z", "+00:00"))
    ev = client.get(f"/runs/{r.json()['id']}/events").json()
    assert all(e["at"].endswith(("Z", "+00:00")) for e in ev["events"])


def test_runs_cut_off_by_a_restart_are_marked_failed(Session):
    from backend.events import recover_orphans
    from backend.models import App, Run, RunEvent
    with Session() as s:
        a = App(slug="cut", name="Cut", category="X", hint="")
        s.add(a); s.flush()
        r = Run(app_id=a.id, pass_name="live", model="m", status="running")
        s.add(r); s.flush()
        s.add_all([RunEvent(run_id=r.id, seq=1, stage="input", status="completed", message=""),
                   RunEvent(run_id=r.id, seq=2, stage="extraction", status="started", message="")])
        s.commit()
        rid = r.id
    assert recover_orphans(Session) == 1
    with Session() as s:
        run = s.get(Run, rid)
        assert run.status == "failed" and "restarted" in run.error and run.finished_at is not None
        last = s.query(RunEvent).filter_by(run_id=rid).order_by(RunEvent.seq.desc()).first()
        assert (last.seq, last.stage, last.status) == (3, "extraction", "failed")
    assert recover_orphans(Session) == 0


def test_extraction_fails_fast_without_a_key_or_on_auth_errors(monkeypatch):
    import time as _time

    from research import config, extract
    monkeypatch.setattr(config, "cache_get", lambda *a, **k: None)
    monkeypatch.setattr(_time, "sleep", lambda s: (_ for _ in ()).throw(AssertionError("must not retry")))
    monkeypatch.setattr(config, "GROQ_API_KEY", "")
    with pytest.raises(RuntimeError, match="GROQ_API_KEY is not set"):
        extract.llm_json("sys", "user", "openai/gpt-oss-120b")

    class Denied(Exception):
        status_code = 401

    class FakeGroq:
        def __init__(self, api_key):
            self.chat = self
            self.completions = self

        def create(self, **_k):
            raise Denied("invalid api key")

    import groq
    monkeypatch.setattr(config, "GROQ_API_KEY", "wrong")
    monkeypatch.setattr(groq, "Groq", FakeGroq)
    with pytest.raises(RuntimeError, match="refused the request \\(401\\)"):
        extract.llm_json("sys", "user", "openai/gpt-oss-120b")


def test_unexpected_errors_do_not_leak_details(Session, monkeypatch):
    from fastapi.testclient import TestClient

    from backend import main, service

    def boom(*_a, **_k):
        raise RuntimeError("secret-ish detail: postgresql://user:pw@host/db")

    monkeypatch.setattr(service, "overview", boom)
    c = TestClient(main.app, raise_server_exceptions=False)
    r = c.get("/overview")
    assert r.status_code == 500
    assert r.json() == {"detail": "internal error; see the server log"}
    assert "pw@" not in r.text and "Traceback" not in r.text
