import { afterEach, describe, expect, it, vi } from "vitest"
import { contentSecurityPolicy } from "@/lib/csp"

function rules(nonce?: string) {
  const parts = contentSecurityPolicy(nonce).split("; ")
  return Object.fromEntries(
    parts.map((part) => [part.split(" ")[0], part.split(" ").slice(1)])
  )
}

afterEach(() => vi.unstubAllEnvs())

describe("contentSecurityPolicy", () => {
  it("only talks to this site", () => {
    expect(rules()["connect-src"]).toEqual(["'self'"])
  })
  it("cannot be framed, and allows no plugins or changed base address", () => {
    expect(rules()).toMatchObject({
      "default-src": ["'self'"],
      "frame-ancestors": ["'none'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
    })
  })
  it("with a nonce, inline scripts need it", () => {
    expect(rules("abc")["script-src"]).toEqual([
      "'self'",
      "'nonce-abc'",
      "'strict-dynamic'",
    ])
  })
  it("without a nonce, inline scripts are allowed", () => {
    expect(rules()["script-src"]).toEqual(["'self'", "'unsafe-inline'"])
  })
  it("allows eval only while developing", () => {
    expect(rules("abc")["script-src"]).not.toContain("'unsafe-eval'")
    vi.stubEnv("NODE_ENV", "development")
    expect(rules("abc")["script-src"]).toContain("'unsafe-eval'")
  })
})
