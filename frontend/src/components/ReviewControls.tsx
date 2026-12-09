import { useState } from "react";
import { api, settings, type Claim } from "../lib/api";
export const QUEUE_CHANGED = "queue-changed";
import { BOOL_FIELDS, LIST_FIELDS, OPTIONS, pretty } from "../lib/schema";

function Editor({ field, value, onChange }: { field: string; value: unknown; onChange: (v: unknown) => void }) {
  if (field === "one_liner") {
    return <textarea aria-label="new value" className="w-full rounded border p-2 text-sm" rows={2}
      value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />;
  }
  if (LIST_FIELDS.has(field)) {
    const cur = Array.isArray(value) ? (value as string[]) : [];
    return (
      <div className="flex flex-wrap gap-3" role="group" aria-label="new value">
        {OPTIONS[field].map((o) => (
          <label key={o} className="flex items-center gap-1 text-sm">
            <input type="checkbox" checked={cur.includes(o)}
              onChange={(e) => onChange(e.target.checked ? [...cur, o] : cur.filter((x) => x !== o))} />
            {pretty(o)}
          </label>
        ))}
      </div>
    );
  }
  const options = BOOL_FIELDS.has(field) ? ["true", "false", "unknown"] : OPTIONS[field];
  const shown = typeof value === "boolean" ? String(value) : typeof value === "string" ? value : "";
  return (
    <select aria-label="new value" className="rounded border p-1.5 text-sm" value={shown}
      onChange={(e) => onChange(BOOL_FIELDS.has(field) && e.target.value !== "unknown" ? e.target.value === "true" : e.target.value)}>
      <option value="" disabled>choose…</option>
      {options.map((o) => <option key={o} value={o}>{pretty(o)}</option>)}
    </select>
  );
}

export function ReviewControls({ claim, onDone }: { claim: Claim; onDone: (c: Claim) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<unknown>(claim.value === "unknown" ? "" : claim.value);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(action: "approve" | "edit" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.review(claim.id, { action, value: action === "edit" ? value : undefined, reviewer: settings.reviewer, note });
      window.dispatchEvent(new Event(QUEUE_CHANGED));
      onDone(updated);
    } catch (e) {
      const msg = (e as Error).message;
      setError(/X-API-Key/.test(msg) ? `${msg}. Set your API key under “Settings”.` : msg);
    } finally {
      setBusy(false);
    }
  }

  const btn = "rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50";
  return (
    <div className="space-y-2">
      {editing && <Editor field={claim.field} value={value} onChange={setValue} />}
      <input aria-label="note" placeholder="note (optional)" className="w-full rounded border p-1.5 text-sm"
        value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => submit("approve")} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>Approve</button>
        {editing
          ? <button disabled={busy || value === "" || value === undefined} onClick={() => submit("edit")} className={`${btn} bg-violet-600 text-white hover:bg-violet-700`}>Save edit</button>
          : <button disabled={busy} onClick={() => setEditing(true)} className={`${btn} bg-slate-200 hover:bg-slate-300`}>Edit value</button>}
        <button disabled={busy} onClick={() => submit("reject")} className={`${btn} bg-red-100 text-red-800 hover:bg-red-200`}>Reject</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
