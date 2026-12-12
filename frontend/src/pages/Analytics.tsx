import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BarList, ChartFrame, DurationChart, Heatmap, Histogram, StackedBars } from "../components/charts";
import { Badge, ErrorState, Input, PageHeader, Panel, Skeleton, Stat, StatRow, Tabs, TabPanel } from "../components/ui";
import type { Analytics as A, Bucket, Rate } from "../lib/api";
import { num, pct, pretty, secs } from "../lib/format";
import { useUrlState } from "../lib/hooks";
import { useAnalytics, useCategories, useMetrics, useOverview } from "../lib/queries";
import { FIELD_LABEL, OPTIONS } from "../lib/schema";
import { FilterSelect } from "./Integrations";

const bucketCols = (label: string) => [
  { key: "k", label, value: (b: Bucket) => pretty(b.key) }, { key: "n", label: "Apps", value: (b: Bucket) => b.count, numeric: true },
];

export default function Analytics() {
  const [p, set] = useUrlState({ tab: "catalogue", category: "", since: "", until: "" });
  const cats = useCategories();
  const q = useAnalytics({ category: p.category || undefined, since: p.since ? `${p.since}T00:00:00` : undefined, until: p.until ? `${p.until}T23:59:59` : undefined });
  const threshold = useOverview().data?.threshold ?? 0.75;

  return (
    <>
      <PageHeader title="Analytics" description="Distributions over the current claims, verification quality, run performance, and accuracy against a hand-labelled sample." />
      <div className="mb-4 flex flex-wrap items-end gap-3" role="group" aria-label="Analytics filters">
        <FilterSelect label="Category" value={p.category} onChange={(category) => set({ category })} options={(cats.data ?? []).map((c) => [c.category, c.category])} />
        <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">Runs and reviews from
          <Input type="date" value={p.since} max={p.until || undefined} onChange={(e) => set({ since: e.target.value })} className="w-40" />
        </label>
        <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">to
          <Input type="date" value={p.until} min={p.since || undefined} onChange={(e) => set({ until: e.target.value })} className="w-40" />
        </label>
        <p className="pb-2 text-xs text-ink-3">The date range narrows runs and review decisions; claim distributions always show the current answers.</p>
      </div>
      <Tabs label="Analytics views" value={p.tab} onValueChange={(tab) => set({ tab })} tabs={[
        { value: "catalogue", label: "Catalogue" }, { value: "quality", label: "Verification quality" },
        { value: "runs", label: "Runs" }, { value: "evaluation", label: "Evaluation" },
      ]}>
        {q.isError ? <div className="pt-4"><ErrorState what="analytics" error={q.error} onRetry={() => q.refetch()} /></div> : !q.data ? (
          <div className="grid gap-5 pt-4 lg:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
        ) : (
          <>
            <TabPanel value="catalogue"><Catalogue a={q.data} /></TabPanel>
            <TabPanel value="quality"><Quality a={q.data} threshold={threshold} /></TabPanel>
            <TabPanel value="runs"><Runs a={q.data} /></TabPanel>
          </>
        )}
        <TabPanel value="evaluation"><Evaluation /></TabPanel>
      </Tabs>
    </>
  );
}

function Catalogue({ a }: { a: A }) {
  const nav = useNavigate();
  const to = (k: string, v: string) => nav(`/integrations?${k}=${encodeURIComponent(v)}`);
  const tiers = OPTIONS.access_tier.filter((t) => a.auth_by_tier.some((c) => c.tier === t));
  const auths = OPTIONS.auth_methods.filter((m) => a.auth_by_tier.some((c) => c.auth === m));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <ChartFrame id="auth" title="Authentication methods" description="An app can support several. Select a bar to list the apps."
        rows={a.auth_methods} columns={bucketCols("Method")}>
        <BarList label="Apps by auth method" items={a.auth_methods} total={a.apps} onSelect={(v) => to("authMethod", v)} />
      </ChartFrame>
      <ChartFrame id="tier" title="Access tier" description="How a developer gets API access." rows={a.access_tier} columns={bucketCols("Tier")}>
        <BarList label="Apps by access tier" items={a.access_tier} total={a.apps} onSelect={(v) => to("accessTier", v)} />
      </ChartFrame>
      <div className="lg:col-span-2">
        <ChartFrame id="heat" title="Auth method by access tier" description="Apps counted once per auth method they support. Select a cell to list those apps."
          rows={a.auth_by_tier} columns={[{ key: "a", label: "Auth", value: (r) => pretty(r.auth) }, { key: "t", label: "Tier", value: (r) => pretty(r.tier) },
            { key: "n", label: "Apps", value: (r) => r.count, numeric: true }]}>
          <Heatmap rowLabel="auth method" colLabel="access tier" rows={auths} cols={tiers}
            cells={a.auth_by_tier.map((c) => ({ row: c.auth, col: c.tier, count: c.count }))}
            onSelect={(r, c) => nav(`/integrations?authMethod=${r}&accessTier=${c}`)} />
        </ChartFrame>
      </div>
      <div className="lg:col-span-2">
        <ChartFrame id="bycat" title="Buildability by category" description="Select a segment to list those apps."
          rows={a.by_category} columns={[{ key: "c", label: "Category", value: (r) => r.category },
            ...OPTIONS.buildability.map((b) => ({ key: b, label: pretty(b), value: (r: A["by_category"][number]) => Number(r[b] ?? 0), numeric: true }))]}>
          <StackedBars label="Buildability by category"
            segments={[
              { key: "ready", label: "Ready", color: "var(--good)", icon: <CheckCircle2 aria-hidden className="size-3 text-good" /> },
              { key: "ready_with_friction", label: "Ready with friction", color: "var(--warn)", icon: <AlertTriangle aria-hidden className="size-3 text-warn" /> },
              { key: "blocked", label: "Blocked", color: "var(--bad)", icon: <XCircle aria-hidden className="size-3 text-bad" /> },
            ]}
            rows={a.by_category.map((c) => ({ label: c.category, id: c.category, total: c.apps,
              values: Object.fromEntries(OPTIONS.buildability.map((b) => [b, Number(c[b] ?? 0)])) }))}
            onSelect={(cat, b) => nav(`/integrations?category=${encodeURIComponent(cat)}&buildability=${b}`)} />
        </ChartFrame>
      </div>
      <ChartFrame id="blocker" title="Main blocker" rows={a.main_blocker} columns={bucketCols("Blocker")}>
        <BarList label="Apps by main blocker" items={a.main_blocker} total={a.apps} color="var(--series-2)" />
      </ChartFrame>
      <ChartFrame id="styles" title="API styles" rows={a.api_styles} columns={bucketCols("Style")}>
        <BarList label="Apps by API style" items={a.api_styles} total={a.apps} onSelect={(v) => nav(`/integrations?apiStyle=${v}`)} />
      </ChartFrame>
    </div>
  );
}

function Quality({ a, threshold }: { a: A; threshold: number }) {
  const nav = useNavigate();
  const g = a.grounding;
  const statuses = ["none", "pending", "approved", "edited", "rejected"];
  return (
    <div className="space-y-5">
      <StatRow>
        <Stat label="Grounded claims" value={num(g.grounded)} sub="quote found on the cited page" />
        <Stat label="Not grounded" value={num(g.not_grounded)} tone={g.not_grounded ? "bad" : undefined} sub="quote missing from the page" />
        <Stat label="Grounding unchecked" value={num(g.unchecked)} sub="no quote to check, or not run" />
        <Stat label="Review decisions" value={num(a.reviews.total)} sub={a.reviews.by_reviewer.length ? `${a.reviews.by_reviewer.length} reviewer(s)` : "none yet"} />
      </StatRow>
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartFrame id="hist" title="Confidence distribution" description={`Claims left of the dashed line (${threshold}) go to the review queue.`}
          rows={a.confidence_histogram} columns={[{ key: "r", label: "Range", value: (b) => `${b.lo.toFixed(1)}–${b.hi.toFixed(1)}` }, { key: "n", label: "Claims", value: (b) => b.count, numeric: true }]}>
          <Histogram bins={a.confidence_histogram} threshold={threshold} />
        </ChartFrame>
        <ChartFrame id="verif" title="Verification outcome" rows={a.verification} columns={bucketCols("Outcome")}>
          <BarList label="Claims by verification outcome" items={a.verification} color="var(--series-2)" />
        </ChartFrame>
      </div>
      <ChartFrame id="byfield" title="Review status by field" description="Where the agent is least sure. Select a segment to open that evidence."
        rows={a.by_field} columns={[{ key: "f", label: "Field", value: (r) => FIELD_LABEL[r.field] ?? r.field },
          ...statuses.map((s) => ({ key: s, label: pretty(s), value: (r: A["by_field"][number]) => Number(r[s] ?? 0), numeric: true })),
          { key: "gf", label: "Not grounded", value: (r) => Number(r.grounded_false ?? 0), numeric: true }]}>
        <StackedBars label="Review status by field"
          segments={[
            { key: "none", label: "Auto-accepted", color: "var(--series-1)" }, { key: "pending", label: "Needs review", color: "var(--series-2)" },
            { key: "approved", label: "Approved", color: "var(--series-3)" }, { key: "edited", label: "Edited", color: "var(--series-4)" },
            { key: "rejected", label: "Rejected", color: "var(--series-5)" },
          ]}
          rows={a.by_field.map((r) => ({ label: FIELD_LABEL[r.field] ?? r.field, id: r.field, total: r.total,
            values: Object.fromEntries(statuses.map((s) => [s, Number(r[s] ?? 0)])) }))}
          onSelect={(field, s) => nav(`/evidence?field=${field}&reviewStatus=${s}`)} />
      </ChartFrame>
    </div>
  );
}

function Runs({ a }: { a: A }) {
  return (
    <div className="space-y-5">
      <StatRow>
        {a.runs.by_pass.slice(0, 4).map((p) => (
          <Stat key={p.pass} label={`${pretty(p.pass)} runs`} value={num(p.runs)} sub={`${p.done} done, ${p.failed} failed`} tone={p.failed ? "warn" : undefined} />
        ))}
      </StatRow>
      <ChartFrame id="dur" title="Run duration" description="Wall-clock seconds per run, grouped in bins. Hover a bar for counts."
        rows={a.runs.durations} columns={[{ key: "a", label: "App", value: (r) => r.app }, { key: "p", label: "Pass", value: (r) => r.pass },
          { key: "s", label: "Seconds", value: (r) => r.seconds.toFixed(1), numeric: true }]}>
        <DurationChart passes={a.runs.by_pass.map((p) => ({ pass: p.pass, seconds: p.seconds }))} />
      </ChartFrame>
    </div>
  );
}

function RateCell({ r }: { r: Rate }) {
  return <span className="tabular">{pct(r.rate)} <span className="text-ink-3">({r.k}/{r.n}{r.ci95 ? `, 95% CI ${pct(r.ci95[0], 0)}–${pct(r.ci95[1], 0)}` : ""})</span></span>;
}

function Evaluation() {
  const m = useMetrics();
  if (m.isError) return <ErrorState what="evaluation metrics" error={m.error} onRetry={() => m.refetch()} />;
  if (!m.data) return <Skeleton className="h-64 w-full" />;
  const d = m.data;
  return (
    <div className="space-y-5">
      <Panel id="sample" title="Hand-labelled sample" description={`${d.labelled_sample.apps} apps, ${d.labelled_sample.fields} fields, labelled by ${d.labelled_sample.labeller}. Small sample: read the intervals, not just the point estimates.`}>
        <dl className="grid gap-4 sm:grid-cols-3 text-sm">
          <div><dt className="text-xs text-ink-2">Field accuracy</dt><dd className="mt-1"><RateCell r={d.accuracy.overall} /></dd></div>
          <div><dt className="text-xs text-ink-2">Grounded (current pass)</dt><dd className="mt-1"><RateCell r={d.grounding.current} /></dd></div>
          <div><dt className="text-xs text-ink-2">Routed to review</dt><dd className="mt-1"><RateCell r={d.review.routed_to_review} /></dd></div>
          <div><dt className="text-xs text-ink-2">Calibration (ECE, lower is better)</dt><dd className="tabular mt-1">{d.calibration.ece?.toFixed(3) ?? "n/a"}</dd></div>
          <div><dt className="text-xs text-ink-2">Brier score</dt><dd className="tabular mt-1">{d.calibration.brier?.toFixed(3) ?? "n/a"}</dd></div>
          <div><dt className="text-xs text-ink-2">AUROC (score separates right from wrong)</dt><dd className="tabular mt-1">{d.calibration.auroc?.toFixed(3) ?? "n/a"}</dd></div>
        </dl>
      </Panel>
      <ChartFrame id="perfield" title="Accuracy by field" rows={Object.entries(d.accuracy.per_field)}
        columns={[{ key: "f", label: "Field", value: ([f]) => FIELD_LABEL[f] ?? f }, { key: "r", label: "Accuracy", value: ([, r]) => <RateCell r={r} />, numeric: true }]}>
        <ul className="space-y-1.5">
          {Object.entries(d.accuracy.per_field).map(([f, r]) => (
            <li key={f} className="grid grid-cols-[10rem_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate text-xs text-ink-2">{FIELD_LABEL[f] ?? f}</span>
              <span className="relative h-3 rounded-full bg-surface-2">
                {r.ci95 && <span aria-hidden className="absolute inset-y-0 rounded-full bg-[var(--seq-2)]" style={{ left: `${r.ci95[0] * 100}%`, width: `${(r.ci95[1] - r.ci95[0]) * 100}%` }} />}
                {r.rate !== null && <span aria-hidden className="absolute -top-0.5 -bottom-0.5 w-1 rounded bg-[var(--series-1)]" style={{ left: `calc(${r.rate * 100}% - 2px)` }} />}
              </span>
              <span className="tabular text-xs">{pct(r.rate, 0)} <span className="text-ink-3">n={r.n}</span></span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-3">The marker is the measured accuracy; the shaded band is its 95% interval.</p>
      </ChartFrame>
      {d.caveats.length > 0 && (
        <Panel id="caveats" title="Caveats">
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">{d.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
        </Panel>
      )}
      <p className="text-xs text-ink-3"><Badge>Source</Badge> GET /metrics, computed from data/labels against the stored claims. Median run {secs(d.latency.median_s)}.</p>
    </div>
  );
}
