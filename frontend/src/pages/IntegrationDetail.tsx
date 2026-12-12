import { ArrowLeft, ExternalLink, GitCompareArrows, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { BuildabilityBadge, ClaimCard, McpKindBadge, ReviewControls, RunStatusBadge } from "../components/domain";
import { Badge, Button, EmptyState, ErrorState, LoadingRows, PageHeader, Panel, Tabs, TabPanel } from "../components/ui";
import { ago, dateTime, hostOf, pretty, safeHref, secs } from "../lib/format";
import { officialMatcher } from "../lib/hooks";
import { useIntegration } from "../lib/queries";
import { FIELD_ORDER } from "../lib/schema";
import { MAX_COMPARE, useSession } from "../lib/store";

export default function IntegrationDetail() {
  const { slug = "" } = useParams();
  const q = useIntegration(slug);
  const [tab, setTab] = useState("claims");
  const compare = useSession((s) => s.compare);
  const toggle = useSession((s) => s.toggleCompare);

  if (q.isPending) return <><PageHeader title="Loading" /><Panel><LoadingRows rows={8} /></Panel></>;
  if (q.isError) return <><PageHeader title="Integration" /><ErrorState what="this integration" error={q.error} onRetry={() => q.refetch()} /></>;
  const a = q.data;
  if (!a) return <><PageHeader title="Not found" /><EmptyState title={`No app called “${slug}”`} action={<Link to="/integrations" className="text-accent hover:underline">Back to integrations</Link>} /></>;

  const isOfficial = officialMatcher(a.domains);
  const claims = [...a.claims].sort((x, y) => FIELD_ORDER.indexOf(x.field as never) - FIELD_ORDER.indexOf(y.field as never));
  const inCompare = compare.includes(a.slug);
  const docs = safeHref(a.docsUrl);

  return (
    <>
      <Link to="/integrations" className="mb-3 inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink"><ArrowLeft aria-hidden className="size-3" />Integrations</Link>
      <PageHeader title={a.name} description={a.oneLiner ?? a.hint}
        actions={<>
          <Button onClick={() => toggle(a.slug)} disabled={!inCompare && compare.length >= MAX_COMPARE} aria-pressed={inCompare}
            icon={<GitCompareArrows aria-hidden className="size-4" />}>{inCompare ? "Remove from comparison" : "Add to comparison"}</Button>
          {docs && <a href={docs} target="_blank" rel="noopener noreferrer"><Button icon={<ExternalLink aria-hidden className="size-4" />}>Docs</Button></a>}
        </>} />

      <dl className="mb-5 grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm md:grid-cols-6">
        <Fact k="Category" v={a.category} />
        <Fact k="Buildability" v={<BuildabilityBadge value={a.buildability} />} />
        <Fact k="Access tier" v={a.accessTier ? pretty(a.accessTier) : "unknown"} />
        <Fact k="Lowest / mean confidence" v={<span className="tabular">{a.minConfidence?.toFixed(2) ?? "n/a"} / {a.meanConfidence?.toFixed(2) ?? "n/a"}</span>} />
        <Fact k="Waiting for review" v={a.pendingReviews ? <Badge tone="warn">{a.pendingReviews} claim(s)</Badge> : "none"} />
        <Fact k="Domains" v={a.domains.length ? a.domains.join(", ") : "not recorded"} />
      </dl>

      <Tabs label="Integration sections" value={tab} onValueChange={setTab} tabs={[
        { value: "claims", label: `Claims (${claims.length})` },
        { value: "mcp", label: `MCP servers (${a.mcpServers.length})` },
        { value: "runs", label: `Runs (${a.runs.length})` },
      ]}>
        <TabPanel value="claims">
          <Panel bodyClassName="px-4 py-0 divide-y divide-line">
            {claims.map((c) => (
              <ClaimCard key={c.id} claim={c} isOfficial={isOfficial}>
                {c.reviewStatus === "pending" && <ReviewControls claimId={c.id} field={c.field} value={c.value} />}
              </ClaimCard>
            ))}
          </Panel>
        </TabPanel>
        <TabPanel value="mcp">
          <Panel description="Entries found in registry.modelcontextprotocol.io for this app. A listing is not proof the server runs; none was installed or executed."
            bodyClassName="p-0">
            {a.mcpServers.length === 0 ? <EmptyState title="No registry listings">The MCP registry had no entry matching this app when it was last checked.</EmptyState> : (
              <ul className="divide-y divide-line">
                {a.mcpServers.map((m) => {
                  const repo = safeHref(m.repository);
                  return (
                    <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-mono text-sm break-all">{m.name}</p>
                        <p className="mt-0.5 text-xs text-ink-3">
                          {repo ? <a className="hover:underline" href={repo} target="_blank" rel="noopener noreferrer">{hostOf(repo)}{new URL(repo).pathname}</a> : "no repository listed"}
                          {m.endpoints.length > 0 && <>; {m.endpoints.length} remote endpoint(s)</>}
                        </p>
                      </div>
                      <McpKindBadge kind={m.kind} />
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          {a.composioToolkits.length > 0 && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-2"><ShieldCheck aria-hidden className="size-3.5" />
              Composio catalogue snapshot lists toolkit(s): {a.composioToolkits.join(", ")}. This is a catalogue entry, not a tested connection.</p>
          )}
        </TabPanel>
        <TabPanel value="runs">
          <Panel bodyClassName="p-0">
            <table className="w-full text-sm">
              <caption className="sr-only">Runs for {a.name}</caption>
              <thead><tr className="text-left text-xs text-ink-2">{["Run", "Pass", "Status", "Duration", "Events", "Started"].map((h) =>
                <th key={h} scope="col" className="border-b border-line px-4 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{a.runs.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2">
                  <td className="border-b border-line px-4 py-2"><Link className="hover:underline" to={`/workspace?run=${r.id}`}>#{r.id}</Link></td>
                  <td className="border-b border-line px-4 py-2 text-ink-2">{pretty(r.passName)}</td>
                  <td className="border-b border-line px-4 py-2"><RunStatusBadge status={r.status} /></td>
                  <td className="tabular border-b border-line px-4 py-2 text-ink-2">{secs(r.seconds)}</td>
                  <td className="tabular border-b border-line px-4 py-2 text-ink-2">{r.eventCount ?? 0}</td>
                  <td className="border-b border-line px-4 py-2 text-ink-2" title={dateTime(r.startedAt)}>{ago(r.startedAt)}</td>
                </tr>
              ))}</tbody>
            </table>
          </Panel>
        </TabPanel>
      </Tabs>
    </>
  );
}

function Fact({ k, v }: { k: string; v: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-ink-2">{k}</dt><dd className="mt-0.5 truncate">{v}</dd></div>;
}
