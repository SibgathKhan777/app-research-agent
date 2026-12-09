"""Load the frozen pass 1 and the verified pass 2 results into the database.

    python -m backend.importer            # both files, pass 2 becomes the current answer
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from sqlalchemy import select

from .db import Base, SessionLocal, engine
from .models import App
from .offline_scoring import Context, _grounded, score_imported
from .store import save_record

ROOT = Path(__file__).resolve().parent.parent


def load(path: Path, pass_name: str, current: bool, session, ctx: Context) -> int:
    # in_composio comes from Composio's toolkit catalogue and lives only in the merged results.json
    in_composio = {r["id"]: r.get("in_composio") for r in json.loads((ROOT / "data/results.json").read_text())}
    n = 0
    for line in path.read_text().splitlines():
        if line.strip():
            rec = json.loads(line)
            rec["in_composio"] = in_composio.get(rec["id"])
            for f, ok in _grounded(rec, ctx).items():
                rec[f]["grounded"] = ok
            save_record(session, rec, pass_name=pass_name, current=current, scores=score_imported(rec, ctx))
            n += 1
    return n


def main() -> None:
    Base.metadata.create_all(engine)  # no-op once `alembic upgrade head` has run
    with SessionLocal() as s:
        if s.scalar(select(App.id).limit(1)):
            sys.exit("database already has apps; start from an empty one")
        ctx = Context()
        a = load(ROOT / "data/pass1_frozen.jsonl", "pass1", False, s, ctx)
        b = load(ROOT / "data/pass2.jsonl", "pass2", True, s, ctx)
    print(f"imported {a} pass-1 and {b} pass-2 records")


if __name__ == "__main__":
    main()
