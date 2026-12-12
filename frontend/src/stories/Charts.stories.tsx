import type { Meta, StoryObj } from "@storybook/react-vite";
import { BarList } from "../components/charts/BarList";
import { Histogram } from "../components/charts/Histogram";
import { Panel } from "../components/ui/layout";
import { PipelineFlow } from "../features/workflow/PipelineFlow";
import { deriveStages } from "../lib/stages";
import { EVENTS, RUN, STAGES } from "./recordedRun";

const meta: Meta = { title: "Data/Charts and pipeline" };
export default meta;

// Counts below are the imported 100-app catalogue (GET /overview, /analytics), copied for a static story.
export const Buildability: StoryObj = {
  render: () => (
    <Panel title="Can an agent build on it?" className="max-w-md">
      <BarList label="Buildability" total={100} items={[{ key: "ready", count: 37 }, { key: "ready_with_friction", count: 53 }, { key: "blocked", count: 10 }]} />
    </Panel>
  ),
};

export const ConfidenceHistogram: StoryObj = {
  render: () => (
    <Panel title="Confidence distribution" className="max-w-2xl">
      <Histogram threshold={0.75} bins={Array.from({ length: 10 }, (_, i) => ({ lo: i / 10, hi: (i + 1) / 10,
        count: [0, 0, 0, 0, 81, 2, 6, 23, 25, 863][i] }))} />
    </Panel>
  ),
};

export const PipelineFromRecordedEvents: StoryObj = {
  name: "Pipeline (recorded run #203)",
  render: () => (
    <Panel title="Pipeline" description="Replays the stage events the backend stored for a real failed run.">
      <PipelineFlow stages={deriveStages(STAGES, EVENTS, RUN)} hasEvents />
    </Panel>
  ),
};

export const PipelineWithoutEvents: StoryObj = {
  name: "Pipeline (imported run, no events)",
  render: () => <Panel title="Pipeline"><PipelineFlow stages={deriveStages(STAGES, [], { ...RUN, status: "done" })} hasEvents={false} /></Panel>,
};
