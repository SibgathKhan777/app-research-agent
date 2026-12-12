import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PAGES = [
  ["/", "Overview"], ["/workspace", "Research workspace"], ["/integrations", "Integrations"],
  ["/mcp", "MCP explorer"], ["/history", "Research history"], ["/evidence", "Evidence explorer"],
  ["/analytics", "Analytics"], ["/review", "Review queue"], ["/settings", "Settings"],
] as const;

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude(".react-flow__attribution").analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme`, () => {
    test.use({ colorScheme: theme });
    for (const [path, heading] of PAGES) {
      test(`${heading} renders real data with no WCAG AA violations`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(await axe(page)).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

test("integrations: server-side sort and filter survive a reload through the URL", async ({ page }) => {
  await page.goto("/integrations");
  await page.getByLabel("Buildability").selectOption("blocked");
  await expect(page).toHaveURL(/buildability=blocked/);
  const rows = page.getByRole("row").filter({ has: page.getByRole("link") });
  await expect(rows.first()).toBeVisible();
  for (const badge of await page.locator("tbody").getByText(/^(ready|ready with friction)$/).all()) {
    await expect(badge).toBeHidden(); // nothing but blocked apps
  }
  await page.reload();
  await expect(page.getByLabel("Buildability")).toHaveValue("blocked");
});

test("integration detail: quotes link only to http(s) sources and open in a new tab safely", async ({ page }) => {
  await page.goto("/integrations");
  await page.getByRole("row").nth(1).getByRole("link").first().click();
  await expect(page.getByRole("tab", { name: /Claims/ })).toBeVisible();
  for (const a of await page.locator("figure a[href]").all()) {
    expect(await a.getAttribute("href")).toMatch(/^https?:\/\//);
    expect(await a.getAttribute("rel")).toContain("noopener");
  }
});

test("MCP explorer never presents a listing as an executed server", async ({ page }) => {
  await page.goto("/mcp");
  await expect(page.getByText("Installed or executed")).toBeVisible();
  await expect(page.locator("tbody").getByText(/^yes$/i)).toHaveCount(0);
});

test("the browser never receives a provider credential", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (r.url().startsWith("http://localhost:8000")) bodies.push(await r.text().catch(() => ""));
  });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const all = bodies.join("\n");
  expect(all).not.toMatch(/gsk_[A-Za-z0-9]{8,}|sk-[A-Za-z0-9]{8,}|tvly-[A-Za-z0-9]{8,}/);
  expect(all).not.toMatch(/"(GROQ|COMPOSIO|TAVILY)_API_KEY"\s*:\s*"[^"]+"/);
});

test("evidence explorer explains why a flagged claim is in doubt", async ({ page }) => {
  await page.goto("/evidence?issue=any");
  await expect(page.getByRole("heading", { name: "Why this claim is in doubt" })).toBeVisible();
});

test("a pipeline node opens the events the backend recorded for that stage", async ({ page, request }) => {
  const runs = (await (await request.get("http://localhost:8000/runs?limit=200")).json()).items as { id: number; pass_name: string }[];
  const live = runs.find((r) => r.pass_name === "live");
  test.skip(!live, "no live run in this database yet; start one from the workspace first");
  const events = (await (await request.get(`http://localhost:8000/runs/${live!.id}/events`)).json()).events as { stage: string; message: string }[];
  await page.goto(`/workspace?run=${live!.id}`);
  await page.locator(".react-flow__node").filter({ hasText: "Input" }).first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  const first = events.find((e) => e.stage === "input");
  if (first) await expect(drawer.getByText(first.message, { exact: false }).first()).toBeVisible();
});
