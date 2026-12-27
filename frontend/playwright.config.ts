import { defineConfig, devices } from "@playwright/test"

// Not the port of `npm run dev`, nor the one of the browser tests in web/.
const APP_URL = "http://localhost:3200"

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No retries: a test that only sometimes passes should be fixed, not hidden.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: APP_URL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npx next start -H localhost -p 3200",
    url: APP_URL,
    reuseExistingServer: false,
  },
})
