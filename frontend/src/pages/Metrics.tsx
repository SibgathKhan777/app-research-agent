import { api, type Rate } from "../lib/api";
import { FIELD_LABEL } from "../lib/schema";
import { useAsync } from "../lib/useAsync";
import { Loading } from "../components/ui";

export const pct = (r: Rate) => (r.rate === null ? "n/a" : `${(r.rate * 100).toFixed(1)}%`);
const ci = (r: Rate) => (r.ci95 ? `95% CI ${Math.round(r.ci95[0] * 100)}–${Math.round(r.ci95[1] * 100)}%` : "");

function Card({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </div>
  );
}

const ROUTERS: Record<string, string> = {
  score_below_threshold: "Computed score below threshold",
  model_label_low: "Model's own “low” label",
  no_routing: "No routing (accept everything)",
};

export default function Metrics() {
  const { data: m, error, loading } = useAsync(() => api.metrics(), []);
  if (!m) return <Loading error={error} loading={loading} />;
  const o = m.review.reviewer_override;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Evaluation</h1>
      <p className="text-sm text-slate-600">
        Measured on {m.labelled_sample.fields} hand-labelled fields across {m.labelled_sample.apps} apps. {m.labelled_sample.labeller}.
        Every rate shows its counts and a 95% interval; the sample is small.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Accuracy vs labels" value={pct(m.accuracy.overall)} sub={`${m.accuracy.overall.k}/${m.accuracy.overall.n} · ${ci(m.accuracy.overall)}`} />
        <Card title="Quotes found on page" value={pct(m.grounding.current)} sub={`pass 1: ${pct(m.grounding.pass1)}`} />
        <Card title="Routed to human review" value={pct(m.review.routed_to_review)} sub={`${m.review.routed_to_review.k}/${m.review.routed_to_review.n} claims · ${m.review.still_pending} pending`} />
        <Card title="Reviewer override rate" value={o.n ? pct(o) : "no reviews yet"} sub={`${o.edited} edited · ${o.rejected} rejected · ${o.approved} approved`} />
      </div>

      <section>
        <h2 className="mb-2 font-semibold">Calibration: does a higher score mean more often right?</h2>
        <div className="space-y-2 rounded-lg border bg-white p-4">
          {m.calibration.bins.map((b) => (
            <div key={b.range[0]} className="flex items-center gap-3 text-sm">
              <span className="w-24 tabular-nums text-slate-600">{b.range[0].toFixed(2)}–{b.range[1].toFixed(2)}</span>
              <span className="h-3 flex-1 overflow-hidden rounded bg-slate-100">
                <span className="block h-full bg-sky-500" style={{ width: `${(b.rate ?? 0) * 100}%` }} />
              </span>
              <span className="w-56 tabular-nums text-slate-700">{b.n ? `${pct(b)} correct (${b.k}/${b.n})` : "no claims"}</span>
            </div>
          ))}
          <p className="pt-1 text-xs text-slate-500">
            AUROC {m.calibration.auroc ?? "n/a"} · ECE {m.calibration.ece ?? "n/a"} · Brier {m.calibration.brier ?? "n/a"}. The score ranks claims; it is not a fitted probability.
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Which rule should decide what a human sees? (review threshold {m.threshold})</h2>
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-xs uppercase text-slate-500">
              <tr><th className="p-2">Rule</th><th className="p-2">Claims reviewed</th><th className="p-2">Errors caught</th><th className="p-2">Accuracy of the rest</th></tr>
            </thead>
            <tbody>
              {Object.entries(m.routing).map(([k, r]) => (
                <tr key={k} className="border-t">
                  <td className="p-2">{ROUTERS[k] ?? k}</td>
                  <td className="p-2 tabular-nums">{r.reviewed_share.k}/{r.reviewed_share.n}</td>
                  <td className="p-2 tabular-nums">{r.errors_caught.k}/{r.errors_caught.n}</td>
                  <td className="p-2 tabular-nums">{pct(r.accuracy_if_auto_accepted)} ({r.accuracy_if_auto_accepted.k}/{r.accuracy_if_auto_accepted.n})</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 font-semibold">Accuracy by field</h2>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full text-left text-sm">
              <tbody>
                {Object.entries(m.accuracy.per_field).map(([f, r]) => (
                  <tr key={f} className="border-t first:border-t-0">
                    <td className="p-2">{FIELD_LABEL[f] ?? f}</td>
                    <td className="p-2 tabular-nums">{r.k}/{r.n}</td>
                    <td className="p-2 tabular-nums">{pct(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2 className="mb-2 font-semibold">Accuracy by signal (full marks vs below)</h2>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full text-left text-sm">
              <tbody>
                {Object.entries(m.signals).map(([s, v]) => (
                  <tr key={s} className="border-t first:border-t-0">
                    <td className="p-2">{s}</td>
                    <td className="p-2 tabular-nums">{v.full.k}/{v.full.n}</td>
                    <td className="p-2 tabular-nums text-slate-500">vs {v.below_full.k}/{v.below_full.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Latency per app: median {m.latency.median_s ?? "n/a"}s, p90 {m.latency.p90_s ?? "n/a"}s ({m.latency.runs} runs).
            Tokens per live run: {m.usage.tokens_per_run ?? "not recorded for the 100-app batch"}.
          </p>
        </section>
      </div>

      <section>
        <h2 className="mb-1 font-semibold">Limits of these numbers</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{m.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
      </section>
    </div>
  );
}
