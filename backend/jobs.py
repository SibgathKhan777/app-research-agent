"""Run the research agent for one app in the background and store the result."""
from __future__ import annotations

import re
import traceback
from datetime import datetime, timezone

from .db import SessionLocal
from .events import EventSink
from .models import Run
from .store import save_record


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def run_research(run_id: int, name: str, domain: str) -> None:
    sink = EventSink(run_id, SessionLocal)
    with SessionLocal() as s:
        run = s.get(Run, run_id)
        run.status = "running"
        s.commit()
        sink("input", "completed", f"{name} ({domain})", name=name, domain=domain)
        try:
            from research.run import research_app  # heavy imports (Composio, Groq) only when a job runs
            from verification.engine import verify_record

            app = {"n": 901, "id": slugify(name), "name": name, "category": "Custom", "hint": domain,
                   "note": "", "domains": [domain]}
            rec, pages = research_app(app, verbose=False, return_pages=True, on_event=sink)
            rec = verify_record(app, rec, pages, on_event=sink)
            rec["domains"] = [domain]
            sink("store", "started", "saving claims and evidence")
            save_record(s, rec, pass_name="live", run=run)
            to_review = (rec.get("verification") or {}).get("to_review", [])
            sink("store", "completed", f"stored; {len(to_review)} claim(s) waiting for review",
                 to_review=to_review, app=app["id"])
        except Exception as e:  # noqa: BLE001 - any failure must land on the run row, not vanish in the worker
            s.rollback()
            msg = f"{type(e).__name__}: {e}"
            sink.fail_open(msg)
            run = s.get(Run, run_id)
            run.status, run.error = "failed", msg
            run.finished_at = datetime.now(timezone.utc)
            s.commit()
            traceback.print_exc()
