"""GraphQL resolvers return what the REST endpoints return (same service layer)."""
import subprocess
import sys
from pathlib import Path

from tests.test_intelligence import _fake_pipeline, seed

ROOT = Path(__file__).resolve().parent.parent


def gql(client, query, variables=None, headers=None):
    r = client.post("/graphql", json={"query": query, "variables": variables or {}}, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


LIST = """query($f: IntegrationFilterInput, $sort: IntegrationSort!, $desc: Boolean!, $limit: Int!, $offset: Int!) {
  integrations(filter: $f, sort: $sort, desc: $desc, limit: $limit, offset: $offset) {
    total items { slug buildability authMethods officialMcp mcpOfficial mcpCommunity evidenceCount minConfidence }
  }
}"""


def test_integrations_query_matches_rest(client, Session):
    seed(Session)
    v = {"sort": "BUILDABILITY", "desc": True, "limit": 50, "offset": 0, "f": None}
    body = gql(client, LIST, v)["data"]["integrations"]
    rest = client.get("/integrations?sort=buildability&desc=true").json()
    assert body["total"] == rest["total"] == 2
    assert [i["slug"] for i in body["items"]] == [i["slug"] for i in rest["items"]] == ["beta", "acme"]
    acme = body["items"][1]
    assert acme["authMethods"] == ["oauth2"] and acme["officialMcp"] == "false"
    assert acme["mcpOfficial"] == 1 and acme["evidenceCount"] == 10 and acme["minConfidence"] == 0.4
    only = gql(client, LIST, {**v, "f": {"authMethod": "api_key"}})["data"]["integrations"]
    assert [i["slug"] for i in only["items"]] == ["beta"]


def test_one_round_trip_for_detail(client, Session):
    seed(Session)
    q = """{ integration(slug: "acme") { name domains composioToolkits
              claims { field value groundedValue: grounded issues evidence { url quote } }
              mcpServers { name kind repository endpoints }
              runs { passName status } } }"""
    d = gql(client, q)["data"]["integration"]
    assert d["domains"] == ["acme.com"] and d["composioToolkits"] == ["acme"]
    assert [c["field"] for c in d["claims"]][:2] == ["one_liner", "auth_methods"]
    tier = next(c for c in d["claims"] if c["field"] == "access_tier")
    assert set(tier["issues"]) == {"failed_grounding", "second_model_disagrees"}
    assert {m["kind"] for m in d["mcpServers"]} == {"official", "community"}
    assert d["runs"][0]["status"] == "done"
    assert gql(client, '{ integration(slug: "nope") { name } }')["data"]["integration"] is None


def test_evidence_mcp_and_runs_queries(client, Session, monkeypatch):
    seed(Session)
    ev = gql(client, '{ evidence(filter: {official: false}) { total items { host field official } } }')
    assert ev["data"]["evidence"]["items"] == [{"host": "blog.example.org", "field": "auth_methods", "official": False}]
    mcp = gql(client, '{ mcpServers(kind: "official") { total items { name verification appSlug } } }')
    assert mcp["data"]["mcpServers"]["items"][0] == {"name": "com.acme/mcp", "verification": "registry_official",
                                                     "appSlug": "acme"}
    _fake_pipeline(monkeypatch)
    rid = client.post("/research", json={"name": "Linear", "domain": "linear.app"}).json()["id"]
    run = gql(client, "query($id: Int!) { run(id: $id) { status events { seq stage status } } }", {"id": rid})
    assert run["data"]["run"]["status"] == "done" and run["data"]["run"]["events"][-1]["stage"] == "store"
    after = gql(client, "query($id: Int!) { run(id: $id) { events(after: 9) { seq } } }", {"id": rid})
    assert after["data"]["run"]["events"] == [{"seq": 10}]


REVIEW = """mutation($id: Int!, $input: ReviewInput!) {
  reviewClaim(claimId: $id, input: $input) { id value reviewStatus reviews { action reviewer oldValue newValue } }
}"""


def test_review_mutations_validate_and_need_the_key(client, Session, monkeypatch):
    seed(Session)
    queue = gql(client, "{ reviewQueue { appSlug claim { id field confidenceScore } } }")["data"]["reviewQueue"]
    assert [q["appSlug"] for q in queue][0] == "acme"  # lowest confidence first
    cid = queue[0]["claim"]["id"]
    bad = gql(client, REVIEW, {"id": cid, "input": {"action": "EDIT", "value": "free-ish"}})
    assert bad["errors"] and "value not allowed" in bad["errors"][0]["message"]
    ok = gql(client, REVIEW, {"id": cid, "input": {"action": "EDIT", "value": "self_serve_trial", "reviewer": "sk"}})
    c = ok["data"]["reviewClaim"]
    assert c["value"] == "self_serve_trial" and c["reviewStatus"] == "edited"
    assert c["reviews"][0] == {"action": "edit", "reviewer": "sk", "oldValue": "self_serve_free", "newValue": "self_serve_trial"}

    monkeypatch.setenv("API_KEY", "s3cret")
    other = gql(client, "{ reviewQueue { claim { id } } }")["data"]["reviewQueue"][0]["claim"]["id"]
    bulk = "mutation($ids: [Int!]!) { reviewClaims(claimIds: $ids, action: APPROVE) { updated { id reviewStatus } errors } }"
    denied = gql(client, bulk, {"ids": [other]})
    assert "X-API-Key" in denied["errors"][0]["message"]
    done = gql(client, bulk, {"ids": [other, 9999]}, headers={"X-API-Key": "s3cret"})["data"]["reviewClaims"]
    assert done["updated"] == [{"id": other, "reviewStatus": "approved"}] and done["errors"] == ["claim 9999: no such claim"]
    history = gql(client, "{ reviewHistory { total items { action appSlug } } }")["data"]["reviewHistory"]
    assert history["total"] == 2


def test_start_research_mutation_validates_domain(client, Session, monkeypatch):
    _fake_pipeline(monkeypatch)
    m = 'mutation($d: String!) { startResearch(name: "Linear", domain: $d) { id status appSlug } }'
    assert "public hostname" in gql(client, m, {"d": "localhost"})["errors"][0]["message"]
    run = gql(client, m, {"d": "linear.app"})["data"]["startResearch"]
    assert run["appSlug"] == "linear"
    assert client.get(f"/runs/{run['id']}").json()["status"] == "done"


def test_schema_sdl_is_exportable():
    out = subprocess.run([sys.executable, "-m", "backend.graphql_api"], cwd=ROOT, capture_output=True, text=True,
                         check=True).stdout
    assert "type Integration" in out and "reviewClaim(" in out and "enum IntegrationSort" in out


def test_migrations_upgrade_and_downgrade(tmp_path):
    env = {"DATABASE_URL": f"sqlite:///{tmp_path / 'm.db'}", "PATH": ""}
    run = lambda *a: subprocess.run([sys.executable, "-m", "alembic", *a], cwd=ROOT, env=env, capture_output=True,
                                    text=True, check=True)
    run("upgrade", "head")
    import sqlite3

    tables = {r[0] for r in sqlite3.connect(tmp_path / "m.db").execute("select name from sqlite_master where type='table'")}
    assert {"run_events", "mcp_servers", "apps", "claims"} <= tables
    run("downgrade", "0002")
    tables = {r[0] for r in sqlite3.connect(tmp_path / "m.db").execute("select name from sqlite_master where type='table'")}
    assert "run_events" not in tables and "mcp_servers" not in tables
