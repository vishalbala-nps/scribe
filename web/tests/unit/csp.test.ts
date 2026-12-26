import { afterEach, describe, expect, it, vi } from "vitest"
import { contentSecurityPolicy } from "@/lib/csp"

const API = "https://project.supabase.example/some/path"

function rules(nonce?: string) {
  const parts = contentSecurityPolicy(API, nonce).split("; ")
  return Object.fromEntries(parts.map((part) => [part.split(" ")[0], part.split(" ").slice(1)]))
}

afterEach(() => vi.unstubAllEnvs())

describe("contentSecurityPolicy", () => {
  it("only talks to this site and Supabase", () => {
    expect(rules()["connect-src"]).toEqual(["'self'", "https://project.supabase.example"])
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
  it("allows images from any https site, because notes can embed them", () => {
    expect(rules()["img-src"]).toEqual(["'self'", "https:", "data:", "blob:"])
  })
  it("with a nonce, inline scripts need it", () => {
    expect(rules("abc")["script-src"]).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'"])
  })
  it("without a nonce, inline scripts are allowed", () => {
    expect(rules()["script-src"]).toEqual(["'self'", "'unsafe-inline'"])
  })
  it("allows eval only while developing", () => {
    vi.stubEnv("NODE_ENV", "development")
    expect(rules("abc")["script-src"]).toContain("'unsafe-eval'")
  })
})
