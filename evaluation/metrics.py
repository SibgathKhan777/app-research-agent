"""Evaluation metrics, as pure functions over plain rows so they can be tested without a database.

A row is one claim: {app, field, value, score, parts, grounded, review_status, label_conf, pass1_value}.
Everything here reports counts next to rates and a Wilson 95% interval, because the labelled sample is
small (199 fields) and a bare percentage would overstate what it shows.
"""
from __future__ import annotations

import math
from statistics import median

from verification.score import is_correct

DEFAULT_BINS = (0.0, 0.5, 0.75, 0.9, 1.0001)


def wilson(k: int, n: int, z: float = 1.96) -> list[float] | None:
    if n == 0:
        return None
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    r = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return [round((c - r) / d, 3), round((c + r) / d, 3)]


def rate(k: int, n: int) -> dict:
    return {"k": k, "n": n, "rate": round(k / n, 4) if n else None, "ci95": wilson(k, n)}


def auroc(pos: list[float], neg: list[float]) -> float | None:
    """P(a random correct claim outscores a random wrong one); ties count half. None if a class is empty."""
    if not pos or not neg:
        return None
    wins = sum((p > q) + 0.5 * (p == q) for p in pos for q in neg)
    return round(wins / (len(pos) * len(neg)), 3)


# ---------- accuracy against hand labels ----------

def label_rows(rows: list[dict], labels: dict) -> list[dict]:
    """Attach `correct` to every row that has a hand label."""
    out = []
    for r in rows:
        lab = labels.get(r["app"], {}).get(r["field"])
        if not lab or lab["status"] != "labeled":
            continue
        out.append({**r, "correct": bool(is_correct(r["field"], r["value"], lab, r.get("pass1_value")))})
    return out


def accuracy(labelled: list[dict], fields: list[str]) -> dict:
    per = {}
    for f in fields:
        rs = [r for r in labelled if r["field"] == f]
        per[f] = rate(sum(r["correct"] for r in rs), len(rs))
    return {"overall": rate(sum(r["correct"] for r in labelled), len(labelled)), "per_field": per}


# ---------- grounding ----------

def grounding(rows: list[dict]) -> dict:
    checked = [r for r in rows if r.get("grounded") is not None]
    return {"claims_with_evidence": len(checked), **rate(sum(r["grounded"] for r in checked), len(checked))}


# ---------- review routing ----------

def review_stats(rows: list[dict], actions: list[dict]) -> dict:
    routed = [r for r in rows if r["review_status"] != "none"]
    by_field: dict[str, int] = {}
    for r in routed:
        by_field[r["field"]] = by_field.get(r["field"], 0) + 1
    done = [a for a in actions if a["action"] in ("approve", "edit", "reject")]
    edits = sum(a["action"] == "edit" for a in done)
    rejects = sum(a["action"] == "reject" for a in done)
    return {
        "claims": len(rows),
        "routed_to_review": rate(len(routed), len(rows)),
        "still_pending": sum(r["review_status"] == "pending" for r in rows),
        "routed_by_field": dict(sorted(by_field.items(), key=lambda kv: -kv[1])),
        # how often a human disagreed with the machine; n=0 until reviewers have acted
        "reviewer_override": {**rate(edits + rejects, len(done)), "edited": edits, "rejected": rejects,
                              "approved": len(done) - edits - rejects},
    }


# ---------- calibration and routing quality (labelled claims only) ----------

def calibration(labelled: list[dict], threshold: float, bins=DEFAULT_BINS) -> dict:
    rs = [r for r in labelled if r.get("score") is not None]
    table = []
    for lo, hi in zip(bins, bins[1:]):
        b = [r for r in rs if lo <= r["score"] < hi]
        table.append({"range": [lo, min(hi, 1.0)], "n": len(b),
                      "mean_score": round(sum(r["score"] for r in b) / len(b), 3) if b else None,
                      **{k: v for k, v in rate(sum(r["correct"] for r in b), len(b)).items() if k != "n"}})
    n = len(rs)
    ece = sum(t["n"] / n * abs(t["mean_score"] - t["rate"]) for t in table if t["n"]) if n else None
    brier = sum((r["score"] - r["correct"]) ** 2 for r in rs) / n if n else None
    return {"n": n, "bins": table, "ece": round(ece, 3) if ece is not None else None,
            "brier": round(brier, 3) if brier is not None else None,
            "auroc": auroc([r["score"] for r in rs if r["correct"]], [r["score"] for r in rs if not r["correct"]]),
            "note": "score is a ranking signal, not a fitted probability; ECE/Brier show how far it is from one"}


def routing_quality(labelled: list[dict], is_routed) -> dict:
    """If `is_routed(row)` sent a claim to a human, how many wrong answers get caught for how much work?"""
    routed = [r for r in labelled if is_routed(r)]
    kept = [r for r in labelled if not is_routed(r)]
    wrong = [r for r in labelled if not r["correct"]]
    return {
        "reviewed_share": rate(len(routed), len(labelled)),
        "errors_caught": rate(sum(not r["correct"] for r in routed), len(wrong)),     # recall
        "routed_that_were_wrong": rate(sum(not r["correct"] for r in routed), len(routed)),  # precision
        "accuracy_if_auto_accepted": rate(sum(r["correct"] for r in kept), len(kept)),
    }


def compare_routers(labelled: list[dict], threshold: float) -> dict:
    """Computed score vs the model's own confidence label, as the thing that decides what a human sees."""
    return {
        "score_below_threshold": routing_quality(labelled, lambda r: r["score"] is not None and r["score"] < threshold),
        "model_label_low": routing_quality(labelled, lambda r: r["label_conf"] == "low"),
        "no_routing": routing_quality(labelled, lambda r: False),
    }


def signal_table(labelled: list[dict]) -> dict:
    """Accuracy when each signal was full marks vs below: which signals earn their weight."""
    names = sorted({k for r in labelled for k in (r.get("parts") or {})})
    out = {}
    for s in names:
        have = [r for r in labelled if s in (r.get("parts") or {})]
        hi = [r for r in have if r["parts"][s] >= 1.0]
        lo = [r for r in have if r["parts"][s] < 1.0]
        out[s] = {"full": rate(sum(r["correct"] for r in hi), len(hi)),
                  "below_full": rate(sum(r["correct"] for r in lo), len(lo))}
    return out


# ---------- latency / cost ----------

def percentile(xs: list[float], p: float) -> float | None:
    if not xs:
        return None
    xs = sorted(xs)
    return round(xs[min(len(xs) - 1, math.ceil(p * len(xs)) - 1)], 1)


def latency(seconds: list[float]) -> dict:
    return {"runs": len(seconds), "median_s": round(median(seconds), 1) if seconds else None,
            "p90_s": percentile(seconds, 0.9), "total_s": round(sum(seconds), 1)}


def usage(runs_params: list[dict]) -> dict:
    """Token use for runs that recorded it (live runs only; the 100-app batch ran before it was tracked)."""
    got = [p["usage"] for p in runs_params if p and p.get("usage")]
    pt = sum(u.get("prompt", 0) for u in got)
    ct = sum(u.get("completion", 0) for u in got)
    return {"runs_with_usage": len(got), "prompt_tokens": pt, "completion_tokens": ct,
            "tokens_per_run": round((pt + ct) / len(got)) if got else None}
