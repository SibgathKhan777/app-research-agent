import { type Claim } from "../lib/api";
import { FIELD_LABEL } from "../lib/schema";
import { Citation, GroundedBadge, ReviewBadge, ScoreBar, Value, VerifyBadge } from "./ui";

export function ClaimCard({ claim, children }: { claim: Claim; children?: React.ReactNode }) {
  const reviewed = ["approved", "edited", "rejected"].includes(claim.review_status);
  return (
    <article className="rounded-lg border bg-white p-4 shadow-sm" data-testid={`claim-${claim.field}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{FIELD_LABEL[claim.field] ?? claim.field}</h3>
          <div className="mt-1 text-base"><Value field={claim.field} value={claim.value} /></div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <ScoreBar score={claim.confidence_score} parts={claim.score_parts} caps={claim.score_caps} reviewed={reviewed} />
          <div className="flex flex-wrap justify-end gap-1">
            <VerifyBadge status={claim.verification_status} />
            <GroundedBadge grounded={claim.grounded} />
            <ReviewBadge status={claim.review_status} />
          </div>
        </div>
      </div>
      {!reviewed && claim.score_caps && claim.score_caps.length > 0 && (
        <p className="mt-2 text-xs text-amber-700">Capped: {claim.score_caps.join("; ")}</p>
      )}
      <div className="mt-3 space-y-2">
        {claim.evidence.length === 0
          ? <p className="text-sm text-slate-400">No source quote for this answer.</p>
          : claim.evidence.map((e, i) => <Citation key={i} url={e.url} quote={e.quote} />)}
      </div>
      {claim.reviews.length > 0 && (
        <ul className="mt-3 space-y-1 border-t pt-2 text-xs text-slate-600">
          {claim.reviews.map((r) => (
            <li key={r.id}>
              <strong>{r.action}</strong>{r.reviewer && ` by ${r.reviewer}`}
              {r.action === "edit" && <> : {JSON.stringify(r.old_value)} → {JSON.stringify(r.new_value)}</>}
              {r.note && <> — “{r.note}”</>}
            </li>
          ))}
        </ul>
      )}
      {children && <div className="mt-3 border-t pt-3">{children}</div>}
    </article>
  );
}
