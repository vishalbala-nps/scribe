import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { expect, it } from "vitest"

const root = path.resolve(import.meta.dirname, "../..")
const skipped = new Set(["node_modules", ".next", "tests", "playwright-report"])

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (skipped.has(entry.name) || entry.name.startsWith(".env")) return []
    // A cache of TypeScript, which lists the name of this test.
    if (entry.name.endsWith(".tsbuildinfo")) return []
    const file = path.join(dir, entry.name)
    return entry.isDirectory() ? files(file) : [file]
  })
}

it("only the privacy page mentions Supabase, until M10 changes it", () => {
  const found = files(root)
    .filter((file) => /supabase/i.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(root, file))
  expect(found).toEqual([path.join("app", "(public)", "privacy", "page.tsx")])
})
