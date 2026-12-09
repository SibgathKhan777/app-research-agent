"""Run the research agent for one app in the background and store the result."""
from __future__ import annotations

import re
import traceback
from datetime import datetime, timezone

from .db import SessionLocal
from .models import Run
from .store import save_record


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def run_research(run_id: int, name: str, domain: str) -> None:
    with SessionLocal() as s:
        run = s.get(Run, run_id)
        run.status = "running"
        s.commit()
        try:
            from research.run import research_app  # heavy imports (Composio, Groq) only when a job runs
            from verification.engine import verify_record

            app = {"n": 901, "id": slugify(name), "name": name, "category": "Custom", "hint": domain,
                   "note": "", "domains": [domain]}
            rec, pages = research_app(app, verbose=False, return_pages=True)
            rec = verify_record(app, rec, pages)
            save_record(s, rec, pass_name="live", run=run)
        except Exception as e:  # noqa: BLE001 - any failure must land on the run row, not vanish in the worker
            s.rollback()
            run = s.get(Run, run_id)
            run.status, run.error = "failed", f"{type(e).__name__}: {e}"
            run.finished_at = datetime.now(timezone.utc)
            s.commit()
            traceback.print_exc()
