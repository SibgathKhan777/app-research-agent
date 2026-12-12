# Repository audit (before the Research Intelligence rework)

Written before any code changed, from reading every backend, research, verification and frontend
module and running the existing suites (64 pytest, 14 vitest, all passing; production bundle 286 kB,
one chunk).

## Existing architecture

```
research/      discover (Composio TAVILY_SEARCH / TAVILY_EXTRACT, direct fetch, probe fallback)
               -> BM25 passage selection -> LLM extraction (Groq or a local CLI) -> 10 schema-validated claims
verification/  grounding (quote on cited page), consistency rules, MCP registry lookup, one repair round,
               second-model cross-check, weighted confidence score with hard caps, routing to review
backend/       FastAPI + SQLAlchemy (Postgres in prod, SQLite locally), Alembic 0001-0002.
               Tables: apps, runs, claims, evidence, review_actions. Live research runs in a
               BackgroundTask; the run row only moves queued -> running -> done | failed.
evaluation/    accuracy vs 199 hand labels, grounding, calibration, routing quality (GET /metrics)
frontend/      React 19 + Vite + Tailwind 4: Apps table, App detail, Review queue, Evaluation.
               Data via a home-made useAsync hook, no cache; one route bundle.
docs/          static case-study page generated from the JSON results (GitHub Pages)
```

## Working functionality (verified by reading code and tests)

- Search/filter apps (`GET /apps`), app detail with every claim, evidence quote and review trail.
- Live research of a new app (`POST /research`) through the full extract -> verify -> score -> route chain.
- Human review: approve / edit (validated against the schema) / reject, persisted with reviewer and note.
- Evaluation report with counts and 95% intervals.
- Optional `X-API-Key` guard on the two write endpoints.

## Integrations: what is actually implemented

| integration | status |
|---|---|
| Composio SDK (`TAVILY_SEARCH`, `TAVILY_EXTRACT`) | real, used in discovery; needs `COMPOSIO_API_KEY` + `TAVILY_API_KEY` |
| Groq chat completions | real, extraction + second-model cross-check |
| Local LLM CLI backend | real, opt-in via `MODEL_ROTATION=cli:<name>` |
| Official MCP registry (`registry.modelcontextprotocol.io/v0/servers`) | real HTTP lookup; classifies registry entries as vendor-official or community by namespace/host/GitHub org |
| Composio toolkit catalogue | snapshot only: `in_composio` / `composio_toolkits` recorded once for the 100-app batch, not refreshed |
| MCP server execution | **none**. Nothing installs, connects to or runs an MCP server. Registry hits are discovery, not proof of a working server |

## Gaps found

1. **No stage-level progress.** The pipeline is one function call; the UI polls `GET /runs/{id}` every 3 s and only sees four statuses. Nothing records which stage is running, how long each took, or why one failed.
2. **MCP discovery is thrown away.** `mcp_lookup` results (official vs community registry names) live in `data/auto_checks.json` and are never stored for live runs.
3. **App domains are not stored**, so "official source vs community source" cannot be decided for evidence in the database.
4. **No run history endpoint**, no cross-app evidence query, no aggregates for an overview or analytics page.
5. `GET /apps` loads every app and filters in Python; no sort, no export. Fine at 100 rows, but filters that matter for an integration explorer (auth method, API style, MCP, OpenAPI) are missing.
6. **Retry**: stages are not independently resumable (discovery output is only cached on disk), so "retry a failed stage" can honestly only mean "re-run the app"; the cache makes that cheap for stages that had succeeded.

## Security and reliability findings

- **SSRF**: `POST /research` takes a free-text domain and the worker fetches `https://<domain>` (+ probe paths). An internal host or IP literal (`localhost`, `169.254.169.254`, `10.x`) would be fetched by the server. Needs hostname validation.
- `require_key` compares with `!=` (not constant-time).
- No limit on how often `POST /research` can be called; each call spends search credits and LLM tokens.
- No validation of required settings at startup; misconfiguration surfaces only when a job fails.
- Credentials stay server-side today (good): the browser only ever holds the user's own `API_KEY` for this service.

## Frontend weaknesses

- No design system: styles repeated inline, no tokens, no dark mode, no shared empty/error/loading states.
- No query cache: every navigation refetches; the review-count badge refetches on every route change.
- Settings popover: no focus management, no Escape to close.
- No code splitting; tables are not virtualised, not sortable, no column control or export.
- Research progress is a single badge; there is no view of what the agent is doing.

## Proposed architecture

- **Backend (additive, nothing removed):** `run_events` table and a progress callback threaded through
  `research_app` / `discover` / `verify_record`, so every stage writes real start/finish/fail events;
  `GET /runs/{id}/events` as Server-Sent Events (one direction, auto-reconnect, no WebSocket needed).
  `mcp_servers` table plus `apps.domains` / `apps.composio_toolkits` (migration 0003), filled by the
  importer and by live runs. A shared query service (`backend/service.py`) used by both REST and GraphQL:
  server-side filtering, sorting and pagination for integrations, evidence search, overview and analytics
  aggregates, run history, review history, CSV export. Domain validation, constant-time key check and a
  per-client rate limit on research.
- **GraphQL (Strawberry, mounted at `/graphql`)** for the read-heavy, nested views (integration list with
  filters/sort/pagination, app detail with claims + evidence + MCP servers + runs in one round trip) and
  the review mutation. REST stays for the run lifecycle and SSE, CSV export and existing clients;
  both call the same service functions so no business logic is duplicated.
- **Frontend:** app shell with the nine sections, design tokens as CSS variables (light/dark), a small
  component library documented in Storybook, TanStack Query for server state, Zustand for UI/session state,
  React Hook Form + Zod for forms, TanStack Table + TanStack Virtual for large tables, Recharts and D3 for
  charts, React Flow for the pipeline graph driven by real run events. Route-level code splitting.
- **Tests:** pytest for every new endpoint and the GraphQL schema; Vitest + Testing Library for components
  and pages; Playwright end-to-end against the real backend on a seeded SQLite database, with axe checks.

## Files that change

Backend: `backend/{main,models,schemas,store,jobs,importer}.py`, new `backend/{service,events,graphql_api,security}.py`,
`alembic/versions/0003_*.py`, `research/{run,discover}.py` and `verification/engine.py` (optional `on_event`
callback only), `requirements.txt`, new tests. Frontend: rewritten `frontend/src`, new Storybook and Playwright
config. README sections for the new pieces.
