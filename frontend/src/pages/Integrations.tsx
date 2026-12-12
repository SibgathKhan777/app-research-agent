import type { ColumnDef, RowSelectionState, SortingState, Updater } from "@tanstack/react-table";
import { Download, GitCompareArrows, Search, X } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BuildabilityBadge } from "../components/domain";
import { ConfidenceMeter } from "../components/domain/ConfidenceMeter";
import { Badge, Button, Checkbox, DataTable, ErrorState, Input, LoadingRows, PageHeader, Pagination, Panel, Select } from "../components/ui";
import type { IntegrationSort, IntegrationsQuery } from "../gql/graphql";
import { rest } from "../lib/api";
import { ago, pretty } from "../lib/format";
import { useDebouncedParam, useUrlState } from "../lib/hooks";
import { useCategories, useIntegrations } from "../lib/queries";
import { OPTIONS } from "../lib/schema";
import { MAX_COMPARE, useSession } from "../lib/store";

type Row = IntegrationsQuery["integrations"]["items"][number];

const SORT_FOR: Record<string, IntegrationSort> = {
  name: "NAME", category: "CATEGORY", buildability: "BUILDABILITY", accessTier: "ACCESS_TIER", minConfidence: "MIN_CONFIDENCE",
  pendingReviews: "PENDING_REVIEWS", mcpOfficial: "MCP_OFFICIAL", mcpCommunity: "MCP_COMMUNITY", evidenceCount: "EVIDENCE", updatedAt: "UPDATED_AT",
};
const COL_FOR = Object.fromEntries(Object.entries(SORT_FOR).map(([k, v]) => [v, k]));

const DEFAULTS = { q: "", category: "", buildability: "", accessTier: "", authMethod: "", mcp: "", officialMcp: "", needsReview: "",
  sort: "NAME", desc: "", limit: "50", offset: "0" };

const columns: ColumnDef<Row, unknown>[] = [
  { id: "name", accessorFn: (r) => r.name, header: "App", size: 200, enableHiding: false,
    cell: ({ row: { original: r } }) => (
      <Link to={`/integrations/${r.slug}`} className="block truncate font-medium hover:underline" title={r.oneLiner ?? r.name}>{r.name}</Link>
    ) },
  { id: "category", accessorFn: (r) => r.category, header: "Category", size: 180, cell: ({ row }) => <span className="text-ink-2">{row.original.category}</span> },
  { id: "buildability", accessorFn: (r) => r.buildability ?? "", header: "Buildability", size: 150, cell: ({ row }) => <BuildabilityBadge value={row.original.buildability} /> },
  { id: "accessTier", accessorFn: (r) => r.accessTier ?? "", header: "Access tier", size: 150, cell: ({ row }) => <span className="text-ink-2">{row.original.accessTier ? pretty(row.original.accessTier) : "unknown"}</span> },
  { id: "authMethods", accessorFn: (r) => r.authMethods.join(), header: "Auth", size: 160, enableSorting: false,
    cell: ({ row }) => <span className="text-ink-2">{row.original.authMethods.map(pretty).join(", ") || "unknown"}</span> },
  { id: "apiStyles", accessorFn: (r) => r.apiStyles.join(), header: "API styles", size: 130, enableSorting: false,
    cell: ({ row }) => <span className="text-ink-2">{row.original.apiStyles.map(pretty).join(", ") || "unknown"}</span> },
  { id: "mcpOfficial", accessorFn: (r) => r.mcpOfficial, header: "Official MCP", size: 110,
    cell: ({ row: { original: r } }) => r.mcpOfficial ? <Badge tone="accent">{r.mcpOfficial} listed</Badge>
      : r.officialMcp === "true" ? <Badge tone="warn" title="The agent says yes; the registry has no official listing">claimed only</Badge>
      : <span className="text-ink-3">none</span> },
  { id: "mcpCommunity", accessorFn: (r) => r.mcpCommunity, header: "Community MCP", size: 120, cell: ({ row }) => <span className="tabular text-ink-2">{row.original.mcpCommunity}</span> },
  { id: "minConfidence", accessorFn: (r) => r.minConfidence ?? -1, header: "Lowest confidence", size: 160, cell: ({ row }) => <ConfidenceMeter score={row.original.minConfidence} compact /> },
  { id: "pendingReviews", accessorFn: (r) => r.pendingReviews, header: "To review", size: 100,
    cell: ({ row }) => row.original.pendingReviews ? <Badge tone="warn">{row.original.pendingReviews}</Badge> : <span className="text-ink-3">0</span> },
  { id: "evidenceCount", accessorFn: (r) => r.evidenceCount, header: "Evidence", size: 90, cell: ({ row }) => <span className="tabular text-ink-2">{row.original.evidenceCount}</span> },
  { id: "inComposio", accessorFn: (r) => String(r.inComposio), header: "In Composio", size: 110, enableSorting: false,
    cell: ({ row }) => <span className="text-ink-2">{row.original.inComposio ? "yes" : row.original.inComposio === false ? "no" : "unknown"}</span> },
  { id: "updatedAt", accessorFn: (r) => r.updatedAt ?? "", header: "Updated", size: 120, cell: ({ row }) => <span className="text-ink-2">{ago(row.original.updatedAt)}</span> },
];

export default function Integrations() {
  const [p, set] = useUrlState(DEFAULTS);
  const [text, setText] = useDebouncedParam(p.q, (q) => set({ q }));
  const categories = useCategories();
  const compare = useSession((s) => s.compare);
  const setCompare = useSession((s) => s.setCompare);
  const nav = useNavigate();

  const filter = useMemo(() => ({
    q: p.q || null, category: p.category || null, buildability: p.buildability || null, accessTier: p.accessTier || null,
    authMethod: p.authMethod || null, mcp: p.mcp || null, officialMcp: p.officialMcp || null, needsReview: p.needsReview === "1" ? true : null,
  }), [p.q, p.category, p.buildability, p.accessTier, p.authMethod, p.mcp, p.officialMcp, p.needsReview]);
  const limit = Number(p.limit), offset = Number(p.offset);
  const q = useIntegrations({ filter, sort: p.sort as IntegrationSort, desc: p.desc === "1", limit, offset });

  const sorting: SortingState = [{ id: COL_FOR[p.sort] ?? "name", desc: p.desc === "1" }];
  const onSort = (u: Updater<SortingState>) => {
    const next = typeof u === "function" ? u(sorting) : u;
    const s = next[0];
    set({ sort: s ? SORT_FOR[s.id] : "NAME", desc: s?.desc ? "1" : "" });
  };
  const selection: RowSelectionState = Object.fromEntries(compare.map((s) => [s, true]));
  const onSelect = (u: Updater<RowSelectionState>) => {
    const next = typeof u === "function" ? u(selection) : u;
    setCompare(Object.keys(next).filter((k) => next[k]));
  };
  const active = Object.entries(filter).filter(([, v]) => v !== null).length;
  const exportHref = rest.exportUrl({
    q: p.q || undefined, category: p.category || undefined, buildability: p.buildability || undefined, access_tier: p.accessTier || undefined,
    auth_method: p.authMethod || undefined, mcp: p.mcp || undefined, official_mcp: p.officialMcp || undefined,
    needs_review: p.needsReview === "1" ? true : undefined, sort: COL_FOR[p.sort] ? toSnake(COL_FOR[p.sort]) : undefined, desc: p.desc === "1" || undefined,
  });

  return (
    <>
      <PageHeader title="Integrations"
        description="Every researched app with its current answers. Filters, sorting and paging run on the server and are kept in the URL."
        actions={<>
          <Button disabled={compare.length < 2} onClick={() => nav("/integrations/compare")} icon={<GitCompareArrows aria-hidden className="size-4" />}>
            Compare{compare.length ? ` (${compare.length})` : ""}
          </Button>
          <a href={exportHref} download><Button icon={<Download aria-hidden className="size-4" />}>Export CSV</Button></a>
        </>} />
      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-2.5" role="search" aria-label="Filter integrations">
          <label className="relative">
            <span className="sr-only">Search apps</span>
            <Search aria-hidden className="pointer-events-none absolute top-2 left-2 size-4 text-ink-3" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search apps" className="w-56 pl-7" type="search" />
          </label>
          <FilterSelect label="Category" value={p.category} onChange={(category) => set({ category })}
            options={(categories.data ?? []).map((c) => [c.category, `${c.category} (${c.apps})`])} />
          <FilterSelect label="Buildability" value={p.buildability} onChange={(buildability) => set({ buildability })} options={OPTIONS.buildability.map((o) => [o, pretty(o)])} />
          <FilterSelect label="Access tier" value={p.accessTier} onChange={(accessTier) => set({ accessTier })} options={OPTIONS.access_tier.map((o) => [o, pretty(o)])} />
          <FilterSelect label="Auth" value={p.authMethod} onChange={(authMethod) => set({ authMethod })} options={OPTIONS.auth_methods.map((o) => [o, pretty(o)])} />
          <FilterSelect label="MCP registry" value={p.mcp} onChange={(mcp) => set({ mcp })}
            options={[["official", "Official listing"], ["community", "Community listing"], ["any", "Any listing"], ["none", "No listing"]]} />
          <FilterSelect label="Agent says official MCP" value={p.officialMcp} onChange={(officialMcp) => set({ officialMcp })}
            options={[["true", "Yes"], ["false", "No"], ["unknown", "Unknown"]]} />
          <Checkbox label="Needs review" checked={p.needsReview === "1"} onChange={(e) => set({ needsReview: e.target.checked ? "1" : "" })} className="h-8" />
          {active > 0 && <Button size="sm" variant="ghost" icon={<X aria-hidden className="size-3.5" />}
            onClick={() => { setText(""); set({ q: "", category: "", buildability: "", accessTier: "", authMethod: "", mcp: "", officialMcp: "", needsReview: "" }); }}>
            Clear {active} filter{active > 1 ? "s" : ""}</Button>}
        </div>
        {q.isError ? <div className="p-4"><ErrorState what="integrations" error={q.error} onRetry={() => q.refetch()} /></div>
          : q.isPending ? <LoadingRows rows={10} cols={6} /> : (
          <>
            <DataTable caption="Integrations" data={q.data.items} columns={columns} getRowId={(r) => r.slug}
              sorting={sorting} onSortingChange={onSort} rowSelection={selection} onRowSelectionChange={onSelect}
              initialHidden={["apiStyles", "inComposio", "updatedAt", "mcpCommunity"]} isFetching={q.isFetching}
              toolbar={<span className="text-xs text-ink-2">
                {compare.length ? `${compare.length} of ${MAX_COMPARE} selected for comparison` : `Select up to ${MAX_COMPARE} apps to compare`}
                {compare.length > 0 && <button type="button" className="ml-2 text-accent hover:underline" onClick={() => setCompare([])}>Clear</button>}
              </span>} />
            <Pagination total={q.data.total} limit={limit} offset={offset} onChange={(n) => set({ limit: String(n.limit), offset: String(n.offset) })} />
          </>
        )}
      </Panel>
    </>
  );
}

const toSnake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`).replace("evidence_count", "evidence");

export function FilterSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: [string, string][];
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">
      {label}
      <Select value={value} onChange={(e) => onChange(e.target.value)} className="h-8 max-w-48 text-sm">
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </label>
  );
}
