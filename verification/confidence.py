"""Confidence score per claim: how much to trust one answer, and whether a human should look.

The score blends independent signals. Weights are fixed a priori (below), not fitted to the labelled
sample, so measuring calibration against the labels stays an honest test. A signal that could not be
computed for a claim (no second model run, page texts not available) is left out and the rest
re-normalised; the breakdown is stored with the claim so a reviewer sees why it scored as it did.

  grounded   quote found verbatim on the page it cites        (mechanical)
  agreement  a second model, reading the same pages, agrees    (independent)
  rules      the record does not contradict itself             (cross-field rules)
  support    the quote actually mentions what the value claims
  source     evidence comes from the vendor's own domain
  registry   MCP claims checked against the official registry
  model      the extraction model's own stated confidence      (weakest, lowest weight)

Hard caps stop a good average hiding a serious failure: an ungrounded quote, a rule violation, a
registry conflict or "unknown" can never score above the review threshold.
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass, field

from research.grounding import norm
from research.schema import FIELDS

from .auto_checks import SUPPORT_TERMS, check_rules

WEIGHTS = {"grounded": 0.35, "agreement": 0.20, "rules": 0.15, "support": 0.10, "source": 0.10,
           "registry": 0.10, "model": 0.10}
MODEL_LABEL = {"high": 1.0, "medium": 0.65, "low": 0.3}
CAP = 0.45          # ceiling applied by a hard failure
UNKNOWN = ("unknown", None, [], "")


def threshold() -> float:
    """Claims scoring below this go to the human review queue."""
    return float(os.getenv("REVIEW_THRESHOLD", "0.75"))


@dataclass
class Signals:
    grounded: bool | None = None
    agreement: bool | None = None
    rules: str = "ok"                # ok | warn | error
    support: str | None = None       # ok | warn | error | None (not applicable)
    official_source: bool | None = None
    registry: str | None = None      # confirmed | warn | error | None
    model_label: str = "medium"


@dataclass
class Score:
    score: float
    parts: dict = field(default_factory=dict)   # signal -> 0..1 (only those used)
    caps: list = field(default_factory=list)    # reasons the score was capped
    review: bool = False


def _parts(sig: Signals) -> dict:
    p: dict[str, float] = {}
    if sig.grounded is not None:
        p["grounded"] = 1.0 if sig.grounded else 0.0
    if sig.agreement is not None:
        p["agreement"] = 1.0 if sig.agreement else 0.0
    p["rules"] = {"ok": 1.0, "warn": 0.5, "error": 0.0}[sig.rules]
    if sig.support is not None:
        p["support"] = {"ok": 1.0, "warn": 0.5, "error": 0.0}[sig.support]
    if sig.official_source is not None:
        p["source"] = 1.0 if sig.official_source else 0.5
    if sig.registry is not None:
        p["registry"] = {"confirmed": 1.0, "warn": 0.4, "error": 0.0}[sig.registry]
    p["model"] = MODEL_LABEL.get(sig.model_label, 0.5)
    return p


def score_claim(sig: Signals, value) -> Score:
    p = _parts(sig)
    total = sum(WEIGHTS[k] for k in p)
    s = sum(WEIGHTS[k] * v for k, v in p.items()) / total
    caps = []
    if value in UNKNOWN:
        caps.append("no answer (unknown)")
    if sig.grounded is False:
        caps.append("quote not found on the cited page")
    if sig.rules == "error":
        caps.append("contradicts another field")
    if sig.registry == "error":
        caps.append("conflicts with the MCP registry")
    if sig.support == "error":
        caps.append("quote does not mention the claim")
    if caps:
        s = min(s, CAP)
    s = round(s, 3)
    return Score(score=s, parts={k: round(v, 2) for k, v in p.items()}, caps=caps, review=s < threshold())


# ---------- building signals from a record ----------

def _support(fieldname: str, claim: dict) -> str | None:
    pat = SUPPORT_TERMS.get(fieldname)
    if not pat or claim["value"] in UNKNOWN or claim["value"] in (False, "False") or not claim["evidence"]:
        return None
    if re.search(pat, norm(claim["evidence"][0]["quote"])):
        return "ok"
    return "error" if fieldname in ("official_mcp", "openapi_spec") else "warn"


def rule_severity(rec: dict) -> dict[str, str]:
    """Worst rule severity per field for one record."""
    out: list = []
    check_rules(rec, out)
    worst: dict[str, str] = {}
    for f in out:
        if worst.get(f["field"]) != "error":
            worst[f["field"]] = "error" if f["severity"] == "error" else "warn"
    return worst


def signals_for(rec: dict, fieldname: str, *, grounded: bool | None, agreement: bool | None = None,
                is_official=lambda url: True, registry: str | None = None, rules: dict | None = None) -> Signals:
    c = rec[fieldname]
    ev = c["evidence"]
    unquotable = c["value"] in (False, "False")  # "no spec / no MCP" cannot be quoted from a page
    return Signals(
        grounded=grounded,
        agreement=agreement,
        rules=(rules or rule_severity(rec)).get(fieldname, "ok"),
        support=_support(fieldname, c),
        official_source=None if (unquotable and not ev) else (is_official(ev[0]["url"]) if ev else False),
        registry=registry if fieldname == "official_mcp" else None,
        model_label=c.get("confidence", "medium"),
    )


def score_record(rec: dict, grounded: dict, agreement: dict | None = None, is_official=lambda url: True,
                 registry: str | None = None) -> dict[str, Score]:
    """Score every field of a record. `grounded` / `agreement` map field -> bool (missing = not checked)."""
    rules = rule_severity(rec)
    return {f: score_claim(signals_for(rec, f, grounded=grounded.get(f), agreement=(agreement or {}).get(f),
                                       is_official=is_official, registry=registry, rules=rules), rec[f]["value"])
            for f in FIELDS}
