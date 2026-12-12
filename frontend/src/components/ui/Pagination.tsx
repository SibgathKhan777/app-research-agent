import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Select } from "./primitives";

export function Pagination({ total, limit, offset, onChange, sizes = [25, 50, 100] }: {
  total: number; limit: number; offset: number; onChange: (p: { limit: number; offset: number }) => void; sizes?: number[];
}) {
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(total, offset + limit);
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-ink-2">
      <span className="tabular" aria-live="polite">{from}–{to} of {total.toLocaleString("en-US")}</span>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5">Rows
          <Select aria-label="Rows per page" className="h-7 text-xs" value={limit}
            onChange={(e) => onChange({ limit: Number(e.target.value), offset: 0 })}>
            {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </label>
        <Button size="sm" variant="ghost" aria-label="Previous page" disabled={page <= 1}
          onClick={() => onChange({ limit, offset: Math.max(0, offset - limit) })} icon={<ChevronLeft aria-hidden className="size-3.5" />} />
        <span className="tabular">Page {page} of {pages}</span>
        <Button size="sm" variant="ghost" aria-label="Next page" disabled={page >= pages}
          onClick={() => onChange({ limit, offset: offset + limit })} icon={<ChevronRight aria-hidden className="size-3.5" />} />
      </div>
    </nav>
  );
}
