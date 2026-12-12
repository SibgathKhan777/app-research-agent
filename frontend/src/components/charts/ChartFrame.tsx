import { BarChart3, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Panel } from "../ui";

export type Column<R> = { key: string; label: string; value: (r: R) => ReactNode; numeric?: boolean };

/**
 * A chart with its data table one click away. The table is the accessible reading of the chart and the
 * fallback when colour cannot be told apart.
 */
export function ChartFrame<R>({ title, description, rows, columns, children, legend, actions, id, empty }: {
  title: string; description?: ReactNode; rows: R[]; columns: Column<R>[]; children: ReactNode; legend?: ReactNode;
  actions?: ReactNode; id: string; empty?: string;
}) {
  const [table, setTable] = useState(false);
  return (
    <Panel id={id} title={title} description={description}
      actions={<>
        {actions}
        <Button size="sm" variant="ghost" aria-pressed={table} onClick={() => setTable((t) => !t)}
          icon={table ? <BarChart3 aria-hidden className="size-3.5" /> : <Table2 aria-hidden className="size-3.5" />}>
          {table ? "Chart" : "Table"}
        </Button>
      </>}>
      {rows.length === 0 ? <p className="py-8 text-center text-sm text-ink-3">{empty ?? "No data yet."}</p>
        : table ? (
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{title}</caption>
              <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={`border-b border-line pb-1.5 text-xs font-medium text-ink-2 ${c.numeric ? "text-right" : "text-left"}`}>{c.label}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={i}>{columns.map((c) => <td key={c.key} className={`border-b border-line py-1.5 ${c.numeric ? "tabular text-right" : ""}`}>{c.value(r)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <>{legend && <div className="mb-3">{legend}</div>}{children}</>
        )}
    </Panel>
  );
}

export function Legend({ items }: { items: { label: string; color: string; icon?: ReactNode }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Legend">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm" style={{ background: i.color }} />{i.icon}{i.label}
        </li>
      ))}
    </ul>
  );
}

/** Shared tooltip body for Recharts and the D3 charts. Text uses ink tokens; only the swatch carries colour. */
export function TipBody({ title, rows }: { title: ReactNode; rows: { label: string; value: ReactNode; color?: string }[] }) {
  return (
    <div className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-[var(--shadow-pop)]">
      <p className="mb-1 font-medium text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-1.5 text-ink-2">
          {r.color && <span aria-hidden className="size-2 rounded-sm" style={{ background: r.color }} />}
          <span className="flex-1">{r.label}</span><span className="tabular pl-3 text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  );
}
