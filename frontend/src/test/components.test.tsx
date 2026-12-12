import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { describe, expect, it } from "vitest";
import { Citation } from "../components/domain/Citation";
import { ConfidenceMeter } from "../components/domain/ConfidenceMeter";
import { ValueView } from "../components/domain/ValueView";
import { GroundedBadge, IssueBadges, StageBadge } from "../components/domain/badges";
import { DataTable } from "../components/ui/DataTable";
import { TooltipProvider } from "../components/ui/overlay";
import { StageLog } from "../features/workflow/PipelineFlow";

describe("domain components", () => {
  it("never renders a javascript: link from evidence", () => {
    render(<Citation url="javascript:alert(1)" quote="Hello" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
  });

  it("links real sources in a new tab, safely", () => {
    render(<Citation url="https://docs.acme.com/auth" quote="OAuth 2.0 is supported." official />);
    const a = screen.getByRole("link", { name: /docs\.acme\.com/ });
    expect(a).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByText("Official domain")).toBeInTheDocument();
  });

  it("states the score and whether it is below the review threshold", () => {
    render(<TooltipProvider><ConfidenceMeter score={0.42} threshold={0.75} /></TooltipProvider>);
    expect(screen.getByLabelText("Confidence 0.42, below review threshold")).toBeInTheDocument();
  });

  it("shows unknown values as unknown, lists as chips, booleans as yes/no", () => {
    const { rerender } = render(<ValueView field="access_tier" value="unknown" />);
    expect(screen.getByText("unknown")).toBeInTheDocument();
    rerender(<ValueView field="auth_methods" value={["oauth2", "api_key"]} />);
    expect(screen.getByText("api key")).toBeInTheDocument();
    rerender(<ValueView field="official_mcp" value={false} />);
    expect(screen.getByText("No")).toBeInTheDocument();
  });

  it("pairs every status colour with words", () => {
    render(<><GroundedBadge grounded={false} /><IssueBadges issues={["second_model_disagrees"]} /><StageBadge state="needs_review" /></>);
    expect(screen.getByText("Not grounded")).toBeInTheDocument();
    expect(screen.getByText("Second model disagrees")).toBeInTheDocument();
    expect(screen.getByText("Needs review")).toBeInTheDocument();
  });

  it("renders a stage log from real events and an honest empty state", () => {
    const { rerender } = render(<StageLog events={[{ seq: 3, stage: "extraction", status: "failed", message: "GROQ_API_KEY is not set", data: { model: "x" }, at: "2026-01-01T00:00:00Z" }]} />);
    expect(screen.getByText("GROQ_API_KEY is not set")).toBeInTheDocument();
    expect(screen.getByText("failed")).toBeInTheDocument();
    rerender(<StageLog events={[]} />);
    expect(screen.getByText("No events for this stage")).toBeInTheDocument();
  });
});

type R = { id: number; name: string; n: number };
const cols: ColumnDef<R, unknown>[] = [
  { id: "name", header: "Name", accessorFn: (r) => r.name },
  { id: "n", header: "Count", accessorFn: (r) => r.n },
];

describe("DataTable", () => {
  it("virtualises large data sets instead of rendering every row", () => {
    const data = Array.from({ length: 5000 }, (_, i) => ({ id: i, name: `row ${i}`, n: i }));
    render(<DataTable caption="Big" data={data} columns={cols} getRowId={(r) => String(r.id)} />);
    const body = screen.getAllByRole("rowgroup")[1];
    // jsdom has no layout, so the virtualiser renders only its overscan window
    expect(within(body).queryAllByRole("row").length).toBeLessThan(100);
    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "5001");
  });

  it("sorts locally and reports sort state to assistive tech", async () => {
    const data = [{ id: 1, name: "b", n: 2 }, { id: 2, name: "a", n: 1 }, { id: 3, name: "c", n: 3 }];
    render(<DataTable caption="Small" data={data} columns={cols} getRowId={(r) => String(r.id)} />);
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute("aria-sort", "ascending");
    const cells = screen.getAllByRole("cell").filter((_, i) => i % 2 === 0).map((c) => c.textContent);
    expect(cells).toEqual(["a", "b", "c"]);
  });

  it("selects rows with checkboxes when selection is enabled", async () => {
    let sel = {};
    const data = [{ id: 1, name: "a", n: 1 }];
    render(<DataTable caption="Sel" data={data} columns={cols} getRowId={(r) => String(r.id)} rowSelection={{}} onRowSelectionChange={(u) => { sel = typeof u === "function" ? u({}) : u; }} />);
    await userEvent.click(screen.getByLabelText("Select row 1"));
    expect(sel).toEqual({ "1": true });
  });
});
