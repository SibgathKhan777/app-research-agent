import pytest

from verification.confidence import Signals, score_claim, score_record, threshold
from tests.conftest import make_rec


def test_all_good_signals_score_high_and_skip_review():
    s = score_claim(Signals(grounded=True, agreement=True, rules="ok", support="ok", official_source=True,
                            model_label="high"), "oauth2")
    assert s.score == 1.0 and not s.review and not s.caps


def test_missing_signals_are_renormalised_not_counted_as_failures():
    full = score_claim(Signals(grounded=True, rules="ok", support="ok", official_source=True, model_label="high"), "x")
    assert full.score == 1.0 and "agreement" not in full.parts


@pytest.mark.parametrize("sig,cap", [
    (Signals(grounded=False, agreement=True, official_source=True, model_label="high"), "quote not found"),
    (Signals(grounded=True, rules="error", official_source=True, model_label="high"), "contradicts"),
    (Signals(grounded=True, registry="error", official_source=True, model_label="high"), "registry"),
    (Signals(grounded=True, support="error", official_source=True, model_label="high"), "does not mention"),
])
def test_hard_failure_caps_score_below_threshold(sig, cap):
    s = score_claim(sig, "v")
    assert s.score <= 0.45 and s.review and any(cap in c for c in s.caps)


def test_unknown_always_goes_to_review():
    s = score_claim(Signals(grounded=None, rules="ok", official_source=None, model_label="low"), "unknown")
    assert s.review and "no answer (unknown)" in s.caps


def test_threshold_is_configurable(monkeypatch):
    sig = Signals(grounded=True, rules="warn", support="warn", official_source=False, model_label="medium")
    base = score_claim(sig, "v")
    monkeypatch.setenv("REVIEW_THRESHOLD", "0.99")
    assert threshold() == 0.99 and score_claim(sig, "v").review
    monkeypatch.setenv("REVIEW_THRESHOLD", "0.1")
    assert not score_claim(sig, "v").review and base.score == score_claim(sig, "v").score


def test_score_record_flags_rule_violation_on_the_right_field():
    rec = make_rec(buildability={"value": "ready"}, main_blocker={"value": "paid_plan_required"})
    scores = score_record(rec, {f: True for f in rec if isinstance(rec[f], dict) and "evidence" in rec[f]})
    assert scores["main_blocker"].review and "contradicts another field" in scores["main_blocker"].caps
    assert not scores["auth_methods"].review


def test_negative_claims_without_quote_are_not_penalised_for_missing_source():
    rec = make_rec(official_mcp={"value": False, "evidence": []}, openapi_spec={"value": False, "evidence": []})
    s = score_record(rec, {})["official_mcp"]
    assert "source" not in s.parts and not s.review
