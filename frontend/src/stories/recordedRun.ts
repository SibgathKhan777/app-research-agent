// Recorded by the real backend: live run #203 (linear.app) with no extraction key configured.
// Stories replay it so the pipeline graph is shown with genuine stage events, not invented ones.
import type { RunEvent, RunInfo, Stage } from "../lib/api";

export const STAGES: Stage[] = [{"key": "input", "label": "Input"}, {"key": "discovery", "label": "Application discovery"}, {"key": "docs_search", "label": "Documentation search"}, {"key": "auth_research", "label": "Authentication research"}, {"key": "access_research", "label": "API access research"}, {"key": "mcp_discovery", "label": "MCP discovery"}, {"key": "extraction", "label": "Evidence extraction"}, {"key": "mcp_registry", "label": "MCP registry check"}, {"key": "grounding", "label": "Grounding verification"}, {"key": "consistency", "label": "Consistency verification"}, {"key": "repair", "label": "Repair of flagged fields"}, {"key": "second_model", "label": "Second-model cross-check"}, {"key": "scoring", "label": "Confidence scoring"}, {"key": "store", "label": "Final result"}];
export const RUN = {"id": 203, "status": "failed", "pass_name": "live", "error": "RuntimeError: all models failed: openai/gpt-oss-120b: GROQ_API_KEY is not set, so openai/gpt-oss-120b cannot be called (set it in .env, or use a cli: model)", "app_name": "Linear"} as unknown as RunInfo;
export const EVENTS: RunEvent[] = [
 {
  "seq": 1,
  "stage": "input",
  "status": "completed",
  "message": "Linear (linear.app)",
  "data": {
   "name": "Linear",
   "domain": "linear.app"
  },
  "at": "2026-12-12T10:12:37.932520Z"
 },
 {
  "seq": 2,
  "stage": "discovery",
  "status": "started",
  "message": "finding pages for Linear",
  "data": {
   "domains": [
    "linear.app"
   ]
  },
  "at": "2026-12-12T10:12:38.029783Z"
 },
 {
  "seq": 3,
  "stage": "discovery",
  "status": "info",
  "message": "homepage https://linear.app: 934 characters read",
  "data": {
   "url": "https://linear.app",
   "chars": 934
  },
  "at": "2026-12-12T10:12:38.033035Z"
 },
 {
  "seq": 4,
  "stage": "docs_search",
  "status": "skipped",
  "message": "search unavailable; covered by probing official pages instead",
  "data": {
   "reason": "TAVILY_SEARCH failed: RuntimeError('COMPOSIO_API_KEY is not set (see .env.example)')"
  },
  "at": "2026-12-12T10:12:50.060279Z"
 },
 {
  "seq": 5,
  "stage": "auth_research",
  "status": "skipped",
  "message": "search unavailable; covered by probing official pages instead",
  "data": {
   "reason": "TAVILY_SEARCH failed: RuntimeError('COMPOSIO_API_KEY is not set (see .env.example)')"
  },
  "at": "2026-12-12T10:12:50.064030Z"
 },
 {
  "seq": 6,
  "stage": "access_research",
  "status": "skipped",
  "message": "search unavailable; covered by probing official pages instead",
  "data": {
   "reason": "TAVILY_SEARCH failed: RuntimeError('COMPOSIO_API_KEY is not set (see .env.example)')"
  },
  "at": "2026-12-12T10:12:50.069337Z"
 },
 {
  "seq": 7,
  "stage": "mcp_discovery",
  "status": "skipped",
  "message": "search unavailable; covered by probing official pages instead",
  "data": {
   "reason": "TAVILY_SEARCH failed: RuntimeError('COMPOSIO_API_KEY is not set (see .env.example)')"
  },
  "at": "2026-12-12T10:12:50.073133Z"
 },
 {
  "seq": 8,
  "stage": "discovery",
  "status": "info",
  "message": "search unavailable, probing well-known official paths",
  "data": {
   "reason": "TAVILY_SEARCH failed: RuntimeError('COMPOSIO_API_KEY is not set (see .env.example)')"
  },
  "at": "2026-12-12T10:12:50.076182Z"
 },
 {
  "seq": 9,
  "stage": "discovery",
  "status": "completed",
  "message": "9 page(s) selected",
  "data": {
   "pages": [
    {
     "url": "https://linear.app",
     "official": true,
     "found_by": "hint",
     "chars": 934
    },
    {
     "url": "https://linear.app/developers",
     "official": true,
     "found_by": "probe",
     "chars": 437
    },
    {
     "url": "https://linear.app/api",
     "official": true,
     "found_by": "probe",
     "chars": 437
    },
    {
     "url": "https://linear.app/docs",
     "official": true,
     "found_by": "probe",
     "chars": 642
    },
    {
     "url": "https://linear.app/pricing",
     "official": true,
     "found_by": "probe",
     "chars": 4374
    },
    {
     "url": "https://linear.app/llms.txt",
     "official": true,
     "found_by": "probe",
     "chars": 18209
    },
    {
     "url": "https://linear.app/integrations",
     "official": true,
     "found_by": "probe",
     "chars": 6982
    },
    {
     "url": "https://developers.linear.app",
     "official": true,
     "found_by": "probe",
     "chars": 437
    },
    {
     "url": "https://docs.linear.app",
     "official": true,
     "found_by": "probe",
     "chars": 642
    }
   ]
  },
  "at": "2026-12-12T10:12:50.092627Z"
 },
 {
  "seq": 10,
  "stage": "extraction",
  "status": "started",
  "message": "9 page(s) -> openai/gpt-oss-120b",
  "data": {
   "model": "openai/gpt-oss-120b",
   "pages": 9
  },
  "at": "2026-12-12T10:12:50.096699Z"
 },
 {
  "seq": 11,
  "stage": "extraction",
  "status": "failed",
  "message": "RuntimeError: all models failed: openai/gpt-oss-120b: GROQ_API_KEY is not set, so openai/gpt-oss-120b cannot be called (set it in .env, or use a cli: model)",
  "data": null,
  "at": "2026-12-12T10:12:50.154458Z"
 }
];
