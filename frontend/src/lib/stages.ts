import type { RunEvent, RunInfo } from "./api";

export type NodeState = "pending" | "running" | "completed" | "failed" | "skipped" | "needs_review";

export type StageView = {
  key: string; label: string; state: NodeState; events: RunEvent[];
  startedAt: string | null; endedAt: string | null; message: string;
};

/**
 * Turn the run's event log into one state per pipeline stage. Only events decide a state: a stage with
 * no events is "pending" while the run is active and stays "pending" (never ran) once it is over.
 */
export function deriveStages(stages: { key: string; label: string }[], events: RunEvent[], run: RunInfo | null): StageView[] {
  return stages.map(({ key, label }) => {
    const evs = events.filter((e) => e.stage === key);
    const last = [...evs].reverse().find((e) => e.status !== "info");
    let state: NodeState = "pending";
    if (last?.status === "started") state = run && (run.status === "failed" || run.status === "done") ? "failed" : "running";
    else if (last?.status === "completed") state = "completed";
    else if (last?.status === "failed") state = "failed";
    else if (last?.status === "skipped") state = "skipped";
    else if (evs.length) state = "running";
    const toReview = (last?.data as { to_review?: unknown[] } | null)?.to_review;
    if (state === "completed" && (key === "scoring" || key === "store") && Array.isArray(toReview) && toReview.length) {
      state = "needs_review";
    }
    return {
      key, label, state, events: evs,
      startedAt: evs.find((e) => e.status === "started")?.at ?? evs[0]?.at ?? null,
      endedAt: last && last.status !== "started" ? last.at : null,
      message: (last ?? evs.at(-1))?.message ?? "",
    };
  });
}

export function stageDuration(s: StageView): number | null {
  if (!s.startedAt || !s.endedAt) return null;
  return (new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) / 1000;
}
