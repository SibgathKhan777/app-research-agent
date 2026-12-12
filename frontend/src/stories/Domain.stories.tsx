import type { Meta, StoryObj } from "@storybook/react-vite";
import { BuildabilityBadge, GroundedBadge, IssueBadges, McpKindBadge, ReviewBadge, RunStatusBadge, StageBadge, VerificationBadge } from "../components/domain/badges";
import { Citation } from "../components/domain/Citation";
import { ClaimCard, type ClaimLike } from "../components/domain/ClaimCard";
import { ConfidenceMeter } from "../components/domain/ConfidenceMeter";
import { claim } from "../test/claim";

const meta: Meta = { title: "Domain/Evidence" };
export default meta;

export const Confidence: StoryObj = {
  render: () => (
    <div className="max-w-xs space-y-3">
      <ConfidenceMeter score={0.92} parts={{ grounded: 1, agreement: 1, rules: 1, model: 0.85 }} />
      <ConfidenceMeter score={0.72} parts={{ grounded: 1, agreement: 0, rules: 1 }} />
      <ConfidenceMeter score={0.42} parts={{ grounded: 0, rules: 1 }} caps={["quote not found on the cited page"]} />
      <ConfidenceMeter score={null} />
    </div>
  ),
};

export const Citations: StoryObj = {
  render: () => (
    <div className="max-w-xl space-y-4">
      <Citation url="https://linear.app/docs/api" quote="Linear's public API is built using GraphQL." official />
      <Citation url="https://registry.modelcontextprotocol.io/v0/servers" quote="registry entry: io.github.someone/acme-mcp" official={false} />
      <Citation url="javascript:alert(1)" quote="An unsafe URL is shown as text, never as a link." />
    </div>
  ),
};

export const Claims: StoryObj = {
  render: () => (
    <div className="grid max-w-4xl gap-4 md:grid-cols-2">
      <ClaimCard claim={claim() as unknown as ClaimLike} isOfficial={(u) => u.includes("acme.com")} />
      <ClaimCard claim={claim({ id: 2, field: "delivery", value: "hosted_api", confidenceScore: 0.93, grounded: true, verificationStatus: "unchecked",
        reviewStatus: "none", issues: [], flags: [], scoreCaps: [], evidence: [{ url: "https://acme.com/docs", quote: "Acme is a hosted REST API." }] }) as unknown as ClaimLike}
        isOfficial={() => true} />
    </div>
  ),
};

export const StatusBadges: StoryObj = {
  render: () => (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2"><VerificationBadge status="unchecked" /><VerificationBadge status="repaired" /><VerificationBadge status="flagged" /></div>
      <div className="flex flex-wrap gap-2"><GroundedBadge grounded /><GroundedBadge grounded={false} /><GroundedBadge grounded={null} /></div>
      <div className="flex flex-wrap gap-2"><ReviewBadge status="pending" /><ReviewBadge status="approved" /><ReviewBadge status="edited" /><ReviewBadge status="rejected" /><ReviewBadge status="none" /></div>
      <div className="flex flex-wrap gap-2"><BuildabilityBadge value="ready" /><BuildabilityBadge value="ready_with_friction" /><BuildabilityBadge value="blocked" /></div>
      <div className="flex flex-wrap gap-2"><McpKindBadge kind="official" /><McpKindBadge kind="community" /></div>
      <div className="flex flex-wrap gap-2">{(["pending", "running", "completed", "failed", "skipped", "needs_review"] as const).map((s) => <StageBadge key={s} state={s} />)}</div>
      <div className="flex flex-wrap gap-2">{["queued", "running", "done", "failed"].map((s) => <RunStatusBadge key={s} status={s} />)}</div>
      <IssueBadges issues={["failed_grounding", "conflicts_with_registry", "second_model_disagrees"]} />
    </div>
  ),
};
