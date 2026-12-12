import sys
import types

import verification.engine as E
from backend.models import Claim
from tests.conftest import make_rec

APP = {"n": 901, "id": "acme", "name": "Acme", "category": "Custom", "hint": "acme.com", "domains": ["acme.com"]}
QUOTE = "a verbatim quote from the page"
PAGES = [{"url": "https://acme.com/docs", "text": f"intro. {QUOTE}. more text", "official": True}]


def stub(monkeypatch, repair=None, other=None, mcp=None):
    monkeypatch.setattr(E, "mcp_lookup", lambda app: mcp or {"registry_official": [], "registry_community": []})
    monkeypatch.setattr(E, "repair_app", repair or (lambda rec, checks, model: (rec, [])))
    monkeypatch.setattr(E, "extract", lambda *a, **k: other)


def test_grounded_claims_pass_and_ungrounded_ones_are_capped_and_flagged(monkeypatch):
    rec = make_rec(delivery={"evidence": [{"url": "https://acme.com/docs", "quote": "this sentence is not on the page at all"}]},
                   access_tier={"evidence": [{"url": "https://acme.com/docs", "quote": QUOTE}]},
                   auth_methods={"evidence": [{"url": "https://acme.com/docs", "quote": QUOTE + " oauth"}]})
    stub(monkeypatch, other=make_rec())
    out = E.verify_record(APP, rec, PAGES, repair_model="m", second_model="m2")
    assert out["delivery"]["grounded"] is False and "ungrounded" in out["delivery"]["flags"]
    assert out["delivery"]["confidence_score"] <= 0.45
    assert out["access_tier"]["grounded"] is True
    assert "delivery" in out["verification"]["to_review"]


def test_repair_result_is_used_and_logged(monkeypatch):
    rec = make_rec(delivery={"evidence": [{"url": "https://acme.com/docs", "quote": "not on the page whatsoever here"}]})

    def repair(r, checks, model):
        assert any(f["field"] == "delivery" and f["check"] == "grounding" for f in checks["flags"])
        r = dict(r)
        r["delivery"] = {"value": "hosted_api", "evidence": [{"url": "https://acme.com/docs", "quote": QUOTE}],
                         "confidence": "medium", "flags": ["repair:regrounded"]}
        return r, [{"field": "delivery", "how": "repair:regrounded"}]

    stub(monkeypatch, repair=repair, other=make_rec())
    out = E.verify_record(APP, rec, PAGES, second_model="m2")
    assert out["delivery"]["grounded"] is True and out["verification"]["repaired"][0]["field"] == "delivery"


def test_second_model_disagreement_lowers_score(monkeypatch):
    rec = make_rec(access_tier={"evidence": [{"url": "https://acme.com/docs", "quote": QUOTE}]})
    stub(monkeypatch, other=make_rec())
    agree = E.verify_record(APP, rec, PAGES, second_model="m2")
    stub(monkeypatch, other=make_rec(access_tier={"value": "paid_plan"}))
    disagree = E.verify_record(APP, rec, PAGES, second_model="m2")
    assert disagree["access_tier"]["confidence_score"] < agree["access_tier"]["confidence_score"]
    assert disagree["access_tier"]["score_parts"]["agreement"] == 0.0


def test_failing_signals_are_dropped_not_fatal(monkeypatch):
    rec = make_rec()

    def boom(*a, **k):
        raise RuntimeError("down")

    monkeypatch.setattr(E, "mcp_lookup", boom)
    monkeypatch.setattr(E, "extract", boom)
    out = E.verify_record(APP, rec, PAGES, second_model="m2")
    errs = " ".join(out["verification"]["errors"])
    assert "mcp_registry" in errs and "second model skipped" in errs
    assert "agreement" not in out["access_tier"]["score_parts"]


def test_live_job_routes_low_confidence_to_review(client, Session, monkeypatch):
    rec = make_rec("linear", "Linear", "Custom", 901,
                   delivery={"evidence": [{"url": "https://linear.app/docs", "quote": "never appears on the page text"}]})
    pages = [{"url": "https://linear.app/docs", "text": "other text entirely", "official": True}]
    mod = types.ModuleType("research.run")
    mod.research_app = lambda app, verbose=False, return_pages=False, on_event=None: (rec, pages)
    monkeypatch.setitem(sys.modules, "research.run", mod)
    stub(monkeypatch, other=make_rec("linear"))
    monkeypatch.setenv("VERIFY_SECOND_MODEL", "1")
    rid = client.post("/research", json={"name": "Linear", "domain": "linear.app"}).json()["id"]
    run = client.get(f"/runs/{rid}").json()
    assert run["status"] == "done", run
    assert "delivery" in run["params"]["to_review"] and run["params"]["review_threshold"] == 0.75
    with Session() as s:
        c = s.query(Claim).filter_by(field="delivery").one()
        assert c.review_status == "pending" and c.confidence_score <= 0.45 and c.grounded is False
        assert s.query(Claim).filter_by(field="official_mcp").one().review_status in ("none", "pending")
    assert any(i["claim"]["field"] == "delivery" for i in client.get("/review/queue").json())
