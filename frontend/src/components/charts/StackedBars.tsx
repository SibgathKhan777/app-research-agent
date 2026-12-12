import type { ReactNode } from "react";
import { Tooltip } from "../ui";
import { Legend, TipBody } from "./ChartFrame";

export type Segment = { key: string; label: string; color: string; icon?: ReactNode };

/** Horizontal 100%-width stacks, one per row, with 2px surface gaps between segments (HTML, not SVG). */
export function StackedBars({ rows, segments, onSelect, label }: {
  rows: { label: string; total: number; values: Record<string, number>; id?: string }[]; segments: Segment[];
  onSelect?: (rowId: string, seg: string) => void; label: string;
}) {
  return (
    <div>
      <div className="mb-3"><Legend items={segments.map((s) => ({ label: s.label, color: s.color, icon: s.icon }))} /></div>
      <ul aria-label={label} className="space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(0,11rem)_1fr_3rem] items-center gap-3">
            <span className="truncate text-xs text-ink-2" title={r.label}>{r.label}</span>
            <span className="flex h-3.5 gap-[2px]">
              {segments.map((s) => {
                const n = r.values[s.key] ?? 0;
                if (!n) return null;
                return (
                  <Tooltip key={s.key} content={<TipBody title={r.label} rows={[{ label: s.label, value: `${n} of ${r.total}`, color: s.color }]} />}>
                    <button type="button" aria-label={`${r.label}: ${s.label} ${n}`} onClick={() => onSelect?.(r.id ?? r.label, s.key)}
                      className="h-full first:rounded-l-[4px] last:rounded-r-[4px] hover:opacity-80"
                      style={{ flexGrow: n, flexBasis: 0, background: s.color }} />
                  </Tooltip>
                );
              })}
            </span>
            <span className="tabular text-right text-xs text-ink-3">{r.total}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
