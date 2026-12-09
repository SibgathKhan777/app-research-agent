"""FastAPI service: browse researched apps, start live research, review low-confidence claims.

    uvicorn backend.main:app --reload
"""
from __future__ import annotations

import os
from typing import Annotated, Any, Optional

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from research import schema as S

from . import jobs
from .metrics import build_report
from .db import get_session
from .models import App, Claim, ReviewAction, Run
from .schemas import (AppDetail, AppList, AppSummary, ClaimOut, QueueItem, ResearchRequest, ReviewIn, RunOut)

app = FastAPI(title="app-research-agent", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

DB = Annotated[Session, Depends(get_session)]
SUMMARY_FIELDS = ("buildability", "access_tier", "auth_methods", "main_blocker")

def require_key(x_api_key: Annotated[Optional[str], Header()] = None) -> None:
    """Writes need the X-API-Key header when API_KEY is set (always set it on a public deployment)."""
    expected = os.getenv("API_KEY")
    if expected and x_api_key != expected:
        raise HTTPException(401, "missing or wrong X-API-Key")


@app.get("/health")
def health(db: DB) -> dict:
    db.execute(select(1))
    return {"status": "ok"}


@app.get("/metrics")
def metrics(db: DB) -> dict:
    """Accuracy vs hand labels, grounding, review load, calibration, routing quality and latency."""
    return build_report(db)


@app.get("/categories")
def categories(db: DB) -> list[dict]:
    rows = db.execute(select(App.category, func.count()).group_by(App.category).order_by(App.category)).all()
    return [{"category": c, "apps": n} for c, n in rows]


@app.get("/apps", response_model=AppList)
def list_apps(
    db: DB,
    q: Optional[str] = Query(None, description="substring of the app name"),
    category: Optional[str] = None,
    buildability: Optional[S.Buildability] = None,
    needs_review: Optional[bool] = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
) -> AppList:
    stmt = select(App).order_by(App.n.is_(None), App.n, App.name)
    if q:
        stmt = stmt.where(func.lower(App.name).contains(q.lower()))
    if category:
        stmt = stmt.where(App.category == category)
    apps = db.scalars(stmt).all()
    ids = [a.id for a in apps]
    cur = db.scalars(select(Claim).where(Claim.app_id.in_(ids), Claim.is_current.is_(True))).all() if ids else []
    by_app: dict[int, dict[str, Claim]] = {}
    pending: dict[int, int] = {}
    for c in cur:
        by_app.setdefault(c.app_id, {})[c.field] = c
        pending[c.app_id] = pending.get(c.app_id, 0) + (c.review_status == "pending")
    items = []
    for a in apps:  # a few hundred rows at most, so filtering on JSON values here beats per-database SQL
        cl = by_app.get(a.id, {})
        if buildability and (cl.get("buildability") is None or cl["buildability"].value != buildability):
            continue
        if needs_review is not None and (pending.get(a.id, 0) > 0) != needs_review:
            continue
        items.append(AppSummary(slug=a.slug, name=a.name, category=a.category, pending_reviews=pending.get(a.id, 0),
                                **{f: (cl[f].value if f in cl else None) for f in SUMMARY_FIELDS}))
    return AppList(total=len(items), items=items[offset: offset + limit])


@app.get("/apps/{slug}", response_model=AppDetail)
def get_app(slug: str, db: DB) -> Any:
    a = db.scalar(select(App).where(App.slug == slug))
    if a is None:
        raise HTTPException(404, "no such app")
    claims = db.scalars(
        select(Claim).where(Claim.app_id == a.id, Claim.is_current.is_(True))
        .options(selectinload(Claim.evidence), selectinload(Claim.reviews))
    ).all()
    order = {f: i for i, f in enumerate(S.FIELDS)}
    a.claims = sorted(claims, key=lambda c: order.get(c.field, 99))
    return a


@app.post("/research", status_code=202, response_model=RunOut, dependencies=[Depends(require_key)])
def start_research(body: ResearchRequest, bg: BackgroundTasks, db: DB) -> Any:
    slug = jobs.slugify(body.name)
    if not slug:
        raise HTTPException(422, "name must contain letters or digits")
    existing = db.scalar(select(App).where(App.slug == slug))
    if existing is None:
        existing = App(slug=slug, name=body.name, category="Custom", hint=body.domain)
        db.add(existing)
        db.flush()
    busy = db.scalar(select(Run).where(Run.app_id == existing.id, Run.status.in_(("queued", "running"))))
    if busy:
        raise HTTPException(409, f"a run for this app is already {busy.status} (run {busy.id})")
    run = Run(app_id=existing.id, pass_name="live", status="queued")
    db.add(run)
    db.commit()
    bg.add_task(jobs.run_research, run.id, body.name, body.domain)
    return run


@app.get("/runs/{run_id}", response_model=RunOut)
def get_run(run_id: int, db: DB) -> Any:
    run = db.get(Run, run_id)
    if run is None:
        raise HTTPException(404, "no such run")
    return run


@app.get("/review/queue", response_model=list[QueueItem])
def review_queue(db: DB, limit: int = Query(100, ge=1, le=500)) -> list[QueueItem]:
    rows = db.scalars(
        select(Claim).where(Claim.is_current.is_(True), Claim.review_status == "pending")
        .options(selectinload(Claim.evidence), selectinload(Claim.reviews), selectinload(Claim.app))
        .order_by(Claim.confidence_score.is_(None), Claim.confidence_score, Claim.id).limit(limit)
    ).all()
    return [QueueItem(claim=ClaimOut.model_validate(c), app_slug=c.app.slug, app_name=c.app.name) for c in rows]


@app.post("/claims/{claim_id}/review", response_model=ClaimOut, dependencies=[Depends(require_key)])
def review_claim(claim_id: int, body: ReviewIn, db: DB) -> Any:
    claim = db.get(Claim, claim_id)
    if claim is None:
        raise HTTPException(404, "no such claim")
    old, new = claim.value, None
    if body.action == "edit":
        if body.value is None:
            raise HTTPException(422, "edit needs a value")
        try:
            new = S.FIELD_TYPES[claim.field].validate_python(body.value)
        except ValidationError as e:
            raise HTTPException(422, f"value not allowed for {claim.field}: {e.errors()[0]['msg']}") from e
        claim.value = new
        claim.review_status = "edited"
    else:
        claim.review_status = "approved" if body.action == "approve" else "rejected"
    db.add(ReviewAction(claim_id=claim.id, action=body.action, old_value=old, new_value=new,
                        reviewer=body.reviewer, note=body.note))
    db.commit()
    db.refresh(claim)
    return claim
