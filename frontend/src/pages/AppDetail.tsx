import { Link, useParams } from "react-router-dom";
import { api, type Claim } from "../lib/api";
import { useAsync } from "../lib/useAsync";
import { ClaimCard } from "../components/ClaimCard";
import { ReviewControls } from "../components/ReviewControls";
import { Badge, BuildBadge, Loading } from "../components/ui";

export default function AppDetail() {
  const { slug = "" } = useParams();
  const { data, error, loading, setData } = useAsync(() => api.app(slug), [slug]);
  if (!data) return <Loading error={error} loading={loading} />;

  const replace = (c: Claim) => setData({ ...data, claims: data.claims.map((x) => (x.id === c.id ? c : x)) });
  const build = data.claims.find((c) => c.field === "buildability")?.value;
  const pending = data.claims.filter((c) => c.review_status === "pending").length;
  return (
    <div className="space-y-4">
      <Link to="/" className="text-sm text-sky-700 hover:underline">← All apps</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{data.name}</h1>
        <Badge>{data.category}</Badge>
        <BuildBadge value={build} />
        {data.in_composio && <Badge tone="violet" title="has a toolkit in Composio's catalogue">in Composio</Badge>}
        {pending > 0 && <Badge tone="amber">{pending} claim{pending > 1 ? "s" : ""} need review</Badge>}
      </header>
      <p className="text-sm text-slate-600">
        {data.hint}{data.docs_url && <> · <a className="text-sky-700 hover:underline" target="_blank" rel="noreferrer" href={data.docs_url}>developer docs</a></>}
      </p>
      {data.notes && <p className="rounded bg-slate-100 p-3 text-sm text-slate-700">{data.notes}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {data.claims.map((c) => (
          <ClaimCard key={c.id} claim={c}>
            {c.review_status === "pending" && <ReviewControls claim={c} onDone={replace} />}
          </ClaimCard>
        ))}
      </div>
    </div>
  );
}
