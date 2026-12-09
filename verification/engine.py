"""Verification engine for one fresh record: check, repair, cross-check, score.

   extract -> grounding + rules + support + MCP registry -> repair flagged fields (one round)
           -> second-model cross-check -> confidence score per claim -> route (store or review)

Every step is a function that fails soft: a network or quota problem removes that signal from the
score (and is logged) instead of failing the run.
"""
from __future__ import annotations

import copy
import os

from research import config
from research.discover import is_official
from research.extract import QuotaExhausted, extract
from research.grounding import quote_in_page
from research.schema import FIELDS

from .auto_checks import check_mcp, check_quotes, check_rules, mcp_lookup
from .confidence import UNKNOWN, score_record, threshold
from .repair import repair_app
from .second_model import same


def grounding_map(rec: dict, texts: dict) -> dict[str, bool]:
    """field -> quote found on the cited page. Fields with no answer or no quote are left out."""
    out = {}
    for f in FIELDS:
        c = rec[f]
        if c["value"] in UNKNOWN or not c["evidence"]:
            continue
        ev = c["evidence"][0]
        out[f] = quote_in_page(ev["quote"], texts.get(ev["url"], ""))
    return out


def registry_state(rec: dict, mcp: dict | None) -> str | None:
    c = rec["official_mcp"]
    if "verified:mcp_registry" in c.get("flags", []):
        return "confirmed"
    if not mcp:
        return None
    flags: list = []
    check_mcp(rec, mcp, flags)
    if not flags:
        return "confirmed" if c["value"] in (True, "True", "true") and mcp["registry_official"] else None
    return "error" if any(f["severity"] == "error" for f in flags) else "warn"


def verify_record(app: dict, rec: dict, pages: list[dict], *, repair_model: str | None = None,
                  second_model: str | None = None) -> dict:
    """Return the verified record: values possibly repaired, every claim carrying score, parts and grounding."""
    rec = copy.deepcopy(rec)
    domains = app.get("domains", [])
    rec["_domains"] = domains
    texts = {p["url"]: p["text"] for p in pages}
    log: dict = {"repaired": [], "errors": [], "second_model": None}
    used = [rec.get("usage")]  # token use of the extraction and cross-check calls (the repair call is not counted)

    try:
        mcp = mcp_lookup(app)
    except Exception as e:  # noqa: BLE001 - registry down: drop that signal, keep going
        mcp = None
        log["errors"].append(f"mcp_registry: {e}")

    flags: list = []
    check_quotes(rec, texts, flags)
    check_rules(rec, flags)
    if mcp:
        check_mcp(rec, mcp, flags)
    if any(f["severity"] == "error" for f in flags):
        try:
            fixed, changes = repair_app(rec, {"flags": flags, "mcp": mcp or {"registry_official": []}},
                                        repair_model or config.MODEL_ROTATION[0])
            fixed["_domains"] = domains
            rec, log["repaired"] = fixed, changes
        except QuotaExhausted as e:
            log["errors"].append(f"repair skipped, quota: {e}")
        except Exception as e:  # noqa: BLE001
            log["errors"].append(f"repair failed: {e}")

    agreement = None
    model2 = second_model if second_model is not None else (config.SECOND_MODEL if os.getenv("VERIFY_SECOND_MODEL", "1") != "0" else None)
    if model2:
        try:
            other = extract(app, pages, model=model2, pass_name="xcheck")
            agreement = {f: same(f, rec[f]["value"], other[f]["value"]) for f in FIELDS}
            log["second_model"] = other.get("extract_model", model2)
            used.append(other.get("usage"))
        except Exception as e:  # noqa: BLE001
            log["errors"].append(f"second model skipped: {e}")

    grounded = grounding_map(rec, texts)
    scores = score_record(rec, grounded, agreement, is_official=lambda u: is_official(u, domains),
                          registry=registry_state(rec, mcp))
    for f in FIELDS:
        s = scores[f]
        rec[f].update(confidence_score=s.score, score_parts=s.parts, score_caps=s.caps, grounded=grounded.get(f))
        if f in grounded and not grounded[f]:
            rec[f].setdefault("flags", []).append("ungrounded")
    rec.pop("_domains", None)
    rec["pass_name"] = "live"
    used = [u for u in used if u]
    if used:
        log["usage"] = {"prompt": sum(u["prompt"] for u in used), "completion": sum(u["completion"] for u in used)}
    rec["verification"] = {**log, "threshold": threshold(),
                           "to_review": [f for f in FIELDS if scores[f].review]}
    return rec
