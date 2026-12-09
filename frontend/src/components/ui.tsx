import type { ReactNode } from "react";
import { BOOL_FIELDS, pretty } from "../lib/schema";

export function Badge({ children, tone = "slate", title }: { children: ReactNode; tone?: string; title?: string }) {
  const tones: Record<string, string> = {
    slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-800", blue: "bg-sky-100 text-sky-800",
    amber: "bg-amber-100 text-amber-800", red: "bg-red-100 text-red-800", violet: "bg-violet-100 text-violet-800",
  };
  return <span title={title} className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone] ?? tones.slate}`}>{children}</span>;
}

const BUILD_TONE: Record<string, string> = { ready: "green", ready_with_friction: "amber", blocked: "red" };
export function BuildBadge({ value }: { value: unknown }) {
  if (typeof value !== "string") return <span className="text-slate-400">–</span>;
  return <Badge tone={BUILD_TONE[value] ?? "slate"}>{pretty(value)}</Badge>;
}

export function Value({ field, value }: { field: string; value: unknown }) {
  if (value === "unknown" || value === null || value === undefined) return <span className="text-slate-400 italic">unknown</span>;
  if (Array.isArray(value)) {
    return <span className="flex flex-wrap gap-1">{value.map((v) => <Badge key={String(v)}>{pretty(String(v))}</Badge>)}</span>;
  }
  if (BOOL_FIELDS.has(field) || typeof value === "boolean") return <Badge tone={value ? "green" : "slate"}>{value ? "yes" : "no"}</Badge>;
  if (field === "buildability") return <BuildBadge value={value} />;
  if (field === "one_liner") return <span>{String(value)}</span>;
  return <Badge>{pretty(String(value))}</Badge>;
}

export function ScoreBar({ score, parts, caps, reviewed }: { score: number | null; parts?: Record<string, number> | null; caps?: string[] | null; reviewed?: boolean }) {
  if (score === null) return <span className="text-xs text-slate-400">not scored</span>;
  const color = score >= 0.9 ? "bg-emerald-500" : score >= 0.75 ? "bg-lime-500" : score > 0.45 ? "bg-amber-500" : "bg-red-500";
  const why = [
    ...Object.entries(parts ?? {}).map(([k, v]) => `${k} ${v.toFixed(2)}`),
    ...(caps ?? []).map((c) => `capped: ${c}`),
  ].join(" · ");
  return (
    <span className={`flex items-center gap-2 ${reviewed ? "opacity-60" : ""}`} title={why} aria-label={`confidence ${score.toFixed(2)}`}>
      <span className="h-2 w-20 overflow-hidden rounded bg-slate-200">
        <span className={`block h-full ${color}`} style={{ width: `${Math.round(score * 100)}%` }} />
      </span>
      <span className="text-xs tabular-nums text-slate-600">{score.toFixed(2)}{reviewed && " (machine)"}</span>
    </span>
  );
}

const VERIFY_TONE: Record<string, string> = { verified: "green", repaired: "blue", flagged: "amber", unchecked: "slate" };
export function VerifyBadge({ status }: { status: string }) {
  const hint: Record<string, string> = {
    verified: "confirmed by an independent check (e.g. the MCP registry)",
    repaired: "failed an automated check and was re-derived",
    flagged: "carries unresolved check flags",
    unchecked: "no automated check raised anything",
  };
  return <Badge tone={VERIFY_TONE[status] ?? "slate"} title={hint[status]}>{status}</Badge>;
}

export function GroundedBadge({ grounded }: { grounded: boolean | null }) {
  if (grounded === null) return <Badge title="no quote to check">no quote</Badge>;
  return grounded ? <Badge tone="green" title="the quote was found on the cited page">quote found</Badge>
    : <Badge tone="red" title="the quote could not be found on the cited page">quote not found</Badge>;
}

const REVIEW_TONE: Record<string, string> = { pending: "amber", approved: "green", edited: "violet", rejected: "red" };
export function ReviewBadge({ status }: { status: string }) {
  if (status === "none") return null;
  return <Badge tone={REVIEW_TONE[status] ?? "slate"}>{status === "pending" ? "needs review" : status}</Badge>;
}

export function Citation({ url, quote }: { url: string; quote: string }) {
  let host = url;
  try { host = new URL(url).host; } catch { /* keep raw */ }
  return (
    <figure className="border-l-2 border-slate-300 pl-3 text-sm">
      <blockquote className="text-slate-700">“{quote}”</blockquote>
      <figcaption className="mt-0.5">
        <a href={url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">{host}</a>
      </figcaption>
    </figure>
  );
}

export function Loading({ error, loading }: { error: string | null; loading: boolean }) {
  if (error) return <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">Could not load: {error}</p>;
  return loading ? <p className="text-sm text-slate-500">Loading…</p> : null;
}
