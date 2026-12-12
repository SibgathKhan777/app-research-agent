import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleDot, Play, RotateCcw, Unplug } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { ClaimCard, RunStatusBadge, STAGE_STATE, ValueView, ConfidenceMeter, IssueBadges } from "../components/domain";
import { Badge, Button, EmptyState, ErrorState, FormField, Input, LoadingRows, PageHeader, Panel, cn } from "../components/ui";
import { PipelineFlow } from "../features/workflow/PipelineFlow";
import { ApiError, rest, type RunEvent, type RunInfo } from "../lib/api";
import { ago, dateTime, pretty, secs } from "../lib/format";
import { officialMatcher } from "../lib/hooks";
import { hint, useConfig, useIntegration, useRuns, useStages } from "../lib/queries";
import { FIELD_LABEL, FIELD_ORDER } from "../lib/schema";
import { deriveStages } from "../lib/stages";
import { toast } from "../lib/toast";
import { useRunStream } from "../lib/useRunStream";

export const researchSchema = z.object({
  name: z.string().trim().min(1, "Enter the app's name").max(200, "At most 200 characters"),
  domain: z.string().trim().min(3, "Enter the app's domain, for example linear.app")
    .max(300, "At most 300 characters")
    .regex(/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/.*)?$/i, "Use a public domain such as linear.app"),
});
type ResearchForm = z.infer<typeof researchSchema>;

export default function Workspace() {
  const [sp, setSp] = useSearchParams();
  const runId = sp.get("run") ? Number(sp.get("run")) : null;
  const select = (id: number) => setSp({ run: String(id) });

  return (
    <>
      <PageHeader title="Research workspace"
        description="Start a run, then follow each pipeline stage as the backend reports it. Results and their evidence appear on the right once the run is stored." />
      <div className="grid gap-5 xl:grid-cols-[18rem_minmax(0,1fr)_22rem]">
        <div className="space-y-5">
          <StartForm onStarted={select} />
          <RecentRuns current={runId} onSelect={select} />
        </div>
        {runId === null
          ? <Panel className="xl:col-span-2"><EmptyState title="No run selected" icon={<CircleDot className="size-6" />}>
              Start a run, or pick one from the list. Runs started here stream their stage events live; imported batch runs show their stored result.
            </EmptyState></Panel>
          : <RunView runId={runId} onRetried={select} />}
      </div>
    </>
  );
}

function StartForm({ onStarted }: { onStarted: (id: number) => void }) {
  const qc = useQueryClient();
  const cfg = useConfig();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ResearchForm>({
    resolver: zodResolver(researchSchema), defaultValues: { name: "", domain: "" },
  });
  const start = useMutation({
    mutationFn: (v: ResearchForm) => rest.research(v.name, v.domain),
    onSuccess: (run, v) => { qc.invalidateQueries({ queryKey: ["runs"] }); toast({ tone: "info", title: `Research started for ${v.name.trim()}` }); onStarted(run.id); },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 422) setError("domain", { message: e.message });
      else toast({ tone: "bad", title: "Could not start research", detail: hint(e.message) });
    },
  });
  const notReady = cfg.data && !cfg.data.llm.ready;
  return (
    <Panel id="start" title="New research run">
      <form onSubmit={handleSubmit((v) => start.mutate(v))} className="space-y-3" noValidate>
        <FormField label="App name" htmlFor="rs-name" error={errors.name?.message}>
          <Input id="rs-name" placeholder="Linear" autoComplete="off" aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "rs-name-error" : undefined} {...register("name")} />
        </FormField>
        <FormField label="Domain" htmlFor="rs-domain" error={errors.domain?.message} hint="Public domain only. Private and internal hosts are refused.">
          <Input id="rs-domain" placeholder="linear.app" autoComplete="off" spellCheck={false} aria-invalid={!!errors.domain}
            aria-describedby={errors.domain ? "rs-domain-error" : "rs-domain-hint"} {...register("domain")} />
        </FormField>
        {notReady && <p className="rounded bg-warn-soft px-2 py-1.5 text-xs text-ink-2">No extraction model is configured on the server, so a run will stop at the extraction stage. The failed stage will show why.</p>}
        <Button type="submit" variant="primary" className="w-full" loading={start.isPending} icon={<Play aria-hidden className="size-3.5" />}>Start research</Button>
      </form>
    </Panel>
  );
}

function RecentRuns({ current, onSelect }: { current: number | null; onSelect: (id: number) => void }) {
  const runs = useRuns({ limit: 12, offset: 0 }, true);
  return (
    <Panel id="recent-runs" title="Recent runs" bodyClassName="p-0"
      actions={<Link to="/history" className="text-xs text-accent hover:underline">History</Link>}>
      {runs.isPending ? <LoadingRows rows={5} cols={2} /> : runs.isError ? <div className="p-3"><ErrorState what="runs" error={runs.error} /></div> : (
        <ul className="max-h-[28rem] divide-y divide-line overflow-auto">
          {runs.data.items.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onSelect(r.id)} aria-current={current === r.id || undefined}
                className={cn("flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2", current === r.id && "bg-accent-soft hover:bg-accent-soft")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.app_name ?? r.app_slug}</span>
                  <span className="block text-xs text-ink-3">#{r.id}, {pretty(r.pass_name)}, {ago(r.started_at)}</span>
                </span>
                <RunStatusBadge status={r.status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RunView({ runId, onRetried }: { runId: number; onRetried: (id: number) => void }) {
  const { run, events, connection } = useRunStream(runId);
  const stages = useStages();
  const views = useMemo(() => deriveStages(stages.data ?? [], events, run), [stages.data, events, run]);
  const qc = useQueryClient();
  const retry = useMutation({
    mutationFn: () => rest.retry(runId),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["runs"] }); toast({ tone: "info", title: `Retry started as run #${r.id}` }); onRetried(r.id); },
    onError: (e) => toast({ tone: "bad", title: "Retry refused", detail: hint(e.message) }),
  });

  if (connection === "error" && !run) return <div className="xl:col-span-2"><ErrorState what={`run #${runId}`} error="The run could not be loaded. It may not exist." /></div>;
  if (!run) return <Panel className="xl:col-span-2"><LoadingRows rows={8} /></Panel>;

  return (
    <>
      <div className="min-w-0 space-y-5">
        <Panel id="run" title={<span className="flex items-center gap-2">{run.app_name ?? run.app_slug} <span className="font-normal text-ink-3">run #{run.id}</span></span>}
          actions={<>
            <ConnectionBadge state={connection} status={run.status} />
            {run.status === "failed" && <Button size="sm" variant="primary" loading={retry.isPending} onClick={() => retry.mutate()}
              icon={<RotateCcw aria-hidden className="size-3.5" />}>Retry run</Button>}
          </>}>
          <RunFacts run={run} />
          {run.error && <p role="alert" className="mt-3 rounded bg-bad-soft px-3 py-2 text-sm"><span className="font-medium">Failed: </span>{run.error}</p>}
        </Panel>
        <Panel id="graph" title="Pipeline" description="Select a stage to read its log." bodyClassName="p-0">
          <PipelineFlow stages={views} hasEvents={events.length > 0} />
        </Panel>
        <Panel id="timeline" title="Live timeline" description={`${events.length} event(s)`} bodyClassName="p-0">
          <Timeline events={events} labels={Object.fromEntries((stages.data ?? []).map((s) => [s.key, s.label]))} />
        </Panel>
      </div>
      <ResultPanel run={run} events={events} />
    </>
  );
}

function ConnectionBadge({ state, status }: { state: string; status: RunInfo["status"] }) {
  if (status === "done" || status === "failed") return <RunStatusBadge status={status} />;
  if (state === "open") return <Badge tone="info" icon={<span aria-hidden className="size-1.5 animate-pulse rounded-full bg-info motion-reduce:animate-none" />}>Live</Badge>;
  if (state === "error") return <Badge tone="bad" icon={<Unplug aria-hidden className="size-3" />}>Stream lost, reconnecting</Badge>;
  return <Badge>Connecting</Badge>;
}

function RunFacts({ run }: { run: RunInfo }) {
  const facts: [string, ReactNode][] = [
    ["Status", <RunStatusBadge status={run.status} />], ["Pass", pretty(run.pass_name)], ["Model", <span className="font-mono text-xs">{run.model}</span>],
    ["Started", dateTime(run.started_at)], ["Duration", secs(run.seconds)],
    ["Domain", String((run.params as { domain?: string } | null)?.domain ?? "from catalogue")],
  ];
  const retryOf = (run.params as { retry_of?: number } | null)?.retry_of;
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-2">{k}</dt><dd className="mt-0.5 truncate">{v}</dd></div>)}
      </dl>
      {retryOf && <p className="mt-2 text-xs text-ink-3">Retry of <Link className="text-accent underline underline-offset-2" to={`/workspace?run=${retryOf}`}>run #{retryOf}</Link></p>}
      {run.sources.length > 0 && (
        <details className="mt-3 text-sm"><summary className="cursor-pointer text-xs text-ink-2">{run.sources.length} source page(s) read</summary>
          <ul className="mt-1 space-y-0.5 font-mono text-xs text-ink-2">{run.sources.map((s) => <li key={s} className="truncate">{s}</li>)}</ul>
        </details>
      )}
    </>
  );
}

function Timeline({ events, labels }: { events: RunEvent[]; labels: Record<string, string> }) {
  const box = useRef<HTMLOListElement>(null);
  // follow new events inside the list only; never move the page under the reader
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [events.length]);
  if (!events.length) return <p className="px-4 py-6 text-sm text-ink-3">No stage events recorded for this run.</p>;
  return (
    <ol ref={box} aria-live="polite" aria-relevant="additions" className="max-h-80 overflow-auto">
      {events.map((e) => {
        const state = e.status === "started" ? "running" : e.status === "completed" ? "completed" : e.status === "failed" ? "failed" : e.status === "skipped" ? "skipped" : null;
        const S = state ? STAGE_STATE[state] : null;
        return (
          <li key={e.seq} className="flex gap-3 border-b border-line px-4 py-2 text-sm last:border-0">
            <span className="tabular w-16 shrink-0 text-xs text-ink-3">{new Date(e.at).toLocaleTimeString("en-US", { hour12: false })}</span>
            <span className="w-40 shrink-0 truncate text-xs font-medium text-ink-2">{labels[e.stage] ?? e.stage}</span>
            <span className="flex w-24 shrink-0 items-center gap-1 text-xs text-ink-2">
              {S ? <><S.Icon aria-hidden className={cn("size-3", state === "failed" && "text-bad", state === "completed" && "text-good")} />{e.status}</> : "note"}
            </span>
            <span className="min-w-0 flex-1 break-words">{e.message}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ResultPanel({ run, events }: { run: RunInfo; events: RunEvent[] }) {
  const slug = run.app_slug ?? "";
  const integ = useIntegration(slug);
  const scored = [...events].reverse().find((e) => e.stage === "scoring" && e.status === "completed");
  const toReview = ((scored?.data as { to_review?: string[] } | null)?.to_review) ?? null;

  if (run.status !== "done") {
    return <Panel id="result" title="Result">
      <EmptyState title={run.status === "failed" ? "No result: the run failed" : "Waiting for the run to finish"}>
        {run.status === "failed" ? "Open the failed stage in the pipeline to see why, then retry." : "Claims, evidence and confidence appear here once the run is stored."}
      </EmptyState>
    </Panel>;
  }
  if (integ.isPending) return <Panel id="result" title="Result"><LoadingRows rows={8} cols={2} /></Panel>;
  if (integ.isError || !integ.data) return <Panel id="result" title="Result"><ErrorState what="the result" error={integ.error ?? "not found"} /></Panel>;
  const app = integ.data;
  const isOfficial = officialMatcher(app.domains);
  const claims = [...app.claims].sort((a, b) => FIELD_ORDER.indexOf(a.field as never) - FIELD_ORDER.indexOf(b.field as never));
  const pending = claims.filter((c) => c.reviewStatus === "pending").length;

  return (
    <Panel id="result" title="Result" bodyClassName="p-0"
      description={<>Current claims for {app.name}{toReview ? `; scoring sent ${toReview.length} field(s) to review` : ""}</>}
      actions={<Link to={`/integrations/${app.slug}`} className="text-xs text-accent hover:underline">Full record</Link>}>
      <div className="flex flex-wrap gap-2 border-b border-line px-4 py-2 text-xs text-ink-2">
        <span>{app.evidenceCount} evidence quote(s)</span><span aria-hidden>/</span>
        <span>{pending} waiting for review</span><span aria-hidden>/</span>
        <span>mean confidence {app.meanConfidence?.toFixed(2) ?? "n/a"}</span>
      </div>
      <ul className="max-h-[52rem] divide-y divide-line overflow-auto">
        {claims.map((c) => (
          <li key={c.id}>
            <details className="group px-4 py-2.5">
              <summary className="cursor-pointer list-none">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-2">{FIELD_LABEL[c.field] ?? c.field}</span>
                  <ConfidenceMeter score={c.confidenceScore} parts={c.scoreParts} caps={c.scoreCaps} compact />
                </span>
                <span className="mt-1 block text-sm"><ValueView field={c.field} value={c.value} /></span>
                {c.issues.length > 0 && <span className="mt-1 block"><IssueBadges issues={c.issues} /></span>}
              </summary>
              <ClaimCard claim={c} isOfficial={isOfficial} className="pt-2 pb-0" headingLevel={4} />
            </details>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

