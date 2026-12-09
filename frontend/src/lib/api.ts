export type Evidence = { url: string; quote: string };
export type Review = {
  id: number; action: string; old_value: unknown; new_value: unknown; reviewer: string; note: string; created_at: string;
};
export type Claim = {
  id: number;
  field: string;
  value: unknown;
  confidence_label: string;
  confidence_score: number | null;
  score_parts: Record<string, number> | null;
  score_caps: string[] | null;
  grounded: boolean | null;
  verification_status: string;
  flags: string[];
  review_status: string;
  evidence: Evidence[];
  reviews: Review[];
};
export type AppSummary = {
  slug: string; name: string; category: string; buildability: unknown; access_tier: unknown;
  auth_methods: unknown; main_blocker: unknown; pending_reviews: number;
};
export type AppDetail = {
  slug: string; name: string; category: string; hint: string; docs_url: string | null; notes: string;
  in_composio: boolean | null; claims: Claim[];
};
export type QueueItem = { claim: Claim; app_slug: string; app_name: string };
export type Run = {
  id: number; app_id: number; pass_name: string; model: string; status: string; error: string | null;
  seconds: number | null;
};
export type Rate = { k: number; n: number; rate: number | null; ci95: [number, number] | null };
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

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const KEY = "ara.apiKey";
const WHO = "ara.reviewer";

export const settings = {
  get apiKey() { return localStorage.getItem(KEY) ?? ""; },
  set apiKey(v: string) { localStorage.setItem(KEY, v); },
  get reviewer() { return localStorage.getItem(WHO) ?? ""; },
  set reviewer(v: string) { localStorage.setItem(WHO, v); },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (settings.apiKey) headers["X-API-Key"] = settings.apiKey;
  const res = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as object) } });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail ?? body);
    } catch { /* keep statusText */ }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export type AppFilters = { q?: string; category?: string; buildability?: string; needs_review?: boolean };

export const api = {
  categories: () => request<{ category: string; apps: number }[]>("/categories"),
  apps: (f: AppFilters, limit = 200) => {
    const p = new URLSearchParams({ limit: String(limit) });
    if (f.q) p.set("q", f.q);
    if (f.category) p.set("category", f.category);
    if (f.buildability) p.set("buildability", f.buildability);
    if (f.needs_review) p.set("needs_review", "true");
    return request<{ total: number; items: AppSummary[] }>(`/apps?${p}`);
  },
  app: (slug: string) => request<AppDetail>(`/apps/${encodeURIComponent(slug)}`),
  queue: () => request<QueueItem[]>("/review/queue?limit=500"),
  review: (id: number, body: { action: "approve" | "edit" | "reject"; value?: unknown; reviewer: string; note: string }) =>
    request<Claim>(`/claims/${id}/review`, { method: "POST", body: JSON.stringify(body) }),
  research: (name: string, domain: string) =>
    request<Run>("/research", { method: "POST", body: JSON.stringify({ name, domain }) }),
  run: (id: number) => request<Run>(`/runs/${id}`),
  metrics: () => request<Metrics>("/metrics"),
};
