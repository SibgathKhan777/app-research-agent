# app-research-agent

An agent that researches an app's integration readiness (auth, self-serve vs gated access, API surface, MCP, buildability), cites a page and verbatim quote for every answer, and then checks its own work.

It was run on 100 apps across 10 categories. The findings, the patterns, and an honest accuracy report are in the case study: **`docs/index.html`** (GitHub Pages). The data is in `docs/data/` (`results.json`, `results.csv`, `patterns.json`, `human_labels.csv`, `accuracy.json`).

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
| `GET /apps?q=&category=&buildability=&needs_review=` | search and filter apps |
| `GET /apps/{slug}` | all current claims with evidence quotes and review history |
| `POST /research` `{name, domain}` | start a live research run in the background; poll `GET /runs/{id}` |
| `GET /review/queue`, `POST /claims/{id}/review` | list claims awaiting a human; approve, edit (validated against the schema) or reject |

Each run keeps its own claims, so pass 1, the repaired pass and live re-runs can be compared. Set `API_KEY` on any public deployment: it guards the two write paths.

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

## Dashboard (React + Tailwind)

`frontend/` is a Vite + React + TypeScript app over the API: search apps and filter by category, buildability or "needs review"; open an app to see every answer with its source quote and link, confidence score (hover for the per-signal breakdown and why it was capped), verification status and whether the quote was found on the page; work through the review queue (lowest confidence first) with approve, edit (a field-specific editor limited to allowed values) or reject; start research on a new app; and read the evaluation page. Reviews and research need the API key (Settings, stored in the browser only).

```bash
cd frontend && npm install && cp .env.example .env   # VITE_API_URL points at the backend
npm run dev        # http://localhost:5173 (backend: uvicorn backend.main:app, CORS_ORIGINS must include it)
npm test && npm run build
```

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
