import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Pencil, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { z } from "zod";
import { pretty } from "../../lib/format";
import { useReviewClaim } from "../../lib/queries";
import { BOOL_FIELDS, FIELD_LABEL, LIST_FIELDS, OPTIONS } from "../../lib/schema";
import { Button, Checkbox, FormField, Input, Select, Textarea } from "../ui";

type Vals = { value: string | string[]; note: string };

/** The same constraints the backend enforces (research/schema.py), checked before the request is sent. */
export function editSchema(field: string) {
  const note = z.string().max(500, "Keep the note under 500 characters");
  if (LIST_FIELDS.has(field)) return z.object({ value: z.array(z.enum(OPTIONS[field] as [string, ...string[]])).min(1, "Pick at least one"), note });
  if (BOOL_FIELDS.has(field)) return z.object({ value: z.enum(["true", "false", "unknown"]), note });
  if (OPTIONS[field]) return z.object({ value: z.enum(OPTIONS[field] as [string, ...string[]], "Pick a value"), note });
  return z.object({ value: z.string().trim().min(3, "At least 3 characters").max(300, "At most 300 characters"), note });
}

const toApi = (field: string, v: string | string[]) =>
  BOOL_FIELDS.has(field) ? (v === "true" ? true : v === "false" ? false : "unknown") : v;

function initial(field: string, value: unknown): Vals["value"] {
  if (LIST_FIELDS.has(field)) return Array.isArray(value) ? value.map(String) : [];
  if (BOOL_FIELDS.has(field)) return String(value).toLowerCase() === "true" ? "true" : String(value).toLowerCase() === "false" ? "false" : "unknown";
  return value === null || value === undefined ? "" : String(value);
}

export function ReviewControls({ claimId, field, value, compact }: { claimId: number; field: string; value: unknown; compact?: boolean }) {
  const review = useReviewClaim();
  const [mode, setMode] = useState<"idle" | "edit" | "reject">("idle");
  const [note, setNote] = useState("");
  const busy = review.isPending;
  const id = `rv-${claimId}`;

  if (mode === "edit") return <EditForm claimId={claimId} field={field} value={value} onDone={() => setMode("idle")} />;

  return (
    <div className="space-y-2">
      {mode === "reject" && (
        <FormField label="Why is this wrong? (saved with the decision)" htmlFor={`${id}-note`}>
          <Textarea id={`${id}-note`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </FormField>
      )}
      <div className="flex flex-wrap gap-1.5">
        {mode === "reject" ? (
          <>
            <Button size="sm" variant="danger" loading={busy} icon={<X aria-hidden className="size-3.5" />}
              onClick={() => review.mutate({ id: claimId, action: "REJECT", note }, { onSuccess: () => setMode("idle") })}>Reject claim</Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("idle")}>Cancel</Button>
          </>
        ) : (
          <>
            <Button size={compact ? "sm" : "sm"} variant="primary" loading={busy} icon={<Check aria-hidden className="size-3.5" />}
              onClick={() => review.mutate({ id: claimId, action: "APPROVE" })}>Approve</Button>
            <Button size="sm" disabled={busy} icon={<Pencil aria-hidden className="size-3.5" />} onClick={() => setMode("edit")}>Edit</Button>
            <Button size="sm" variant="danger" disabled={busy} icon={<X aria-hidden className="size-3.5" />} onClick={() => setMode("reject")}>Reject</Button>
          </>
        )}
      </div>
    </div>
  );
}

function EditForm({ claimId, field, value, onDone }: { claimId: number; field: string; value: unknown; onDone: () => void }) {
  const review = useReviewClaim();
  const schema = useMemo(() => editSchema(field), [field]);
  const { register, handleSubmit, formState: { errors }, watch, setValue } = useForm<Vals>({
    resolver: zodResolver(schema as never) as unknown as Resolver<Vals>,
    defaultValues: { value: initial(field, value), note: "" },
  });
  const id = `ed-${claimId}`;
  const current = watch("value");
  const err = errors.value?.message;
  const submit = handleSubmit((v) => review.mutate({ id: claimId, action: "EDIT", value: toApi(field, v.value), note: v.note }, { onSuccess: onDone }));

  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-line bg-canvas p-3" aria-label={`Edit ${FIELD_LABEL[field] ?? field}`}>
      {LIST_FIELDS.has(field) ? (
        <fieldset aria-invalid={!!err} aria-describedby={err ? `${id}-error` : undefined}>
          <legend className="mb-1 text-xs font-medium text-ink-2">Corrected {FIELD_LABEL[field]?.toLowerCase() ?? field}</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {OPTIONS[field].map((o) => {
              const list = Array.isArray(current) ? current : [];
              return <Checkbox key={o} label={pretty(o)} checked={list.includes(o)}
                onChange={(e) => setValue("value", e.target.checked ? [...list, o] : list.filter((x) => x !== o), { shouldValidate: true })} />;
            })}
          </div>
          {err && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-bad">{err}</p>}
        </fieldset>
      ) : (
        <FormField label={`Corrected ${FIELD_LABEL[field]?.toLowerCase() ?? field}`} htmlFor={`${id}-value`} error={err}>
          {BOOL_FIELDS.has(field) || OPTIONS[field] ? (
            <Select id={`${id}-value`} aria-invalid={!!err} {...register("value")} className="w-full">
              {(BOOL_FIELDS.has(field) ? ["true", "false", "unknown"] : OPTIONS[field]).map((o) =>
                <option key={o} value={o}>{o === "true" ? "Yes" : o === "false" ? "No" : pretty(o)}</option>)}
            </Select>
          ) : (
            <Input id={`${id}-value`} aria-invalid={!!err} {...register("value")} />
          )}
        </FormField>
      )}
      <FormField label="Note (optional)" htmlFor={`${id}-note`} error={errors.note?.message}>
        <Textarea id={`${id}-note`} rows={2} {...register("note")} />
      </FormField>
      <div className="flex gap-1.5">
        <Button type="submit" size="sm" variant="primary" loading={review.isPending}>Save correction</Button>
        <Button size="sm" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
