import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { FIELD_LABEL } from "../lib/schema";
import { useAsync } from "../lib/useAsync";
import { ClaimCard } from "../components/ClaimCard";
import { ReviewControls } from "../components/ReviewControls";
import { Loading } from "../components/ui";

export default function ReviewQueue() {
  const { data, error, loading, setData } = useAsync(() => api.queue(), []);
  const [field, setField] = useState("");
  const fields = useMemo(() => [...new Set(data?.map((i) => i.claim.field) ?? [])], [data]);
  if (!data) return <Loading error={error} loading={loading} />;
  const shown = data.filter((i) => !field || i.claim.field === field);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Review queue</h1>
        <span className="text-sm text-slate-500">{shown.length} claim{shown.length === 1 ? "" : "s"}, lowest confidence first</span>
        <select aria-label="Filter by field" className="ml-auto rounded border bg-white p-1.5 text-sm" value={field} onChange={(e) => setField(e.target.value)}>
          <option value="">All fields</option>
          {fields.map((f) => <option key={f} value={f}>{FIELD_LABEL[f] ?? f}</option>)}
        </select>
      </div>
      {shown.length === 0 && <p className="rounded bg-emerald-50 p-4 text-emerald-800">Nothing waiting for review.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {shown.map((i) => (
          <div key={i.claim.id}>
            <Link to={`/apps/${i.app_slug}`} className="mb-1 inline-block text-sm font-medium text-sky-800 hover:underline">{i.app_name}</Link>
            <ClaimCard claim={i.claim}>
              <ReviewControls claim={i.claim} onDone={() => setData(data.filter((x) => x.claim.id !== i.claim.id))} />
            </ClaimCard>
          </div>
        ))}
      </div>
    </div>
  );
}
