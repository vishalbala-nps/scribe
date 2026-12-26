// Next.js writes the Supabase address into the build. This refuses to run the
// browser tests against a build that was made for any other address.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { FAKE_SUPABASE_URL } from "./env.mjs"

/** @param {string} root */
export function assertFakeBuild(root) {
  const dir = path.join(root, ".next", "static")
  let files
  try {
    files = readdirSync(dir, { recursive: true, encoding: "utf8" })
  } catch {
    throw new Error("No build found. Use: npm run test:e2e")
  }
  const found = files.some(
    (file) =>
      file.endsWith(".js") &&
      readFileSync(path.join(dir, file), "utf8").includes(FAKE_SUPABASE_URL)
  )
  if (!found) {
    throw new Error(
      "This build does not use the fake Supabase, so the browser tests will not run. Use: npm run test:e2e"
    )
  }
}
