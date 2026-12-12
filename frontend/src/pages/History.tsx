import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "react-router-dom";
import { RunStatusBadge } from "../components/domain";
import { DataTable, ErrorState, Input, LoadingRows, PageHeader, Pagination, Panel } from "../components/ui";
import type { RunInfo } from "../lib/api";
import { ago, dateTime, pretty, secs } from "../lib/format";
import { useDebouncedParam, useUrlState } from "../lib/hooks";
import { useRuns } from "../lib/queries";
import { FilterSelect } from "./Integrations";

const columns: ColumnDef<RunInfo, unknown>[] = [
  { id: "id", header: "Run", size: 80, enableHiding: false, accessorFn: (r) => r.id,
    cell: ({ row }) => <Link to={`/workspace?run=${row.original.id}`} className="tabular font-medium hover:underline">#{row.original.id}</Link> },
  { id: "app", header: "App", size: 180, accessorFn: (r) => r.app_name ?? "",
    cell: ({ row: { original: r } }) => r.app_slug ? <Link to={`/integrations/${r.app_slug}`} className="hover:underline">{r.app_name}</Link> : r.app_name },
  { id: "pass", header: "Pass", size: 90, accessorFn: (r) => r.pass_name, cell: ({ getValue }) => <span className="text-ink-2">{pretty(String(getValue()))}</span> },
  { id: "status", header: "Status", size: 110, accessorFn: (r) => r.status, cell: ({ row }) => <RunStatusBadge status={row.original.status} /> },
  { id: "model", header: "Model", size: 200, accessorFn: (r) => r.model, cell: ({ getValue }) => <span className="font-mono text-xs text-ink-2">{String(getValue())}</span> },
  { id: "seconds", header: "Duration", size: 100, accessorFn: (r) => r.seconds ?? -1, cell: ({ row }) => <span className="tabular text-ink-2">{secs(row.original.seconds)}</span> },
  { id: "events", header: "Stage events", size: 110, accessorFn: (r) => r.event_count ?? 0,
    cell: ({ row }) => <span className="tabular text-ink-2">{row.original.event_count || <span className="text-ink-3">none recorded</span>}</span> },
  { id: "started", header: "Started", size: 130, accessorFn: (r) => r.started_at,
    cell: ({ row }) => <span className="text-ink-2" title={dateTime(row.original.started_at)}>{ago(row.original.started_at)}</span> },
  { id: "error", header: "Error", size: 260, enableSorting: false, accessorFn: (r) => r.error ?? "",
    cell: ({ row }) => <span className="text-bad" title={row.original.error ?? ""}>{row.original.error ?? ""}</span> },
];

export default function History() {
  const [p, set] = useUrlState({ status: "", app: "", pass_name: "", limit: "100", offset: "0" });
  const [text, setText] = useDebouncedParam(p.app, (app) => set({ app }));
  const limit = Number(p.limit), offset = Number(p.offset);
  const q = useRuns({ status: p.status || undefined, app: p.app || undefined, pass_name: p.pass_name || undefined, limit, offset }, true);

  return (
    <>
      <PageHeader title="Research history" description="Every research run, newest first. Open a run to replay its stage log and see what it produced." />
      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-2.5" role="search" aria-label="Filter runs">
          <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">App slug
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. linear" className="w-44" />
          </label>
          <FilterSelect label="Status" value={p.status} onChange={(status) => set({ status })}
            options={[["queued", "Queued"], ["running", "Running"], ["done", "Done"], ["failed", "Failed"]]} />
          <FilterSelect label="Pass" value={p.pass_name} onChange={(pass_name) => set({ pass_name })}
            options={[["pass1", "Pass 1"], ["pass2", "Pass 2"], ["live", "Live"]]} />
        </div>
        {q.isError ? <div className="p-4"><ErrorState what="runs" error={q.error} onRetry={() => q.refetch()} /></div>
          : q.isPending ? <LoadingRows rows={10} /> : (
          <>
            <DataTable caption="Research runs (this page sorts locally)" data={q.data.items} columns={columns} getRowId={(r) => String(r.id)}
              initialHidden={["model", "error"]} isFetching={q.isFetching} />
            <Pagination total={q.data.total} limit={limit} offset={offset} sizes={[50, 100, 200]}
              onChange={(n) => set({ limit: String(n.limit), offset: String(n.offset) })} />
          </>
        )}
      </Panel>
    </>
  );
}
