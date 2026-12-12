import type { ReactNode } from "react";
import { cn } from "./cn";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 pb-5">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A titled region. Panels are flat (hairline border, no shadow) so tables and charts carry the weight. */
export function Panel({ title, description, actions, children, className, bodyClassName, id }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
  bodyClassName?: string; id?: string;
}) {
  return (
    <section aria-labelledby={id && title ? `${id}-title` : undefined}
      className={cn("rounded-lg border border-line bg-surface", className)}>
      {(title || actions || description) && (
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            {title && <h2 id={id ? `${id}-title` : undefined} className="text-sm font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-ink-3">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** A single headline number. Label first, so a screen reader hears what the number is before the number. */
export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "bad" | "warn" | "good" }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className={cn("mt-1 text-2xl font-semibold tracking-tight tabular",
        tone === "bad" && "text-bad", tone === "warn" && "text-warn", tone === "good" && "text-good")}>{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-ink-3">{sub}</dd>}
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 divide-line rounded-lg border border-line bg-surface sm:grid-cols-4 sm:divide-x [&>div]:border-line max-sm:[&>div:nth-child(n+3)]:border-t">{children}</dl>;
}
