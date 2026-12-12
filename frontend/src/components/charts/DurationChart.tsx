import { bin } from "d3-array";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Legend, TipBody } from "./ChartFrame";

const COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

/** Run duration distribution per pass: D3 bins the seconds, Recharts draws grouped bars. */
export function DurationChart({ passes, height = 220 }: { passes: { pass: string; seconds: number[] }[]; height?: number }) {
  const all = passes.flatMap((p) => p.seconds);
  if (!all.length) return <p className="py-8 text-center text-sm text-ink-3">No timed runs yet.</p>;
  const hi = Math.max(...all);
  const step = hi <= 60 ? 5 : hi <= 180 ? 10 : 30;
  const thresholds = Array.from({ length: Math.ceil(hi / step) }, (_, i) => (i + 1) * step);
  const binner = bin().domain([0, thresholds.at(-1) ?? step]).thresholds(thresholds);
  const perPass = passes.map((p) => binner(p.seconds));
  const rows = perPass[0].map((b, i) => ({
    range: `${b.x0}–${b.x1}s`, ...Object.fromEntries(passes.map((p, j) => [p.pass, perPass[j][i]?.length ?? 0])),
  }));
  return (
    <div>
      {passes.length > 1 && <div className="mb-2"><Legend items={passes.map((p, i) => ({ label: p.pass, color: COLORS[i] }))} /></div>}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -12 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="range" tickLine={false} axisLine={{ stroke: "var(--line-strong)" }} tick={{ fill: "var(--ink-3)", fontSize: 10 }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }) => active && payload?.length ? (
              <TipBody title={String(label)} rows={passes.map((p, i) => ({ label: `${p.pass} runs`, color: COLORS[i],
                value: (payload[0].payload as Record<string, number>)[p.pass] }))} />
            ) : null} />
            {passes.map((p, i) => <Bar key={p.pass} dataKey={p.pass} fill={COLORS[i]} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
