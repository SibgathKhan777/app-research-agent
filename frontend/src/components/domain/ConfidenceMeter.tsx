import { cn, Tooltip } from "../ui";

// Mirrors verification/confidence.py so the breakdown explains the number shown.
export const WEIGHTS: Record<string, number> = { grounded: 0.35, agreement: 0.2, rules: 0.15, support: 0.1, source: 0.1, registry: 0.1, model: 0.1 };
const PART_LABEL: Record<string, string> = {
  grounded: "Quote found on page", agreement: "Second model agrees", rules: "Consistency rules", support: "Quote mentions the claim",
  source: "Official source", registry: "MCP registry", model: "Model's own confidence",
};

export function ConfidenceMeter({ score, parts, caps = [], threshold = 0.75, compact }: {
  score: number | null | undefined; parts?: unknown; caps?: string[]; threshold?: number; compact?: boolean;
}) {
  if (score === null || score === undefined) return <span className="text-xs text-ink-3">not scored</span>;
  const below = score < threshold;
  const p = (parts && typeof parts === "object" ? parts : {}) as Record<string, number>;
  const tip = (
    <div className="space-y-1.5">
      <p className="font-medium">Confidence {score.toFixed(2)} {below ? `(below the ${threshold} review threshold)` : ""}</p>
      {Object.keys(p).length > 0 && (
        <table className="w-full text-[11px]"><tbody>
          {Object.entries(p).map(([k, v]) => (
            <tr key={k}><td className="pr-3 text-ink-2">{PART_LABEL[k] ?? k}</td><td className="tabular text-right">{v.toFixed(2)}</td>
              <td className="tabular pl-2 text-right text-ink-3">×{WEIGHTS[k] ?? "?"}</td></tr>
          ))}
        </tbody></table>
      )}
      {caps.length > 0 && <p className="text-bad">Capped at 0.45: {caps.join("; ")}</p>}
    </div>
  );
  return (
    <Tooltip content={tip}>
      <span tabIndex={0} className={cn("inline-flex items-center gap-2 rounded outline-offset-2", compact ? "w-24" : "w-36")}
        aria-label={`Confidence ${score.toFixed(2)}${below ? ", below review threshold" : ""}`}>
        <span className="relative h-1.5 flex-1 rounded-full bg-surface-2">
          <span className={cn("absolute inset-y-0 left-0 rounded-full", below ? "bg-warn" : "bg-accent")} style={{ width: `${score * 100}%` }} />
          <span aria-hidden className="absolute -top-0.5 -bottom-0.5 w-px bg-ink-3" style={{ left: `${threshold * 100}%` }} />
        </span>
        <span className={cn("tabular text-xs", below ? "text-warn" : "text-ink-2")}>{score.toFixed(2)}</span>
      </span>
    </Tooltip>
  );
}
