"""Score the already-verified 100-app results without re-running anything.

Page texts are not in the repo (scraped pages stay local), so grounding is taken from the recorded
outcome of the verification loops rather than recomputed:
  - pass 1 quote not flagged by auto_checks      -> it was found on its page            (grounded)
  - flagged, repaired with a quote that was found -> repair:regrounded                   (grounded)
  - flagged, repair could not re-prove it         -> repair:unproven                     (not grounded)
  - answered from the MCP registry                -> verified:mcp_registry               (grounded)
The second-model agreement signal exists only for the 20 hand-labelled apps (data/xcheck.jsonl).
"""
from __future__ import annotations

import json
from pathlib import Path

from research.discover import is_official
from research.schema import FIELDS
from verification.confidence import UNKNOWN, Score, score_record
from verification.second_model import same

ROOT = Path(__file__).resolve().parent.parent


class Context:
    def __init__(self) -> None:
        import yaml

        self.checks = json.loads((ROOT / "data/auto_checks.json").read_text())
        self.xcheck = {r["id"]: r for r in map(json.loads, (ROOT / "data/xcheck.jsonl").read_text().splitlines())}
        self.pass1 = {r["id"]: r for r in map(json.loads, (ROOT / "data/pass1_frozen.jsonl").read_text().splitlines())}
        self.domains = {a["id"]: a.get("domains", []) for a in yaml.safe_load((ROOT / "apps.yaml").read_text())}


def _grounded(rec: dict, ctx: Context) -> dict[str, bool]:
    flagged = {f["field"] for f in ctx.checks[rec["id"]]["flags"] if f["check"] == "grounding" and f["severity"] == "error"}
    out = {}
    for f in FIELDS:
        c = rec[f]
        if c["value"] in UNKNOWN or not c["evidence"]:
            continue
        if "repair:unproven" in c["flags"]:
            out[f] = False
        elif "repair:regrounded" in c["flags"] or "verified:mcp_registry" in c["flags"] or f not in flagged:
            out[f] = True
        else:
            out[f] = False
    return out


def _registry(rec: dict, ctx: Context) -> str | None:
    c = rec["official_mcp"]
    if "verified:mcp_registry" in c["flags"]:
        return "confirmed"
    if c["value"] != ctx.pass1[rec["id"]]["official_mcp"]["value"]:
        return None  # the repair changed the answer; the pass-1 registry flag no longer describes it
    sev = [f["severity"] for f in ctx.checks[rec["id"]]["flags"] if f["field"] == "official_mcp" and f["check"] == "mcp_registry"]
    return None if not sev else ("error" if "error" in sev else "warn")


def score_imported(rec: dict, ctx: Context) -> dict[str, Score]:
    x = ctx.xcheck.get(rec["id"])
    agreement = {f: same(f, rec[f]["value"], x[f]["value"]) for f in FIELDS} if x else None
    domains = ctx.domains.get(rec["id"], [])
    return score_record(rec, _grounded(rec, ctx), agreement, is_official=lambda u: is_official(u, domains),
                        registry=_registry(rec, ctx))
