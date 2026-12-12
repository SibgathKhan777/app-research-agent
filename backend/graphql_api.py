"""GraphQL API (Strawberry), mounted at /graphql.

Scope is the entity graph, where letting the client pick fields and nest them pays off: integrations with
filters, sort and pagination; one integration with its claims, evidence, MCP servers and runs in one round
trip; evidence and MCP search; runs with their stage events; the review queue and history; and the review
and research mutations.

Deliberately left on REST (see README): the live run stream (Server-Sent Events: one-way, works through
proxies, no WebSocket server needed for GraphQL subscriptions), dashboard aggregates whose shape is fixed
(/overview, /analytics, /metrics) and CSV export. Every resolver calls backend/service.py, the same code
the REST routes use.

    python -m backend.graphql_api > frontend/schema.graphql   # SDL for frontend type generation
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

import strawberry
from fastapi import BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload
from strawberry.fastapi import GraphQLRouter
from strawberry.scalars import JSON
from strawberry.types import Info

from research.schema import FIELDS

from . import jobs
from . import service as svc
from .db import get_session
from .models import App, Claim as ClaimRow, Run as RunRow
from .security import ensure_public, limit_research, normalize_domain, require_key


# ---------------------------------------------------------------- types

@strawberry.type
class Evidence:
    url: str
    quote: str


@strawberry.type
class Review:
    id: int
    action: str
    old_value: Optional[JSON]
    new_value: Optional[JSON]
    reviewer: str
    note: str
    created_at: datetime


@strawberry.type
class Claim:
    id: int
    field: str
    value: Optional[JSON]
    confidence_label: str
    confidence_score: Optional[float]
    score_parts: Optional[JSON]
    score_caps: list[str]
    grounded: Optional[bool]
    verification_status: str
    flags: list[str]
    review_status: str
    evidence: list[Evidence]
    reviews: list[Review]
    issues: list[str] = strawberry.field(description="why not to take it at face value: failed_grounding, "
                                                     "unsupported, second_model_disagrees, contradicts_other_field, "
                                                     "conflicts_with_registry")

    @staticmethod
    def of(c: ClaimRow) -> "Claim":
        return Claim(id=c.id, field=c.field, value=c.value, confidence_label=c.confidence_label,
                     confidence_score=c.confidence_score, score_parts=c.score_parts, score_caps=c.score_caps or [],
                     grounded=c.grounded, verification_status=c.verification_status, flags=c.flags or [],
                     review_status=c.review_status,
                     evidence=[Evidence(url=e.url, quote=e.quote) for e in c.evidence],
                     reviews=[Review(id=r.id, action=r.action, old_value=r.old_value, new_value=r.new_value,
                                     reviewer=r.reviewer, note=r.note, created_at=r.created_at) for r in c.reviews],
                     issues=svc.claim_issues(c))


@strawberry.type(description="An MCP registry entry. Discovery only: never installed or executed.")
class McpServer:
    id: int
    name: str
    kind: str = strawberry.field(description="official: registry namespace/host/org belongs to the vendor; "
                                             "community: anyone else")
    namespace: str
    repository: Optional[str]
    endpoints: list[str]
    source: str
    app_slug: Optional[str] = None
    app_name: Optional[str] = None
    category: Optional[str] = None
    agent_says_official_mcp: Optional[str] = None
    verification: Optional[str] = None


@strawberry.type
class RunEvent:
    seq: int
    stage: str
    status: str
    message: str
    data: Optional[JSON]
    at: datetime


@strawberry.type
class Run:
    id: int
    app_slug: Optional[str]
    app_name: Optional[str]
    pass_name: str
    model: str
    status: str
    seconds: Optional[float]
    error: Optional[str]
    prompt_version: Optional[str]
    started_at: datetime
    finished_at: Optional[datetime]
    event_count: Optional[int]
    sources: list[str]

    @strawberry.field
    def events(self, info: Info, after: int = 0) -> list[RunEvent]:
        return [RunEvent(**e) for e in svc.run_events(info.context["db"], self.id, after)]

    @staticmethod
    def of(d: dict) -> "Run":
        keep = {k: d[k] for k in ("id", "app_slug", "app_name", "pass_name", "model", "status", "seconds", "error",
                                  "prompt_version", "started_at", "finished_at", "event_count", "sources")}
        return Run(**keep)


def _tri(v) -> str:
    return "true" if v is True else "false" if v is False else "unknown"


def _list(v) -> list[str]:
    return [str(x) for x in v] if isinstance(v, list) else []


def _str(v) -> Optional[str]:
    return None if v is None or isinstance(v, list) else str(v)


@strawberry.type
class Integration:
    slug: str
    name: str
    category: str
    hint: str
    docs_url: Optional[str]
    domains: list[str]
    in_composio: Optional[bool]
    composio_toolkits: list[str]
    one_liner: Optional[str]
    auth_methods: list[str]
    access_tier: Optional[str]
    delivery: Optional[str]
    api_styles: list[str]
    api_breadth: Optional[str]
    openapi_spec: str
    official_mcp: str
    buildability: Optional[str]
    main_blocker: Optional[str]
    min_confidence: Optional[float]
    mean_confidence: Optional[float]
    pending_reviews: int
    flagged_claims: int
    evidence_count: int
    mcp_official: int
    mcp_community: int
    updated_at: Optional[datetime]

    @strawberry.field(description="Current claims in schema order, with evidence and review history")
    def claims(self, info: Info) -> list[Claim]:
        db: Session = info.context["db"]
        rows = db.scalars(select(ClaimRow).join(App).where(App.slug == self.slug, ClaimRow.is_current.is_(True))
                          .options(selectinload(ClaimRow.evidence), selectinload(ClaimRow.reviews))).all()
        order = {f: i for i, f in enumerate(FIELDS)}
        return [Claim.of(c) for c in sorted(rows, key=lambda c: order.get(c.field, 99))]

    @strawberry.field
    def mcp_servers(self, info: Info) -> list[McpServer]:
        db: Session = info.context["db"]
        a = db.scalar(select(App).where(App.slug == self.slug))
        return [McpServer(**m) for m in svc.app_mcp(db, a.id)] if a else []

    @strawberry.field
    def runs(self, info: Info, limit: int = 20) -> list[Run]:
        return [Run.of(r) for r in svc.list_runs(info.context["db"], app=self.slug, limit=min(limit, 200))["items"]]

    @staticmethod
    def of(r: dict) -> "Integration":
        return Integration(
            slug=r["slug"], name=r["name"], category=r["category"], hint=r["hint"] or "", docs_url=r["docs_url"],
            domains=_list(r["domains"]), in_composio=r["in_composio"], composio_toolkits=_list(r["composio_toolkits"]),
            one_liner=_str(r["one_liner"]), auth_methods=_list(r["auth_methods"]), access_tier=_str(r["access_tier"]),
            delivery=_str(r["delivery"]), api_styles=_list(r["api_styles"]), api_breadth=_str(r["api_breadth"]),
            openapi_spec=_tri(r["openapi_spec"]), official_mcp=_tri(r["official_mcp"]),
            buildability=_str(r["buildability"]), main_blocker=_str(r["main_blocker"]),
            min_confidence=r["min_confidence"], mean_confidence=r["mean_confidence"],
            pending_reviews=r["pending_reviews"], flagged_claims=r["flagged_claims"], evidence_count=r["evidence"],
            mcp_official=r["mcp_official"], mcp_community=r["mcp_community"], updated_at=r["updated_at"])


@strawberry.type
class IntegrationPage:
    total: int
    limit: int
    offset: int
    items: list[Integration]


@strawberry.type
class EvidenceItem:
    id: int
    url: str
    host: str
    quote: str
    official: Optional[bool]
    app_slug: str
    app_name: str
    claim_id: int
    field: str
    value: Optional[JSON]
    confidence_score: Optional[float]
    grounded: Optional[bool]
    verification_status: str
    review_status: str
    score_parts: Optional[JSON]
    score_caps: list[str]
    flags: list[str]
    issues: list[str]


@strawberry.type
class EvidencePage:
    total: int
    limit: int
    offset: int
    items: list[EvidenceItem]


@strawberry.type
class McpServerPage:
    total: int
    limit: int
    offset: int
    items: list[McpServer]


@strawberry.type
class RunPage:
    total: int
    limit: int
    offset: int
    items: list[Run]


@strawberry.type
class QueueItem:
    claim: Claim
    app_slug: str
    app_name: str


@strawberry.type
class ReviewRecord:
    id: int
    action: str
    old_value: Optional[JSON]
    new_value: Optional[JSON]
    reviewer: str
    note: str
    created_at: datetime
    claim_id: int
    field: str
    app_slug: str
    app_name: str


@strawberry.type
class ReviewPage:
    total: int
    limit: int
    offset: int
    items: list[ReviewRecord]


@strawberry.type
class CategoryCount:
    category: str
    apps: int


# ---------------------------------------------------------------- inputs

@strawberry.enum
class IntegrationSort(Enum):
    NAME = "name"
    CATEGORY = "category"
    BUILDABILITY = "buildability"
    ACCESS_TIER = "access_tier"
    MIN_CONFIDENCE = "min_confidence"
    PENDING_REVIEWS = "pending_reviews"
    MCP_OFFICIAL = "mcp_official"
    MCP_COMMUNITY = "mcp_community"
    EVIDENCE = "evidence"
    UPDATED_AT = "updated_at"


@strawberry.input
class IntegrationFilterInput:
    q: Optional[str] = None
    category: Optional[str] = None
    buildability: Optional[str] = None
    access_tier: Optional[str] = None
    auth_method: Optional[str] = None
    api_style: Optional[str] = None
    official_mcp: Optional[str] = None
    openapi_spec: Optional[str] = None
    in_composio: Optional[bool] = None
    needs_review: Optional[bool] = None
    mcp: Optional[str] = None


@strawberry.input
class EvidenceFilterInput:
    q: Optional[str] = None
    app: Optional[str] = None
    field: Optional[str] = None
    grounded: Optional[str] = None
    official: Optional[bool] = None
    issue: Optional[str] = None
    review_status: Optional[str] = None


@strawberry.enum
class ReviewActionKind(Enum):
    APPROVE = "approve"
    EDIT = "edit"
    REJECT = "reject"


@strawberry.input
class ReviewInput:
    action: ReviewActionKind
    value: Optional[JSON] = None
    reviewer: str = ""
    note: str = ""


@strawberry.type
class BulkReviewResult:
    updated: list[Claim]
    errors: list[str]


def _page(limit: int, cap: int = 500) -> int:
    return max(1, min(limit, cap))


# ---------------------------------------------------------------- root types

@strawberry.type
class Query:
    @strawberry.field
    def integrations(self, info: Info, filter: Optional[IntegrationFilterInput] = None,
                     sort: IntegrationSort = IntegrationSort.NAME, desc: bool = False,
                     limit: int = 50, offset: int = 0) -> IntegrationPage:
        f = svc.IntegrationFilter(**(vars(filter) if filter else {}))
        p = svc.list_integrations(info.context["db"], f, sort=sort.value, desc=desc, limit=_page(limit),
                                  offset=max(0, offset))
        return IntegrationPage(total=p["total"], limit=p["limit"], offset=p["offset"],
                               items=[Integration.of(r) for r in p["items"]])

    @strawberry.field
    def integration(self, info: Info, slug: str) -> Optional[Integration]:
        rows = [r for r in svc.integration_rows(info.context["db"]) if r["slug"] == slug]
        return Integration.of(rows[0]) if rows else None

    @strawberry.field
    def categories(self, info: Info) -> list[CategoryCount]:
        from collections import Counter

        c = Counter(a.category for a in info.context["db"].scalars(select(App)))
        return [CategoryCount(category=k, apps=v) for k, v in sorted(c.items())]

    @strawberry.field
    def evidence(self, info: Info, filter: Optional[EvidenceFilterInput] = None, limit: int = 50,
                 offset: int = 0) -> EvidencePage:
        p = svc.search_evidence(info.context["db"], svc.EvidenceFilter(**(vars(filter) if filter else {})),
                                limit=_page(limit), offset=max(0, offset))
        return EvidencePage(total=p["total"], limit=p["limit"], offset=p["offset"],
                            items=[EvidenceItem(**i) for i in p["items"]])

    @strawberry.field
    def mcp_servers(self, info: Info, kind: Optional[str] = None, q: Optional[str] = None,
                    category: Optional[str] = None, limit: int = 100, offset: int = 0) -> McpServerPage:
        p = svc.list_mcp_servers(info.context["db"], kind=kind, q=q, category=category, limit=_page(limit, 1000),
                                 offset=max(0, offset))
        items = [McpServer(**{k: v for k, v in i.items() if k != "discovered_at"}) for i in p["items"]]
        return McpServerPage(total=p["total"], limit=p["limit"], offset=p["offset"], items=items)

    @strawberry.field
    def runs(self, info: Info, status: Optional[str] = None, app: Optional[str] = None,
             pass_name: Optional[str] = None, limit: int = 50, offset: int = 0) -> RunPage:
        p = svc.list_runs(info.context["db"], status=status, app=app, pass_name=pass_name, limit=_page(limit),
                          offset=max(0, offset))
        return RunPage(total=p["total"], limit=p["limit"], offset=p["offset"], items=[Run.of(r) for r in p["items"]])

    @strawberry.field
    def run(self, info: Info, id: int) -> Optional[Run]:
        db = info.context["db"]
        r = db.get(RunRow, id)
        return Run.of(svc.run_dict(r, db.get(App, r.app_id))) if r else None

    @strawberry.field
    def review_queue(self, info: Info, limit: int = 200, field: Optional[str] = None) -> list[QueueItem]:
        db: Session = info.context["db"]
        stmt = (select(ClaimRow).where(ClaimRow.is_current.is_(True), ClaimRow.review_status == "pending")
                .options(selectinload(ClaimRow.evidence), selectinload(ClaimRow.reviews), selectinload(ClaimRow.app))
                .order_by(ClaimRow.confidence_score.is_(None), ClaimRow.confidence_score, ClaimRow.id))
        if field:
            stmt = stmt.where(ClaimRow.field == field)
        return [QueueItem(claim=Claim.of(c), app_slug=c.app.slug, app_name=c.app.name)
                for c in db.scalars(stmt.limit(_page(limit)))]

    @strawberry.field
    def review_history(self, info: Info, limit: int = 100, offset: int = 0) -> ReviewPage:
        p = svc.review_history(info.context["db"], limit=_page(limit), offset=max(0, offset))
        return ReviewPage(total=p["total"], limit=p["limit"], offset=p["offset"],
                          items=[ReviewRecord(**i) for i in p["items"]])


def _authorize(info: Info) -> None:
    try:
        require_key(info.context["request"].headers.get("x-api-key"))
    except HTTPException as e:
        raise PermissionError(e.detail) from e


def _reload_claim(db: Session, claim_id: int) -> Claim:
    c = db.scalar(select(ClaimRow).where(ClaimRow.id == claim_id)
                  .options(selectinload(ClaimRow.evidence), selectinload(ClaimRow.reviews)))
    return Claim.of(c)


@strawberry.type
class Mutation:
    @strawberry.mutation(description="Approve, edit (validated against the schema) or reject one claim")
    def review_claim(self, info: Info, claim_id: int, input: ReviewInput) -> Claim:
        _authorize(info)
        db = info.context["db"]
        svc.apply_review(db, claim_id, input.action.value, input.value, input.reviewer, input.note)
        return _reload_claim(db, claim_id)

    @strawberry.mutation(description="Approve or reject many claims; each is recorded as its own review action")
    def review_claims(self, info: Info, claim_ids: list[int], action: ReviewActionKind, reviewer: str = "",
                      note: str = "") -> BulkReviewResult:
        _authorize(info)
        if action == ReviewActionKind.EDIT:
            raise ValueError("bulk review supports approve and reject only")
        db = info.context["db"]
        updated, errors = [], []
        for cid in claim_ids[:500]:
            try:
                svc.apply_review(db, cid, action.value, None, reviewer, note)
                updated.append(_reload_claim(db, cid))
            except (svc.NotFound, svc.Invalid) as e:
                db.rollback()
                errors.append(f"claim {cid}: {e}")
        return BulkReviewResult(updated=updated, errors=errors)

    @strawberry.mutation(description="Queue a live research run; follow it at /runs/{id}/stream")
    def start_research(self, info: Info, name: str, domain: str) -> Run:
        _authorize(info)
        limit_research(info.context["request"])
        domain = normalize_domain(domain)
        if not jobs.slugify(name):
            raise ValueError("name must contain letters or digits")
        ensure_public(domain)
        db = info.context["db"]
        run = svc.create_research_run(db, name[:200], domain)
        info.context["background_tasks"].add_task(jobs.run_research, run.id, name[:200], domain)
        return Run.of(svc.run_dict(run, db.get(App, run.app_id), 0))


schema = strawberry.Schema(query=Query, mutation=Mutation)


async def get_context(request: Request, background_tasks: BackgroundTasks, db: Session = Depends(get_session)) -> dict:
    return {"db": db, "request": request, "background_tasks": background_tasks}


graphql_router = GraphQLRouter(schema, context_getter=get_context, graphql_ide="graphiql")


if __name__ == "__main__":
    print(schema.as_str())
