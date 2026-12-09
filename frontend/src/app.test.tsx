import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClaimCard } from "./components/ClaimCard";
import { claim, detail, metrics } from "./fixtures";
import { settings } from "./lib/api";
import AppDetail from "./pages/AppDetail";
import Apps, { slugify } from "./pages/Apps";
import Metrics from "./pages/Metrics";
import ReviewQueue from "./pages/ReviewQueue";
import { mockApi, renderAt } from "./testutil";

const summary = (slug: string, name: string, build: string, pending = 0) => ({
  slug, name, category: "CRM and Sales", buildability: build, access_tier: "self_serve_free",
  auth_methods: ["oauth2"], main_blocker: "none", pending_reviews: pending,
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("Apps page", () => {
  const routes = () => ({
    "/categories": () => [{ category: "CRM and Sales", apps: 2 }, { category: "Docs", apps: 1 }],
    "/apps": () => ({ total: 2, items: [summary("acme", "Acme", "ready", 2), summary("beta", "Beta", "blocked")] }),
  });

  it("lists apps with buildability and review flags", async () => {
    mockApi(routes());
    renderAt(<Apps />);
    expect(await screen.findByRole("link", { name: "Acme" })).toHaveAttribute("href", "/apps/acme");
    expect(screen.getByText("2 apps")).toBeInTheDocument();
    expect(screen.getByText("2 to review")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("blocked")).toBeInTheDocument();
  });

  it("sends search and filters to the API", async () => {
    const calls = mockApi(routes());
    renderAt(<Apps />);
    await screen.findByRole("link", { name: "Acme" });
    await userEvent.type(screen.getByLabelText("Search apps"), "acm");
    await userEvent.selectOptions(screen.getByLabelText("Category"), "Docs");
    await userEvent.selectOptions(screen.getByLabelText("Buildability"), "blocked");
    await userEvent.click(screen.getByLabelText("Needs review"));
    await waitFor(() => {
      const last = calls.filter((c) => c.url.pathname === "/apps").at(-1)!.url.searchParams;
      expect(last.get("q")).toBe("acm");
      expect(last.get("category")).toBe("Docs");
      expect(last.get("buildability")).toBe("blocked");
      expect(last.get("needs_review")).toBe("true");
    });
  });

  it("shows an error when the API is down", async () => {
    mockApi({ "/categories": () => [], "/apps": () => new Response("{}", { status: 500, statusText: "boom" }) });
    renderAt(<Apps />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load/);
  });

  it("slugifies like the backend", () => {
    expect(slugify("Google  Ads!")).toBe("google-ads");
  });
});

describe("ClaimCard", () => {
  it("shows value, score, verification, grounding and the source quote", () => {
    renderAt(<ClaimCard claim={claim()} />);
    expect(screen.getByText("paid plan")).toBeInTheDocument();
    expect(screen.getByLabelText("confidence 0.40")).toBeInTheDocument();
    expect(screen.getByText("repaired")).toBeInTheDocument();
    expect(screen.getByText("quote not found")).toBeInTheDocument();
    expect(screen.getByText("needs review")).toBeInTheDocument();
    expect(screen.getByText(/API access needs the Pro plan/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "acme.com" })).toHaveAttribute("href", "https://acme.com/docs/pricing");
    expect(screen.getByText(/Capped: quote not found/)).toBeInTheDocument();
  });

  it("marks the machine score as superseded once a human has reviewed it", () => {
    renderAt(<ClaimCard claim={claim({ review_status: "edited" })} />);
    expect(screen.getByText(/\(machine\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Capped:/)).toBeNull();
  });

  it("says so when there is no source quote", () => {
    renderAt(<ClaimCard claim={claim({ evidence: [], grounded: null })} />);
    expect(screen.getByText(/No source quote/)).toBeInTheDocument();
    expect(screen.getByText("no quote")).toBeInTheDocument();
  });
});

describe("App detail and manual review", () => {
  const page = () => renderAt(<Routes><Route path="/apps/:slug" element={<AppDetail />} /></Routes>, "/apps/acme");

  it("offers review controls only on claims that need review", async () => {
    mockApi({ "/apps/acme": () => detail });
    page();
    const card = await screen.findByTestId("claim-access_tier");
    expect(within(card).getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(within(screen.getByTestId("claim-buildability")).queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText("1 claim need review")).toBeInTheDocument();
  });

  it("edits a value and updates the card in place", async () => {
    settings.reviewer = "sk";
    settings.apiKey = "k";
    const calls = mockApi({
      "/apps/acme": () => detail,
      "/claims/1/review": (_u, init) => {
        const b = JSON.parse(String(init?.body));
        return claim({ value: b.value, review_status: "edited", reviews: [{ id: 9, action: "edit", old_value: "paid_plan", new_value: b.value, reviewer: b.reviewer, note: b.note, created_at: "" }] });
      },
    });
    page();
    const card = await screen.findByTestId("claim-access_tier");
    await userEvent.click(within(card).getByRole("button", { name: "Edit value" }));
    await userEvent.selectOptions(within(card).getByLabelText("new value"), "self_serve_free");
    await userEvent.type(within(card).getByLabelText("note"), "pricing page says free");
    await userEvent.click(within(card).getByRole("button", { name: "Save edit" }));
    await waitFor(() => expect(within(screen.getByTestId("claim-access_tier")).getByText("edited")).toBeInTheDocument());
    const post = calls.find((c) => c.url.pathname === "/claims/1/review")!;
    expect(JSON.parse(String(post.init!.body))).toEqual({ action: "edit", value: "self_serve_free", reviewer: "sk", note: "pricing page says free" });
    expect((post.init!.headers as Record<string, string>)["X-API-Key"]).toBe("k");
    expect(screen.getByText(/by sk/)).toBeInTheDocument();
  });

  it("points to Settings when the API key is missing", async () => {
    mockApi({ "/apps/acme": () => detail,
      "/claims/1/review": () => new Response(JSON.stringify({ detail: "missing or wrong X-API-Key" }), { status: 401 }) });
    page();
    await userEvent.click(within(await screen.findByTestId("claim-access_tier")).getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Set your API key under “Settings”/);
  });
});

describe("Review queue", () => {
  it("removes a claim from the list once reviewed", async () => {
    mockApi({
      "/review/queue": () => [{ claim: claim(), app_slug: "acme", app_name: "Acme" },
                              { claim: claim({ id: 3, field: "delivery", value: "hosted_api" }), app_slug: "beta", app_name: "Beta" }],
      "/claims/1/review": () => claim({ review_status: "approved" }),
    });
    renderAt(<ReviewQueue />);
    expect(await screen.findByText("2 claims, lowest confidence first")).toBeInTheDocument();
    await userEvent.click(within(screen.getByTestId("claim-access_tier")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.getByText("1 claim, lowest confidence first")).toBeInTheDocument());
    expect(screen.queryByTestId("claim-access_tier")).toBeNull();
  });

  it("filters by field", async () => {
    mockApi({ "/review/queue": () => [{ claim: claim(), app_slug: "acme", app_name: "Acme" },
                                      { claim: claim({ id: 3, field: "delivery", value: "hosted_api" }), app_slug: "beta", app_name: "Beta" }] });
    renderAt(<ReviewQueue />);
    await screen.findByText("2 claims, lowest confidence first");
    await userEvent.selectOptions(screen.getByLabelText("Filter by field"), "delivery");
    expect(screen.getByText("1 claim, lowest confidence first")).toBeInTheDocument();
  });
});

describe("Navigation", () => {
  it("refreshes the review-queue count after a review", async () => {
    let queue = [{ claim: claim(), app_slug: "acme", app_name: "Acme" }, { claim: claim({ id: 3 }), app_slug: "beta", app_name: "Beta" }];
    mockApi({ "/review/queue": () => queue, "/claims/1/review": () => { queue = queue.slice(1); return claim({ review_status: "approved" }); } });
    const { default: App } = await import("./App");
    renderAt(<App />, "/review");
    const nav = await screen.findByRole("link", { name: /Review queue/ });
    await waitFor(() => expect(nav).toHaveTextContent("2"));
    await userEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    await waitFor(() => expect(nav).toHaveTextContent("1"));
  });
});

describe("Metrics page", () => {
  it("shows accuracy with its counts and the limits", async () => {
    mockApi({ "/metrics": () => metrics });
    renderAt(<Metrics />);
    expect(await screen.findByText("92.0%")).toBeInTheDocument();
    expect(screen.getByText(/183\/199/)).toBeInTheDocument();
    expect(screen.getByText("no reviews yet")).toBeInTheDocument();
    expect(screen.getByText("Computed score below threshold")).toBeInTheDocument();
    expect(screen.getByText("Small sample.")).toBeInTheDocument();
  });
});
