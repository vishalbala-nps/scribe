// Builds the website so that it can only talk to the fake Supabase.
import { spawnSync } from "node:child_process"
import { fakeEnv } from "./env.mjs"

const result = spawnSync("npx", ["next", "build"], {
  stdio: "inherit",
  env: { ...process.env, ...fakeEnv },
})
process.exit(result.status ?? 1)
