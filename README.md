# app-research-agent

An agent that researches an app's integration readiness (auth, self-serve vs gated access, API surface, MCP, buildability), cites a page and verbatim quote for every answer, and then checks its own work.

It was run on 100 apps across 10 categories. The findings, the patterns, and an honest accuracy report are in the case study: **`docs/index.html`** (GitHub Pages). The data is in `docs/data/` (`results.json`, `results.csv`, `patterns.json`, `human_labels.csv`, `accuracy.json`).

## Demo

Screenshots of the web app (`frontend/`), taken from the running app against the stored results for the 100 apps. The "Read-only: research keys missing" tag is shown because the machine that took them had no search or LLM keys.

![Overview: apps researched, claims waiting for review, buildability and MCP claims vs. the registry](docs/screenshots/overview.png)

| | |
|---|---|
| ![Integrations table with server-side filters, sorting and compare](docs/screenshots/integrations.png) **Integrations**: every app with its current answers; filters and sorting run on the server and stay in the URL. | ![Stripe detail page with claims, confidence and verbatim quotes](docs/screenshots/integration-detail.png) **Integration detail**: each claim with its confidence, checks and the verbatim quote it rests on. |
| ![Research workspace with the live pipeline graph for a run](docs/screenshots/workspace-run.png) **Research workspace**: a live run streamed over SSE, stage by stage. This run stopped at extraction because no LLM key was set, and the page says so. | ![Review queue with a low-confidence claim, its problems and approve/edit/reject](docs/screenshots/review-queue.png) **Review queue**: claims below the 0.75 threshold, with why each is in doubt. |
| ![Evidence explorer listing quotes and the claim each supports](docs/screenshots/evidence.png) **Evidence explorer**: every quote the agent relied on and how verification judged it. | ![MCP explorer listing registry servers per app](docs/screenshots/mcp-explorer.png) **MCP explorer**: servers found in the public MCP registry; none were installed or run. |
| ![Analytics: auth methods, access tiers and a heatmap](docs/screenshots/analytics.png) **Analytics**: distributions over the current claims, verification quality, runs and evaluation. | ![Overview in the dark theme](docs/screenshots/overview-dark.png) **Dark theme**: the same design tokens, checked for WCAG 2.1 AA contrast. |

To retake them, start the API and `npm run dev`, then run `node scripts/screenshots.mjs` from `frontend/`.

## Results in brief

- 37 apps are clean "build it today", 53 are buildable with friction, 10 are blocked. The most common blocker is a paid plan (30 apps).
- OAuth 2 is near-universal (83 apps); 62 accept both OAuth and an API key.
- **Accuracy, measured, with its limits:** on a hand-checked sample of 20 apps (2 per category, fixed seed, 199 fields) the first pass was 91.5% correct. Across all 100 apps, answers whose quote can be found on the cited page went from 86.2% to 98.2% after the verification loops.
- My first repair step lowered sample accuracy to 89.5% (it blanked fields it could not re-prove). The fix reports 92.0%, but it was designed after seeing the sample, so treat that number as optimistic. The page lists all three variants and every remaining miss.
- The labels were written by an AI assistant from live vendor docs, not by the agent under test; one person audited 5 of them at random and agreed with all 5. That is too few to estimate label error.

## How it works

```
research/discover.py   search (Composio Tavily toolkit) + fetch pages, per-question coverage, cached
research/extract.py    BM25 passage selection -> LLM fills 10 fields, each with source id + verbatim quote
research/grounding.py  mechanical check: does the quote occur in the page the agent read?
verification/          auto_checks (grounding, rules, links, MCP registry), repair, second_model,
                       sample, make_labels, score
analysis/patterns.py   merges the final pass and computes every number shown on the page
webpage/build_page.py  renders docs/index.html from the computed JSON (no hand-typed numbers)
```

Pass 1 is frozen (`data/pass1_frozen.jsonl`, checksum in `data/pass1_frozen.manifest.json`). Verification writes separate files (`data/pass2.jsonl`), never over it.

Search and page extraction go through the Composio SDK (`TAVILY_SEARCH`, `TAVILY_EXTRACT`). The extraction model is either a Groq-hosted model or any LLM command-line client you point `LLM_CLI` at (pass 1 used the latter, labelled `hosted-llm-1` in the data).

## Run it

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # add COMPOSIO_API_KEY and TAVILY_API_KEY (+ GROQ_API_KEY for the Groq backend)

python -m research.run --app notion                       # one app from apps.yaml
python -m research.run --custom "Linear|linear.app"       # any app
python -m research.run --all --workers 5                  # all 100 (resumable: --from N)
```

Extraction backend: `MODEL_ROTATION=openai/gpt-oss-120b` (default, Groq) or `MODEL_ROTATION=cli:<model>` with `LLM_CLI=<your client executable>` (see `.env.example`). Without a Tavily key, discovery falls back to probing well-known official pages.

Verification and the page:

```bash
python -m verification.auto_checks data/pass1_frozen.jsonl   # grounding, rules, links, MCP registry
python -m verification.repair                                # re-derive flagged fields -> data/pass2.jsonl
python -m verification.score data/pass1_frozen.jsonl data/pass2.jsonl
python -m analysis.patterns && python -m webpage.build_page --repo <your repo url>
python -m pytest
```

**Run one app from GitHub:** Actions, `research-one`, Run workflow, enter `Name|domain.com`. Add `COMPOSIO_API_KEY`, `TAVILY_API_KEY` and `GROQ_API_KEY` as repository secrets. The workflow uses the Groq backend (a local client login is not available in Actions), so its answers can differ from pass 1.

## Backend (API + database)

A FastAPI service over PostgreSQL stores every run, claim, evidence quote and human review, so results can be searched, filtered and corrected instead of living in JSON files.

```bash
docker compose up -d db
export DATABASE_URL=postgresql://postgres:pw@localhost:5432/ara
alembic upgrade head
python -m backend.importer          # loads the 100 apps (pass 1 kept as history, pass 2 is current)
uvicorn backend.main:app --reload   # interactive docs at /docs
```

| endpoint | purpose |
|---|---|
| `POST /research` `{name, domain}` | start a live run (rate-limited; the domain must resolve to a public address) |
| `GET /runs/{id}/stream` | Server-Sent Events: every stage event as it is stored, resumable with `Last-Event-ID` |
| `GET /runs/{id}/events`, `POST /runs/{id}/retry` | the stored event log; start a fresh run with the same inputs after a failure |
| `GET /overview`, `/analytics`, `/metrics` | aggregates for the dashboard; accuracy against the hand-labelled sample |
| `GET /integrations/export.csv` | the filtered catalogue as CSV |
| `GET /config/status` | which keys and services are configured, as booleans only, never the values |
| `POST /graphql` | the entity graph: integrations, claims, evidence, MCP servers, runs, reviews; review mutations |
| `GET /apps`, `/apps/{slug}`, `/review/queue`, `POST /claims/{id}/review` | the original REST endpoints, unchanged |

Each run keeps its own claims, so pass 1, the repaired pass and live re-runs can be compared. Set `API_KEY` on any public deployment: it guards the two write paths.

## Gateway (.NET: ASP.NET Core Web API + SignalR)

`dotnet/` is an ASP.NET Core 10 service in front of the FastAPI engine. It adds what the engine leaves out: user accounts with JWT sign-in and roles, a per-user job queue with history and status, and live progress pushed over SignalR. It does not research anything itself: each job is sent to the engine's `POST /research`, and the gateway follows that run's `/runs/{id}/stream`, stores each stage event in its own SQLite database, and relays it to the browser.

```
browser ──REST + JWT──▶ gateway (dotnet/) ──POST /research, SSE /runs/{id}/stream──▶ FastAPI engine (backend/)
   ▲                         │  users, jobs, relayed events: gateway.db (SQLite)          claims, evidence: Postgres
   └──── SignalR /hubs/research ◀┘
```

```bash
# 1. the engine, as above (uvicorn backend.main:app), with API_KEY set
# 2. the gateway
cd dotnet
export Jwt__SigningKey="$(openssl rand -base64 48)"     # required outside Development
export Engine__BaseUrl=http://localhost:8000 Engine__ApiKey=<the engine's API_KEY>
export Auth__AdminEmails__0=you@example.com              # this account gets the Admin role when it registers
dotnet run --project src/ResearchGateway.Api             # http://localhost:5190, OpenAPI at /openapi/v1.json (Development)
dotnet test                                              # 45 tests
```

`src/ResearchGateway.Api/ResearchGateway.Api.http` has a request for every endpoint.

| endpoint | purpose |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | create an account or sign in; returns a bearer token (rate-limited per IP) |
| `GET /api/auth/me` | the signed-in account |
| `POST /api/research/jobs` `{name, domain}` | queue a job; `202` with the job. The domain is normalised and checked as the engine does it |
| `GET /api/research/jobs` | history, newest first: `status`, `q`, `from`, `to`, `page`, `pageSize`; `scope=all` for admins |
| `GET /api/research/jobs/{id}` | status, current stage, percent, engine run id, error, timings |
| `GET /api/research/jobs/{id}/events?after=N` | the stored stage events |
| `POST /api/research/jobs/{id}/cancel`, `/retry` | cancel a queued job; start a new job from a failed or cancelled one |
| `GET /api/research/stats`, `/api/research/stages` | counts by status and average duration; the pipeline stages in order |
| `GET /api/admin/users`, `PUT /api/admin/users/{id}/role` | account administration (Admin only) |
| `GET /health`, `/health/ready` | the gateway is up; the gateway can reach the engine |

**Live updates.** Connect to `/hubs/research` with the token (`?access_token=` from a browser). Each message goes to one audience, so no client receives the same message twice:

| message | sent to | when |
|---|---|---|
| `JobProgress` | connections that called `SubscribeToJob(jobId)` (owner or admin) | every stage event, and every status change of that job |
| `JobStatusChanged` | every connection of the job's owner | any status change: Queued, Submitting, Running, Completed, Failed, Cancelled |
| `ResearchCompleted` | every connection of the job's owner | the run finished, done or failed, with the reason and duration |

`SubscribeToJob` returns the job as it is now, including `lastEventSeq`; read `GET .../events?after=0` for what came before and apply live events with a higher `seq`.

**What the status and percent mean.** Percent is the share of the 14 pipeline stages the engine reported as completed, skipped or failed, capped at 99 until the run is done; nothing is estimated. A job can be cancelled only while it is queued in the gateway, because the engine has no cancel: once a run is accepted it runs to the end. If the event stream drops, the gateway reconnects after the last stored event (duplicates are refused by a unique index); after `Engine:MaxReconnects` attempts with nothing new it marks the job failed and says the engine run may still be going. On restart it follows running jobs again from their last event; a job caught mid-submit is marked failed, since whether the engine started it is unknown.

**Security.** Passwords are hashed with ASP.NET Core Identity's PBKDF2 hasher; an unknown email costs the same time as a wrong password. Tokens are HMAC-SHA256 with issuer, audience and lifetime checked; the gateway refuses to start without a signing key of at least 32 bytes, and only `appsettings.Development.json` has one. Every endpoint needs a token unless it is marked public. Users see only their own jobs; another user's job answers 404, not 403. The engine key stays on the server. A role change applies from the user's next token.

**Measured** (as of this change): 45 tests pass (`dotnet test`: auth, authorization, the full job flow over SignalR, stream drop and resume, restart recovery, cancel and retry, engine error mapping, the SSE parser against the engine's framing). Run against the real engine with no extraction key, a Linear job relayed all 11 stage events the engine stored and ended Failed with the engine's own reason.

Known limits: the gateway's job queue is in-process and its database is SQLite, so it runs as one instance (several would need a shared database and a SignalR backplane such as Redis). The engine rate-limits live runs per client address, and every gateway user shares the gateway's address, so raise `RESEARCH_RATE_LIMIT` on the engine to match `Jobs:CreateLimitPerWindow`. The schema is created on first start (`EnsureCreated`), not migrated. The `frontend/` app still talks to the engine directly; pointing it at the gateway is not part of this change.

## Reliability: confidence, routing, review

`POST /research` runs the full chain: **extract -> check (grounding, consistency rules, support, MCP registry) -> repair flagged fields once -> second-model cross-check -> score -> route** (`verification/engine.py`).

Every claim gets a 0-1 confidence score (`verification/confidence.py`), stored with its per-signal breakdown so a reviewer sees why:

| signal | weight | meaning |
|---|---|---|
| grounded | .35 | the quote occurs verbatim on the page it cites |
| agreement | .20 | a second model reading the same pages gives the same value |
| rules | .15 | the record does not contradict itself |
| support / source / registry | .10 each | the quote mentions the claim; evidence is on the vendor's domain; MCP claims match the official registry |
| model | .10 | the extractor's own stated confidence |

Weights are fixed in advance, not fitted to the labelled sample. A signal that could not be computed is dropped and the rest re-normalised. Hard caps keep a good average from hiding a failure: an ungrounded quote, a rule violation, a registry conflict or "unknown" can never score above the review threshold. Claims below `REVIEW_THRESHOLD` (default 0.75) go to `/review/queue`; the rest are stored as they are.

On the existing 100-app results this routes 106 of 1000 claims to review (66 of them are `openapi_spec` answered "unknown"). Page texts are not in the repo, so for these imported results grounding comes from the recorded outcome of the verification loops, and the second-model signal exists only for the 20 labelled apps. Whether a high score really means "right" is measured against the hand labels in the evaluation phase, not assumed here.

LLM calls: values are normalised and validated against the schema (a value outside it becomes `unknown` with a `schema_invalid` flag, never stored), the extractor falls back through `FALLBACK_MODELS` when a model's quota is spent, and each run records the prompt hash, model, threshold and the verification log (`GET /runs/{id}`).

## Research Intelligence (the web app)

`frontend/` is the operator console over the API: Overview, Research workspace, Integrations (with detail and side-by-side compare), MCP explorer, Research history, Evidence explorer, Analytics, Review queue and Settings. Light and dark themes come from one set of design tokens (`src/index.css`).

```bash
cd frontend && npm install && cp .env.example .env   # VITE_API_URL points at the backend
npm run dev                # http://localhost:5173; the backend's CORS_ORIGINS must include it
npm run typecheck && npm test && npm run build
npm run e2e                # Playwright: starts (or reuses) the API on local.db and the dev server
npm run storybook          # component catalogue with a light/dark toggle and the a11y panel
```

**What is live and what is not.** Every number on screen comes from the API; nothing is mocked in the app. The pipeline graph shows a stage as running, done, skipped or failed only when the backend stored that event. Imported batch runs have no stage events, and the graph says so instead of drawing a made-up timeline. The MCP explorer keeps four things apart: what the agent claimed, what the official registry lists, community listings, and installed or executed servers. The last is always 0, because this system discovers servers and never runs them.

**REST or GraphQL.** GraphQL (Strawberry, `backend/graphql_api.py`) serves the entity graph, where one screen needs nested data in one request: an integration with its claims, evidence, reviews, MCP servers and runs. It also serves the review mutations, so the client can update the cache from what the mutation returns. REST stays for everything that is not a graph: starting and retrying runs, the SSE stream (GraphQL subscriptions would add a WebSocket server for no gain), aggregates that are a single computed document, and the CSV export. Both call `backend/service.py`, so filtering, sorting and review rules exist once. The client uses TanStack Query for both, with plain typed documents from GraphQL Codegen, rather than Apollo, so there is one cache and one set of invalidation rules.

**Security.** Composio, Tavily and LLM keys are read only by the backend. `/config/status` returns booleans, and a Playwright test checks that no API response carries anything shaped like a key. The write endpoints take `X-API-Key` (compared in constant time). The browser stores that key only if the user enters it in Settings. Live research is rate-limited per client (`RESEARCH_RATE_LIMIT` per `RESEARCH_RATE_WINDOW_S`). A domain that resolves to a private, loopback or link-local address is refused before any fetch, and quote links render only for `http(s)` URLs, with `rel="noopener noreferrer nofollow"`. API errors never echo stack traces. Migration `0003` only adds tables and columns, so it is safe on a populated database.

**Measured, not claimed** (as of this change):

| what | result |
|---|---|
| backend tests (`pytest`) | 102 pass |
| frontend unit and component tests (`vitest`, jsdom, with axe on rendered pages) | 31 pass |
| end-to-end (`playwright`, real API on the imported catalogue) | 24 pass: all 9 pages in light and dark with no axe WCAG 2.1 AA violations, plus flows |
| table virtualization | 5,000 rows render fewer than 100 row elements (unit test) |
| initial JS, gzip | 157 kB entry; pages load on demand (1-6 kB each). React Flow (86 kB) loads only with the workspace and Recharts (114 kB) after the overview paints |

Known limits: live runs execute inside the API process, so a restart ends them. On startup the API marks them failed with that reason (turn this off with `RECOVER_ORPHAN_RUNS=0` when running several workers). The in-memory rate limiter is per process. Without search keys, discovery falls back to probing the vendor's well-known pages. Without an extraction key, a run stops at extraction and says why.

## Evaluation

`GET /metrics` (or `python -m evaluation.report`, which needs no running services and writes `data/eval.json`) computes everything from the hand labels and the database, with counts and 95% intervals next to every rate:

- **Accuracy** overall and per field against the 199 hand labels (the current answers, so a reviewer's correction moves it).
- **Grounding rate**: quotes found on the cited page, now vs pass 1.
- **Review load and reviewer override rate**: how much goes to a human, and how often the human disagrees (empty until someone reviews).
- **Calibration**: accuracy by score band, ECE, Brier, AUROC.
- **Routing quality**: errors caught and accuracy of what is auto-accepted, for the computed score vs the model's own confidence label vs no routing.
- **Per-signal accuracy**: whether each signal earns its weight. **Latency** per app and **token use** for live runs.

What the current data says (hand-labelled sample, 20 apps, 199 fields):

| | |
|---|---|
| accuracy | 92.0% (183/199, 95% CI 87-95%) |
| quotes grounded | 98.2% now, 86.2% in pass 1 |
| routed to review | 10.6% of claims |
| score ranks right above wrong | AUROC 0.86; accuracy 40% below 0.5, 99% above 0.9 |
| review at threshold 0.75 | 23 of 199 labelled claims reviewed, 11 of 16 errors caught; auto-accepted accuracy 97.2% |
| model's own "low" label as the router | 18 reviewed, 10 of 16 caught, auto-accepted 96.7% |

Read these with the limits in mind. The computed score beats the model's own label by one extra error caught, which a sample this size cannot distinguish from chance. Two signals did not predict correctness here: second-model agreement (the cross-check only ran on 6 of the 20 labelled apps, and the 25 fields it disagreed on were 96% correct) and grounding (the 5 labelled claims whose quote was not found were all right). Both are tiny samples and the weights were not changed in response; whether to keep them is a decision for a larger labelled set. The labels were written by an AI assistant (5 audited by a person), and the repair step behind the current answers was refined after seeing this sample, so accuracy is optimistic. The 100-app batch ran before token use was recorded, so cost per app is reported for live runs only.

## Where a human was needed

API keys; the schema and the definition of "buildable"; reading sites that block bots or render docs only in a browser; hand-labelling the 20-app sample (done by the AI assistant against live docs); and the audit of 5 labels (done by a person).
