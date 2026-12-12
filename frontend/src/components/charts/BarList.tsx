import { pretty } from "../../lib/format";
import { cn } from "../ui";

/**
 * Ranked counts as horizontal bars (one series, so no legend; values are labelled directly).
 * With onSelect each row is a button that drills down into the matching records.
 */
export function BarList({ items, total, onSelect, color = "var(--series-1)", label }: {
  items: { key: string; count: number }[]; total?: number; onSelect?: (key: string) => void; color?: string; label: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul aria-label={label} className="space-y-0.5">
      {items.map((i) => {
        const inner = (
          <>
            <span className="w-36 shrink-0 truncate text-xs text-ink-2" title={pretty(i.key)}>{pretty(i.key)}</span>
            <span className="relative h-3 flex-1">
              <span aria-hidden className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${Math.max(1, (i.count / max) * 100)}%`, background: color }} />
            </span>
            <span className="tabular w-20 shrink-0 text-right text-xs text-ink">
              {i.count.toLocaleString("en-US")}{total ? <span className="text-ink-3"> ({Math.round((i.count / total) * 100)}%)</span> : null}
            </span>
          </>
        );
        return (
          <li key={i.key}>
            {onSelect ? (
              <button type="button" onClick={() => onSelect(i.key)} title={`Show ${pretty(i.key)}`}
                className={cn("flex h-7 w-full items-center gap-3 rounded px-1 text-left hover:bg-surface-2")}>{inner}</button>
            ) : <div className="flex h-7 items-center gap-3 px-1">{inner}</div>}
          </li>
        );
      })}
    </ul>
  );
}
