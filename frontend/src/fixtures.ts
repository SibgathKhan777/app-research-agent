import type { AppDetail, Claim, Metrics, Rate } from "./lib/api";

export const claim = (over: Partial<Claim> = {}): Claim => ({
  id: 1, field: "access_tier", value: "paid_plan", confidence_label: "low", confidence_score: 0.4,
  score_parts: { grounded: 0, model: 0.3 }, score_caps: ["quote not found on the cited page"], grounded: false,
  verification_status: "repaired", flags: ["repair:unproven"], review_status: "pending",
  evidence: [{ url: "https://acme.com/docs/pricing", quote: "API access needs the Pro plan" }], reviews: [], ...over,
});

export const detail: AppDetail = {
  slug: "acme", name: "Acme", category: "CRM and Sales", hint: "acme.com", docs_url: "https://acme.com/docs",
  notes: "Per-tenant base URL.", in_composio: true,
  claims: [claim(), claim({ id: 2, field: "buildability", value: "ready", confidence_score: 0.97, grounded: true,
    review_status: "none", verification_status: "unchecked", score_caps: null, evidence: [] })],
};

const r = (k: number, n: number): Rate => ({ k, n, rate: n ? k / n : null, ci95: n ? [0.5, 0.9] : null });
export const metrics: Metrics = {
  threshold: 0.75, labelled_sample: { apps: 20, fields: 199, labeller: "AI assistant." },
  accuracy: { overall: r(183, 199), per_field: { access_tier: r(18, 20) } },
  grounding: { current: r(886, 902), pass1: r(771, 894) },
  review: { routed_to_review: r(106, 1000), still_pending: 106, routed_by_field: {},
            reviewer_override: { ...r(0, 0), edited: 0, rejected: 0, approved: 0 } },
  calibration: { n: 199, ece: 0.014, brier: 0.055, auroc: 0.856,
                 bins: [{ ...r(6, 15), range: [0, 0.5], mean_score: 0.43 }, { ...r(148, 150), range: [0.9, 1], mean_score: 0.98 }] },
  routing: { score_below_threshold: { reviewed_share: r(23, 199), errors_caught: r(11, 16), routed_that_were_wrong: r(11, 23), accuracy_if_auto_accepted: r(171, 176) } },
  signals: { grounded: { full: r(174, 179), below_full: r(5, 5) } },
  latency: { runs: 100, median_s: 44.8, p90_s: 60.9 }, usage: { runs_with_usage: 0, tokens_per_run: null },
  caveats: ["Small sample."],
};
