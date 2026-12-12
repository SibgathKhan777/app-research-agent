import { max } from "d3-array";
import { scaleBand, scaleQuantize } from "d3-scale";
import { useState } from "react";
import { pretty } from "../../lib/format";
import { TipBody } from "./ChartFrame";

const STEPS = ["var(--seq-1)", "var(--seq-2)", "var(--seq-3)", "var(--seq-4)", "var(--seq-5)", "var(--seq-6)", "var(--seq-7)"];

/** Two categorical dimensions against a count, on a single-hue sequential ramp (D3). */
export function Heatmap({ cells, rows, cols, rowLabel, colLabel, onSelect }: {
  cells: { row: string; col: string; count: number }[]; rows: string[]; cols: string[]; rowLabel: string; colLabel: string;
  onSelect?: (row: string, col: string) => void;
}) {
  const [hover, setHover] = useState<{ row: string; col: string; count: number } | null>(null);
  const cw = 64, ch = 26, left = 120, top = 70;
  const W = left + cols.length * cw + 8, H = top + rows.length * ch + 8;
  const x = scaleBand().domain(cols).range([left, left + cols.length * cw]).padding(0.06);
  const y = scaleBand().domain(rows).range([top, top + rows.length * ch]).padding(0.06);
  const mx = max(cells, (c) => c.count) || 1;
  const color = scaleQuantize<string>().domain([1, mx]).range(STEPS);
  const get = (r: string, c: string) => cells.find((x) => x.row === r && x.col === c)?.count ?? 0;

  return (
    <div className="relative overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} className="max-w-full" role="img"
        aria-label={`Heatmap of ${rowLabel} by ${colLabel}; darker cells hold more apps`}>
        {cols.map((c) => (
          <text key={c} transform={`translate(${x(c)! + x.bandwidth() / 2},${top - 6}) rotate(-35)`} className="fill-ink-2 text-[10px]">{pretty(c)}</text>
        ))}
        {rows.map((r) => (
          <g key={r}>
            <text x={left - 8} y={y(r)! + y.bandwidth() / 2} dy="0.32em" textAnchor="end" className="fill-ink-2 text-[11px]">{pretty(r)}</text>
            {cols.map((c) => {
              const n = get(r, c);
              const step = n ? STEPS.indexOf(color(n)) : -1;
              return (
                <g key={c} onMouseEnter={() => setHover({ row: r, col: c, count: n })} onMouseLeave={() => setHover(null)}
                  onClick={() => n && onSelect?.(r, c)} className={n && onSelect ? "cursor-pointer" : undefined}>
                  <rect x={x(c)} y={y(r)} width={x.bandwidth()} height={y.bandwidth()} rx={3}
                    fill={n ? color(n) : "var(--seq-0)"}
                    stroke={hover?.row === r && hover?.col === c ? "var(--ink)" : "none"} strokeWidth={1.5} />
                  {n > 0 && (
                    <text x={x(c)! + x.bandwidth() / 2} y={y(r)! + y.bandwidth() / 2} dy="0.32em" textAnchor="middle"
                      className={`tabular text-[11px] ${step >= 3 ? "fill-white" : "fill-ink"}`}>{n}</text>
                  )}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute top-0 right-0">
          <TipBody title={`${pretty(hover.row)} × ${pretty(hover.col)}`} rows={[{ label: "Apps", value: hover.count }]} />
        </div>
      )}
    </div>
  );
}
