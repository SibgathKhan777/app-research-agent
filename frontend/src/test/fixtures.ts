import { claim } from "./util";

export const overview = {
  apps: 3, categories: 2, threshold: 0.75,
  runs: { total: 4, live: 1, by_status: { done: 3, failed: 1 }, completion_rate: 0.75, active: 0 },
  claims: { current: 30, pending_review: 2, reviewed: 1, failed_verification: 1, by_verification: { unchecked: 25, repaired: 4, flagged: 1 } },
  evidence: { total: 27, on_grounded_claims: 25 },
  mcp: { apps_with_official: 1, apps_with_community: 2, official_servers: 1, community_servers: 5, agent_says_official: 2 },
  buildability: [{ key: "ready", count: 1 }, { key: "ready_with_friction", count: 1 }, { key: "blocked", count: 1 }],
  duration: { runs: 3, median_s: 30.2, p90_s: 41 },
  activity: [{ date: "2026-12-12", runs: 4, failed: 1, reviews: 1 }],
};

export const config = {
  search: { composio: false, tavily: false, note: "Search needs COMPOSIO_API_KEY." },
  llm: { groq: false, cli: false, extraction_backend: "none", ready: false },
  second_model: false, write_protection: true, review_threshold: "0.75",
  rate_limit: { research_runs: 10, window_s: 3600 }, database: "sqlite", problems: ["No extraction model configured"],
};

const row = (slug: string, name: string, over: Record<string, unknown> = {}) => ({
  slug, name, category: "CRM and Sales", hint: "", docsUrl: `https://${slug}.com/docs`, inComposio: true, oneLiner: `${name} does things`,
  authMethods: ["oauth2"], accessTier: "self_serve_free", delivery: "hosted_api", apiStyles: ["rest"], apiBreadth: "broad",
  openapiSpec: "true", officialMcp: "false", buildability: "ready", mainBlocker: "none", minConfidence: 0.81, pendingReviews: 0,
  flaggedClaims: 0, evidenceCount: 9, mcpOfficial: 0, mcpCommunity: 1, updatedAt: "2026-12-12T00:00:00Z", ...over,
});
export const integrations = { integrations: { total: 3, limit: 50, offset: 0, items: [
  row("acme", "Acme", { buildability: "blocked", pendingReviews: 2, minConfidence: 0.42, officialMcp: "true" }),
  row("globex", "Globex", { mcpOfficial: 1 }), row("initech", "Initech"),
] } };

export const queue = { reviewQueue: [
  { appSlug: "acme", appName: "Acme", claim: claim() },
  { appSlug: "acme", appName: "Acme", claim: claim({ id: 2, field: "official_mcp", value: true, confidenceScore: 0.6, issues: ["conflicts_with_registry"], grounded: true }) },
] };

export const detail = { integration: {
  slug: "acme", name: "Acme", category: "CRM and Sales", hint: "", docsUrl: "https://acme.com/docs", domains: ["acme.com"], inComposio: true,
  composioToolkits: ["acme"], oneLiner: "Acme does things", buildability: "blocked", accessTier: "paid_plan", authMethods: ["oauth2"],
  apiStyles: ["rest"], openapiSpec: "true", officialMcp: "true", mainBlocker: "paid_plan_required", minConfidence: 0.42, meanConfidence: 0.7,
  pendingReviews: 2, evidenceCount: 9, mcpOfficial: 0, mcpCommunity: 1, updatedAt: "2026-12-12T00:00:00Z",
  claims: [claim(), claim({ id: 2, field: "official_mcp", value: true, reviewStatus: "pending", issues: ["conflicts_with_registry"] }),
    claim({ id: 3, field: "delivery", value: "hosted_api", reviewStatus: "none", issues: [], grounded: true, confidenceScore: 0.92, scoreCaps: [], flags: [] })],
  mcpServers: [{ id: 1, name: "io.github.someone/acme-mcp", kind: "community", namespace: "io.github.someone", repository: "https://github.com/someone/acme-mcp", endpoints: [], source: "mcp_registry" }],
  runs: [{ id: 7, passName: "pass2", model: "m", status: "done", seconds: 30, startedAt: "2026-12-12T00:00:00Z", finishedAt: null, eventCount: 0, error: null }],
} };
