import { describe, expect, it } from "vitest";
import type { RunEvent, RunInfo } from "../lib/api";
import { hostOf, safeHref, secs } from "../lib/format";
import { officialMatcher } from "../lib/hooks";
import { deriveStages, stageDuration } from "../lib/stages";
import { editSchema } from "../components/domain/ReviewControls";
import { researchSchema } from "../pages/Workspace";

const STAGES = [{ key: "input", label: "Input" }, { key: "discovery", label: "Discovery" }, { key: "extraction", label: "Extraction" },
  { key: "repair", label: "Repair" }, { key: "scoring", label: "Scoring" }];
let seq = 0;
const ev = (stage: string, status: RunEvent["status"], data: Record<string, unknown> | null = null, at = "2026-01-01T00:00:00Z"): RunEvent =>
  ({ seq: ++seq, stage, status, message: `${stage} ${status}`, data, at });
const run = (status: RunInfo["status"]) => ({ status } as RunInfo);

describe("deriveStages", () => {
  it("uses only events: no events means pending", () => {
    expect(deriveStages(STAGES, [], run("running")).map((s) => s.state)).toEqual(["pending", "pending", "pending", "pending", "pending"]);
  });

  it("maps started/completed/skipped and keeps unrun stages pending", () => {
    const v = deriveStages(STAGES, [ev("input", "completed"), ev("discovery", "started"), ev("discovery", "info"), ev("repair", "skipped")], run("running"));
    expect(v.map((s) => s.state)).toEqual(["completed", "running", "pending", "skipped", "pending"]);
    expect(v[1].events).toHaveLength(2);
  });

  it("a stage still 'started' when the run has failed is shown as failed", () => {
    const v = deriveStages(STAGES, [ev("input", "completed"), ev("extraction", "started")], run("failed"));
    expect(v[2].state).toBe("failed");
  });

  it("marks scoring as needs_review when it sent fields to review", () => {
    const v = deriveStages(STAGES, [ev("scoring", "completed", { to_review: ["access_tier"] })], run("done"));
    expect(v[4].state).toBe("needs_review");
    const ok = deriveStages(STAGES, [ev("scoring", "completed", { to_review: [] })], run("done"));
    expect(ok[4].state).toBe("completed");
  });

  it("measures duration from first start to last terminal event", () => {
    const v = deriveStages(STAGES, [ev("input", "started", null, "2026-01-01T00:00:00Z"), ev("input", "completed", null, "2026-01-01T00:00:02.5Z")], run("done"));
    expect(stageDuration(v[0])).toBe(2.5);
  });
});

describe("format", () => {
  it("only links http(s)", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
    expect(safeHref("https://acme.com/a")).toBe("https://acme.com/a");
    expect(safeHref("not a url")).toBeNull();
  });
  it("formats hosts and durations", () => {
    expect(hostOf("https://www.acme.com/x")).toBe("acme.com");
    expect(secs(42.04)).toBe("42.0s");
    expect(secs(125)).toBe("2m 5s");
    expect(secs(null)).toBe("n/a");
  });
});

describe("officialMatcher", () => {
  const m = officialMatcher(["acme.com"]);
  it("accepts the domain and its subdomains only", () => {
    expect(m("https://docs.acme.com/api")).toBe(true);
    expect(m("https://acme.com")).toBe(true);
    expect(m("https://notacme.com")).toBe(false);
    expect(m("https://acme.com.evil.io")).toBe(false);
  });
  it("says nothing when the app has no recorded domain", () => expect(officialMatcher([])("https://x.com")).toBeNull());
});

describe("form schemas mirror the backend", () => {
  it("validates edits per field", () => {
    expect(editSchema("auth_methods").safeParse({ value: [], note: "" }).success).toBe(false);
    expect(editSchema("auth_methods").safeParse({ value: ["oauth2"], note: "" }).success).toBe(true);
    expect(editSchema("access_tier").safeParse({ value: "free_forever", note: "" }).success).toBe(false);
    expect(editSchema("official_mcp").safeParse({ value: "unknown", note: "" }).success).toBe(true);
    expect(editSchema("one_liner").safeParse({ value: "x", note: "" }).success).toBe(false);
  });
  it("rejects obviously bad research domains before sending", () => {
    expect(researchSchema.safeParse({ name: "Linear", domain: "linear.app" }).success).toBe(true);
    expect(researchSchema.safeParse({ name: "Linear", domain: "https://linear.app/docs" }).success).toBe(true);
    expect(researchSchema.safeParse({ name: "X", domain: "localhost" }).success).toBe(false);
    expect(researchSchema.safeParse({ name: "", domain: "linear.app" }).success).toBe(false);
  });
});
