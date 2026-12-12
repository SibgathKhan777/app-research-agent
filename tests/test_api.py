import sys
import types

from backend.models import Claim, Run
from backend.store import save_record
from tests.conftest import make_rec


def seed(Session):
    with Session() as s:
        save_record(s, make_rec("acme", "Acme", "CRM and Sales", 1), pass_name="pass2")
        save_record(s, make_rec("beta", "Beta Docs", "Docs", 2, buildability={"value": "blocked"},
                                access_tier={"value": "paid_plan", "confidence": "low"}), pass_name="pass2")


def test_list_search_and_filters(client, Session):
    seed(Session)
    assert client.get("/apps").json()["total"] == 2
    assert [a["slug"] for a in client.get("/apps?q=docs").json()["items"]] == ["beta"]
    assert [a["slug"] for a in client.get("/apps?category=CRM and Sales").json()["items"]] == ["acme"]
    assert [a["slug"] for a in client.get("/apps?buildability=blocked").json()["items"]] == ["beta"]
    assert [a["slug"] for a in client.get("/apps?needs_review=true").json()["items"]] == ["beta"]
    assert client.get("/apps?buildability=nonsense").status_code == 422
    assert {c["category"] for c in client.get("/categories").json()} == {"CRM and Sales", "Docs"}


def test_detail_has_evidence_and_404(client, Session):
    seed(Session)
    d = client.get("/apps/acme").json()
    assert [c["field"] for c in d["claims"]][:2] == ["one_liner", "auth_methods"]
    assert d["claims"][0]["evidence"][0]["quote"].startswith("a verbatim")
    assert client.get("/apps/nope").status_code == 404


def test_new_run_replaces_current_claims_but_keeps_history(client, Session):
    with Session() as s:
        save_record(s, make_rec(), pass_name="pass1", current=True)
        save_record(s, make_rec(buildability={"value": "blocked"}), pass_name="pass2", current=True)
        assert s.query(Claim).filter_by(field="buildability").count() == 2
        assert s.query(Claim).filter_by(field="buildability", is_current=True).one().value == "blocked"
    assert client.get("/apps/acme").json()["claims"][8]["value"] == "blocked"


def test_review_queue_and_actions(client, Session):
    seed(Session)
    q = client.get("/review/queue").json()
    assert [i["app_slug"] for i in q] == ["beta"]
    cid = q[0]["claim"]["id"]
    r = client.post(f"/claims/{cid}/review", json={"action": "edit", "value": "self_serve_trial", "reviewer": "sk"})
    assert r.status_code == 200 and r.json()["value"] == "self_serve_trial" and r.json()["review_status"] == "edited"
    assert r.json()["reviews"][0]["old_value"] == "paid_plan"
    assert client.get("/review/queue").json() == []


def test_review_rejects_values_outside_the_schema(client, Session):
    seed(Session)
    cid = client.get("/review/queue").json()[0]["claim"]["id"]
    assert client.post(f"/claims/{cid}/review", json={"action": "edit", "value": "free-ish"}).status_code == 422
    assert client.post(f"/claims/{cid}/review", json={"action": "edit"}).status_code == 422
    assert client.post(f"/claims/{cid}/review", json={"action": "approve"}).json()["review_status"] == "approved"
    assert client.post("/claims/9999/review", json={"action": "approve"}).status_code == 404


def test_api_key_protects_writes(client, Session, monkeypatch):
    seed(Session)
    monkeypatch.setenv("API_KEY", "s3cret")
    cid = client.get("/review/queue").json()[0]["claim"]["id"]
    assert client.post(f"/claims/{cid}/review", json={"action": "approve"}).status_code == 401
    ok = client.post(f"/claims/{cid}/review", json={"action": "approve"}, headers={"X-API-Key": "s3cret"})
    assert ok.status_code == 200
    assert client.get("/apps").status_code == 200  # reads stay open


def _fake_research(monkeypatch, fn):
    mod = types.ModuleType("research.run")
    mod.research_app = lambda app, verbose=False, return_pages=False, on_event=None: (fn(app, verbose), [])
    monkeypatch.setitem(sys.modules, "research.run", mod)
    monkeypatch.setattr("verification.engine.verify_record", lambda app, rec, pages, **kw: rec)


def test_research_job_stores_result(client, Session, monkeypatch):
    _fake_research(monkeypatch, lambda app, verbose=False: make_rec("linear", "Linear", "Custom", 901))
    r = client.post("/research", json={"name": "Linear", "domain": "linear.app"})
    assert r.status_code == 202
    run = client.get(f"/runs/{r.json()['id']}").json()
    assert run["status"] == "done" and run["pass_name"] == "live"
    assert client.get("/apps/linear").json()["claims"]


def test_research_job_failure_is_recorded(client, Session, monkeypatch):
    def boom(app, verbose=False):
        raise RuntimeError("Groq quota spent")

    _fake_research(monkeypatch, boom)
    rid = client.post("/research", json={"name": "Linear", "domain": "linear.app"}).json()["id"]
    run = client.get(f"/runs/{rid}").json()
    assert run["status"] == "failed" and "Groq quota spent" in run["error"]


def test_research_rejects_duplicate_active_run(client, Session):
    with Session() as s:
        save_record(s, make_rec("linear", "Linear"))
        s.add(Run(app_id=s.query(Claim).first().app_id, pass_name="live", status="running"))
        s.commit()
    r = client.post("/research", json={"name": "Linear", "domain": "linear.app"})
    assert r.status_code == 409
    assert client.post("/research", json={"name": "!!!", "domain": "x.com"}).status_code == 422
