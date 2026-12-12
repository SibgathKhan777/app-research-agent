import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Legend, TipBody } from "./ChartFrame";

const SERIES = [
  { key: "runs", label: "Runs", color: "var(--series-1)" },
  { key: "failed", label: "Failed runs", color: "var(--series-2)" },
  { key: "reviews", label: "Review decisions", color: "var(--series-3)" },
] as const;

type Day = { date: string; runs: number; failed: number; reviews: number };

/** Daily activity from stored runs and review actions (Recharts). */
export function ActivityChart({ days, height = 220 }: { days: Day[]; height?: number }) {
  return (
    <div>
      <div className="mb-2"><Legend items={SERIES.map((s) => ({ label: s.label, color: s.color }))} /></div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 4, right: 8, bottom: 0, left: -12 }} barGap={2} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="date" tickLine={false} axisLine={{ stroke: "var(--line-strong)" }} tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }) => active && payload?.length ? (
              <TipBody title={String(label)} rows={SERIES.map((s) => ({ label: s.label, color: s.color,
                value: (payload[0].payload as Day)[s.key] }))} />
            ) : null} />
            {SERIES.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
