import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { IntegrationFilterInput, IntegrationSort, ReviewActionKind } from "../gql/graphql";
import { rest } from "./api";
import {
  CategoriesQuery, CompareQuery, EvidenceQuery, IntegrationDetailQuery, IntegrationsQuery, McpServersQuery,
  ReviewClaimMutation, ReviewClaimsMutation, ReviewHistoryQuery, ReviewQueueQuery,
} from "./documents";
import { gql } from "./graphql";
import { session } from "./store";
import { toast } from "./toast";

/** One place for cache keys, so mutations invalidate exactly what they change. */
export const qk = {
  overview: ["overview"] as const,
  analytics: (p: object) => ["analytics", p] as const,
  metrics: ["metrics"] as const,
  config: ["config"] as const,
  stages: ["stages"] as const,
  categories: ["categories"] as const,
  integrations: (p: object) => ["integrations", p] as const,
  integration: (slug: string) => ["integration", slug] as const,
  compare: (slugs: string[]) => ["compare", slugs] as const,
  evidence: (p: object) => ["evidence", p] as const,
  mcp: (p: object) => ["mcp", p] as const,
  runs: (p: object) => ["runs", p] as const,
  run: (id: number) => ["run", id] as const,
  queue: ["queue"] as const,
  reviews: (p: object) => ["reviews", p] as const,
};

export const useOverview = () => useQuery({ queryKey: qk.overview, queryFn: rest.overview });
export const useMetrics = () => useQuery({ queryKey: qk.metrics, queryFn: rest.metrics, staleTime: 60_000 });
export const useConfig = () => useQuery({ queryKey: qk.config, queryFn: rest.config, staleTime: 60_000 });
export const useStages = () => useQuery({ queryKey: qk.stages, queryFn: rest.stages, staleTime: Infinity });
export const useCategories = () =>
  useQuery({ queryKey: qk.categories, queryFn: () => gql(CategoriesQuery).then((d) => d.categories), staleTime: 300_000 });
export const useAnalytics = (p: { category?: string; since?: string; until?: string }) =>
  useQuery({ queryKey: qk.analytics(p), queryFn: () => rest.analytics(p), placeholderData: keepPreviousData });

export type IntegrationParams = { filter: IntegrationFilterInput; sort: IntegrationSort; desc: boolean; limit: number; offset: number };
export const useIntegrations = (p: IntegrationParams) =>
  useQuery({ queryKey: qk.integrations(p), queryFn: () => gql(IntegrationsQuery, p).then((d) => d.integrations),
             placeholderData: keepPreviousData });

export const useIntegration = (slug: string) =>
  useQuery({ queryKey: qk.integration(slug), queryFn: () => gql(IntegrationDetailQuery, { slug }).then((d) => d.integration) });

export const useCompare = (slugs: string[]) =>
  useQuery({
    queryKey: qk.compare(slugs), enabled: slugs.length > 0,
    // the explorer filter has no "slug in" yet, so fetch the (small) catalogue once and pick
    queryFn: () => gql(CompareQuery, { filter: {}, limit: 500 }).then((d) => slugs
      .map((s) => d.integrations.items.find((i) => i.slug === s)).filter((x) => x !== undefined)),
  });

export const useEvidence = (filter: object, limit: number, offset: number) =>
  useQuery({ queryKey: qk.evidence({ filter, limit, offset }),
             queryFn: () => gql(EvidenceQuery, { filter, limit, offset }).then((d) => d.evidence),
             placeholderData: keepPreviousData });

export const useMcpServers = (p: { kind?: string; q?: string; category?: string; limit: number; offset: number }) =>
  useQuery({ queryKey: qk.mcp(p), queryFn: () => gql(McpServersQuery, p).then((d) => d.mcpServers),
             placeholderData: keepPreviousData });

export const useRuns = (p: { status?: string; app?: string; pass_name?: string; limit: number; offset: number }, live = false) =>
  useQuery({ queryKey: qk.runs(p), queryFn: () => rest.runs(p), placeholderData: keepPreviousData,
             refetchInterval: live ? 5000 : false });

export const useQueue = () =>
  useQuery({ queryKey: qk.queue, queryFn: () => gql(ReviewQueueQuery, { limit: 500 }).then((d) => d.reviewQueue) });

export const useReviewHistory = (limit: number, offset: number) =>
  useQuery({ queryKey: qk.reviews({ limit, offset }),
             queryFn: () => gql(ReviewHistoryQuery, { limit, offset }).then((d) => d.reviewHistory) });

type ReviewVars = { id: number; action: "APPROVE" | "EDIT" | "REJECT"; value?: unknown; note?: string };

/** Review one claim. Optimistically removes it from the queue; rolls back if the server refuses. */
export function useReviewClaim() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ReviewVars) => gql(ReviewClaimMutation, {
      id: v.id, input: { action: v.action, value: v.action === "EDIT" ? v.value : null, reviewer: session().reviewer, note: v.note ?? "" },
    }).then((d) => d.reviewClaim),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.queue });
      const prev = qc.getQueryData<{ claim: { id: number } }[]>(qk.queue);
      if (prev) qc.setQueryData(qk.queue, prev.filter((i) => i.claim.id !== v.id));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.queue, ctx.prev);
      toast({ tone: "bad", title: "Review not saved", detail: hint((e as Error).message) });
    },
    onSuccess: (c, v) => toast({ tone: "good", title: `${v.action === "APPROVE" ? "Approved" : v.action === "EDIT" ? "Edited" : "Rejected"}: ${c.field.replace(/_/g, " ")}` }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.queue });
      qc.invalidateQueries({ queryKey: ["integration"] });
      qc.invalidateQueries({ queryKey: ["integrations"] });
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["evidence"] });
      qc.invalidateQueries({ queryKey: qk.overview });
    },
  });
}

export function useBulkReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { ids: number[]; action: ReviewActionKind; note: string }) =>
      gql(ReviewClaimsMutation, { ids: v.ids, action: v.action, reviewer: session().reviewer, note: v.note }).then((d) => d.reviewClaims),
    onSuccess: (r) => toast({ tone: r.errors.length ? "bad" : "good", title: `${r.updated.length} claim(s) updated`,
                              detail: r.errors.join("; ") || undefined }),
    onError: (e) => toast({ tone: "bad", title: "Bulk review failed", detail: hint((e as Error).message) }),
    onSettled: () => {
      for (const k of [qk.queue, ["integration"], ["integrations"], ["reviews"], ["evidence"], qk.overview]) qc.invalidateQueries({ queryKey: k });
    },
  });
}

export const hint = (msg: string) => (/X-API-Key/.test(msg) ? `${msg}. Add the API key in Settings.` : msg);
