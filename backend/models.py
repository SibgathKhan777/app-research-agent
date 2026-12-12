"""Tables. A Claim is one field of one app from one run, with its evidence and review trail.

Every research run keeps its own claims (is_current marks the ones the app currently shows), so
pass 1, the repaired pass and a live re-run can all be compared rather than overwritten.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.types import TypeDecorator
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

Json = JSON().with_variant(JSONB(), "postgresql")


def now() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """A timestamp that always comes back timezone-aware (UTC).

    PostgreSQL keeps the zone; SQLite drops it and returns naive values, which clients then read as
    local time. Same column type in the schema, so no migration is involved.
    """
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value

    def process_result_value(self, value, dialect):
        if value is not None and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value


class App(Base):
    __tablename__ = "apps"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    n: Mapped[int | None] = mapped_column(Integer, nullable=True)  # position in apps.yaml; None for custom apps
    name: Mapped[str] = mapped_column(String(200), index=True)
    category: Mapped[str] = mapped_column(String(120), index=True)
    hint: Mapped[str] = mapped_column(String(300), default="")
    docs_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    in_composio: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    domains: Mapped[list | None] = mapped_column(Json, nullable=True)  # official domains: decides official vs community evidence
    composio_toolkits: Mapped[list | None] = mapped_column(Json, nullable=True)  # catalogue snapshot, not live
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=now)

    runs: Mapped[list["Run"]] = relationship(back_populates="app", cascade="all, delete-orphan")
    claims: Mapped[list["Claim"]] = relationship(back_populates="app", cascade="all, delete-orphan")
    mcp_servers: Mapped[list["McpServer"]] = relationship(back_populates="app", cascade="all, delete-orphan",
                                                          order_by="McpServer.name")


class Run(Base):
    __tablename__ = "runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    app_id: Mapped[int] = mapped_column(ForeignKey("apps.id"), index=True)
    pass_name: Mapped[str] = mapped_column(String(60))
    model: Mapped[str] = mapped_column(String(120), default="")
    status: Mapped[str] = mapped_column(String(20), default="queued")  # queued | running | done | failed
    seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    sources: Mapped[list] = mapped_column(Json, default=list)  # every URL the agent read
    prompt_version: Mapped[str | None] = mapped_column(String(20), nullable=True)  # hash of the extraction prompt
    params: Mapped[dict | None] = mapped_column(Json, nullable=True)  # run settings + verification log
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=now)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    app: Mapped[App] = relationship(back_populates="runs")
    claims: Mapped[list["Claim"]] = relationship(back_populates="run", cascade="all, delete-orphan")
    events: Mapped[list["RunEvent"]] = relationship(back_populates="run", cascade="all, delete-orphan",
                                                    order_by="RunEvent.seq")


class RunEvent(Base):
    """One thing the pipeline did during a live run, written as it happens (see backend/events.py).

    Imported batch runs have none: their stage timings were never recorded, and none are invented.
    """
    __tablename__ = "run_events"
    __table_args__ = (UniqueConstraint("run_id", "seq", name="uq_run_event_seq"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id"), index=True)
    seq: Mapped[int] = mapped_column(Integer)
    stage: Mapped[str] = mapped_column(String(40), index=True)
    status: Mapped[str] = mapped_column(String(20))  # started | completed | failed | skipped | info
    message: Mapped[str] = mapped_column(Text, default="")
    data: Mapped[dict | None] = mapped_column(Json, nullable=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime(), default=now)

    run: Mapped[Run] = relationship(back_populates="events")


class McpServer(Base):
    """An MCP server found in the official MCP registry for an app.

    kind is how the registry entry relates to the vendor (its namespace, host or GitHub org), not whether
    the server works: nothing here installs, connects to or executes it.
    """
    __tablename__ = "mcp_servers"
    __table_args__ = (UniqueConstraint("app_id", "name", name="uq_mcp_app_name"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    app_id: Mapped[int] = mapped_column(ForeignKey("apps.id"), index=True)
    name: Mapped[str] = mapped_column(String(300))  # registry name, e.g. com.notion/mcp
    kind: Mapped[str] = mapped_column(String(20), index=True)  # official | community
    namespace: Mapped[str] = mapped_column(String(200), default="")
    repository: Mapped[str | None] = mapped_column(Text, nullable=True)
    endpoints: Mapped[list | None] = mapped_column(Json, nullable=True)  # remote URLs the registry lists
    source: Mapped[str] = mapped_column(String(60), default="mcp_registry")
    discovered_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=now)

    app: Mapped[App] = relationship(back_populates="mcp_servers")


class Claim(Base):
    __tablename__ = "claims"
    __table_args__ = (UniqueConstraint("run_id", "field", name="uq_claim_run_field"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id"), index=True)
    app_id: Mapped[int] = mapped_column(ForeignKey("apps.id"), index=True)
    field: Mapped[str] = mapped_column(String(40), index=True)
    value: Mapped[object] = mapped_column(Json)
    confidence_label: Mapped[str] = mapped_column(String(10), default="medium")  # the model's own: high/medium/low
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)  # computed by the verification engine
    score_parts: Mapped[dict | None] = mapped_column(Json, nullable=True)  # signal -> 0..1 behind the score
    score_caps: Mapped[list | None] = mapped_column(Json, nullable=True)  # hard failures that capped it
    grounded: Mapped[bool | None] = mapped_column(Boolean, nullable=True)  # quote found on the cited page; None = not checked
    verification_status: Mapped[str] = mapped_column(String(20), default="unchecked")  # unchecked|verified|repaired|flagged
    flags: Mapped[list] = mapped_column(Json, default=list)
    review_status: Mapped[str] = mapped_column(String(20), default="none", index=True)  # none|pending|approved|edited|rejected
    is_current: Mapped[bool] = mapped_column(Boolean, default=True, index=True)

    app: Mapped[App] = relationship(back_populates="claims")
    run: Mapped[Run] = relationship(back_populates="claims")
    evidence: Mapped[list["Evidence"]] = relationship(back_populates="claim", cascade="all, delete-orphan")
    reviews: Mapped[list["ReviewAction"]] = relationship(back_populates="claim", cascade="all, delete-orphan",
                                                         order_by="ReviewAction.id")


class Evidence(Base):
    __tablename__ = "evidence"
    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"), index=True)
    url: Mapped[str] = mapped_column(Text)
    quote: Mapped[str] = mapped_column(Text)

    claim: Mapped[Claim] = relationship(back_populates="evidence")


class ReviewAction(Base):
    __tablename__ = "review_actions"
    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"), index=True)
    action: Mapped[str] = mapped_column(String(10))  # approve | edit | reject
    old_value: Mapped[object] = mapped_column(Json, nullable=True)
    new_value: Mapped[object] = mapped_column(Json, nullable=True)
    reviewer: Mapped[str] = mapped_column(String(120), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=now)

    claim: Mapped[Claim] = relationship(back_populates="reviews")
