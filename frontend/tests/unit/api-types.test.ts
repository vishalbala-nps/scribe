import { readFileSync } from "node:fs"
import path from "node:path"
import openapiTS, { astToString } from "openapi-typescript"
import { expect, it } from "vitest"

const root = path.resolve(import.meta.dirname, "../..")
const read = (file: string) => readFileSync(path.join(root, file), "utf8")

it("lib/api/schema.d.ts fits the API", async () => {
  const types = astToString(
    await openapiTS(JSON.parse(read("../server/openapi.json")))
  )
  // The comment at the top of the file is not part of the types.
  const saved = read("lib/api/schema.d.ts").replace(
    /^\/\*\*[\s\S]*?\*\/\s*/,
    ""
  )
  expect(saved.trim(), 'run "npm run api:types"').toBe(types.trim())
})
