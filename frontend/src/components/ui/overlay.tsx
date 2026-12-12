import * as D from "@radix-ui/react-dialog";
import * as M from "@radix-ui/react-dropdown-menu";
import * as T from "@radix-ui/react-tabs";
import * as Tip from "@radix-ui/react-tooltip";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

/** Modal dialog: focus trapped, Escape closes, focus returns to the trigger. */
export function Dialog({ open, onOpenChange, title, description, children, footer, wide }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode;
  footer?: ReactNode; wide?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <D.Content className={cn("fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2",
          "overflow-auto rounded-lg border border-line bg-surface p-5 shadow-[var(--shadow-pop)]", wide ? "max-w-3xl" : "max-w-md")}>
          <D.Title className="text-base font-semibold">{title}</D.Title>
          {description ? <D.Description className="mt-1 text-sm text-ink-2">{description}</D.Description>
            : <D.Description className="sr-only">{title}</D.Description>}
          <div className="mt-4">{children}</div>
          {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
          <D.Close aria-label="Close" className="absolute top-3 right-3 rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink">
            <X className="size-4" />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Side panel for inspecting one thing without leaving the list. */
export function Drawer({ open, onOpenChange, title, description, children, width = "max-w-xl" }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; width?: string;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <D.Content className={cn("fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-surface shadow-[var(--shadow-pop)]", width)}>
          <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3">
            <div className="min-w-0">
              <D.Title className="truncate text-base font-semibold">{title}</D.Title>
              <D.Description className={description ? "mt-0.5 text-sm text-ink-2" : "sr-only"}>{description ?? "Details"}</D.Description>
            </div>
            <D.Close aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink"><X className="size-4" /></D.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-auto px-5 py-4">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  if (!content) return <>{children}</>;
  return (
    <Tip.Root delayDuration={250}>
      <Tip.Trigger asChild>{children}</Tip.Trigger>
      <Tip.Portal>
        <Tip.Content side={side} sideOffset={6}
          className="z-50 max-w-xs rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-ink shadow-[var(--shadow-pop)]">
          {content}
        </Tip.Content>
      </Tip.Portal>
    </Tip.Root>
  );
}
export const TooltipProvider = Tip.Provider;

export function Menu({ trigger, children, align = "end" }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={4}
          className="z-50 min-w-44 rounded-md border border-line bg-surface p-1 text-sm shadow-[var(--shadow-pop)]">
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}
const item = "flex cursor-default items-center gap-2 rounded px-2 py-1.5 text-ink-2 outline-none data-[highlighted]:bg-surface-2 data-[highlighted]:text-ink";
export const MenuItem = ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) =>
  <M.Item className={item} onSelect={onSelect}>{children}</M.Item>;
export const MenuCheckbox = ({ children, checked, onChange }: { children: ReactNode; checked: boolean; onChange: (v: boolean) => void }) => (
  <M.CheckboxItem className={item} checked={checked} onCheckedChange={(v) => onChange(v === true)}
    onSelect={(e) => e.preventDefault()}>
    <span aria-hidden className={cn("grid size-3.5 place-items-center rounded-sm border border-line-strong text-[10px]",
      checked && "border-accent bg-accent text-accent-ink")}>{checked ? "✓" : ""}</span>
    {children}
  </M.CheckboxItem>
);
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2 py-1 text-xs text-ink-3">{children}</M.Label>;

export function Tabs({ value, onValueChange, tabs, children, label }: {
  value: string; onValueChange: (v: string) => void; tabs: { value: string; label: ReactNode }[]; children: ReactNode; label: string;
}) {
  return (
    <T.Root value={value} onValueChange={onValueChange}>
      <T.List aria-label={label} className="flex gap-4 border-b border-line">
        {tabs.map((t) => (
          <T.Trigger key={t.value} value={t.value}
            className="-mb-px border-b-2 border-transparent px-0.5 pb-2 text-sm text-ink-2 hover:text-ink data-[state=active]:border-accent data-[state=active]:font-medium data-[state=active]:text-ink">
            {t.label}
          </T.Trigger>
        ))}
      </T.List>
      {children}
    </T.Root>
  );
}
export const TabPanel = ({ value, children }: { value: string; children: ReactNode }) =>
  <T.Content value={value} className="pt-4 outline-none">{children}</T.Content>;
