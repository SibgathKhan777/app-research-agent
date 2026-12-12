"""Read-side queries shared by the REST routes (backend/main.py) and GraphQL (backend/graphql_api.py).

Every number the dashboard shows comes from here, computed from the database. Nothing is sampled or
synthesised. Where a figure cannot be computed for some rows (imported batch runs have no stage events,
no token counts), the response says so instead of filling a gap.

Filtering of the integration list happens in Python after a handful of indexed queries: claim values are
JSON and the same code has to run on SQLite and Postgres. At a few hundred apps this is a few ms; past
~10k apps the filters should move into SQL (JSONB operators) behind the same function signature.
"""
from __future__ import annotations

import csv
import io
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlparse

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from research.discover import is_official
from research.schema import FIELDS
from verification.confidence import threshold

from .models import App, Claim, Evidence, McpServer, ReviewAction, Run, RunEvent

UNKNOWN = ("unknown", None, [], "")
BUILD_ORDER = {"ready": 0, "ready_with_friction": 1, "blocked": 2}
TIER_ORDER = {t: i for i, t in enumerate(["self_serve_free", "self_serve_trial", "paid_plan", "admin_approval",
                                           "partner_gated", "contact_sales", "unknown"])}


# ---------------------------------------------------------------- integrations

@dataclass
class IntegrationFilter:
    q: Optional[str] = None
    category: Optional[str] = None
    buildability: Optional[str] = None
    access_tier: Optional[str] = None
    auth_method: Optional[str] = None
    api_style: Optional[str] = None
    official_mcp: Optional[str] = None     # "true" | "false" | "unknown"
    openapi_spec: Optional[str] = None     # "true" | "false" | "unknown"
    in_composio: Optional[bool] = None
    needs_review: Optional[bool] = None
    mcp: Optional[str] = None              # "official" | "community" | "any" | "none" (registry entries)


SORT_KEYS = ("name", "category", "buildability", "access_tier", "min_confidence", "pending_reviews",
             "mcp_official", "mcp_community", "evidence", "updated_at")


def _tri(v: Any) -> str:
    return "true" if v is True else "false" if v is False else "unknown"


def integration_rows(db: Session) -> list[dict]:
    """One flat row per app with every current answer and the aggregates the explorer needs."""
    apps = db.scalars(select(App)).all()
    claims = db.scalars(select(Claim).where(Claim.is_current.is_(True))).all()
    ev_counts = dict(db.execute(
        select(Evidence.claim_id, func.count()).join(Claim, Claim.id == Evidence.claim_id)
        .where(Claim.is_current.is_(True)).group_by(Evidence.claim_id)).all())
    mcp_counts: dict[tuple[int, str], int] = {
        (a, k): n for a, k, n in db.execute(
            select(McpServer.app_id, McpServer.kind, func.count()).group_by(McpServer.app_id, McpServer.kind)).all()}
    run_ids = {c.run_id for c in claims}
    finished = {r.id: r.finished_at for r in db.scalars(select(Run).where(Run.id.in_(run_ids)))} if run_ids else {}

    by_app: dict[int, list[Claim]] = defaultdict(list)
    for c in claims:
        by_app[c.app_id].append(c)
    rows = []
    for a in apps:
        cl = {c.field: c for c in by_app.get(a.id, [])}
        scores = [c.confidence_score for c in cl.values() if c.confidence_score is not None]
        run_done = [finished.get(c.run_id) for c in cl.values() if finished.get(c.run_id)]
        rows.append({
            "slug": a.slug, "name": a.name, "category": a.category, "hint": a.hint, "docs_url": a.docs_url,
            "domains": a.domains or [], "in_composio": a.in_composio, "composio_toolkits": a.composio_toolkits or [],
            **{f: (cl[f].value if f in cl else None) for f in FIELDS},
            "min_confidence": min(scores) if scores else None,
            "mean_confidence": round(sum(scores) / len(scores), 3) if scores else None,
            "pending_reviews": sum(c.review_status == "pending" for c in cl.values()),
            "flagged_claims": sum(c.verification_status == "flagged" or c.grounded is False for c in cl.values()),
            "evidence": sum(ev_counts.get(c.id, 0) for c in cl.values()),
            "mcp_official": mcp_counts.get((a.id, "official"), 0),
            "mcp_community": mcp_counts.get((a.id, "community"), 0),
            "updated_at": max(run_done) if run_done else None,
        })
    return rows


def _match(r: dict, f: IntegrationFilter) -> bool:
    if f.q:
        q = f.q.lower()
        if q not in r["name"].lower() and q not in r["slug"] and q not in (r["hint"] or "").lower():
            return False
    if f.category and r["category"] != f.category:
        return False
    if f.buildability and r["buildability"] != f.buildability:
        return False
    if f.access_tier and r["access_tier"] != f.access_tier:
        return False
    if f.auth_method and f.auth_method not in (r["auth_methods"] if isinstance(r["auth_methods"], list) else []):
        return False
    if f.api_style and f.api_style not in (r["api_styles"] if isinstance(r["api_styles"], list) else []):
        return False
    if f.official_mcp and _tri(r["official_mcp"]) != f.official_mcp:
        return False
    if f.openapi_spec and _tri(r["openapi_spec"]) != f.openapi_spec:
        return False
    if f.in_composio is not None and bool(r["in_composio"]) != f.in_composio:
        return False
    if f.needs_review is not None and (r["pending_reviews"] > 0) != f.needs_review:
        return False
    if f.mcp == "official" and not r["mcp_official"]:
        return False
    if f.mcp == "community" and not r["mcp_community"]:
        return False
    if f.mcp == "any" and not (r["mcp_official"] or r["mcp_community"]):
        return False
    if f.mcp == "none" and (r["mcp_official"] or r["mcp_community"]):
        return False
    return True


def _sort_key(key: str):
    def k(r: dict):
        v = r.get(key)
        if key == "buildability":
            v = BUILD_ORDER.get(v, 9)
        elif key == "access_tier":
            v = TIER_ORDER.get(v, 9)
        elif key in ("name", "category"):
            v = (v or "").lower()
        # missing values always last, whatever the direction
        return (v is None, v if v is not None else 0, r["name"].lower())
    return k


def list_integrations(db: Session, f: IntegrationFilter, sort: str = "name", desc: bool = False,
                      limit: int = 50, offset: int = 0) -> dict:
    if sort not in SORT_KEYS:
        raise ValueError(f"sort must be one of {', '.join(SORT_KEYS)}")
    rows = [r for r in integration_rows(db) if _match(r, f)]
    rows.sort(key=_sort_key(sort))
    if desc:
        present = [r for r in rows if r.get(sort) is not None]
        rows = present[::-1] + [r for r in rows if r.get(sort) is None]
    return {"total": len(rows), "items": rows[offset: offset + limit], "limit": limit, "offset": offset}


EXPORT_COLUMNS = ["slug", "name", "category", "hint", "docs_url", *FIELDS, "in_composio", "mcp_official",
                  "mcp_community", "min_confidence", "pending_reviews", "evidence"]


def integrations_csv(rows: list[dict]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(EXPORT_COLUMNS)
    for r in rows:
        w.writerow(["; ".join(map(str, r[c])) if isinstance(r[c], list) else ("" if r[c] is None else r[c])
                    for c in EXPORT_COLUMNS])
    return buf.getvalue()


# ---------------------------------------------------------------- evidence

def _host(url: str) -> str:
    try:
        return (urlparse(url).hostname or url).removeprefix("www.")
    except ValueError:
        return url


def claim_issues(c: Claim) -> list[str]:
    """Why a claim should not be taken at face value, from the stored verification signals."""
    parts, caps = c.score_parts or {}, c.score_caps or []
    out = []
    if c.grounded is False:
        out.append("failed_grounding")
    if parts.get("support") == 0 or "quote does not mention the claim" in caps:
        out.append("unsupported")
    if parts.get("agreement") == 0:
        out.append("second_model_disagrees")
    if parts.get("rules") == 0 or "contradicts another field" in caps:
        out.append("contradicts_other_field")
    if parts.get("registry") == 0 or "conflicts with the MCP registry" in caps:
        out.append("conflicts_with_registry")
    return out


@dataclass
class EvidenceFilter:
    q: Optional[str] = None
    app: Optional[str] = None
    field: Optional[str] = None
    grounded: Optional[str] = None        # "true" | "false" | "unchecked"
    official: Optional[bool] = None
    issue: Optional[str] = None           # one of claim_issues(), or "any"
    review_status: Optional[str] = None


def search_evidence(db: Session, f: EvidenceFilter, limit: int = 50, offset: int = 0) -> dict:
    stmt = (select(Evidence, Claim, App).join(Claim, Claim.id == Evidence.claim_id).join(App, App.id == Claim.app_id)
            .where(Claim.is_current.is_(True)).order_by(App.name, Claim.field, Evidence.id))
    if f.q:
        like = f"%{f.q.lower()}%"
        stmt = stmt.where(func.lower(Evidence.quote).like(like) | func.lower(Evidence.url).like(like))
    if f.app:
        stmt = stmt.where(App.slug == f.app)
    if f.field:
        stmt = stmt.where(Claim.field == f.field)
    if f.review_status:
        stmt = stmt.where(Claim.review_status == f.review_status)
    if f.grounded == "true":
        stmt = stmt.where(Claim.grounded.is_(True))
    elif f.grounded == "false":
        stmt = stmt.where(Claim.grounded.is_(False))
    elif f.grounded == "unchecked":
        stmt = stmt.where(Claim.grounded.is_(None))
    items = []
    for ev, c, a in db.execute(stmt).all():
        official = is_official(ev.url, a.domains or []) if a.domains else None
        if f.official is not None and official is not f.official:
            continue
        issues = claim_issues(c)
        if f.issue == "any" and not issues:
            continue
        if f.issue and f.issue != "any" and f.issue not in issues:
            continue
        items.append({
            "id": ev.id, "url": ev.url, "host": _host(ev.url), "quote": ev.quote, "official": official,
            "app_slug": a.slug, "app_name": a.name, "claim_id": c.id, "field": c.field, "value": c.value,
            "confidence_score": c.confidence_score, "grounded": c.grounded, "verification_status": c.verification_status,
            "review_status": c.review_status, "score_parts": c.score_parts, "score_caps": c.score_caps or [],
            "flags": c.flags or [], "issues": issues,
        })
    return {"total": len(items), "items": items[offset: offset + limit], "limit": limit, "offset": offset}


# ---------------------------------------------------------------- MCP servers

def list_mcp_servers(db: Session, kind: Optional[str] = None, q: Optional[str] = None,
                     category: Optional[str] = None, limit: int = 100, offset: int = 0) -> dict:
    stmt = select(McpServer, App).join(App, App.id == McpServer.app_id).order_by(McpServer.kind.desc(), App.name,
                                                                                 McpServer.name)
    if kind:
        stmt = stmt.where(McpServer.kind == kind)
    if category:
        stmt = stmt.where(App.category == category)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(func.lower(McpServer.name).like(like) | func.lower(App.name).like(like))
    rows = db.execute(stmt).all()
    # the agent's own answer for the app, so the UI can show registry vs extracted claim side by side
    claimed = {c.app_id: c.value for c in db.scalars(
        select(Claim).where(Claim.is_current.is_(True), Claim.field == "official_mcp"))}
    items = [{
        "id": m.id, "name": m.name, "kind": m.kind, "namespace": m.namespace, "repository": m.repository,
        "endpoints": m.endpoints or [], "source": m.source, "discovered_at": m.discovered_at,
        "app_slug": a.slug, "app_name": a.name, "category": a.category,
        "agent_says_official_mcp": _tri(claimed.get(a.id)),
        # what this record can and cannot tell you; nothing here has been executed
        "verification": "registry_official" if m.kind == "official" else "registry_listed",
    } for m, a in rows]
    return {"total": len(items), "items": items[offset: offset + limit], "limit": limit, "offset": offset}


# ---------------------------------------------------------------- runs, events, reviews

def run_dict(r: Run, app: App | None = None, events: int | None = None) -> dict:
    return {"id": r.id, "app_id": r.app_id, "app_slug": app.slug if app else None, "app_name": app.name if app else None,
            "pass_name": r.pass_name, "model": r.model, "status": r.status, "seconds": r.seconds, "error": r.error,
            "prompt_version": r.prompt_version, "params": r.params, "sources": r.sources or [],
            "started_at": r.started_at, "finished_at": r.finished_at, "event_count": events}


def list_runs(db: Session, status: Optional[str] = None, app: Optional[str] = None, pass_name: Optional[str] = None,
              limit: int = 50, offset: int = 0) -> dict:
    stmt = select(Run, App).join(App, App.id == Run.app_id).order_by(Run.started_at.desc(), Run.id.desc())
    if status:
        stmt = stmt.where(Run.status == status)
    if app:
        stmt = stmt.where(App.slug == app)
    if pass_name:
        stmt = stmt.where(Run.pass_name == pass_name)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.execute(stmt.limit(limit).offset(offset)).all()
    ids = [r.id for r, _ in rows]
    ev = dict(db.execute(select(RunEvent.run_id, func.count()).where(RunEvent.run_id.in_(ids))
                         .group_by(RunEvent.run_id)).all()) if ids else {}
    return {"total": total, "items": [run_dict(r, a, ev.get(r.id, 0)) for r, a in rows], "limit": limit,
            "offset": offset}


def event_dict(e: RunEvent) -> dict:
    return {"seq": e.seq, "stage": e.stage, "status": e.status, "message": e.message, "data": e.data, "at": e.at}


def run_events(db: Session, run_id: int, after: int = 0) -> list[dict]:
    rows = db.scalars(select(RunEvent).where(RunEvent.run_id == run_id, RunEvent.seq > after)
                      .order_by(RunEvent.seq)).all()
    return [event_dict(e) for e in rows]


def review_history(db: Session, limit: int = 100, offset: int = 0) -> dict:
    stmt = (select(ReviewAction, Claim, App).join(Claim, Claim.id == ReviewAction.claim_id)
            .join(App, App.id == Claim.app_id).order_by(ReviewAction.created_at.desc(), ReviewAction.id.desc()))
    total = db.scalar(select(func.count(ReviewAction.id)))
    items = [{"id": r.id, "action": r.action, "old_value": r.old_value, "new_value": r.new_value,
              "reviewer": r.reviewer, "note": r.note, "created_at": r.created_at, "claim_id": c.id,
              "field": c.field, "app_slug": a.slug, "app_name": a.name}
             for r, c, a in db.execute(stmt.limit(limit).offset(offset)).all()]
    return {"total": total, "items": items, "limit": limit, "offset": offset}


# ---------------------------------------------------------------- overview and analytics

def _buckets(counter: Counter, order: list | None = None) -> list[dict]:
    keys = order if order else sorted(counter, key=lambda k: (-counter[k], str(k)))
    return [{"key": str(k), "count": counter[k]} for k in keys if counter.get(k)]


def overview(db: Session) -> dict:
    rows = integration_rows(db)
    runs = db.scalars(select(Run)).all()
    claims = db.scalars(select(Claim).where(Claim.is_current.is_(True))).all()
    ev_total = db.scalar(select(func.count(Evidence.id)).join(Claim, Claim.id == Evidence.claim_id)
                         .where(Claim.is_current.is_(True))) or 0
    ev_grounded = db.scalar(select(func.count(Evidence.id)).join(Claim, Claim.id == Evidence.claim_id)
                            .where(Claim.is_current.is_(True), Claim.grounded.is_(True))) or 0
    status = Counter(r.status for r in runs)
    finished = status["done"] + status["failed"]
    # pass 2 re-uses pass 1's research timing, so only runs that hold current claims are counted
    current_runs = {c.run_id for c in claims}
    secs = sorted(r.seconds for r in runs if r.seconds and r.status == "done" and r.id in current_runs)
    live = [r for r in runs if r.pass_name == "live"]
    return {
        "apps": len(rows),
        "categories": len({r["category"] for r in rows}),
        "runs": {"total": len(runs), "live": len(live), "by_status": dict(status),
                 "completion_rate": round(status["done"] / finished, 4) if finished else None,
                 "active": status["queued"] + status["running"]},
        "claims": {"current": len(claims),
                   "pending_review": sum(c.review_status == "pending" for c in claims),
                   "reviewed": sum(c.review_status in ("approved", "edited", "rejected") for c in claims),
                   "failed_verification": sum(c.grounded is False or c.verification_status == "flagged" for c in claims),
                   "by_verification": dict(Counter(c.verification_status for c in claims))},
        "evidence": {"total": ev_total, "on_grounded_claims": ev_grounded},
        "mcp": {"apps_with_official": sum(r["mcp_official"] > 0 for r in rows),
                "apps_with_community": sum(r["mcp_community"] > 0 for r in rows),
                "official_servers": sum(r["mcp_official"] for r in rows),
                "community_servers": sum(r["mcp_community"] for r in rows),
                "agent_says_official": sum(r["official_mcp"] is True for r in rows)},
        "buildability": _buckets(Counter(r["buildability"] for r in rows), list(BUILD_ORDER)),
        "duration": {"runs": len(secs), "median_s": secs[len(secs) // 2] if secs else None,
                     "p90_s": secs[int(len(secs) * 0.9)] if secs else None},
        "activity": activity(db, days=90),
        "threshold": threshold(),
    }


def activity(db: Session, days: int = 90) -> list[dict]:
    """Runs and review actions per day. Imported batches all carry their import date."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    out: dict[str, dict] = defaultdict(lambda: {"runs": 0, "failed": 0, "reviews": 0})
    for r in db.scalars(select(Run).where(Run.started_at >= since)):
        d = r.started_at.date().isoformat()
        out[d]["runs"] += 1
        out[d]["failed"] += r.status == "failed"
    for a in db.scalars(select(ReviewAction).where(ReviewAction.created_at >= since)):
        out[a.created_at.date().isoformat()]["reviews"] += 1
    return [{"date": d, **v} for d, v in sorted(out.items())]


def _hist(values: list[float], bins: int = 10) -> list[dict]:
    out = [{"lo": round(i / bins, 2), "hi": round((i + 1) / bins, 2), "count": 0} for i in range(bins)]
    for v in values:
        out[min(int(v * bins), bins - 1)]["count"] += 1
    return out


def analytics(db: Session, category: Optional[str] = None, since: Optional[datetime] = None,
              until: Optional[datetime] = None) -> dict:
    rows = [r for r in integration_rows(db) if not category or r["category"] == category]
    slugs = {r["slug"] for r in rows}
    apps = {a.id: a for a in db.scalars(select(App)) if a.slug in slugs}
    claims = [c for c in db.scalars(select(Claim).where(Claim.is_current.is_(True))) if c.app_id in apps]
    run_q = select(Run).where(Run.app_id.in_(list(apps)))
    if since:
        run_q = run_q.where(Run.started_at >= since)
    if until:
        run_q = run_q.where(Run.started_at <= until)
    runs = db.scalars(run_q).all()
    rev_q = (select(ReviewAction).join(Claim, Claim.id == ReviewAction.claim_id).where(Claim.app_id.in_(list(apps))))
    if since:
        rev_q = rev_q.where(ReviewAction.created_at >= since)
    if until:
        rev_q = rev_q.where(ReviewAction.created_at <= until)
    reviews = db.scalars(rev_q).all()

    def multi(field: str) -> Counter:
        c: Counter = Counter()
        for r in rows:
            for v in r[field] if isinstance(r[field], list) else []:
                c[v] += 1
        return c

    by_cat: dict[str, Counter] = defaultdict(Counter)
    for r in rows:
        by_cat[r["category"]][r["buildability"] or "unknown"] += 1
        by_cat[r["category"]]["mcp_official_apps"] += r["mcp_official"] > 0
        by_cat[r["category"]]["mcp_community_apps"] += r["mcp_community"] > 0
        by_cat[r["category"]]["apps"] += 1
    auth_x_tier: Counter = Counter()
    for r in rows:
        for m in r["auth_methods"] if isinstance(r["auth_methods"], list) else []:
            auth_x_tier[(m, r["access_tier"] or "unknown")] += 1
    field_review: dict[str, Counter] = defaultdict(Counter)
    for c in claims:
        field_review[c.field][c.review_status] += 1
        field_review[c.field]["grounded_false"] += c.grounded is False
        field_review[c.field]["total"] += 1
    by_pass: dict[str, list] = defaultdict(list)
    for r in runs:
        by_pass[r.pass_name].append(r)

    return {
        "filters": {"category": category, "since": since, "until": until},
        "apps": len(rows),
        "auth_methods": _buckets(multi("auth_methods")),
        "api_styles": _buckets(multi("api_styles")),
        "access_tier": _buckets(Counter(r["access_tier"] for r in rows), list(TIER_ORDER)),
        "delivery": _buckets(Counter(r["delivery"] for r in rows)),
        "main_blocker": _buckets(Counter(r["main_blocker"] for r in rows)),
        "buildability": _buckets(Counter(r["buildability"] for r in rows), list(BUILD_ORDER)),
        "openapi_spec": _buckets(Counter(_tri(r["openapi_spec"]) for r in rows), ["true", "false", "unknown"]),
        "official_mcp": _buckets(Counter(_tri(r["official_mcp"]) for r in rows), ["true", "false", "unknown"]),
        "by_category": [{"category": k, **{kk: int(vv) for kk, vv in v.items()}} for k, v in sorted(by_cat.items())],
        "auth_by_tier": [{"auth": a, "tier": t, "count": n} for (a, t), n in sorted(auth_x_tier.items())],
        "confidence_histogram": _hist([c.confidence_score for c in claims if c.confidence_score is not None]),
        "verification": _buckets(Counter(c.verification_status for c in claims)),
        "grounding": {"grounded": sum(c.grounded is True for c in claims),
                      "not_grounded": sum(c.grounded is False for c in claims),
                      "unchecked": sum(c.grounded is None for c in claims)},
        "by_field": [{"field": f, **{k: int(v) for k, v in field_review[f].items()}} for f in FIELDS if f in field_review],
        "runs": {
            "by_pass": [{"pass": p, "runs": len(rs), "done": sum(r.status == "done" for r in rs),
                         "failed": sum(r.status == "failed" for r in rs),
                         "seconds": sorted(r.seconds for r in rs if r.seconds)} for p, rs in sorted(by_pass.items())],
            "durations": [{"app": apps[r.app_id].slug, "pass": r.pass_name, "seconds": r.seconds}
                          for r in runs if r.seconds],
        },
        "reviews": {"by_action": _buckets(Counter(a.action for a in reviews)),
                    "by_reviewer": _buckets(Counter(a.reviewer or "(anonymous)" for a in reviews)),
                    "total": len(reviews)},
    }


# ---------------------------------------------------------------- app detail extras

def app_mcp(db: Session, app_id: int) -> list[dict]:
    return [{"id": m.id, "name": m.name, "kind": m.kind, "namespace": m.namespace, "repository": m.repository,
             "endpoints": m.endpoints or [], "source": m.source}
            for m in db.scalars(select(McpServer).where(McpServer.app_id == app_id).order_by(McpServer.kind.desc(),
                                                                                              McpServer.name))]



# ---------------------------------------------------------------- writes shared by REST and GraphQL

class NotFound(LookupError):
    pass


class Conflict(RuntimeError):
    pass


class Invalid(ValueError):
    pass


def apply_review(db: Session, claim_id: int, action: str, value: Any = None, reviewer: str = "", note: str = "") -> Claim:
    """Approve, edit (validated against the schema) or reject one claim, and record who did it."""
    from pydantic import ValidationError

    from research import schema as S

    claim = db.get(Claim, claim_id)
    if claim is None:
        raise NotFound("no such claim")
    if action not in ("approve", "edit", "reject"):
        raise Invalid("action must be approve, edit or reject")
    old, new = claim.value, None
    if action == "edit":
        if value is None:
            raise Invalid("edit needs a value")
        try:
            new = S.FIELD_TYPES[claim.field].validate_python(value)
        except ValidationError as e:
            raise Invalid(f"value not allowed for {claim.field}: {e.errors()[0]['msg']}") from e
        claim.value = new
        claim.review_status = "edited"
    else:
        claim.review_status = "approved" if action == "approve" else "rejected"
    db.add(ReviewAction(claim_id=claim.id, action=action, old_value=old, new_value=new,
                        reviewer=reviewer[:120], note=note[:4000]))
    db.commit()
    db.refresh(claim)
    return claim


def create_research_run(db: Session, name: str, domain: str) -> Run:
    """Queue a live run (the caller schedules backend.jobs.run_research). One active run per app."""
    from .jobs import slugify

    slug = slugify(name)
    if not slug:
        raise Invalid("name must contain letters or digits")
    existing = db.scalar(select(App).where(App.slug == slug))
    if existing is None:
        existing = App(slug=slug, name=name.strip(), category="Custom", hint=domain, domains=[domain])
        db.add(existing)
        db.flush()
    busy = db.scalar(select(Run).where(Run.app_id == existing.id, Run.status.in_(("queued", "running"))))
    if busy:
        raise Conflict(f"a run for this app is already {busy.status} (run {busy.id})")
    run = Run(app_id=existing.id, pass_name="live", status="queued", params={"domain": domain})
    db.add(run)
    db.commit()
    return run
