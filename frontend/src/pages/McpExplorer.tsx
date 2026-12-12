import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Search, ShieldCheck, Telescope, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { McpKindBadge } from "../components/domain";
import { Badge, DataTable, ErrorState, Input, LoadingRows, PageHeader, Pagination, Panel } from "../components/ui";
import type { McpServersQuery } from "../gql/graphql";
import { hostOf, safeHref } from "../lib/format";
import { useDebouncedParam, useUrlState } from "../lib/hooks";
import { useCategories, useMcpServers, useOverview } from "../lib/queries";
import { FilterSelect } from "./Integrations";

type Row = McpServersQuery["mcpServers"]["items"][number];

const columns: ColumnDef<Row, unknown>[] = [
  { id: "name", accessorFn: (r) => r.name, header: "Server", size: 280, enableHiding: false, cell: ({ row }) => <span className="font-mono text-xs break-all">{row.original.name}</span> },
  { id: "app", accessorFn: (r) => r.appName ?? "", header: "App", size: 160, cell: ({ row: { original: r } }) => r.appSlug
      ? <Link to={`/integrations/${r.appSlug}`} className="hover:underline">{r.appName}</Link> : <span className="text-ink-3">unknown</span> },
  { id: "kind", accessorFn: (r) => r.kind, header: "Listing", size: 160, cell: ({ row }) => <McpKindBadge kind={row.original.kind} /> },
  { id: "agent", header: "Agent's claim", size: 170, enableSorting: false, cell: ({ row: { original: r } }) => {
      const says = r.agentSaysOfficialMcp;
      if (says === "true" && r.kind === "official") return <Badge tone="good">Says official, matches</Badge>;
      if (says === "true") return <span className="text-ink-2">Says official</span>;
      if (says === "false" && r.kind === "official") return <Badge tone="bad" title="The registry has an official listing the agent did not report">Missed official listing</Badge>;
      return <span className="text-ink-3">{says === "false" ? "Says none" : "unknown"}</span>;
    } },
  { id: "repo", header: "Repository", size: 220, enableSorting: false, cell: ({ row }) => {
      const h = safeHref(row.original.repository);
      return h ? <a href={h} target="_blank" rel="noopener noreferrer" className="block truncate text-ink-2 hover:underline">{hostOf(h)}{new URL(h).pathname}</a>
        : <span className="text-ink-3">not listed</span>;
    } },
  { id: "endpoints", header: "Remote endpoints", size: 130, enableSorting: false, cell: ({ row }) => <span className="tabular text-ink-2">{row.original.endpoints.length}</span> },
  { id: "category", accessorFn: (r) => r.category ?? "", header: "Category", size: 180, cell: ({ row }) => <span className="text-ink-2">{row.original.category ?? ""}</span> },
  { id: "executed", header: "Executed", size: 100, enableSorting: false, cell: () => <span className="text-ink-3">no</span> },
];

export default function McpExplorer() {
  const [p, set] = useUrlState({ kind: "", q: "", category: "", limit: "50", offset: "0" });
  const [text, setText] = useDebouncedParam(p.q, (q) => set({ q }));
  const cats = useCategories();
  const o = useOverview().data;
  const limit = Number(p.limit), offset = Number(p.offset);
  const q = useMcpServers({ kind: p.kind || undefined, q: p.q || undefined, category: p.category || undefined, limit, offset });

  return (
    <>
      <PageHeader title="MCP explorer"
        description="Model Context Protocol servers found for each app in the public MCP registry. Being listed is evidence that a server exists, not that it works: nothing here has been installed or run." />
      <dl className="mb-5 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        <Kind icon={<Telescope aria-hidden className="size-4" />} label="Discovered" value={o ? o.mcp.official_servers + o.mcp.community_servers : null}
          text="Every registry entry whose name or namespace matched an app." />
        <Kind icon={<ShieldCheck aria-hidden className="size-4 text-accent" />} label="Verified official listing" value={o?.mcp.official_servers ?? null}
          text={`Published under the vendor's own namespace. ${o?.mcp.apps_with_official ?? "…"} apps have one.`} />
        <Kind icon={<Users aria-hidden className="size-4" />} label="Community listing" value={o?.mcp.community_servers ?? null}
          text="Published by someone other than the vendor. Quality and upkeep vary." />
        <Kind icon={<Ban aria-hidden className="size-4" />} label="Installed or executed" value={0}
          text="This platform does not install or run MCP servers, so it makes no claim that any of them work." />
      </dl>
      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-2.5" role="search" aria-label="Filter MCP servers">
          <label className="relative">
            <span className="sr-only">Search servers</span>
            <Search aria-hidden className="pointer-events-none absolute top-2 left-2 size-4 text-ink-3" />
            <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search server or app" className="w-60 pl-7" />
          </label>
          <FilterSelect label="Listing" value={p.kind} onChange={(kind) => set({ kind })} options={[["official", "Official"], ["community", "Community"]]} />
          <FilterSelect label="Category" value={p.category} onChange={(category) => set({ category })}
            options={(cats.data ?? []).map((c) => [c.category, c.category])} />
        </div>
        {q.isError ? <div className="p-4"><ErrorState what="MCP servers" error={q.error} onRetry={() => q.refetch()} /></div>
          : q.isPending ? <LoadingRows rows={10} /> : (
          <>
            <DataTable caption="MCP registry listings" data={q.data.items} columns={columns} getRowId={(r) => String(r.id)}
              initialHidden={["category", "executed"]} isFetching={q.isFetching} />
            <Pagination total={q.data.total} limit={limit} offset={offset} sizes={[50, 100, 200]}
              onChange={(n) => set({ limit: String(n.limit), offset: String(n.offset) })} />
          </>
        )}
      </Panel>
    </>
  );
}

function Kind({ icon, label, value, text }: { icon: ReactNode; label: string; value: number | null; text: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-ink-2">{icon}{label}</dt>
      <dd className="tabular mt-1 text-2xl font-semibold">{value ?? "…"}</dd>
      <dd className="mt-0.5 text-xs text-ink-3">{text}</dd>
    </div>
  );
}
