import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useToasts } from "../../lib/toast";
import { cn } from "./cn";
import { Button, Skeleton } from "./primitives";

export function EmptyState({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="text-ink-3">{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-ink-2">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, what = "this data" }: { error: unknown; onRetry?: () => void; what?: string }) {
  const msg = error instanceof Error ? error.message : String(error);
  const offline = /Failed to fetch|NetworkError|Load failed/i.test(msg);
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-bad/30 bg-bad-soft px-4 py-3 text-sm">
      <XCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-bad" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">Could not load {what}</p>
        <p className="mt-0.5 break-words text-ink-2">
          {offline ? "The API did not respond. Check that the backend is running and VITE_API_URL points at it." : msg}
        </p>
      </div>
      {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function LoadingRows({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-4 px-3 py-2.5">
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} className={cn("h-3.5", c === 0 ? "w-40" : "flex-1")} />)}
        </div>
      ))}
    </div>
  );
}

const ICON = { good: CheckCircle2, bad: AlertTriangle, info: Info };

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((t) => {
        const Icon = ICON[t.tone];
        return (
          <div key={t.id} role={t.tone === "bad" ? "alert" : "status"}
            className="pointer-events-auto flex items-start gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5 text-sm shadow-[var(--shadow-pop)]">
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", t.tone === "good" ? "text-good" : t.tone === "bad" ? "text-bad" : "text-info")} />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t.title}</p>
              {t.detail && <p className="mt-0.5 break-words text-ink-2">{t.detail}</p>}
            </div>
            <button aria-label="Dismiss" onClick={() => dismiss(t.id)} className="rounded p-0.5 text-ink-3 hover:text-ink"><X className="size-3.5" /></button>
          </div>
        );
      })}
    </div>
  );
}
