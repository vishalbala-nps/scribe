import { defineConfig, devices } from "@playwright/test"
import { APP_URL, FAKE_SUPABASE_URL, fakeEnv } from "./tests/e2e/env.mjs"
import { assertFakeBuild } from "./tests/e2e/check-build.mjs"

assertFakeBuild(import.meta.dirname)

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No retries: a test that only sometimes passes should be fixed, not hidden.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: APP_URL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Never reuse a running server: it could be connected to a real project.
  webServer: [
    {
      name: "Fake Supabase",
      command: "node tests/e2e/fake-supabase/server.mjs",
      url: `${FAKE_SUPABASE_URL}/__test__/health`,
      reuseExistingServer: false,
    },
    {
      name: "Website",
      command: "npx next start -H localhost -p 3100",
      url: APP_URL,
      env: fakeEnv,
      reuseExistingServer: false,
    },
  ],
})
