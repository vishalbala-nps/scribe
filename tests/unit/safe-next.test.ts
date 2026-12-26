import { describe, expect, it } from "vitest"
import { safeNext } from "@/lib/safe-next"

const ORIGIN = "https://scribe.example"

describe("safeNext", () => {
  it.each(["/dashboard", "/reset-password", "/dashboard?note=1#top"])("keeps %s", (next) => {
    expect(safeNext(next, ORIGIN).href).toBe(ORIGIN + next)
  })

  it.each([
    null,
    "",
    "dashboard",
    "//evil.com",
    "@evil.com",
    ".evil.com",
    ":80@evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    " //evil.com",
    "https://evil.com",
    "https:evil.com",
    "javascript:alert(1)",
  ])("replaces %j with the dashboard", (next) => {
    expect(safeNext(next, ORIGIN).href).toBe(`${ORIGIN}/dashboard`)
  })
})
