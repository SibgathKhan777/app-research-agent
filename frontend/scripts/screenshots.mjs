// Captures the README screenshots from a running app.
// Start the API (port 8000) and `npm run dev` (port 5173) first, then:
//   node scripts/screenshots.mjs [baseUrl]
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const base = process.argv[2] ?? "http://localhost:5173";
const out = new URL("../../docs/screenshots/", import.meta.url);

const shots = [
  { name: "overview", path: "/" },
  { name: "integrations", path: "/integrations" },
  { name: "integration-detail", path: "/integrations/stripe" },
  { name: "workspace-run", path: "/workspace?run=203" },
  { name: "mcp-explorer", path: "/mcp" },
  { name: "evidence", path: "/evidence" },
  { name: "analytics", path: "/analytics" },
  { name: "review-queue", path: "/review" },
  { name: "overview-dark", path: "/", theme: "dark" },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
for (const s of shots) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: s.theme ?? "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  // Theme preference defaults to "system", so colorScheme picks light or dark.
  await page.goto(base + s.path, { waitUntil: "networkidle" });
  await page.locator("h1").first().waitFor();
  await page.waitForTimeout(800); // let charts finish their first layout
  await page.screenshot({ path: new URL(`${s.name}.png`, out).pathname });
  console.log("saved", s.name);
  await context.close();
}
await browser.close();
