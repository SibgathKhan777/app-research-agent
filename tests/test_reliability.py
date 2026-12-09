import pytest

from research import extract as X
from research.schema import coerce_value


@pytest.mark.parametrize("field,raw,want", [
    ("access_tier", "Self Serve Free", "self_serve_free"),
    ("access_tier", "free-for-all", "unknown"),
    ("auth_methods", "OAuth2", ["oauth2"]),
    ("auth_methods", ["OAuth2", "API-Key"], ["oauth2", "api_key"]),
    ("auth_methods", ["magic"], "unknown"),
    ("openapi_spec", "true", True),
    ("official_mcp", "No", False),
    ("official_mcp", "maybe", "unknown"),
    ("buildability", None, "unknown"),
    ("one_liner", "  Does a thing ", "Does a thing"),
])
def test_coerce_value(field, raw, want):
    assert coerce_value(field, raw)[0] == want


def test_invalid_values_are_flagged_and_never_stored():
    app = {"n": 1, "id": "a", "name": "A", "category": "C", "hint": "a.com"}
    raw = {"access_tier": {"value": "free-for-all", "source": "S1", "quote": "q q q q q", "confidence": "high"}}
    rec = X.to_record(app, raw, {"S1": "https://a.com"}, [], "pass1")
    c = rec["access_tier"]
    assert c["value"] == "unknown" and c["flags"] == ["schema_invalid"] and c["confidence"] == "low"
    assert c["raw_value"] == "free-for-all"


def test_fallback_model_used_when_primary_quota_spent(monkeypatch):
    def fake(system, user, model):
        if model == "primary":
            raise X.QuotaExhausted("primary quota spent")
        return {"x": 1}

    monkeypatch.setattr(X, "llm_json", fake)
    out = X.llm_json_with_fallback("s", "u", ["primary", "backup"])
    assert out["_model_used"] == "backup" and "primary quota" in out["_fallback_from"][0]


def test_all_models_failing_raises(monkeypatch):
    def fake(system, user, model):
        raise RuntimeError("down")

    monkeypatch.setattr(X, "llm_json", fake)
    with pytest.raises(RuntimeError, match="all models failed"):
        X.llm_json_with_fallback("s", "u", ["a", "b"])


def test_single_model_quota_still_signals_quota(monkeypatch):
    def fake(system, user, model):
        raise X.QuotaExhausted("daily quota spent")

    monkeypatch.setattr(X, "llm_json", fake)
    with pytest.raises(X.QuotaExhausted):
        X.llm_json_with_fallback("s", "u", ["only"])


def test_prompt_version_is_stable_hash():
    assert len(X.PROMPT_VERSION) == 10 and X.PROMPT_VERSION == X.PROMPT_VERSION
