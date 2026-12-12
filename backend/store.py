"""Persist a research record (the nested dict research/extract.py produces) into the database."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from research.schema import FIELDS
from verification.confidence import threshold

from .models import App, Claim, Evidence, McpServer, Run


def verification_status(flags: list[str]) -> str:
    if any(f.startswith("repair:") for f in flags):
        return "repaired"
    if "verified" in flags:
        return "verified"
    return "unchecked" if not flags else "flagged"


def get_or_create_app(s: Session, rec: dict) -> App:
    app = s.scalar(select(App).where(App.slug == rec["id"]))
    if app is None:
        app = App(slug=rec["id"], n=rec.get("n") if rec.get("n", 0) < 900 else None, name=rec["name"],
                  category=rec.get("category", "Custom"))
        s.add(app)
    app.hint = rec.get("hint", app.hint or "")
    app.docs_url = rec.get("docs_url") or app.docs_url
    app.notes = rec.get("notes") or app.notes or ""
    if rec.get("in_composio") is not None:
        app.in_composio = rec["in_composio"]
    if rec.get("domains"):
        app.domains = list(rec["domains"])
    if rec.get("composio_toolkits") is not None:
        app.composio_toolkits = list(rec["composio_toolkits"])
    s.flush()
    return app


def save_mcp(s: Session, app: App, mcp: dict | None) -> None:
    """Replace the app's registry entries with a fresh lookup. None (registry not reached) keeps the old ones."""
    if mcp is None:
        return
    s.execute(delete(McpServer).where(McpServer.app_id == app.id))
    details = mcp.get("details") or {}
    for kind, key in (("official", "registry_official"), ("community", "registry_community")):
        for name in mcp.get(key) or []:
            d = details.get(name) or {}
            s.add(McpServer(app_id=app.id, name=name, kind=kind, namespace=name.split("/")[0],
                            repository=d.get("repo") or None, endpoints=d.get("remotes") or None))
    s.flush()


def save_record(s: Session, rec: dict, pass_name: str | None = None, current: bool = True,
                run: Run | None = None, scores: dict | None = None) -> Run:
    """Store one record as a finished run. With current=True its claims replace the app's current ones."""
    app = get_or_create_app(s, rec)
    if run is None:
        run = Run(app_id=app.id, pass_name=pass_name or rec.get("pass_name", "pass1"))
        s.add(run)
    trace = rec.get("_trace") or {}
    run.model = rec.get("extract_model", "")
    run.sources = rec.get("sources", [])
    run.seconds = trace.get("seconds")
    run.prompt_version = rec.get("prompt_version")
    run.params = {**(run.params or {}), "temperature": 0, "review_threshold": threshold(), **(rec.get("verification") or {}),
                  **({"fallback_from": rec["fallback_from"]} if rec.get("fallback_from") else {})}
    run.status, run.finished_at = "done", datetime.now(timezone.utc)
    s.flush()
    if current and "mcp" in rec:
        save_mcp(s, app, rec["mcp"])
    if current:
        s.execute(update(Claim).where(Claim.app_id == app.id).values(is_current=False))
    for f in FIELDS:
        c = rec[f]
        flags = list(c.get("flags") or [])
        sc = scores.get(f) if scores else None
        score = sc.score if sc else c.get("confidence_score")
        claim = Claim(run_id=run.id, app_id=app.id, field=f, value=c["value"],
                      confidence_label=c.get("confidence", "medium"), grounded=c.get("grounded"),
                      confidence_score=score, score_parts=sc.parts if sc else c.get("score_parts"),
                      score_caps=sc.caps if sc else c.get("score_caps"),
                      flags=flags, verification_status=verification_status(flags), is_current=current)
        # computed score decides review; without one (a raw, unverified record) fall back to the model's own label
        low = score < threshold() if score is not None else claim.confidence_label == "low"
        claim.review_status = "pending" if (low and current) else "none"  # old passes are history, not review work
        claim.evidence = [Evidence(url=e["url"], quote=e["quote"]) for e in c.get("evidence", [])]
        s.add(claim)
    s.commit()
    return run
