"""FastAPI service: browse researched apps, start live research, follow it live, review low-confidence claims.

    uvicorn backend.main:app --reload

REST serves the run lifecycle (start, retry, live event stream), aggregates (overview, analytics, metrics)
and file export. The entity graph (integrations, claims, evidence, MCP servers, runs, reviews) is also
available as GraphQL at /graphql. Both call backend/service.py, so the two never disagree.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Annotated, Any, Literal, Optional

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse, StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from research import schema as S

from . import jobs
from . import service as svc
from .db import get_session, get_session_factory
from .events import STAGES, recover_orphans
from .metrics import build_report
from .models import App, Claim, Run
from .schemas import (AppDetail, AppList, AppSummary, ClaimOut, QueueItem, ResearchRequest, ReviewIn, RunOut)
from .security import ensure_public, limit_research, require_key, settings_status

log = logging.getLogger("backend")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Live runs are in-process background tasks: any run still "running" at startup was cut off.
    if os.getenv("RECOVER_ORPHAN_RUNS", "1") != "0":
        try:
            recover_orphans(get_session_factory())
        except Exception:  # noqa: BLE001 - a missing table on first boot must not stop the API
            log.exception("could not recover interrupted runs")
    yield


app = FastAPI(title="Research Intelligence API", version="0.2.0", lifespan=lifespan,
              description="Integration research with evidence, verification and human review.")
@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    # full detail goes to the server log; the client gets no stack trace, query or configuration value
    log.exception("unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse({"detail": "internal error; see the server log"}, status_code=500)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key", "Last-Event-ID"],
)

DB = Annotated[Session, Depends(get_session)]
SUMMARY_FIELDS = ("buildability", "access_tier", "auth_methods", "main_blocker")
Tri = Literal["true", "false", "unknown"]
SortKey = Literal["name", "category", "buildability", "access_tier", "min_confidence", "pending_reviews",
                  "mcp_official", "mcp_community", "evidence", "updated_at"]


def _http(e: Exception) -> HTTPException:
    if isinstance(e, svc.NotFound):
        return HTTPException(404, str(e))
    if isinstance(e, svc.Conflict):
        return HTTPException(409, str(e))
    return HTTPException(422, str(e))


@app.get("/health")
def health(db: DB) -> dict:
    db.execute(select(1))
    return {"status": "ok"}


@app.get("/config/status")
def config_status() -> dict:
    """Which integrations are configured (booleans only) and any setting problems."""
    return settings_status()


@app.get("/pipeline/stages")
def pipeline_stages() -> list[dict]:
    """The stages a live run reports, in execution order."""
    return [{"key": k, "label": label} for k, label in STAGES]


@app.get("/metrics")
def metrics(db: DB) -> dict:
    """Accuracy vs hand labels, grounding, review load, calibration, routing quality and latency."""
    return build_report(db)


@app.get("/overview")
def overview(db: DB) -> dict:
    return svc.overview(db)


@app.get("/analytics")
def analytics(db: DB, category: Optional[str] = None, since: Optional[datetime] = None,
              until: Optional[datetime] = None) -> dict:
    return svc.analytics(db, category=category, since=since, until=until)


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
    page = svc.list_integrations(db, svc.IntegrationFilter(q=q, category=category, buildability=buildability,
                                                           needs_review=needs_review), limit=limit, offset=offset)
    return AppList(total=page["total"], items=[
        AppSummary(slug=r["slug"], name=r["name"], category=r["category"], pending_reviews=r["pending_reviews"],
                   **{f: r[f] for f in SUMMARY_FIELDS}) for r in page["items"]])


def _integration_filter(
    q: Optional[str] = None, category: Optional[str] = None, buildability: Optional[S.Buildability] = None,
    access_tier: Optional[S.AccessTier] = None, auth_method: Optional[S.AuthMethod] = None,
    api_style: Optional[S.ApiStyle] = None, official_mcp: Optional[Tri] = None, openapi_spec: Optional[Tri] = None,
    in_composio: Optional[bool] = None, needs_review: Optional[bool] = None,
    mcp: Optional[Literal["official", "community", "any", "none"]] = None,
) -> svc.IntegrationFilter:
    return svc.IntegrationFilter(q=q, category=category, buildability=buildability, access_tier=access_tier,
                                 auth_method=auth_method, api_style=api_style, official_mcp=official_mcp,
                                 openapi_spec=openapi_spec, in_composio=in_composio, needs_review=needs_review, mcp=mcp)


IFilter = Annotated[svc.IntegrationFilter, Depends(_integration_filter)]


@app.get("/integrations")
def integrations(db: DB, f: IFilter, sort: SortKey = "name", desc: bool = False,
                 limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0)) -> dict:
    """Every app with all current answers; server-side filters, sort and pagination."""
    return svc.list_integrations(db, f, sort=sort, desc=desc, limit=limit, offset=offset)


@app.get("/integrations/export.csv", response_class=PlainTextResponse)
def export_integrations(db: DB, f: IFilter, sort: SortKey = "name", desc: bool = False) -> PlainTextResponse:
    rows = svc.list_integrations(db, f, sort=sort, desc=desc, limit=100_000)["items"]
    return PlainTextResponse(svc.integrations_csv(rows), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="integrations.csv"'})


@app.get("/apps/{slug}", response_model=AppDetail)
def get_app(slug: str, db: DB) -> Any:
    a = db.scalar(select(App).where(App.slug == slug).options(selectinload(App.mcp_servers)))
    if a is None:
        raise HTTPException(404, "no such app")
    claims = db.scalars(
        select(Claim).where(Claim.app_id == a.id, Claim.is_current.is_(True))
        .options(selectinload(Claim.evidence), selectinload(Claim.reviews))
    ).all()
    order = {f: i for i, f in enumerate(S.FIELDS)}
    a.claims = sorted(claims, key=lambda c: order.get(c.field, 99))
    return a


@app.get("/apps/{slug}/runs")
def app_runs(slug: str, db: DB, limit: int = Query(20, ge=1, le=200)) -> dict:
    return svc.list_runs(db, app=slug, limit=limit)


@app.get("/evidence")
def evidence(db: DB, q: Optional[str] = None, app_slug: Optional[str] = Query(None, alias="app"),
             field: Optional[str] = None, grounded: Optional[Literal["true", "false", "unchecked"]] = None,
             official: Optional[bool] = None, issue: Optional[str] = None, review_status: Optional[str] = None,
             limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0)) -> dict:
    """Every evidence quote behind a current claim, with the verification signals that question it."""
    return svc.search_evidence(db, svc.EvidenceFilter(q=q, app=app_slug, field=field, grounded=grounded,
                                                      official=official, issue=issue, review_status=review_status),
                               limit=limit, offset=offset)


@app.get("/mcp-servers")
def mcp_servers(db: DB, kind: Optional[Literal["official", "community"]] = None, q: Optional[str] = None,
                category: Optional[str] = None, limit: int = Query(100, ge=1, le=1000),
                offset: int = Query(0, ge=0)) -> dict:
    """MCP registry entries per app. Discovery only: none of these has been installed or executed."""
    return svc.list_mcp_servers(db, kind=kind, q=q, category=category, limit=limit, offset=offset)


@app.post("/research", status_code=202, response_model=RunOut,
          dependencies=[Depends(require_key), Depends(limit_research)])
def start_research(body: ResearchRequest, bg: BackgroundTasks, db: DB) -> Any:
    if not jobs.slugify(body.name):
        raise HTTPException(422, "name must contain letters or digits")
    ensure_public(body.domain)
    try:
        run = svc.create_research_run(db, body.name, body.domain)
    except (svc.Conflict, svc.Invalid) as e:
        raise _http(e) from e
    bg.add_task(jobs.run_research, run.id, body.name, body.domain)
    return run


@app.get("/runs")
def list_runs(db: DB, status: Optional[Literal["queued", "running", "done", "failed"]] = None,
              app_slug: Optional[str] = Query(None, alias="app"), pass_name: Optional[str] = None,
              limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0)) -> dict:
    return svc.list_runs(db, status=status, app=app_slug, pass_name=pass_name, limit=limit, offset=offset)


@app.get("/runs/{run_id}", response_model=RunOut)
def get_run(run_id: int, db: DB) -> Any:
    run = db.get(Run, run_id)
    if run is None:
        raise HTTPException(404, "no such run")
    return run


@app.get("/runs/{run_id}/events")
def get_run_events(run_id: int, db: DB, after: int = Query(0, ge=0)) -> dict:
    run = db.get(Run, run_id)
    if run is None:
        raise HTTPException(404, "no such run")
    return {"run": svc.run_dict(run, db.get(App, run.app_id)), "events": svc.run_events(db, run_id, after)}


@app.get("/runs/{run_id}/stream")
async def stream_run(run_id: int, request: Request, factory=Depends(get_session_factory),
                     last_event_id: Annotated[Optional[str], Header()] = None,
                     after: int = Query(0, ge=0)) -> StreamingResponse:
    """Server-Sent Events: `stage` events as the pipeline writes them, `run` when the run's status changes.

    The browser's EventSource resends Last-Event-ID on reconnect, so nothing is missed or repeated.
    The stream closes once the run is done or failed and every event has been sent.
    """
    def snapshot(since: int):
        with factory() as s:
            run = s.get(Run, run_id)
            if run is None:
                return None, []
            return svc.run_dict(run, s.get(App, run.app_id)), svc.run_events(s, run_id, since)

    first, _ = await run_in_threadpool(snapshot, 0)
    if first is None:
        raise HTTPException(404, "no such run")
    start = int(last_event_id) if last_event_id and last_event_id.isdigit() else after
    poll = float(os.getenv("SSE_POLL_S", "0.5"))

    async def gen():
        seq, status, quiet = start, None, 0
        yield "retry: 2000\n\n"
        while True:
            if await request.is_disconnected():
                return
            run, evs = await run_in_threadpool(snapshot, seq)
            if run is None:
                return
            for e in evs:
                seq = e["seq"]
                yield f"id: {seq}\nevent: stage\ndata: {json.dumps(e, default=str)}\n\n"
            if run["status"] != status:
                status = run["status"]
                yield f"event: run\ndata: {json.dumps(run, default=str)}\n\n"
            if status in ("done", "failed") and not evs:
                return
            quiet = 0 if evs else quiet + 1
            if quiet and quiet % 30 == 0:
                yield ": keep-alive\n\n"
            await asyncio.sleep(poll)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/runs/{run_id}/retry", status_code=202, response_model=RunOut,
          dependencies=[Depends(require_key), Depends(limit_research)])
def retry_run(run_id: int, bg: BackgroundTasks, db: DB) -> Any:
    """Start a fresh run for the app of a failed live run.

    Stages are not resumable on their own, so this re-runs the whole pipeline; pages and model answers that
    succeeded last time are served from the on-disk cache, so in practice only the failed work is redone.
    """
    old = db.get(Run, run_id)
    if old is None:
        raise HTTPException(404, "no such run")
    if old.status != "failed":
        raise HTTPException(409, "only failed runs can be retried")
    a = db.get(App, old.app_id)
    domain = (old.params or {}).get("domain") or ((a.domains or [a.hint])[0] if a else "")
    if not domain:
        raise HTTPException(422, "the run has no domain to retry with")
    try:
        run = svc.create_research_run(db, a.name, domain)
    except (svc.Conflict, svc.Invalid) as e:
        raise _http(e) from e
    run.params = {**(run.params or {}), "retry_of": old.id}
    db.commit()
    bg.add_task(jobs.run_research, run.id, a.name, domain)
    return run


@app.get("/review/queue", response_model=list[QueueItem])
def review_queue(db: DB, limit: int = Query(100, ge=1, le=500)) -> list[QueueItem]:
    rows = db.scalars(
        select(Claim).where(Claim.is_current.is_(True), Claim.review_status == "pending")
        .options(selectinload(Claim.evidence), selectinload(Claim.reviews), selectinload(Claim.app))
        .order_by(Claim.confidence_score.is_(None), Claim.confidence_score, Claim.id).limit(limit)
    ).all()
    return [QueueItem(claim=ClaimOut.model_validate(c), app_slug=c.app.slug, app_name=c.app.name) for c in rows]


@app.get("/reviews")
def reviews(db: DB, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)) -> dict:
    """Every review decision, newest first."""
    return svc.review_history(db, limit=limit, offset=offset)


@app.post("/claims/{claim_id}/review", response_model=ClaimOut, dependencies=[Depends(require_key)])
def review_claim(claim_id: int, body: ReviewIn, db: DB) -> Any:
    try:
        return svc.apply_review(db, claim_id, body.action, body.value, body.reviewer, body.note)
    except (svc.NotFound, svc.Invalid) as e:
        raise _http(e) from e


# GraphQL shares the app's middleware and session dependency; see backend/graphql_api.py
from .graphql_api import graphql_router  # noqa: E402

app.include_router(graphql_router, prefix="/graphql")
