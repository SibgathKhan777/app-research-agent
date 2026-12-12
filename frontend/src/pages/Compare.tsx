import { ArrowLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BuildabilityBadge, ConfidenceMeter } from "../components/domain";
import { Badge, Button, EmptyState, ErrorState, LoadingRows, PageHeader, Panel, cn } from "../components/ui";
import type { CompareQuery } from "../gql/graphql";
import { pretty } from "../lib/format";
import { useCompare } from "../lib/queries";
import { useSession } from "../lib/store";

type Item = CompareQuery["integrations"]["items"][number];
const list = (v: string[]) => v.length ? v.map(pretty).join(", ") : "unknown";
const tri = (v: string) => v === "true" ? "Yes" : v === "false" ? "No" : "unknown";

const ROWS: { label: string; get: (i: Item) => ReactNode; key: (i: Item) => string }[] = [
  { label: "Category", get: (i) => i.category, key: (i) => i.category },
  { label: "What it is", get: (i) => <span className="text-ink-2">{i.oneLiner ?? "unknown"}</span>, key: () => "" },
  { label: "Buildability", get: (i) => <BuildabilityBadge value={i.buildability} />, key: (i) => i.buildability ?? "" },
  { label: "Main blocker", get: (i) => pretty(i.mainBlocker ?? "unknown"), key: (i) => i.mainBlocker ?? "" },
  { label: "Access tier", get: (i) => pretty(i.accessTier ?? "unknown"), key: (i) => i.accessTier ?? "" },
  { label: "Auth methods", get: (i) => list(i.authMethods), key: (i) => i.authMethods.join() },
  { label: "API styles", get: (i) => list(i.apiStyles), key: (i) => i.apiStyles.join() },
  { label: "API breadth", get: (i) => pretty(i.apiBreadth ?? "unknown"), key: (i) => i.apiBreadth ?? "" },
  { label: "Delivery", get: (i) => pretty(i.delivery ?? "unknown"), key: (i) => i.delivery ?? "" },
  { label: "OpenAPI spec", get: (i) => tri(i.openapiSpec), key: (i) => i.openapiSpec },
  { label: "Agent says official MCP", get: (i) => tri(i.officialMcp), key: (i) => i.officialMcp },
  { label: "Registry: official / community", get: (i) => <span className="tabular">{i.mcpOfficial} / {i.mcpCommunity}</span>, key: (i) => `${i.mcpOfficial}/${i.mcpCommunity}` },
  { label: "In Composio catalogue", get: (i) => i.inComposio ? "Yes" : i.inComposio === false ? "No" : "unknown", key: (i) => String(i.inComposio) },
  { label: "Lowest confidence", get: (i) => <ConfidenceMeter score={i.minConfidence} compact />, key: () => "" },
  { label: "Waiting for review", get: (i) => i.pendingReviews ? <Badge tone="warn">{i.pendingReviews}</Badge> : "0", key: () => "" },
  { label: "Evidence quotes", get: (i) => <span className="tabular">{i.evidenceCount}</span>, key: () => "" },
];

export default function Compare() {
  const slugs = useSession((s) => s.compare);
  const toggle = useSession((s) => s.toggleCompare);
  const q = useCompare(slugs);

  return (
    <>
      <Link to="/integrations" className="mb-3 inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink"><ArrowLeft aria-hidden className="size-3" />Integrations</Link>
      <PageHeader title="Compare integrations" description="Side by side, current answers only. Rows where the apps differ are marked." />
      {slugs.length < 2 ? (
        <Panel><EmptyState title="Pick at least two apps" action={<Link to="/integrations"><Button variant="primary">Choose apps</Button></Link>}>
          Select apps with the checkboxes in the integrations table, or use “Add to comparison” on an app's page.
        </EmptyState></Panel>
      ) : q.isPending ? <Panel><LoadingRows rows={10} /></Panel> : q.isError ? <ErrorState what="the comparison" error={q.error} /> : (
        <Panel bodyClassName="p-0 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Comparison of {q.data.map((i) => i.name).join(", ")}</caption>
            <thead><tr>
              <th scope="col" className="w-48 border-b border-line px-4 py-2 text-left text-xs font-medium text-ink-2">Field</th>
              {q.data.map((i) => (
                <th key={i.slug} scope="col" className="border-b border-line px-4 py-2 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <Link to={`/integrations/${i.slug}`} className="font-semibold hover:underline">{i.name}</Link>
                    <button type="button" aria-label={`Remove ${i.name}`} onClick={() => toggle(i.slug)} className="rounded p-0.5 text-ink-3 hover:bg-surface-2 hover:text-ink"><X className="size-3.5" /></button>
                  </span>
                </th>
              ))}
            </tr></thead>
            <tbody>
              {ROWS.map((r) => {
                const keys = q.data.map(r.key);
                const differs = keys.some((k) => k) && new Set(keys).size > 1;
                return (
                  <tr key={r.label} className={cn(differs && "bg-warn-soft/40")}>
                    <th scope="row" className="border-b border-line px-4 py-2 text-left text-xs font-medium text-ink-2">
                      {r.label}{differs && <span className="sr-only"> (differs)</span>}
                      {differs && <span aria-hidden className="ml-1.5 text-warn">differs</span>}
                    </th>
                    {q.data.map((i) => <td key={i.slug} className="border-b border-line px-4 py-2 align-top">{r.get(i)}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  );
}
