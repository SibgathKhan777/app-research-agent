import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import IntegrationDetail from "../pages/IntegrationDetail";
import Integrations from "../pages/Integrations";
import Overview from "../pages/Overview";
import Review from "../pages/Review";
import Settings from "../pages/Settings";
import Workspace from "../pages/Workspace";
import { useSession } from "../lib/store";
import { config, detail, integrations, overview, queue } from "./fixtures";
import { mockApi, renderAt } from "./util";

const runs = { total: 0, limit: 6, offset: 0, items: [] };

async function noA11yViolations(container: HTMLElement) {
  // colour contrast needs real layout; it is covered by the Playwright run in a browser
  const r = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}

beforeEach(() => { useSession.setState({ apiKey: "", reviewer: "", compare: [], theme: "system" }); });

describe("Overview", () => {
  it("shows the real figures and links each one to its records", async () => {
    mockApi({ "/overview": overview, "/runs": runs, "/config/status": config });
    const { container } = renderAt(<Overview />);
    expect(await screen.findByText("Apps researched")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "2" }).map((a) => a.getAttribute("href"))).toContain("/review");
    expect(screen.getByText(/claims an official MCP server for 1 more apps than the registry confirms/)).toBeInTheDocument();
    await noA11yViolations(container);
  });

  it("explains an unreachable API instead of showing zeros", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderAt(<Overview />);
    expect(await screen.findByText(/The API did not respond/)).toBeInTheDocument();
  });
});

describe("Integrations explorer", () => {
  it("lists rows from GraphQL and sends sort and filters to the server", async () => {
    const api = mockApi({ "gql:Integrations": integrations, "gql:Categories": { categories: [{ category: "CRM and Sales", apps: 3 }] } });
    const { container } = renderAt(<Integrations />, { path: "/integrations", route: "/integrations" });
    expect(await screen.findByRole("link", { name: "Acme" })).toBeInTheDocument();
    expect(screen.getByText("claimed only")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /To review/ }));
    await waitFor(() => expect(api.calls.filter((c) => c.op === "Integrations").at(-1)?.variables).toMatchObject({ sort: "PENDING_REVIEWS" }));

    await userEvent.selectOptions(screen.getByLabelText("Buildability"), "blocked");
    await waitFor(() => expect(api.calls.filter((c) => c.op === "Integrations").at(-1)?.variables?.filter).toMatchObject({ buildability: "blocked" }));
    await noA11yViolations(container);
  });

  it("keeps at most four apps for comparison", async () => {
    mockApi({ "gql:Integrations": integrations, "gql:Categories": { categories: [] } });
    useSession.setState({ compare: ["a", "b", "c"] });
    renderAt(<Integrations />, { path: "/integrations", route: "/integrations" });
    await userEvent.click(await screen.findByLabelText("Select row acme"));
    expect(useSession.getState().compare).toEqual(["a", "b", "c", "acme"]);
    await userEvent.click(screen.getByLabelText("Select row globex"));
    expect(useSession.getState().compare).toHaveLength(4);
  });
});

describe("Integration detail", () => {
  it("shows claims with evidence, MCP listings marked as not executed, and runs", async () => {
    mockApi({ "gql:IntegrationDetail": detail });
    renderAt(<IntegrationDetail />, { path: "/integrations/acme", route: "/integrations/:slug" });
    expect(await screen.findByRole("heading", { name: "Acme" })).toBeInTheDocument();
    expect(screen.getAllByText("API access requires the Business plan.", { selector: "blockquote" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Official domain").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("tab", { name: /MCP servers/ }));
    expect(await screen.findByText(/none was installed or executed/)).toBeInTheDocument();
    expect(screen.getByText("Community listing")).toBeInTheDocument();
  });
});

describe("Review queue", () => {
  it("approves a claim optimistically and stores the reviewer", async () => {
    useSession.setState({ reviewer: "sam" });
    let release!: () => void;
    const api = mockApi({
      "gql:ReviewQueue": queue, "gql:IntegrationDetail": detail, "/overview": overview,
      "gql:ReviewClaim": () => new Promise((r) => { release = () => r({ reviewClaim: { ...queue.reviewQueue[0].claim, reviewStatus: "approved" } }); }),
    });
    renderAt(<Review />, { path: "/review", route: "/review" });
    const list = await screen.findByRole("list", { name: "Claims waiting for review" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    // removed before the server answers
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(1));
    const call = api.calls.find((c) => c.op === "ReviewClaim");
    expect(call?.variables).toMatchObject({ id: 1, input: { action: "APPROVE", reviewer: "sam" } });
    release();
  });

  it("puts the claim back and says why when the server refuses", async () => {
    mockApi({ "gql:ReviewQueue": queue, "gql:IntegrationDetail": detail, "/overview": overview,
      "gql:ReviewClaim": new Error("401: missing or wrong X-API-Key header") });
    renderAt(<Review />, { path: "/review", route: "/review" });
    const list = await screen.findByRole("list", { name: "Claims waiting for review" });
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText(/Add the API key in Settings/)).toBeInTheDocument();
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(2));
  });

  it("validates an edit against the allowed values before sending it", async () => {
    const api = mockApi({ "gql:ReviewQueue": queue, "gql:IntegrationDetail": detail, "/overview": overview,
      "gql:ReviewClaim": { reviewClaim: { ...queue.reviewQueue[0].claim, reviewStatus: "edited" } } });
    renderAt(<Review />, { path: "/review", route: "/review" });
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await userEvent.selectOptions(screen.getByLabelText(/Corrected access tier/), "self_serve_free");
    await userEvent.type(screen.getByLabelText("Note (optional)"), "Pricing page says free tier");
    await userEvent.click(screen.getByRole("button", { name: "Save correction" }));
    await waitFor(() => expect(api.calls.find((c) => c.op === "ReviewClaim")?.variables).toMatchObject({
      id: 1, input: { action: "EDIT", value: "self_serve_free", note: "Pricing page says free tier" } }));
  });

  it("bulk-approves the selected claims after confirmation", async () => {
    const api = mockApi({ "gql:ReviewQueue": queue, "gql:IntegrationDetail": detail, "/overview": overview,
      "gql:ReviewClaims": { reviewClaims: { updated: [{ id: 1, reviewStatus: "approved" }, { id: 2, reviewStatus: "approved" }], errors: [] } } });
    renderAt(<Review />, { path: "/review", route: "/review" });
    await userEvent.click(await screen.findByLabelText("Select all shown"));
    await userEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Approve 2" }));
    await waitFor(() => expect(api.calls.find((c) => c.op === "ReviewClaims")?.variables).toMatchObject({ ids: [1, 2], action: "APPROVE" }));
  });
});

describe("Research workspace", () => {
  it("validates the form and shows the server's domain refusal on the field", async () => {
    mockApi({ "/runs": runs, "/config/status": config, "/pipeline/stages": [],
      "/research": { status: 422, body: { detail: [{ msg: "Value error, private or internal addresses are not allowed" }] } } });
    renderAt(<Workspace />, { path: "/workspace", route: "/workspace" });
    await userEvent.click(await screen.findByRole("button", { name: "Start research" }));
    expect(await screen.findByText("Enter the app's name")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("App name"), "Intranet");
    await userEvent.type(screen.getByLabelText("Domain"), "intranet.example.com");
    await userEvent.click(screen.getByRole("button", { name: "Start research" }));
    expect(await screen.findByText("private or internal addresses are not allowed")).toBeInTheDocument();
    expect(screen.getByText(/No extraction model is configured/)).toBeInTheDocument();
  });
});

describe("Settings", () => {
  it("shows only whether keys are set, and keeps the API key in this browser", async () => {
    mockApi({ "/config/status": config });
    const { container } = renderAt(<Settings />, { path: "/settings", route: "/settings" });
    expect(await screen.findByText("Composio (search and page fetch)")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/sk-|gsk_/);
    await userEvent.type(screen.getByLabelText("API key for write actions"), "local-key");
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(useSession.getState().apiKey).toBe("local-key");
    await noA11yViolations(container);
  });
});
