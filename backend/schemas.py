from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class EvidenceOut(Orm):
    url: str
    quote: str


class ReviewOut(Orm):
    id: int
    action: str
    old_value: Any = None
    new_value: Any = None
    reviewer: str
    note: str
    created_at: datetime


class ClaimOut(Orm):
    id: int
    field: str
    value: Any
    confidence_label: str
    confidence_score: Optional[float] = None
    score_parts: Optional[dict] = None
    score_caps: Optional[list[str]] = None
    grounded: Optional[bool] = None
    verification_status: str
    flags: list[str]
    review_status: str
    evidence: list[EvidenceOut]
    reviews: list[ReviewOut] = []


class AppSummary(BaseModel):
    slug: str
    name: str
    category: str
    buildability: Any = None
    access_tier: Any = None
    auth_methods: Any = None
    main_blocker: Any = None
    pending_reviews: int = 0


class AppList(BaseModel):
    total: int
    items: list[AppSummary]


class McpServerOut(Orm):
    id: int
    name: str
    kind: str
    namespace: str
    repository: Optional[str] = None
    endpoints: Optional[list[str]] = None
    source: str


class AppDetail(Orm):
    slug: str
    name: str
    category: str
    hint: str
    docs_url: Optional[str] = None
    notes: str
    in_composio: Optional[bool] = None
    domains: Optional[list[str]] = None
    composio_toolkits: Optional[list[str]] = None
    claims: list[ClaimOut]
    mcp_servers: list[McpServerOut] = []


class ResearchRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    domain: str = Field(min_length=3, max_length=300)

    @field_validator("domain")
    @classmethod
    def _domain(cls, v: str) -> str:
        from .security import normalize_domain

        return normalize_domain(v)


class RunOut(Orm):
    id: int
    app_id: int
    pass_name: str
    model: str
    status: str
    prompt_version: Optional[str] = None
    params: Optional[dict] = None
    seconds: Optional[float] = None
    error: Optional[str] = None
    started_at: datetime
    finished_at: Optional[datetime] = None


class ReviewIn(BaseModel):
    action: Literal["approve", "edit", "reject"]
    value: Any = None       # required for edit
    reviewer: str = ""
    note: str = ""


class QueueItem(BaseModel):
    claim: ClaimOut
    app_slug: str
    app_name: str
