"""Compute the full evaluation report from the committed results, no running services needed.

    python -m evaluation.report            # prints a summary, writes data/eval.json

Builds a throwaway SQLite database from the frozen pass 1 and the verified pass 2, so the numbers are
exactly what GET /metrics returns for the same data.
"""
from __future__ import annotations

import json
import tempfile
from pathlib import Path

from sqlalchemy.orm import sessionmaker

from backend.db import Base, make_engine
from backend.importer import ROOT, load
from backend.metrics import build_report
from backend.offline_scoring import Context


def report_from_files() -> dict:
    eng = make_engine(f"sqlite:///{Path(tempfile.mkdtemp()) / 'eval.db'}")
    Base.metadata.create_all(eng)
    with sessionmaker(bind=eng, expire_on_commit=False)() as s:
        ctx = Context()
        load(ROOT / "data/pass1_frozen.jsonl", "pass1", False, s, ctx)
        load(ROOT / "data/pass2.jsonl", "pass2", True, s, ctx)
        return build_report(s)


def pct(r: dict) -> str:
    return "n/a" if r["rate"] is None else f"{r['rate']:.1%} ({r['k']}/{r['n']}, 95% CI {r['ci95'][0]:.0%}-{r['ci95'][1]:.0%})"


def main() -> None:
    m = report_from_files()
    (ROOT / "data/eval.json").write_text(json.dumps(m, indent=1))
    print(f"accuracy vs hand labels  {pct(m['accuracy']['overall'])}")
    print(f"quotes grounded          now {pct(m['grounding']['current'])}   pass 1 {pct(m['grounding']['pass1'])}")
    print(f"routed to review         {pct(m['review']['routed_to_review'])}")
    c = m["calibration"]
    print(f"calibration (n={c['n']})      ECE {c['ece']}  Brier {c['brier']}  AUROC {c['auroc']}")
    for name, q in m["routing"].items():
        print(f"  {name:<22} reviews {q['reviewed_share']['k']}/{q['reviewed_share']['n']}, catches "
              f"{q['errors_caught']['k']}/{q['errors_caught']['n']} errors, auto-accepted accuracy {pct(q['accuracy_if_auto_accepted'])}")
    print("signals (accuracy when full marks / below):")
    for s, v in m["signals"].items():
        print(f"  {s:<10} {v['full']['k']}/{v['full']['n']}  vs  {v['below_full']['k']}/{v['below_full']['n']}")
    print(f"latency per app          median {m['latency']['median_s']}s, p90 {m['latency']['p90_s']}s")
    print("written data/eval.json")


if __name__ == "__main__":
    main()
