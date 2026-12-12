import { CheckCheck, ClipboardCheck, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ClaimCard, ConfidenceMeter, ISSUE_LABEL, IssueBadges, ValueView } from "../components/domain";
import {
  Button, Checkbox, Dialog, EmptyState, ErrorState, FormField, LoadingRows, PageHeader, Pagination, Panel, Tabs, TabPanel, Textarea, cn,
} from "../components/ui";
import { ReviewControls } from "../components/domain/ReviewControls";
import type { ReviewActionKind, ReviewQueueQuery } from "../gql/graphql";
import { ago, dateTime, pretty } from "../lib/format";
import { officialMatcher, useUrlState } from "../lib/hooks";
import { useBulkReview, useIntegration, useOverview, useQueue, useReviewHistory } from "../lib/queries";
import { FIELD_LABEL, FIELD_ORDER } from "../lib/schema";
import { useSession } from "../lib/store";
import { FilterSelect } from "./Integrations";

type Item = ReviewQueueQuery["reviewQueue"][number];

export default function Review() {
  const [p, set] = useUrlState({ tab: "queue", field: "", issue: "", id: "", limit: "50", offset: "0" });
  const reviewer = useSession((s) => s.reviewer);
  return (
    <>
      <PageHeader title="Review queue"
        description="Claims scored below the confidence threshold wait here for a person. Decisions are stored with the reviewer, a note and the old and new value."
        actions={!reviewer ? <Link to="/settings" className="text-xs text-accent hover:underline">Set your reviewer name</Link> : <span className="text-xs text-ink-2">Reviewing as {reviewer}</span>} />
      <Tabs label="Review views" value={p.tab} onValueChange={(tab) => set({ tab })} tabs={[{ value: "queue", label: "Queue" }, { value: "history", label: "Decision history" }]}>
        <TabPanel value="queue"><Queue p={p} set={set} /></TabPanel>
        <TabPanel value="history"><HistoryTab limit={Number(p.limit)} offset={Number(p.offset)} onPage={(n) => set({ limit: String(n.limit), offset: String(n.offset) })} /></TabPanel>
      </Tabs>
    </>
  );
}

function Queue({ p, set }: { p: Record<"field" | "issue" | "id", string>; set: (x: Record<string, string>) => void }) {
  const q = useQueue();
  const threshold = useOverview().data?.threshold;
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [bulk, setBulk] = useState<ReviewActionKind | null>(null);

  const items = useMemo(() => (q.data ?? [])
    .filter((i) => !p.field || i.claim.field === p.field)
    .filter((i) => !p.issue || (p.issue === "any" ? i.claim.issues.length > 0 : i.claim.issues.includes(p.issue)))
    .sort((a, b) => (a.claim.confidenceScore ?? 0) - (b.claim.confidenceScore ?? 0)), [q.data, p.field, p.issue]);
  const selected = items.find((i) => String(i.claim.id) === p.id) ?? items[0] ?? null;
  const visibleChecked = [...checked].filter((id) => items.some((i) => i.claim.id === id));

  if (q.isError) return <ErrorState what="the review queue" error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending) return <Panel><LoadingRows rows={8} /></Panel>;
  if (!q.data.length) return <Panel><EmptyState title="Nothing waiting for review" icon={<ClipboardCheck className="size-6" />}>Every claim is either above the confidence threshold or already decided.</EmptyState></Panel>;

  const toggle = (id: number) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = items.length > 0 && items.every((i) => checked.has(i.claim.id));

  return (
    <Panel bodyClassName="p-0">
      <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-2.5">
        <FilterSelect label="Field" value={p.field} onChange={(field) => set({ field, id: "" })} options={FIELD_ORDER.map((f) => [f, FIELD_LABEL[f]])} />
        <FilterSelect label="Problem" value={p.issue} onChange={(issue) => set({ issue, id: "" })} options={[["any", "Any problem"], ...Object.entries(ISSUE_LABEL)]} />
        <span className="ml-auto flex items-center gap-2 text-xs text-ink-2">
          {visibleChecked.length > 0 ? `${visibleChecked.length} selected` : `${items.length} of ${q.data.length} claims`}
          <Button size="sm" disabled={!visibleChecked.length} icon={<CheckCheck aria-hidden className="size-3.5" />} onClick={() => setBulk("APPROVE")}>Approve selected</Button>
          <Button size="sm" variant="danger" disabled={!visibleChecked.length} icon={<XCircle aria-hidden className="size-3.5" />} onClick={() => setBulk("REJECT")}>Reject selected</Button>
        </span>
      </div>
      <div className="grid min-h-[36rem] lg:grid-cols-[minmax(0,24rem)_1fr]">
        <div className="border-b border-line lg:border-r lg:border-b-0">
          <div className="border-b border-line px-3 py-1.5">
            <Checkbox label="Select all shown" checked={all} onChange={(e) => setChecked(e.target.checked ? new Set(items.map((i) => i.claim.id)) : new Set())} />
          </div>
          <ul aria-label="Claims waiting for review" className="max-h-[44rem] divide-y divide-line overflow-auto">
            {items.map((i) => (
              <li key={i.claim.id} className={cn("flex items-start gap-2 px-3 py-2.5", selected?.claim.id === i.claim.id && "bg-accent-soft")}>
                <Checkbox aria-label={`Select ${i.appName} ${FIELD_LABEL[i.claim.field]}`} checked={checked.has(i.claim.id)} onChange={() => toggle(i.claim.id)} className="mt-1" />
                <button type="button" onClick={() => set({ id: String(i.claim.id) })} aria-current={selected?.claim.id === i.claim.id || undefined} className="min-w-0 flex-1 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{i.appName}</span>
                    <ConfidenceMeter score={i.claim.confidenceScore} compact threshold={threshold} />
                  </span>
                  <span className="block text-xs text-ink-2">{FIELD_LABEL[i.claim.field] ?? i.claim.field}: <ValueView field={i.claim.field} value={i.claim.value} /></span>
                  {i.claim.issues.length > 0 && <span className="mt-1 block"><IssueBadges issues={i.claim.issues} /></span>}
                </button>
              </li>
            ))}
            {!items.length && <li className="px-3 py-6 text-sm text-ink-3">No queued claim matches these filters.</li>}
          </ul>
        </div>
        <div className="min-w-0 p-5">{selected ? <Inspect item={selected} threshold={threshold} /> : null}</div>
      </div>
      <BulkDialog action={bulk} ids={visibleChecked} onClose={(done) => { setBulk(null); if (done) setChecked(new Set()); }} />
    </Panel>
  );
}

/** One claim in full, next to the app's other answers so contradictions can be checked in place. */
function Inspect({ item, threshold }: { item: Item; threshold?: number }) {
  const app = useIntegration(item.appSlug);
  const isOfficial = officialMatcher(app.data?.domains ?? []);
  const others = (app.data?.claims ?? []).filter((c) => c.id !== item.claim.id);
  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-2">
        <h2 className="text-base font-semibold">{item.appName}</h2>
        <Link to={`/integrations/${item.appSlug}`} className="text-xs text-accent hover:underline">Open app</Link>
      </header>
      <ClaimCard claim={item.claim} isOfficial={isOfficial} threshold={threshold} className="py-0" headingLevel={3}>
        <ReviewControls key={item.claim.id} claimId={item.claim.id} field={item.claim.field} value={item.claim.value} />
      </ClaimCard>
      <section aria-labelledby="ctx" className="border-t border-line pt-4">
        <h3 id="ctx" className="mb-1 text-sm font-medium">Other answers for {item.appName}</h3>
        <p className="mb-2 text-xs text-ink-3">For checking contradictions: a claim flagged “contradicts another field” conflicts with one of these.</p>
        {app.isPending ? <LoadingRows rows={4} cols={2} /> : (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {others.map((c) => (
              <div key={c.id} className="min-w-0">
                <dt className="text-xs text-ink-2">{FIELD_LABEL[c.field] ?? c.field}{c.reviewStatus === "pending" && <span className="text-warn"> (also queued)</span>}</dt>
                <dd className="truncate"><ValueView field={c.field} value={c.value} /></dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}

function BulkDialog({ action, ids, onClose }: { action: ReviewActionKind | null; ids: number[]; onClose: (done: boolean) => void }) {
  const bulk = useBulkReview();
  const [note, setNote] = useState("");
  const verb = action === "APPROVE" ? "Approve" : "Reject";
  return (
    <Dialog open={!!action} onOpenChange={(o) => !o && onClose(false)} title={`${verb} ${ids.length} claim(s)?`}
      description={action === "APPROVE" ? "Each claim keeps its current value and leaves the queue." : "Each claim is marked wrong and leaves the queue. Its value is kept for the record."}
      footer={<>
        <Button variant="ghost" onClick={() => onClose(false)}>Cancel</Button>
        <Button variant={action === "REJECT" ? "danger" : "primary"} loading={bulk.isPending}
          onClick={() => action && bulk.mutate({ ids, action, note }, { onSuccess: () => { setNote(""); onClose(true); } })}>{verb} {ids.length}</Button>
      </>}>
      <FormField label="Note saved with every decision (optional)" htmlFor="bulk-note">
        <Textarea id="bulk-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </FormField>
    </Dialog>
  );
}

function HistoryTab({ limit, offset, onPage }: { limit: number; offset: number; onPage: (n: { limit: number; offset: number }) => void }) {
  const q = useReviewHistory(limit, offset);
  if (q.isError) return <ErrorState what="review history" error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending) return <Panel><LoadingRows rows={6} /></Panel>;
  if (!q.data.total) return <Panel><EmptyState title="No decisions yet">Approve, edit or reject a claim in the queue and it will be recorded here.</EmptyState></Panel>;
  return (
    <Panel bodyClassName="p-0">
      <table className="w-full text-sm">
        <caption className="sr-only">Review decisions, newest first</caption>
        <thead><tr className="text-left text-xs text-ink-2">{["When", "App", "Field", "Decision", "Change", "Reviewer", "Note"].map((h) =>
          <th key={h} scope="col" className="border-b border-line px-4 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{q.data.items.map((r) => (
          <tr key={r.id} className="align-top hover:bg-surface-2">
            <td className="border-b border-line px-4 py-2 text-ink-2" title={dateTime(r.createdAt)}>{ago(r.createdAt)}</td>
            <td className="border-b border-line px-4 py-2"><Link className="hover:underline" to={`/integrations/${r.appSlug}`}>{r.appName}</Link></td>
            <td className="border-b border-line px-4 py-2 text-ink-2">{FIELD_LABEL[r.field] ?? r.field}</td>
            <td className="border-b border-line px-4 py-2">{pretty(r.action)}</td>
            <td className="border-b border-line px-4 py-2 text-ink-2">{r.action === "edit"
              ? <><s className="text-ink-3"><ValueView field={r.field} value={r.oldValue} /></s> to <ValueView field={r.field} value={r.newValue} /></>
              : <ValueView field={r.field} value={r.oldValue} />}</td>
            <td className="border-b border-line px-4 py-2 text-ink-2">{r.reviewer || "anonymous"}</td>
            <td className="border-b border-line px-4 py-2 text-ink-2">{r.note}</td>
          </tr>
        ))}</tbody>
      </table>
      <Pagination total={q.data.total} limit={limit} offset={offset} onChange={onPage} />
    </Panel>
  );
}
