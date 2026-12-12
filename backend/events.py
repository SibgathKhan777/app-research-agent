"""Stage events for a live research run.

The pipeline (research/run.py, research/discover.py, verification/engine.py) takes an optional
`on_event(stage, status, message="", **data)` callback. During a live run that callback is an
EventSink, which writes one RunEvent row per call in its own short transaction, so a client reading
GET /runs/{id}/events sees each stage as it happens rather than when the whole run commits.

Nothing here invents progress: a stage has an event only if the code for that stage actually ran.
"""
from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from typing import Any

from .models import RunEvent

log = logging.getLogger(__name__)

# Order is the order the pipeline runs them in. Labels are what the UI shows.
STAGES: list[tuple[str, str]] = [
    ("input", "Input"),
    ("discovery", "Application discovery"),
    ("docs_search", "Documentation search"),
    ("auth_research", "Authentication research"),
    ("access_research", "API access research"),
    ("mcp_discovery", "MCP discovery"),
    ("extraction", "Evidence extraction"),
    ("mcp_registry", "MCP registry check"),
    ("grounding", "Grounding verification"),
    ("consistency", "Consistency verification"),
    ("repair", "Repair of flagged fields"),
    ("second_model", "Second-model cross-check"),
    ("scoring", "Confidence scoring"),
    ("store", "Final result"),
]
STAGE_KEYS = [k for k, _ in STAGES]
STATUSES = ("started", "completed", "failed", "skipped", "info")

# discover() runs one search per research question; each question is its own stage
QUERY_STAGE = {"overview": "discovery", "docs": "docs_search", "auth": "auth_research",
               "access": "access_research", "mcp": "mcp_discovery"}

OnEvent = Callable[..., None]


def noop(*_a: Any, **_k: Any) -> None:
    return None


def _jsonable(v: Any) -> Any:
    if isinstance(v, (str, int, float, bool)) or v is None:
        return v
    if isinstance(v, dict):
        return {str(k): _jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, set)):
        return [_jsonable(x) for x in v]
    return str(v)


class EventSink:
    """Callable that appends RunEvents for one run. Thread-safe; never raises into the pipeline."""

    def __init__(self, run_id: int, session_factory: Callable) -> None:
        self.run_id = run_id
        self.session_factory = session_factory
        self.seq = 0
        self.open: list[str] = []  # stages started but not finished, innermost last
        self._lock = threading.Lock()

    def __call__(self, stage: str, status: str, message: str = "", **data: Any) -> None:
        if status not in STATUSES:
            raise ValueError(f"unknown event status {status!r}")
        with self._lock:
            if status == "started" and stage not in self.open:
                self.open.append(stage)
            elif status in ("completed", "failed", "skipped") and stage in self.open:
                self.open.remove(stage)
            self.seq += 1
            ev = RunEvent(run_id=self.run_id, seq=self.seq, stage=stage, status=status,
                          message=message[:2000], data=_jsonable(data) or None)
            try:
                with self.session_factory() as s:
                    s.add(ev)
                    s.commit()
            except Exception:  # noqa: BLE001 - losing a progress event must not fail the research run
                log.exception("could not store run event %s/%s for run %s", stage, status, self.run_id)

    def fail_open(self, message: str) -> None:
        """On a crash: mark every stage still running as failed, innermost first."""
        for stage in reversed(list(self.open)):
            self(stage, "failed", message)


def recover_orphans(session_factory: Callable, reason: str = "the API server restarted while this run was in progress") -> int:
    """Close runs left queued/running by a previous process (live runs execute in-process, so they died with it).

    Each stage still open gets a "failed" event and the run is marked failed with the reason, so the UI shows
    what happened instead of a run that spins forever. Only safe with a single API process: with several
    workers, one worker's restart would close another's live runs. Disable with RECOVER_ORPHAN_RUNS=0.
    """
    from sqlalchemy import func, select

    from .models import Run, now

    closed = 0
    with session_factory() as s:
        for run in s.scalars(select(Run).where(Run.status.in_(("queued", "running")))).all():
            events = s.scalars(select(RunEvent).where(RunEvent.run_id == run.id).order_by(RunEvent.seq)).all()
            open_: list[str] = []
            for e in events:
                if e.status == "started" and e.stage not in open_:
                    open_.append(e.stage)
                elif e.status in ("completed", "failed", "skipped") and e.stage in open_:
                    open_.remove(e.stage)
            seq = s.scalar(select(func.max(RunEvent.seq)).where(RunEvent.run_id == run.id)) or 0
            for stage in reversed(open_):
                seq += 1
                s.add(RunEvent(run_id=run.id, seq=seq, stage=stage, status="failed", message=reason))
            run.status, run.error, run.finished_at = "failed", reason, now()
            closed += 1
        s.commit()
    if closed:
        log.warning("marked %d interrupted run(s) as failed", closed)
    return closed
