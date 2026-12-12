import { session } from "./store";

export const API_URL: string = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function headers(json = true): Record<string, string> {
  const h: Record<string, string> = json ? { "Content-Type": "application/json" } : {};
  const key = session().apiKey;
  if (key) h["X-API-Key"] = key;
  return h;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers(), ...(init.headers as object) } });
  if (!res.ok) {
    let detail = res.statusText || `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail
        : Array.isArray(body.detail) ? body.detail.map((d: { msg: string }) => d.msg.replace(/^Value error, /, "")).join("; ")
        : JSON.stringify(body.detail ?? body);
    } catch { /* keep status text */ }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export const qs = (params: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

// ---------------------------------------------------------------- REST types (aggregates and run lifecycle)

export type Bucket = { key: string; count: number };
export type Rate = { k: number; n: number; rate: number | null; ci95: [number, number] | null };

export type RunInfo = {
  id: number; app_id: number; app_slug: string | null; app_name: string | null; pass_name: string; model: string;
  status: "queued" | "running" | "done" | "failed"; seconds: number | null; error: string | null;
  prompt_version: string | null; params: Record<string, unknown> | null; sources: string[];
  started_at: string; finished_at: string | null; event_count: number | null;
};
export type RunEvent = { seq: number; stage: string; status: "started" | "completed" | "failed" | "skipped" | "info";
  message: string; data: Record<string, unknown> | null; at: string };
export type Stage = { key: string; label: string };

export type Overview = {
  apps: number; categories: number; threshold: number;
  runs: { total: number; live: number; by_status: Record<string, number>; completion_rate: number | null; active: number };
  claims: { current: number; pending_review: number; reviewed: number; failed_verification: number;
            by_verification: Record<string, number> };
  evidence: { total: number; on_grounded_claims: number };
  mcp: { apps_with_official: number; apps_with_community: number; official_servers: number; community_servers: number;
         agent_says_official: number };
  buildability: Bucket[];
  duration: { runs: number; median_s: number | null; p90_s: number | null };
  activity: { date: string; runs: number; failed: number; reviews: number }[];
};

export type Analytics = {
  apps: number;
  auth_methods: Bucket[]; api_styles: Bucket[]; access_tier: Bucket[]; delivery: Bucket[]; main_blocker: Bucket[];
  buildability: Bucket[]; openapi_spec: Bucket[]; official_mcp: Bucket[];
  by_category: ({ category: string; apps: number; mcp_official_apps: number; mcp_community_apps: number } & Record<string, number | string>)[];
  auth_by_tier: { auth: string; tier: string; count: number }[];
  confidence_histogram: { lo: number; hi: number; count: number }[];
  verification: Bucket[];
  grounding: { grounded: number; not_grounded: number; unchecked: number };
  by_field: ({ field: string; total: number } & Record<string, number | string>)[];
  runs: { by_pass: { pass: string; runs: number; done: number; failed: number; seconds: number[] }[];
          durations: { app: string; pass: string; seconds: number }[] };
  reviews: { by_action: Bucket[]; by_reviewer: Bucket[]; total: number };
};

export type Metrics = {
  threshold: number;
  labelled_sample: { apps: number; fields: number; labeller: string };
  accuracy: { overall: Rate; per_field: Record<string, Rate> };
  grounding: { current: Rate; pass1: Rate };
  review: { routed_to_review: Rate; still_pending: number; routed_by_field: Record<string, number>;
            reviewer_override: Rate & { edited: number; rejected: number; approved: number } };
  calibration: { n: number; ece: number | null; brier: number | null; auroc: number | null;
                 bins: (Rate & { range: [number, number]; mean_score: number | null })[] };
  routing: Record<string, { reviewed_share: Rate; errors_caught: Rate; routed_that_were_wrong: Rate;
                            accuracy_if_auto_accepted: Rate }>;
  signals: Record<string, { full: Rate; below_full: Rate }>;
  latency: { runs: number; median_s: number | null; p90_s: number | null };
  usage: { runs_with_usage: number; tokens_per_run: number | null };
  caveats: string[];
};

export type ConfigStatus = {
  search: { composio: boolean; tavily: boolean; note: string };
  llm: { groq: boolean; cli: boolean; extraction_backend: string; ready: boolean };
  second_model: boolean; write_protection: boolean; review_threshold: string;
  rate_limit: { research_runs: number; window_s: number }; database: string; problems: string[];
};

export type Page<T> = { total: number; limit: number; offset: number; items: T[] };

export const rest = {
  overview: () => request<Overview>("/overview"),
  analytics: (p: { category?: string; since?: string; until?: string }) => request<Analytics>(`/analytics${qs(p)}`),
  metrics: () => request<Metrics>("/metrics"),
  config: () => request<ConfigStatus>("/config/status"),
  stages: () => request<Stage[]>("/pipeline/stages"),
  runs: (p: { status?: string; app?: string; pass_name?: string; limit?: number; offset?: number }) =>
    request<Page<RunInfo>>(`/runs${qs(p)}`),
  runEvents: (id: number) => request<{ run: RunInfo; events: RunEvent[] }>(`/runs/${id}/events`),
  research: (name: string, domain: string) =>
    request<RunInfo>("/research", { method: "POST", body: JSON.stringify({ name, domain }) }),
  retry: (id: number) => request<RunInfo>(`/runs/${id}/retry`, { method: "POST" }),
  exportUrl: (params: Record<string, string | boolean | undefined>) => `${API_URL}/integrations/export.csv${qs(params)}`,
};
