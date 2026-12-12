import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { Badge, Button, Checkbox, FormField, Input, Select, Skeleton, Spinner, type Tone } from "../components/ui/primitives";
import { EmptyState, ErrorState } from "../components/ui/feedback";
import { Panel, Stat, StatRow } from "../components/ui/layout";

const meta: Meta = { title: "Foundations/Primitives" };
export default meta;

const TONES: Tone[] = ["neutral", "accent", "good", "warn", "bad", "info", "edit"];

export const Buttons: StoryObj = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" icon={<Plus className="size-3.5" />}>Start research</Button>
      <Button variant="secondary">Export CSV</Button>
      <Button variant="ghost">Cancel</Button>
      <Button variant="danger">Reject</Button>
      <Button variant="primary" loading>Saving</Button>
      <Button variant="secondary" size="sm" disabled>Disabled</Button>
    </div>
  ),
};

export const Badges: StoryObj = {
  render: () => <div className="flex flex-wrap gap-2">{TONES.map((t) => <Badge key={t} tone={t}>{t}</Badge>)}</div>,
};

export const Form: StoryObj = {
  render: () => (
    <div className="max-w-sm space-y-3">
      <FormField label="App name" htmlFor="n"><Input id="n" placeholder="Linear" /></FormField>
      <FormField label="Domain" htmlFor="d" error="Private or internal hosts are refused."><Input id="d" defaultValue="intranet.local" aria-invalid /></FormField>
      <FormField label="Access tier" htmlFor="t"><Select id="t"><option>self_serve_free</option><option>paid_plan</option></Select></FormField>
      <Checkbox label="Needs review only" />
    </div>
  ),
};

export const LoadingAndEmpty: StoryObj = {
  render: () => (
    <div className="grid gap-4 md:grid-cols-3">
      <Panel title="Loading"><div className="space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4" /><Spinner /></div></Panel>
      <Panel title="Empty"><EmptyState title="Nothing waits for review">Every claim scored above the threshold.</EmptyState></Panel>
      <Panel title="Error"><ErrorState error={new TypeError("Failed to fetch")} what="the overview" onRetry={() => undefined} /></Panel>
    </div>
  ),
};

export const Stats: StoryObj = {
  render: () => (
    <StatRow>
      <Stat label="Apps researched" value="100" sub="10 categories" />
      <Stat label="Claims waiting for review" value="106" tone="warn" sub="below the 0.75 threshold" />
      <Stat label="Claims failing a check" value="40" tone="bad" sub="of 1,000 current claims" />
      <Stat label="Research runs" value="200" tone="good" sub="100% completed" />
    </StatRow>
  ),
};
