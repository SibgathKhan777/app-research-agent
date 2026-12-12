import { max } from "d3-array";
import { scaleBand, scaleLinear } from "d3-scale";
import { useState } from "react";
import { TipBody } from "./ChartFrame";

type Bin = { lo: number; hi: number; count: number };

/** Confidence distribution (D3 scales, SVG marks). The dashed rule is the review threshold. */
export function Histogram({ bins, threshold, onSelect, height = 200 }: {
  bins: Bin[]; threshold: number; onSelect?: (b: Bin) => void; height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = height, m = { t: 12, r: 8, b: 28, l: 40 };
  const x = scaleBand<number>().domain(bins.map((_, i) => i)).range([m.l, W - m.r]).paddingInner(0.08);
  const y = scaleLinear().domain([0, max(bins, (b) => b.count) || 1]).nice().range([H - m.b, m.t]);
  const tx = m.l + (W - m.l - m.r) * threshold;
  const hb = hover !== null ? bins[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
        aria-label={`Histogram of claim confidence in ${bins.length} bins; review threshold ${threshold}`}>
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text x={m.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-3 text-[10px]">{t}</text>
          </g>
        ))}
        {bins.map((b, i) => {
          const h = y(0) - y(b.count);
          const bw = x.bandwidth();
          const r = Math.min(4, h, bw / 2);
          const x0 = x(i)!, y0 = y(b.count);
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              onClick={() => onSelect?.(b)} className={onSelect ? "cursor-pointer" : undefined}>
              <rect x={x0} y={m.t} width={bw} height={H - m.b - m.t} fill="transparent" />
              {b.count > 0 && (
                <path d={`M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + bw - r} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} V${y(0)} Z`}
                  fill={b.hi <= threshold ? "var(--series-2)" : "var(--series-1)"} opacity={hover === null || hover === i ? 1 : 0.55} />
              )}
              <text x={x0 + bw / 2} y={H - m.b + 14} textAnchor="middle" className="fill-ink-3 text-[10px]">{b.lo.toFixed(1)}</text>
            </g>
          );
        })}
        <line x1={tx} x2={tx} y1={m.t - 4} y2={H - m.b} stroke="var(--ink-2)" strokeDasharray="3 3" />
        <text x={tx + 4} y={m.t + 4} className="fill-ink-2 text-[10px]">review threshold {threshold}</text>
        <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />
      </svg>
      {hb && (
        <div className="pointer-events-none absolute top-0 right-0">
          <TipBody title={`Confidence ${hb.lo.toFixed(1)}–${hb.hi.toFixed(1)}`} rows={[{ label: "Claims", value: hb.count }]} />
        </div>
      )}
    </div>
  );
}
