import type { ReactNode } from "react";
import { dateTime, pretty } from "../../lib/format";
import { FIELD_LABEL } from "../../lib/schema";
import { cn } from "../ui";
import { GroundedBadge, IssueBadges, ReviewBadge, VerificationBadge } from "./badges";
import { Citation } from "./Citation";
import { ConfidenceMeter } from "./ConfidenceMeter";
import { ValueView } from "./ValueView";

export type ClaimLike = {
  id: number; field: string; value: unknown; confidenceScore: number | null; scoreParts: unknown; scoreCaps: string[];
  grounded: boolean | null; verificationStatus: string; flags: string[]; reviewStatus: string; issues: string[];
  evidence: { url: string; quote: string }[];
  reviews: { id: number; action: string; oldValue: unknown; newValue: unknown; reviewer: string; note: string; createdAt: string }[];
};

export function ClaimCard({ claim, isOfficial, children, threshold, className, headingLevel = 3 }: {
  claim: ClaimLike; isOfficial?: (url: string) => boolean | null; children?: ReactNode; threshold?: number; className?: string;
  headingLevel?: 2 | 3 | 4;
}) {
  const H = `h${headingLevel}` as "h3";
  const flags = claim.flags.filter((f) => !claim.scoreCaps.includes(f));
  return (
    <article className={cn("space-y-3 py-4", className)} aria-labelledby={`claim-${claim.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <H id={`claim-${claim.id}`} className="text-xs font-medium text-ink-2">{FIELD_LABEL[claim.field] ?? pretty(claim.field)}</H>
          <div className="mt-1 text-sm"><ValueView field={claim.field} value={claim.value} /></div>
        </div>
        <ReviewBadge status={claim.reviewStatus} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ConfidenceMeter score={claim.confidenceScore} parts={claim.scoreParts} caps={claim.scoreCaps} threshold={threshold} />
        <GroundedBadge grounded={claim.grounded} />
        <VerificationBadge status={claim.verificationStatus} />
      </div>
      <IssueBadges issues={claim.issues} />
      {flags.length > 0 && <p className="text-xs text-ink-3">Verifier notes: {flags.join("; ")}</p>}
      {claim.evidence.length > 0
        ? <div className="space-y-3">{claim.evidence.map((e, i) => <Citation key={i} url={e.url} quote={e.quote} official={isOfficial?.(e.url)} />)}</div>
        : <p className="text-xs text-ink-3">No evidence quote was recorded for this claim.</p>}
      {claim.reviews.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-ink-2">Review history ({claim.reviews.length})</summary>
          <ol className="mt-2 space-y-1.5 border-l border-line pl-3">
            {claim.reviews.map((r) => (
              <li key={r.id}>
                <span className="font-medium">{pretty(r.action)}</span> by {r.reviewer || "anonymous"} on {dateTime(r.createdAt)}
                {r.action === "edit" && <> to <ValueView field={claim.field} value={r.newValue} /></>}
                {r.note && <p className="text-ink-2">“{r.note}”</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
      {children}
    </article>
  );
}
