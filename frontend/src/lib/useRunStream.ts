import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer } from "react";
import { API_URL, rest, type RunEvent, type RunInfo } from "./api";

type State = { run: RunInfo | null; events: RunEvent[]; connection: "idle" | "connecting" | "open" | "closed" | "error" };
type Action =
  | { type: "reset" } | { type: "connecting" } | { type: "open" } | { type: "closed" } | { type: "error" }
  | { type: "run"; run: RunInfo } | { type: "events"; events: RunEvent[] };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return { run: null, events: [], connection: "idle" };
    case "connecting": return { ...s, connection: "connecting" };
    case "open": return { ...s, connection: "open" };
    case "closed": return { ...s, connection: "closed" };
    case "error": return { ...s, connection: "error" };
    case "run": return { ...s, run: a.run };
    case "events": {
      const seen = new Set(s.events.map((e) => e.seq));
      const add = a.events.filter((e) => !seen.has(e.seq));
      return add.length ? { ...s, events: [...s.events, ...add].sort((x, y) => x.seq - y.seq) } : s;
    }
  }
}

/**
 * Follow one run: load what already happened, then subscribe to GET /runs/{id}/stream (Server-Sent Events).
 * EventSource reconnects by itself and resends Last-Event-ID, so events are neither lost nor duplicated.
 * When the run finishes the server closes the stream and the related caches are refreshed.
 */
export function useRunStream(runId: number | null) {
  const [state, dispatch] = useReducer(reducer, { run: null, events: [], connection: "idle" });
  const qc = useQueryClient();

  useEffect(() => {
    dispatch({ type: "reset" });
    if (runId === null) return;
    let cancelled = false;
    let es: EventSource | null = null;
    dispatch({ type: "connecting" });
    rest.runEvents(runId).then(({ run, events }) => {
      if (cancelled) return;
      dispatch({ type: "run", run });
      dispatch({ type: "events", events });
      if (run.status === "done" || run.status === "failed") { dispatch({ type: "closed" }); return; }
      const last = events.at(-1)?.seq ?? 0;
      es = new EventSource(`${API_URL}/runs/${runId}/stream?after=${last}`);
      es.onopen = () => dispatch({ type: "open" });
      es.addEventListener("stage", (m) => dispatch({ type: "events", events: [JSON.parse((m as MessageEvent).data)] }));
      es.addEventListener("run", (m) => {
        const run = JSON.parse((m as MessageEvent).data) as RunInfo;
        dispatch({ type: "run", run });
        if (run.status === "done" || run.status === "failed") {
          es?.close();
          dispatch({ type: "closed" });
          for (const k of [["runs"], ["overview"], ["integrations"], ["queue"], ["integration"]]) qc.invalidateQueries({ queryKey: k });
        }
      });
      es.onerror = () => { if (es?.readyState === EventSource.CLOSED) dispatch({ type: "error" }); };
    }).catch(() => !cancelled && dispatch({ type: "error" }));
    return () => { cancelled = true; es?.close(); };
  }, [runId, qc]);

  return state;
}
