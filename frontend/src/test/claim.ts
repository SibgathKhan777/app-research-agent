/** A flagged claim as GraphQL returns it. Shared by unit tests and Storybook stories. */
export const claim = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 1, field: "access_tier", value: "paid_plan", confidenceLabel: "medium", confidenceScore: 0.42,
  scoreParts: { grounded: 0, rules: 1, model: 0.65 }, scoreCaps: ["quote not found on the cited page"], grounded: false,
  verificationStatus: "flagged", flags: ["quote not found on the cited page"], reviewStatus: "pending", issues: ["failed_grounding"],
  evidence: [{ url: "https://acme.com/pricing", quote: "API access requires the Business plan." }], reviews: [], ...over,
});
