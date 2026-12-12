import { Loader2 } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink hover:brightness-110 border-transparent",
  secondary: "bg-surface text-ink border-line-strong hover:bg-surface-2",
  ghost: "bg-transparent text-ink-2 border-transparent hover:bg-surface-2 hover:text-ink",
  danger: "bg-surface text-bad border-line-strong hover:bg-bad-soft",
};
const SIZE: Record<Size, string> = { sm: "h-7 px-2 text-xs gap-1", md: "h-8 px-3 text-sm gap-1.5" };

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, icon, className, children, disabled, type = "button", ...rest }, ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-[5px] border font-medium whitespace-nowrap",
        "transition-colors disabled:cursor-not-allowed disabled:opacity-50", VARIANT[variant], SIZE[size], className)}
      {...rest}>
      {loading ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : icon}
      {children}
    </button>
  );
});

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "edit" | "accent";
const TONE: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2", good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad", info: "bg-info-soft text-info", edit: "bg-edit-soft text-edit",
  accent: "bg-accent-soft text-accent",
};

export function Badge({ tone = "neutral", icon, children, title, className }:
  { tone?: Tone; icon?: ReactNode; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-xs font-medium whitespace-nowrap",
      TONE[tone], className)}>
      {icon}{children}
    </span>
  );
}

const field = "w-full rounded-[5px] border border-line-strong bg-surface px-2 text-sm text-ink placeholder:text-ink-3 " +
  "disabled:opacity-50 aria-[invalid=true]:border-bad";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(field, "h-8", className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...p }, ref) {
  return <textarea ref={ref} className={cn(field, "py-1.5", className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...p }, ref) {
  return <select ref={ref} className={cn(field, "h-8 w-auto pr-7", className)} {...p}>{children}</select>;
});

export function Checkbox({ label, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode }) {
  const box = <input type="checkbox" className={cn("size-3.5 accent-[var(--accent)]", !label && className)} {...p} />;
  return label ? <label className={cn("inline-flex items-center gap-1.5 text-sm text-ink-2", className)}>{box}{label}</label> : box;
}

export function FormField({ label, hint, error, children, htmlFor }:
  { label: string; hint?: string; error?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-ink-2">{label}</label>
      {children}
      {error ? <p id={`${htmlFor}-error`} role="alert" className="text-xs text-bad">{error}</p>
        : hint ? <p id={`${htmlFor}-hint`} className="text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded bg-surface-2", className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1 font-mono text-[11px] text-ink-3">{children}</kbd>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <Loader2 role="status" aria-label={label} className="size-4 animate-spin text-ink-3" />;
}
