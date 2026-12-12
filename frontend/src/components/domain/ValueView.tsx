import { pretty } from "../../lib/format";
import { BOOL_FIELDS, LIST_FIELDS } from "../../lib/schema";

/** A claim value as people read it: lists as chips, booleans as yes/no, "unknown" visibly muted. */
export function ValueView({ field, value }: { field: string; value: unknown }) {
  if (value === null || value === undefined || value === "" || value === "unknown" || (Array.isArray(value) && !value.length)) {
    return <span className="text-ink-3 italic">unknown</span>;
  }
  if (LIST_FIELDS.has(field) && Array.isArray(value)) {
    return (
      <span className="inline-flex flex-wrap gap-1">
        {value.map((v) => <span key={String(v)} className="rounded border border-line px-1.5 text-xs">{pretty(String(v))}</span>)}
      </span>
    );
  }
  if (BOOL_FIELDS.has(field)) {
    const v = String(value);
    return <span>{v === "True" || v === "true" ? "Yes" : v === "False" || v === "false" ? "No" : pretty(v)}</span>;
  }
  return <span>{typeof value === "string" ? (field === "one_liner" ? value : pretty(value)) : JSON.stringify(value)}</span>;
}
