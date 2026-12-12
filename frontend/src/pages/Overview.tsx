import { ArrowUpRight, FlaskConical } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { BarList } from "../components/charts/BarList";
import { ChartFrame } from "../components/charts/ChartFrame";

// Recharts is the heaviest dependency; load it after the numbers are on screen.
const ActivityChart = lazy(() => import("../components/charts/ActivityChart").then((m) => ({ default: m.ActivityChart })));
import { RunStatusBadge } from "../components/domain/badges";
import { Button, ErrorState, LoadingRows, PageHeader, Panel, Skeleton, Stat, StatRow } from "../components/ui";
import { ago, num, pct, pretty, secs } from "../lib/format";
import { useOverview, useRuns } from "../lib/queries";

export default function Overview() {
  const q = useOverview();
  const runs = useRuns({ limit: 6, offset: 0 });
  const nav = useNavigate();

  if (q.isError) return <><PageHeader title="Overview" /><ErrorState what="the overview" error={q.error} onRetry={() => q.refetch()} /></>;
  const o = q.data;

  return (
    <>
      <PageHeader title="Overview"
        description="What the research engine has found across the catalogue, and what still needs a person. Every figure is computed from the stored runs, claims and evidence."
        actions={<Link to="/workspace"><Button variant="primary" icon={<FlaskConical aria-hidden className="size-4" />}>Research an app</Button></Link>} />

      {!o ? <OverviewSkeleton /> : (
        <div className="space-y-5">
          <StatRow>
            <Stat label="Apps researched" value={num(o.apps)} sub={`${o.categories} categories`} />
            <Stat label="Claims waiting for review" value={<Link className="hover:underline" to="/review">{num(o.claims.pending_review)}</Link>}
              sub={`below the ${o.threshold} confidence threshold`} tone={o.claims.pending_review ? "warn" : undefined} />
            <Stat label="Claims failing a check" value={<Link className="hover:underline" to="/evidence?issue=any">{num(o.claims.failed_verification)}</Link>}
              sub={`of ${num(o.claims.current)} current claims`} tone={o.claims.failed_verification ? "bad" : undefined} />
            <Stat label="Research runs" value={num(o.runs.total)}
              sub={o.runs.active ? `${o.runs.active} running now` : `${pct(o.runs.completion_rate, 0)} completed`} />
          </StatRow>

          <div className="grid gap-5 lg:grid-cols-3">
            <Panel id="build" title="Can an agent build on it?" description="Buildability verdict per app. Select one to list those apps." className="lg:col-span-1">
              <BarList label="Apps by buildability" total={o.apps}
                items={o.buildability.map((b) => ({ key: b.key, count: b.count }))}
                onSelect={(k) => nav(`/integrations?buildability=${k}`)} />
            </Panel>
            <Panel id="mcp" title="MCP: what the agent claims vs. the registry" className="lg:col-span-2"
              description="The registry lists a server; it does not prove the server runs. Nothing here was installed or executed.">
              <dl className="grid gap-4 sm:grid-cols-3">
                <McpFigure label="Apps the agent says have an official MCP" value={o.mcp.agent_says_official} of={o.apps} />
                <McpFigure label="Apps with an official registry listing" value={o.mcp.apps_with_official} of={o.apps}
                  sub={`${o.mcp.official_servers} servers`} to="/mcp?kind=official" />
                <McpFigure label="Apps with community listings only or as well" value={o.mcp.apps_with_community} of={o.apps}
                  sub={`${o.mcp.community_servers} servers`} to="/mcp?kind=community" />
              </dl>
              {o.mcp.agent_says_official > o.mcp.apps_with_official && (
                <p className="mt-4 border-t border-line pt-3 text-sm text-ink-2">
                  The agent claims an official MCP server for {o.mcp.agent_says_official - o.mcp.apps_with_official} more apps than
                  the registry confirms. Those claims are where review time is best spent.{" "}
                  <Link to="/integrations?officialMcp=true&mcp=none" className="text-accent underline underline-offset-2">See them</Link>
                </p>
              )}
            </Panel>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ChartFrame id="activity" title="Activity by day" rows={o.activity}
                description="Runs started and review decisions, by date. Imported batch results carry the date they were imported."
                columns={[{ key: "d", label: "Date", value: (r) => r.date }, { key: "r", label: "Runs", value: (r) => r.runs, numeric: true },
                  { key: "f", label: "Failed", value: (r) => r.failed, numeric: true }, { key: "v", label: "Reviews", value: (r) => r.reviews, numeric: true }]}>
                <Suspense fallback={<Skeleton className="h-[248px] w-full" />}><ActivityChart days={o.activity} /></Suspense>
              </ChartFrame>
            </div>
            <Panel id="verif" title="Verification outcomes" description="What the verification pass did to each current claim.">
              <BarList label="Claims by verification outcome" total={o.claims.current} color="var(--series-2)"
                items={Object.entries(o.claims.by_verification).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)} />
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
                <div><dt className="text-xs text-ink-2">Evidence quotes</dt><dd className="tabular font-medium">{num(o.evidence.total)}</dd></div>
                <div><dt className="text-xs text-ink-2">On grounded claims</dt><dd className="tabular font-medium">{num(o.evidence.on_grounded_claims)}</dd></div>
                <div><dt className="text-xs text-ink-2">Median run</dt><dd className="tabular font-medium">{secs(o.duration.median_s)}</dd></div>
                <div><dt className="text-xs text-ink-2">90th percentile run</dt><dd className="tabular font-medium">{secs(o.duration.p90_s)}</dd></div>
              </dl>
            </Panel>
          </div>

          <Panel id="recent" title="Latest runs" bodyClassName="p-0"
            actions={<Link to="/history" className="inline-flex items-center gap-1 text-xs text-accent hover:underline">All runs<ArrowUpRight aria-hidden className="size-3" /></Link>}>
            {runs.isPending ? <LoadingRows rows={4} /> : runs.isError ? <div className="p-4"><ErrorState what="runs" error={runs.error} /></div> : (
              <table className="w-full text-sm">
                <caption className="sr-only">Latest research runs</caption>
                <thead><tr className="text-left text-xs text-ink-2">
                  {["App", "Pass", "Status", "Duration", "Started"].map((h) => <th key={h} scope="col" className="border-b border-line px-4 py-2 font-medium">{h}</th>)}
                </tr></thead>
                <tbody>
                  {runs.data.items.map((r) => (
                    <tr key={r.id} className="hover:bg-surface-2">
                      <td className="border-b border-line px-4 py-2"><Link to={`/workspace?run=${r.id}`} className="font-medium hover:underline">{r.app_name ?? r.app_slug}</Link></td>
                      <td className="border-b border-line px-4 py-2 text-ink-2">{pretty(r.pass_name)}</td>
                      <td className="border-b border-line px-4 py-2"><RunStatusBadge status={r.status} /></td>
                      <td className="tabular border-b border-line px-4 py-2 text-ink-2">{secs(r.seconds)}</td>
                      <td className="border-b border-line px-4 py-2 text-ink-2">{ago(r.started_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

function McpFigure({ label, value, of, sub, to }: { label: string; value: number; of: number; sub?: string; to?: string }) {
  const v = <span className="tabular text-2xl font-semibold tracking-tight">{value}</span>;
  return (
    <div>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="mt-1">{to ? <Link to={to} className="hover:underline">{v}</Link> : v}<span className="text-sm text-ink-3"> / {of}</span></dd>
      <dd className="mt-1.5 h-1.5 rounded-full bg-surface-2"><span className="block h-full rounded-full bg-[var(--series-1)]" style={{ width: `${(value / Math.max(1, of)) * 100}%` }} /></dd>
      {sub && <dd className="mt-1 text-xs text-ink-3">{sub}</dd>}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading overview">
      <Skeleton className="h-24 w-full" />
      <div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-56" /><Skeleton className="h-56 lg:col-span-2" /></div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
