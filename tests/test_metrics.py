import pytest

from evaluation import metrics as M
from backend.store import save_record
from tests.conftest import make_rec

LABELS = {"a": {"access_tier": {"status": "labeled", "ok": ["self_serve_free"], "req": [], "allow": []},
                "delivery": {"status": "labeled", "ok": ["hosted_api"], "req": [], "allow": []}}}


def row(field="access_tier", value="self_serve_free", score=0.95, label_conf="high", **kw):
    return {"app": "a", "field": field, "value": value, "score": score, "parts": kw.pop("parts", {}),
            "grounded": kw.pop("grounded", True), "review_status": kw.pop("review_status", "none"),
            "label_conf": label_conf, **kw}


def test_wilson_interval():
    assert M.wilson(0, 0) is None
    lo, hi = M.wilson(8, 10)
    assert lo == pytest.approx(0.49, abs=0.01) and hi == pytest.approx(0.943, abs=0.01)


def test_auroc():
    assert M.auroc([0.9, 0.8], [0.1, 0.2]) == 1.0
    assert M.auroc([0.5], [0.5]) == 0.5
    assert M.auroc([], [0.5]) is None


def test_label_rows_marks_correct_and_wrong_and_skips_unlabelled():
    rows = [row(), row("delivery", "local_cli"), row("auth_methods", ["oauth2"])]
    lab = M.label_rows(rows, LABELS)
    assert [(r["field"], r["correct"]) for r in lab] == [("access_tier", True), ("delivery", False)]
    acc = M.accuracy(lab, ["access_tier", "delivery"])
    assert acc["overall"]["k"] == 1 and acc["overall"]["n"] == 2 and acc["per_field"]["delivery"]["rate"] == 0.0


def test_calibration_bins_and_perfect_ranking():
    lab = [{**row(score=0.95), "correct": True}, {**row(score=0.97), "correct": True},
           {**row(score=0.3), "correct": False}, {**row(score=0.6), "correct": False}]
    c = M.calibration(lab, 0.75)
    assert c["n"] == 4 and c["auroc"] == 1.0
    assert [b["n"] for b in c["bins"]] == [1, 1, 0, 2]
    assert c["bins"][3]["rate"] == 1.0 and c["bins"][2]["rate"] is None


def test_routing_quality_counts():
    lab = [{**row(score=0.3), "correct": False}, {**row(score=0.4), "correct": True},
           {**row(score=0.9), "correct": True}, {**row(score=0.9), "correct": False}]
    q = M.compare_routers(lab, 0.75)["score_below_threshold"]
    assert (q["reviewed_share"]["k"], q["errors_caught"]["k"], q["errors_caught"]["n"]) == (2, 1, 2)
    assert q["routed_that_were_wrong"]["k"] == 1 and q["accuracy_if_auto_accepted"]["k"] == 1
    assert M.compare_routers(lab, 0.75)["no_routing"]["accuracy_if_auto_accepted"]["n"] == 4


def test_signal_table_splits_on_full_marks():
    lab = [{**row(parts={"agreement": 1.0}), "correct": True}, {**row(parts={"agreement": 0.0}), "correct": False},
           {**row(parts={"agreement": 1.0}), "correct": True}]
    t = M.signal_table(lab)["agreement"]
    assert (t["full"]["k"], t["full"]["n"], t["below_full"]["k"], t["below_full"]["n"]) == (2, 2, 0, 1)


def test_review_stats_and_override_rate():
    rows = [row(review_status="pending"), row(review_status="edited"), row()]
    acts = [{"action": "edit"}, {"action": "approve"}, {"action": "approve"}, {"action": "reject"}]
    r = M.review_stats(rows, acts)
    assert r["routed_to_review"]["k"] == 2 and r["still_pending"] == 1
    assert r["reviewer_override"]["k"] == 2 and r["reviewer_override"]["n"] == 4
    assert M.review_stats(rows, [])["reviewer_override"]["rate"] is None


def test_latency_and_usage():
    assert M.latency([10, 20, 30, 40])["median_s"] == 25.0 and M.latency([])["median_s"] is None
    u = M.usage([{"usage": {"prompt": 100, "completion": 20}}, {}, None])
    assert u["runs_with_usage"] == 1 and u["tokens_per_run"] == 120


def test_metrics_endpoint_reflects_review_actions(client, Session, monkeypatch):
    monkeypatch.setattr("backend.metrics.load_labels", lambda: {"acme": {"access_tier": {
        "status": "labeled", "ok": ["self_serve_free"], "req": [], "allow": []}}})
    with Session() as s:
        save_record(s, make_rec(access_tier={"value": "paid_plan", "confidence": "low"}), pass_name="pass2")
    m = client.get("/metrics").json()
    assert m["accuracy"]["overall"]["n"] == 1 and m["accuracy"]["overall"]["k"] == 0
    assert m["review"]["routed_to_review"]["k"] == 1 and m["review"]["reviewer_override"]["n"] == 0
    cid = client.get("/review/queue").json()[0]["claim"]["id"]
    client.post(f"/claims/{cid}/review", json={"action": "edit", "value": "self_serve_free"})
    m = client.get("/metrics").json()
    assert m["accuracy"]["overall"]["k"] == 1  # the human's correction now counts
    assert m["review"]["reviewer_override"]["k"] == 1 and m["review"]["still_pending"] == 0


def test_real_data_reproduces_published_numbers():
    from evaluation.report import report_from_files

    m = report_from_files()
    assert (m["accuracy"]["overall"]["k"], m["accuracy"]["overall"]["n"]) == (183, 199)   # README / accuracy.json v2
    assert (m["grounding"]["current"]["k"], m["grounding"]["current"]["n"]) == (886, 902)  # 98.2%
    assert (m["grounding"]["pass1"]["k"], m["grounding"]["pass1"]["n"]) == (771, 894)      # 86.2%
    assert m["review"]["routed_to_review"]["n"] == 1000
