import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, ErrorState, FormField, Input, LoadingRows, PageHeader, Panel, Select } from "../components/ui";
import { API_URL } from "../lib/api";
import { useConfig } from "../lib/queries";
import { useSession, type ThemePref } from "../lib/store";
import { toast } from "../lib/toast";

const schema = z.object({
  reviewer: z.string().trim().max(80, "At most 80 characters"),
  apiKey: z.string().trim().max(200, "At most 200 characters"),
});
type Vals = z.infer<typeof schema>;

export default function Settings() {
  const s = useSession();
  const { register, handleSubmit, formState: { errors, isDirty }, reset } = useForm<Vals>({
    resolver: zodResolver(schema), defaultValues: { reviewer: s.reviewer, apiKey: s.apiKey },
  });
  const save = handleSubmit((v) => { s.setReviewer(v.reviewer); s.setApiKey(v.apiKey); reset(v); toast({ tone: "good", title: "Settings saved" }); });

  return (
    <>
      <PageHeader title="Settings" description="Preferences for this browser, and a read-only view of how the server is configured." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel id="you" title="You">
          <form onSubmit={save} className="space-y-4">
            <FormField label="Reviewer name" htmlFor="st-reviewer" hint="Saved with every review decision you make." error={errors.reviewer?.message}>
              <Input id="st-reviewer" autoComplete="name" {...register("reviewer")} />
            </FormField>
            <FormField label="API key for write actions" htmlFor="st-key" error={errors.apiKey?.message}
              hint="This service's own key (API_KEY on the server), needed to start runs and record reviews when the server sets one. Kept in this browser only; it is not a Composio, Tavily or model key.">
              <Input id="st-key" type="password" autoComplete="off" {...register("apiKey")} />
            </FormField>
            <Button type="submit" variant="primary" disabled={!isDirty}>Save settings</Button>
          </form>
          <div className="mt-6 border-t border-line pt-4">
            <FormField label="Theme" htmlFor="st-theme">
              <Select id="st-theme" value={s.theme} onChange={(e) => s.setTheme(e.target.value as ThemePref)}>
                <option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option>
              </Select>
            </FormField>
          </div>
        </Panel>
        <ServerStatus />
      </div>
    </>
  );
}

function ServerStatus() {
  const c = useConfig();
  return (
    <Panel id="server" title="Server configuration" description={<>Read from {API_URL}/config/status. Only whether each key is set is reported; the keys themselves never reach the browser.</>}>
      {c.isError ? <ErrorState what="server status" error={c.error} onRetry={() => c.refetch()} /> : c.isPending ? <LoadingRows rows={6} cols={2} /> : (
        <>
          <dl className="divide-y divide-line text-sm">
            <Row k="Composio (search and page fetch)" ok={c.data.search.composio} />
            <Row k="Tavily key" ok={c.data.search.tavily} />
            <Row k="Groq key" ok={c.data.llm.groq} />
            <Row k="Local model CLI" ok={c.data.llm.cli} />
            <Row k="Extraction model ready" ok={c.data.llm.ready} v={c.data.llm.extraction_backend} />
            <Row k="Second-model cross-check" ok={c.data.second_model} />
            <Row k="Writes need an API key" ok={c.data.write_protection} />
            <Row k="Review threshold" v={c.data.review_threshold} />
            <Row k="Research rate limit" v={`${c.data.rate_limit.research_runs} runs per ${Math.round(c.data.rate_limit.window_s / 60)} min per client`} />
            <Row k="Database" v={c.data.database} />
          </dl>
          {c.data.problems.length > 0 && (
            <ul className="mt-3 space-y-1 rounded bg-warn-soft px-3 py-2 text-sm text-ink-2">{c.data.problems.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
          <p className="mt-3 text-xs text-ink-3">{c.data.search.note}</p>
        </>
      )}
    </Panel>
  );
}

function Row({ k, ok, v }: { k: string; ok?: boolean; v?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-ink-2">{k}</dt>
      <dd className="flex items-center gap-1.5">
        {ok !== undefined && (ok ? <><CheckCircle2 aria-hidden className="size-4 text-good" /><span>Yes</span></> : <><XCircle aria-hidden className="size-4 text-ink-3" /><span className="text-ink-2">No</span></>)}
        {v !== undefined && <span className="font-mono text-xs">{v}</span>}
      </dd>
    </div>
  );
}
