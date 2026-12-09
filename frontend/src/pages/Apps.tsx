import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Run } from "../lib/api";
import { BUILDABILITY, pretty } from "../lib/schema";
import { useAsync } from "../lib/useAsync";
import { Badge, BuildBadge, Loading, Value } from "../components/ui";

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function ResearchForm() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!run || run.status === "done" || run.status === "failed") return;
    const t = setTimeout(() => api.run(run.id).then(setRun).catch((e: Error) => setError(e.message)), 3000);
    return () => clearTimeout(t);
  }, [run]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try { setRun(await api.research(name.trim(), domain.trim())); } catch (err) { setError((err as Error).message); }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="text-sm text-sky-700 hover:underline">+ Research another app</button>;
  return (
    <form onSubmit={start} className="rounded-lg border bg-white p-3 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col">App name<input required value={name} onChange={(e) => setName(e.target.value)} className="rounded border p-1.5" /></label>
        <label className="flex flex-col">Domain<input required placeholder="linear.app" value={domain} onChange={(e) => setDomain(e.target.value)} className="rounded border p-1.5" /></label>
        <button className="rounded bg-slate-900 px-3 py-1.5 text-white disabled:opacity-50" disabled={!!run && run.status !== "done" && run.status !== "failed"}>Research</button>
      </div>
      {error && <p role="alert" className="mt-2 text-red-700">{error}{/X-API-Key/.test(error) && ". Set your API key under “Settings”."}</p>}
      {run && (
        <p className="mt-2" aria-live="polite">
          Run {run.id}: <Badge tone={run.status === "done" ? "green" : run.status === "failed" ? "red" : "amber"}>{run.status}</Badge>{" "}
          {run.status === "done" && <Link className="text-sky-700 hover:underline" to={`/apps/${slugify(name)}`}>open result</Link>}
          {run.status === "failed" && <span className="text-red-700">{run.error}</span>}
          {(run.status === "queued" || run.status === "running") && " — this takes a minute or two"}
        </p>
      )}
    </form>
  );
}

export default function Apps() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const buildability = params.get("buildability") ?? "";
  const needs = params.get("needs_review") === "1";
  const [text, setText] = useState(q);

  useEffect(() => {  // debounce typing into the URL
    const t = setTimeout(() => {
      if (text !== q) setParams((p) => { const n = new URLSearchParams(p); text ? n.set("q", text) : n.delete("q"); return n; }, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [text, q, setParams]);

  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); return n; });
  const cats = useAsync(() => api.categories(), []);
  const apps = useAsync(() => api.apps({ q, category, buildability, needs_review: needs || undefined }), [q, category, buildability, needs]);

  const sel = "rounded border bg-white p-1.5 text-sm";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search apps" placeholder="Search apps…" value={text} onChange={(e) => setText(e.target.value)}
          className="w-64 rounded border bg-white p-1.5 text-sm" />
        <select aria-label="Category" className={sel} value={category} onChange={(e) => set("category", e.target.value)}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.category} value={c.category}>{c.category} ({c.apps})</option>)}
        </select>
        <select aria-label="Buildability" className={sel} value={buildability} onChange={(e) => set("buildability", e.target.value)}>
          <option value="">Any buildability</option>
          {BUILDABILITY.map((b) => <option key={b} value={b}>{pretty(b)}</option>)}
        </select>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={needs} onChange={(e) => set("needs_review", e.target.checked ? "1" : "")} /> Needs review
        </label>
        <span className="ml-auto text-sm text-slate-500">{apps.data ? `${apps.data.total} apps` : ""}</span>
      </div>
      <ResearchForm />
      <Loading error={apps.error} loading={apps.loading && !apps.data} />
      {apps.data && (
        <div className="overflow-x-auto rounded-lg border bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-xs uppercase text-slate-500">
              <tr><th className="p-2">App</th><th className="p-2">Category</th><th className="p-2">Buildability</th>
                <th className="p-2">Access</th><th className="p-2">Auth</th><th className="p-2">Main blocker</th><th className="p-2">Review</th></tr>
            </thead>
            <tbody>
              {apps.data.items.map((a) => (
                <tr key={a.slug} className="border-t hover:bg-slate-50">
                  <td className="p-2 font-medium"><Link className="text-sky-800 hover:underline" to={`/apps/${a.slug}`}>{a.name}</Link></td>
                  <td className="p-2 text-slate-600">{a.category}</td>
                  <td className="p-2"><BuildBadge value={a.buildability} /></td>
                  <td className="p-2"><Value field="access_tier" value={a.access_tier} /></td>
                  <td className="p-2"><Value field="auth_methods" value={a.auth_methods} /></td>
                  <td className="p-2"><Value field="main_blocker" value={a.main_blocker} /></td>
                  <td className="p-2">{a.pending_reviews > 0 && <Badge tone="amber">{a.pending_reviews} to review</Badge>}</td>
                </tr>
              ))}
              {apps.data.items.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-slate-500">No apps match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
