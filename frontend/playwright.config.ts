import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run the real API (FastAPI on the imported SQLite catalogue) and the Vite dev server.
// Nothing is mocked: what these tests see is what a reviewer sees.
const API = "http://localhost:8000";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // the review test writes to the database the other tests read
  reporter: [["list"]],
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: "cd .. && .venv/bin/uvicorn backend.main:app --port 8000",
      url: `${API}/health`,
      reuseExistingServer: true,
      env: { DATABASE_URL: "sqlite:///./local.db", CORS_ORIGINS: "http://localhost:5173" },
    },
    { command: "npx vite --port 5173 --strictPort", url: "http://localhost:5173", reuseExistingServer: true },
  ],
});
