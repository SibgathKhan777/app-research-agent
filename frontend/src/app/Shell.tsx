import {
  Activity, BarChart3, BookOpenCheck, Boxes, ClipboardCheck, FlaskConical, History, LayoutDashboard, Monitor, Moon,
  PanelLeftClose, PanelLeftOpen, Plug, Settings, Sun,
} from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "../components/ui/cn";
import { Menu, MenuItem, MenuLabel, Tooltip } from "../components/ui/overlay";
import { Badge, Button, Spinner } from "../components/ui/primitives";
import { useConfig, useOverview } from "../lib/queries";
import { useSession, type ThemePref } from "../lib/store";
import { ErrorBoundary } from "./ErrorBoundary";

const NAV: { to: string; label: string; icon: typeof Activity; end?: boolean }[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/workspace", label: "Research workspace", icon: FlaskConical },
  { to: "/integrations", label: "Integrations", icon: Boxes },
  { to: "/mcp", label: "MCP explorer", icon: Plug },
  { to: "/history", label: "Research history", icon: History },
  { to: "/evidence", label: "Evidence explorer", icon: BookOpenCheck },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/review", label: "Review queue", icon: ClipboardCheck },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Shell() {
  const collapsed = useSession((s) => s.sidebarCollapsed);
  const toggle = useSession((s) => s.toggleSidebar);
  const overview = useOverview();
  const pending = overview.data?.claims.pending_review;
  const live = overview.data?.runs.active;
  const loc = useLocation();

  return (
    <div className="flex min-h-dvh bg-canvas text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className={cn("sticky top-0 flex h-dvh shrink-0 flex-col border-r border-line bg-surface transition-[width]",
        collapsed ? "w-14" : "w-56")} aria-label="Primary">
        <div className="flex h-12 items-center gap-2 border-b border-line px-3">
          <Mark />
          {!collapsed && <span className="truncate text-sm font-semibold tracking-tight">Research Intelligence</span>}
        </div>
        <nav className="flex-1 overflow-y-auto p-2">
          <ul className="space-y-0.5">
            {NAV.map(({ to, label, icon: Icon, end }) => {
              const extra = to === "/review" && pending ? pending : to === "/workspace" && live ? live : null;
              const link = (
                <NavLink to={to} end={end} className={({ isActive }) => cn(
                  "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink",
                  isActive && "bg-accent-soft font-medium text-ink hover:bg-accent-soft")}>
                  <Icon aria-hidden className="size-4 shrink-0" />
                  {collapsed ? <span className="sr-only">{label}</span> : <span className="flex-1 truncate">{label}</span>}
                  {extra !== null && !collapsed && (
                    <span className="tabular rounded bg-surface-2 px-1.5 text-[11px] text-ink-2" aria-label={to === "/review" ? `${extra} claims waiting` : `${extra} runs in progress`}>{extra}</span>
                  )}
                </NavLink>
              );
              return <li key={to}>{collapsed ? <Tooltip content={label} side="right">{link}</Tooltip> : link}</li>;
            })}
          </ul>
        </nav>
        <div className="border-t border-line p-2">
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={toggle}
            icon={collapsed ? <PanelLeftOpen aria-hidden className="size-4" /> : <PanelLeftClose aria-hidden className="size-4" />}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{!collapsed && "Collapse"}</Button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-end gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur">
          <ApiStatus />
          <ThemeMenu />
        </header>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-6 py-6 outline-none">
          <ErrorBoundary key={loc.pathname}>
            <Suspense fallback={<div className="grid h-64 place-items-center"><Spinner label="Loading page" /></div>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

function Mark() {
  // Two offset squares: a claim and the evidence under it.
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0">
      <rect x="2" y="2" width="11" height="11" rx="2" fill="var(--accent)" />
      <rect x="7" y="7" width="11" height="11" rx="2" fill="none" stroke="var(--ink)" strokeWidth="1.5" />
    </svg>
  );
}

function ApiStatus() {
  const cfg = useConfig();
  let content: ReactNode;
  if (cfg.isPending) content = <Badge>Checking API</Badge>;
  else if (cfg.isError) content = <Badge tone="bad">API unreachable</Badge>;
  else {
    const c = cfg.data;
    const ok = c.llm.ready && (c.search.composio || c.search.tavily);
    content = (
      <Tooltip content={<div className="space-y-0.5">
        <p>Search: {c.search.composio ? "Composio" : "not configured"}{c.search.tavily ? " + Tavily" : ""}</p>
        <p>Extraction: {c.llm.ready ? c.llm.extraction_backend : "no model configured"}</p>
        <p>Writes: {c.write_protection ? "API key required" : "open (no key set)"}</p>
        {c.problems.map((p) => <p key={p} className="text-warn">{p}</p>)}
      </div>}>
        <span tabIndex={0}><Badge tone={ok ? "good" : "warn"}>{ok ? "Live research ready" : "Read-only: research keys missing"}</Badge></span>
      </Tooltip>
    );
  }
  return <div className="mr-auto flex items-center gap-2">{content}</div>;
}

function ThemeMenu() {
  const theme = useSession((s) => s.theme);
  const setTheme = useSession((s) => s.setTheme);
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const opts: [ThemePref, string, typeof Sun][] = [["system", "Match system", Monitor], ["light", "Light", Sun], ["dark", "Dark", Moon]];
  return (
    <Menu trigger={<Button variant="ghost" size="sm" aria-label={`Theme: ${theme}`} icon={<Icon aria-hidden className="size-4" />} />}>
      <MenuLabel>Theme</MenuLabel>
      {opts.map(([v, l, I]) => (
        <MenuItem key={v} onSelect={() => setTheme(v)}>
          <I aria-hidden className="size-3.5" />{l}{theme === v && <span className="ml-auto text-xs text-accent">current</span>}
        </MenuItem>
      ))}
    </Menu>
  );
}
