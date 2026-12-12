import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from backend import models  # noqa: F401
from backend.db import Base, get_session, get_session_factory, make_engine
from backend.main import app
from research.schema import FIELDS

VALUES = {"one_liner": "x", "auth_methods": ["oauth2"], "access_tier": "self_serve_free", "delivery": "hosted_api",
          "api_styles": ["rest"], "api_breadth": "broad", "openapi_spec": True, "official_mcp": False,
          "buildability": "ready", "main_blocker": "none"}


def make_rec(slug="acme", name="Acme", category="CRM and Sales", n=1, **over):
    rec = {"n": n, "id": slug, "name": name, "category": category, "hint": f"{slug}.com", "pass_name": "pass1",
           "extract_model": "m", "sources": [f"https://{slug}.com/docs"], "_trace": {"seconds": 1.5}}
    for f in FIELDS:
        rec[f] = {"value": VALUES[f], "confidence": "high", "flags": [],
                  "evidence": [{"url": f"https://{slug}.com/docs", "quote": "a verbatim quote from the page"}]}
    for f, patch in over.items():
        rec[f].update(patch)
    return rec


@pytest.fixture()
def engine():
    # set TEST_DATABASE_URL to a Postgres URL to run the suite against Postgres (CI does)
    url = os.getenv("TEST_DATABASE_URL") or f"sqlite:///{tempfile.mkstemp(suffix='.db')[1]}"
    eng = make_engine(url)
    Base.metadata.drop_all(eng)
    Base.metadata.create_all(eng)
    yield eng
    Base.metadata.drop_all(eng)


@pytest.fixture()
def Session(engine, monkeypatch):
    S = sessionmaker(bind=engine, expire_on_commit=False)
    monkeypatch.setattr("backend.jobs.SessionLocal", S)
    return S


@pytest.fixture(autouse=True)
def _no_network_checks(monkeypatch):
    # research-domain DNS check and the per-client rate limit are tested on their own (test_security.py)
    monkeypatch.setenv("RESEARCH_SKIP_DNS_CHECK", "1")
    monkeypatch.setenv("SSE_POLL_S", "0.01")
    from backend.security import research_limiter
    research_limiter.reset()


@pytest.fixture()
def client(Session):
    def override():
        with Session() as s:
            yield s

    app.dependency_overrides[get_session] = override
    app.dependency_overrides[get_session_factory] = lambda: Session
    yield TestClient(app)
    app.dependency_overrides.clear()
