import { AlertTriangle, ArrowUpRight, Search } from "lucide-react";
import { Link } from "react-router-dom";
import {
  Citation, ConfidenceMeter, GroundedBadge, ISSUE_LABEL, IssueBadges, ReviewBadge, ReviewControls, ValueView, VerificationBadge,
} from "../components/domain";
import { Badge, EmptyState, ErrorState, Input, LoadingRows, PageHeader, Pagination, Panel, cn } from "../components/ui";
import type { EvidenceQuery } from "../gql/graphql";
import { hostOf, pretty } from "../lib/format";
import { useDebouncedParam, useUrlState } from "../lib/hooks";
import { useEvidence } from "../lib/queries";
import { FIELD_LABEL, FIELD_ORDER } from "../lib/schema";
import { FilterSelect } from "./Integrations";

type Item = EvidenceQuery["evidence"]["items"][number];

const ISSUE_HELP: Record<string, string> = {
  failed_grounding: "The quote could not be found on the page it cites, so the claim has no verified source.",
  unsupported: "The quote was found but does not mention what the claim asserts.",
  second_model_disagrees: "A second model, reading the same pages, gave a different answer.",
  contradicts_other_field: "The answer is inconsistent with another field for the same app (for example a free tier that requires sales).",
  conflicts_with_registry: "The MCP registry says otherwise about an official server.",
};

export default function Evidence() {
  const [p, set] = useUrlState({ q: "", app: "", field: "", grounded: "", official: "", issue: "", reviewStatus: "", id: "", limit: "50", offset: "0" });
  const [text, setText] = useDebouncedParam(p.q, (q) => set({ q }));
  const filter = {
    q: p.q || null, app: p.app || null, field: p.field || null, grounded: p.grounded || null, issue: p.issue || null,
    reviewStatus: p.reviewStatus || null, official: p.official === "true" ? true : p.official === "false" ? false : null,
  };
  const limit = Number(p.limit), offset = Number(p.offset);
  const q = useEvidence(filter, limit, offset);
  const selected = q.data?.items.find((i) => String(i.id) === p.id) ?? q.data?.items[0] ?? null;

  return (
    <>
      <PageHeader title="Evidence explorer"
        description="Every quote the agent relied on, with the claim it supports and how verification judged it. Claims with problems carry a red marker." />
      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-2.5" role="search" aria-label="Filter evidence">
          <label className="relative">
            <span className="sr-only">Search quotes</span>
            <Search aria-hidden className="pointer-events-none absolute top-2 left-2 size-4 text-ink-3" />
            <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search quotes" className="w-56 pl-7" />
          </label>
          <FilterSelect label="Field" value={p.field} onChange={(field) => set({ field, id: "" })} options={FIELD_ORDER.map((f) => [f, FIELD_LABEL[f]])} />
          <FilterSelect label="Problem" value={p.issue} onChange={(issue) => set({ issue, id: "" })}
            options={[["any", "Any problem"], ...Object.entries(ISSUE_LABEL)]} />
          <FilterSelect label="Grounding" value={p.grounded} onChange={(grounded) => set({ grounded, id: "" })}
            options={[["true", "Grounded"], ["false", "Not grounded"], ["unchecked", "Unchecked"]]} />
          <FilterSelect label="Source" value={p.official} onChange={(official) => set({ official, id: "" })}
            options={[["true", "App's own domain"], ["false", "Third-party"]]} />
          <FilterSelect label="Review" value={p.reviewStatus} onChange={(reviewStatus) => set({ reviewStatus, id: "" })}
            options={[["pending", "Needs review"], ["approved", "Approved"], ["edited", "Edited"], ["rejected", "Rejected"], ["none", "Auto-accepted"]]} />
          {p.app && <Badge tone="accent">App: {p.app} <button type="button" aria-label="Clear app filter" onClick={() => set({ app: "" })}>×</button></Badge>}
        </div>
        {q.isError ? <div className="p-4"><ErrorState what="evidence" error={q.error} onRetry={() => q.refetch()} /></div>
          : q.isPending ? <LoadingRows rows={10} cols={3} /> : q.data.items.length === 0
          ? <EmptyState title="No evidence matches these filters">Clear a filter to widen the search.</EmptyState> : (
          <div className="grid min-h-[36rem] lg:grid-cols-[minmax(0,26rem)_1fr]">
            <div className="flex min-h-0 flex-col border-b border-line lg:border-r lg:border-b-0">
              <ul aria-label="Evidence quotes" className={cn("max-h-[44rem] flex-1 divide-y divide-line overflow-auto", q.isFetching && "opacity-70")}>
                {q.data.items.map((e) => <EvidenceRow key={e.id} e={e} active={selected?.id === e.id} onSelect={() => set({ id: String(e.id), offset: p.offset })} />)}
              </ul>
              <div className="border-t border-line">
                <Pagination total={q.data.total} limit={limit} offset={offset} onChange={(n) => set({ limit: String(n.limit), offset: String(n.offset) })} />
              </div>
            </div>
            <div className="min-w-0 p-5" aria-live="polite">{selected && <Inspector e={selected} />}</div>
          </div>
        )}
      </Panel>
    </>
  );
}

function EvidenceRow({ e, active, onSelect }: { e: Item; active: boolean; onSelect: () => void }) {
  return (
    <li>
      <button type="button" onClick={onSelect} aria-current={active || undefined}
        className={cn("block w-full px-3 py-2.5 text-left hover:bg-surface-2", active && "bg-accent-soft hover:bg-accent-soft")}>
        <span className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-medium">{e.appName} <span className="font-normal text-ink-2">{FIELD_LABEL[e.field] ?? e.field}</span></span>
          {e.issues.length > 0 && <span className="inline-flex shrink-0 items-center gap-1 text-bad"><AlertTriangle aria-hidden className="size-3" />{e.issues.length} problem{e.issues.length > 1 ? "s" : ""}</span>}
        </span>
        <span className="mt-1 line-clamp-2 font-serif text-sm text-ink">{e.quote}</span>
        <span className="mt-1 flex items-center gap-2 text-xs text-ink-3">
          <span className="truncate">{hostOf(e.url)}</span>
          {e.official === true && <span className="text-accent">official</span>}
          {e.grounded === false && <span className="text-bad">not grounded</span>}
        </span>
      </button>
    </li>
  );
}

function Inspector({ e }: { e: Item }) {
  return (
    <article className="space-y-5" aria-labelledby="ev-title">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="ev-title" className="text-base font-semibold">{e.appName}: {FIELD_LABEL[e.field] ?? pretty(e.field)}</h2>
          <p className="mt-1 text-sm"><ValueView field={e.field} value={e.value} /></p>
        </div>
        <Link to={`/integrations/${e.appSlug}`} className="inline-flex items-center gap-1 text-xs text-accent hover:underline">Open app<ArrowUpRight aria-hidden className="size-3" /></Link>
      </header>
      <Citation url={e.url} quote={e.quote} official={e.official} />
      <div className="flex flex-wrap items-center gap-2">
        <ConfidenceMeter score={e.confidenceScore} parts={e.scoreParts} caps={e.scoreCaps} />
        <GroundedBadge grounded={e.grounded} /><VerificationBadge status={e.verificationStatus} /><ReviewBadge status={e.reviewStatus} />
      </div>
      {e.issues.length > 0 ? (
        <section aria-labelledby="ev-issues" className="rounded-md border border-bad/30 bg-bad-soft/60 p-3">
          <h3 id="ev-issues" className="mb-2 text-sm font-medium">Why this claim is in doubt</h3>
          <IssueBadges issues={e.issues} />
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{e.issues.map((i) => <li key={i}>{ISSUE_HELP[i] ?? pretty(i)}</li>)}</ul>
        </section>
      ) : <p className="text-sm text-ink-2">No verification check raised a problem with this claim.</p>}
      {e.flags.length > 0 && <p className="text-xs text-ink-3">Verifier notes: {e.flags.join("; ")}</p>}
      {e.reviewStatus === "pending" && (
        <section aria-labelledby="ev-review" className="border-t border-line pt-4">
          <h3 id="ev-review" className="mb-2 text-sm font-medium">Review this claim</h3>
          <ReviewControls claimId={e.claimId} field={e.field} value={e.value} />
        </section>
      )}
    </article>
  );
}
