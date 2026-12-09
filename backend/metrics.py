"""Gather rows from the database and compute the evaluation report served at GET /metrics."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from evaluation import metrics as M
from research.schema import FIELDS
from verification.confidence import threshold
from verification.score import load_labels

from .models import App, Claim, ReviewAction, Run


def build_report(db: Session) -> dict:
    labels = load_labels()
    apps = {a.id: a for a in db.scalars(select(App))}
    runs = {r.id: r for r in db.scalars(select(Run))}
    claims = db.scalars(select(Claim)).all()

    def row(c: Claim, pass1_value=None) -> dict:
        return {"app": apps[c.app_id].slug, "field": c.field, "value": c.value, "score": c.confidence_score,
                "parts": c.score_parts, "grounded": c.grounded, "review_status": c.review_status,
                "label_conf": c.confidence_label, "pass1_value": pass1_value}

    pass1 = {(apps[c.app_id].slug, c.field): c.value for c in claims if runs[c.run_id].pass_name == "pass1"}
    cur = [row(c, pass1.get((apps[c.app_id].slug, c.field))) for c in claims if c.is_current]
    first = [row(c) for c in claims if runs[c.run_id].pass_name == "pass1"]
    labelled = M.label_rows(cur, labels)
    t = threshold()
    actions = [{"action": a.action} for a in db.scalars(select(ReviewAction))]
    done = [r for r in runs.values() if r.status == "done"]
    current_runs = {c.run_id for c in claims if c.is_current}
    return {
        "threshold": t,
        "labelled_sample": {"apps": len({r["app"] for r in labelled}), "fields": len(labelled),
                            "labeller": "AI assistant from live vendor docs; 5 labels audited by a person"},
        "accuracy": M.accuracy(labelled, FIELDS),
        "grounding": {"current": M.grounding(cur), "pass1": M.grounding(first)},
        "review": M.review_stats(cur, actions),
        "calibration": M.calibration(labelled, t),
        "routing": M.compare_routers(labelled, t),
        "signals": M.signal_table(labelled),
        "latency": M.latency([r.seconds for r in done if r.seconds and r.id in current_runs]),
        "usage": M.usage([r.params for r in done if r.pass_name == "live"]),
        "caveats": [
            "Accuracy is measured on the hand-labelled sample only (20 apps), so intervals are wide.",
            "The repair step that produced the current answers was refined after seeing this sample; its accuracy is optimistic.",
            "Calibration uses the same sample; confidence weights were fixed beforehand and not tuned on it.",
            "Reviewer override rate is empty until a human reviews claims.",
            "Latency covers the research stage; token use is recorded for live runs only.",
        ],
    }
