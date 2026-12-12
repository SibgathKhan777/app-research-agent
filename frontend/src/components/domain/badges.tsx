import {
  AlertTriangle, BadgeCheck, CircleDashed, CircleSlash, Clock3, GitCompareArrows, Link2Off, Loader2, MessageSquareWarning,
  ShieldAlert, ShieldCheck, SkipForward, Users, Wrench, XCircle, CheckCircle2,
} from "lucide-react";
import { pretty } from "../../lib/format";
import type { NodeState } from "../../lib/stages";
import { Badge, type Tone } from "../ui";

const I = "size-3";

/** Status colour never stands alone: every badge pairs an icon with a word. */
export function VerificationBadge({ status }: { status: string }) {
  const map: Record<string, [Tone, typeof CheckCircle2, string]> = {
    verified: ["good", ShieldCheck, "Verified"],
    repaired: ["edit", Wrench, "Repaired"],
    flagged: ["bad", ShieldAlert, "Flagged"],
    unchecked: ["neutral", CircleDashed, "Not re-checked"],
  };
  const [tone, Icon, label] = map[status] ?? ["neutral", CircleDashed, pretty(status)];
  return <Badge tone={tone} icon={<Icon aria-hidden className={I} />} title="Verification step outcome">{label}</Badge>;
}

export function GroundedBadge({ grounded }: { grounded: boolean | null | undefined }) {
  if (grounded === true) return <Badge tone="good" icon={<BadgeCheck aria-hidden className={I} />} title="The quote was found on the cited page">Grounded</Badge>;
  if (grounded === false) return <Badge tone="bad" icon={<Link2Off aria-hidden className={I} />} title="The quote was not found on the cited page">Not grounded</Badge>;
  return <Badge icon={<CircleDashed aria-hidden className={I} />} title="Grounding was not checked for this claim">Unchecked</Badge>;
}

export function ReviewBadge({ status }: { status: string }) {
  const map: Record<string, [Tone, typeof CheckCircle2, string]> = {
    pending: ["warn", Clock3, "Needs review"],
    approved: ["good", CheckCircle2, "Approved"],
    edited: ["edit", Wrench, "Edited"],
    rejected: ["bad", XCircle, "Rejected"],
    none: ["neutral", CircleSlash, "Auto-accepted"],
  };
  const [tone, Icon, label] = map[status] ?? ["neutral", CircleSlash, pretty(status)];
  return <Badge tone={tone} icon={<Icon aria-hidden className={I} />}>{label}</Badge>;
}

export const ISSUE_LABEL: Record<string, string> = {
  failed_grounding: "Failed grounding",
  unsupported: "Quote doesn't support it",
  second_model_disagrees: "Second model disagrees",
  contradicts_other_field: "Contradicts another field",
  conflicts_with_registry: "Conflicts with MCP registry",
};
const ISSUE_ICON: Record<string, typeof AlertTriangle> = {
  failed_grounding: Link2Off, unsupported: MessageSquareWarning, second_model_disagrees: GitCompareArrows,
  contradicts_other_field: AlertTriangle, conflicts_with_registry: ShieldAlert,
};

export function IssueBadges({ issues }: { issues: string[] }) {
  if (!issues.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {issues.map((i) => {
        const Icon = ISSUE_ICON[i] ?? AlertTriangle;
        return <Badge key={i} tone="bad" icon={<Icon aria-hidden className={I} />}>{ISSUE_LABEL[i] ?? pretty(i)}</Badge>;
      })}
    </span>
  );
}

export function BuildabilityBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-ink-3">unknown</span>;
  const tone: Tone = value === "ready" ? "good" : value === "blocked" ? "bad" : "warn";
  const Icon = value === "ready" ? CheckCircle2 : value === "blocked" ? XCircle : AlertTriangle;
  return <Badge tone={tone} icon={<Icon aria-hidden className={I} />}>{pretty(value)}</Badge>;
}

/** Registry listing, never execution: nothing here was installed or run. */
export function McpKindBadge({ kind }: { kind: string }) {
  return kind === "official"
    ? <Badge tone="accent" icon={<ShieldCheck aria-hidden className={I} />} title="Listed in the MCP registry under the vendor's own namespace">Official listing</Badge>
    : <Badge tone="neutral" icon={<Users aria-hidden className={I} />} title="Listed in the MCP registry by a third party">Community listing</Badge>;
}

export const STAGE_STATE: Record<NodeState, { tone: Tone; label: string; Icon: typeof CheckCircle2; spin?: boolean }> = {
  pending: { tone: "neutral", label: "Pending", Icon: CircleDashed },
  running: { tone: "info", label: "Running", Icon: Loader2, spin: true },
  completed: { tone: "good", label: "Completed", Icon: CheckCircle2 },
  failed: { tone: "bad", label: "Failed", Icon: XCircle },
  skipped: { tone: "neutral", label: "Skipped", Icon: SkipForward },
  needs_review: { tone: "warn", label: "Needs review", Icon: Clock3 },
};

export function StageBadge({ state }: { state: NodeState }) {
  const s = STAGE_STATE[state];
  return <Badge tone={s.tone} icon={<s.Icon aria-hidden className={`${I} ${s.spin ? "animate-spin motion-reduce:animate-none" : ""}`} />}>{s.label}</Badge>;
}

export function RunStatusBadge({ status }: { status: string }) {
  const state: NodeState = status === "done" ? "completed" : status === "failed" ? "failed" : status === "running" ? "running" : "pending";
  const s = STAGE_STATE[state];
  return <Badge tone={s.tone} icon={<s.Icon aria-hidden className={`${I} ${s.spin ? "animate-spin motion-reduce:animate-none" : ""}`} />}>
    {status === "done" ? "Done" : status === "queued" ? "Queued" : s.label}</Badge>;
}
