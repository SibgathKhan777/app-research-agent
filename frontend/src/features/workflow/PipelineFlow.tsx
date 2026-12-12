import {
  Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { memo, useMemo, useState } from "react";
import type { RunEvent } from "../../lib/api";
import { dateTime, secs } from "../../lib/format";
import { stageDuration, type StageView } from "../../lib/stages";
import { STAGE_STATE, StageBadge } from "../../components/domain";
import { Drawer, EmptyState, cn } from "../../components/ui";
import { COL_W, EDGES, POSITION, ROW_H } from "./layout";

type StageNodeData = { view: StageView };

const StageNode = memo(function StageNode({ data, selected }: NodeProps<Node<StageNodeData>>) {
  const v = data.view;
  const s = STAGE_STATE[v.state];
  const d = stageDuration(v);
  return (
    <div className={cn("w-[164px] rounded-md border bg-surface px-2.5 py-2 text-left shadow-sm",
      selected ? "border-accent ring-2 ring-[var(--focus)]" : "border-line-strong",
      v.state === "pending" && "border-dashed opacity-80")}>
      <Handle id="l" type="target" position={Position.Left} className="!size-1.5 !border-0 !bg-line-strong" />
      <Handle id="t" type="target" position={Position.Top} className="!size-1.5 !border-0 !bg-line-strong" />
      <p className="truncate text-xs font-medium text-ink">{v.label}</p>
      <div className="mt-1 flex items-center justify-between gap-1">
        <StageBadge state={v.state} />
        <span className="tabular text-[10px] text-ink-3">{d !== null ? secs(d) : v.events.length ? `${v.events.length} ev` : ""}</span>
      </div>
      <Handle id="r" type="source" position={Position.Right} className="!size-1.5 !border-0 !bg-line-strong" />
      <Handle id="b" type="source" position={Position.Bottom} className="!size-1.5 !border-0 !bg-line-strong" />
      <span className="sr-only">{s.label}</span>
    </div>
  );
});

const nodeTypes = { stage: StageNode };

/**
 * The research pipeline as a graph. Every node's state comes from the run's stored events
 * (see deriveStages); a stage with no event is drawn as pending, never guessed.
 */
export function PipelineFlow({ stages, hasEvents, height = 400 }: { stages: StageView[]; hasEvents: boolean; height?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const byKey = useMemo(() => Object.fromEntries(stages.map((s) => [s.key, s])), [stages]);

  const nodes: Node<StageNodeData>[] = useMemo(() => stages.map((v) => {
    const [c, r] = POSITION[v.key] ?? [0, 0];
    return { id: v.key, type: "stage", position: { x: c * COL_W, y: r * ROW_H }, data: { view: v },
             draggable: false, connectable: false, ariaLabel: `${v.label}: ${STAGE_STATE[v.state].label}. Open the stage log.` };
  }), [stages]);

  const edges: Edge[] = useMemo(() => EDGES.filter(([a, b]) => byKey[a] && byKey[b]).map(([a, b]) => {
    const src = byKey[a].state, dst = byKey[b].state;
    const done = (src === "completed" || src === "skipped" || src === "needs_review") && dst !== "pending";
    return {
      id: `${a}-${b}`, source: a, target: b, animated: dst === "running", type: "smoothstep",
      // stages in the same column run one after another, so that edge goes down rather than across
      ...(POSITION[a]?.[0] === POSITION[b]?.[0] ? { sourceHandle: "b", targetHandle: "t" } : { sourceHandle: "r", targetHandle: "l" }),
      style: { stroke: dst === "failed" ? "var(--bad)" : done ? "var(--accent)" : "var(--line-strong)", strokeWidth: done ? 1.5 : 1 },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: done ? "var(--accent)" : "var(--line-strong)" },
    };
  }), [byKey]);

  const sel = open ? byKey[open] : null;
  return (
    <div className="relative rounded-md border border-line bg-canvas" style={{ height }}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.08 }}
        minZoom={0.3} maxZoom={1.5} nodesDraggable={false} nodesConnectable={false} elementsSelectable
        onNodeClick={(_, n) => setOpen(n.id)} proOptions={{ hideAttribution: true }} aria-label="Research pipeline graph">
        <Background gap={16} size={1} color="var(--grid)" />
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>
      {!hasEvents && (
        <div className="absolute inset-x-0 top-3 mx-auto w-fit max-w-md rounded-md border border-line bg-surface px-3 py-2 text-center text-xs text-ink-2 shadow-sm">
          No stage events were recorded for this run. Imported batch results carry no step-by-step log, so every stage shows as pending.
        </div>
      )}
      <Drawer open={!!sel} onOpenChange={(o) => !o && setOpen(null)} title={sel?.label ?? ""}
        description={sel ? <span className="inline-flex items-center gap-2"><StageBadge state={sel.state} />{sel.events.length} event(s)</span> : null}>
        {sel && <StageLog events={sel.events} />}
      </Drawer>
    </div>
  );
}

export function StageLog({ events }: { events: RunEvent[] }) {
  if (!events.length) return <EmptyState title="No events for this stage">This stage has not run in this run, so there is nothing to show.</EmptyState>;
  return (
    <ol className="space-y-3">
      {events.map((e) => (
        <li key={e.seq} className="border-l-2 border-line pl-3">
          <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
            <span className="tabular">#{e.seq}</span><span>{dateTime(e.at)}</span>
            <span className={cn("font-medium", e.status === "failed" ? "text-bad" : e.status === "completed" ? "text-good" : "text-ink-2")}>{e.status}</span>
          </p>
          <p className="mt-0.5 text-sm break-words">{e.message || <span className="text-ink-3">(no message)</span>}</p>
          {e.data && Object.keys(e.data).length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-ink-2">Data</summary>
              <pre className="mt-1 max-h-64 overflow-auto rounded bg-surface-2 p-2 font-mono text-[11px] leading-snug">{JSON.stringify(e.data, null, 2)}</pre>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}
