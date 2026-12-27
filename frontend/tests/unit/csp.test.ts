import { afterEach, describe, expect, it, vi } from "vitest"
import { contentSecurityPolicy, type PageNeeds } from "@/lib/csp"

function rules(nonce?: string, needs?: PageNeeds) {
  const parts = contentSecurityPolicy(nonce, needs).split("; ")
  return Object.fromEntries(
    parts.map((part) => [part.split(" ")[0], part.split(" ").slice(1)])
  )
}

afterEach(() => vi.unstubAllEnvs())

describe("contentSecurityPolicy", () => {
  it("only talks to this site", () => {
    expect(rules()["connect-src"]).toEqual(["'self'"])
  })
  it("adds exactly what a page needs", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.test/some/path")
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "scribe.firebaseapp.com")
    const firebase = [
      "https://identitytoolkit.googleapis.com",
      "https://securetoken.googleapis.com",
    ]
    expect(rules("abc", { firebase: true, google: true })).toMatchObject({
      "connect-src": ["'self'", ...firebase],
      "frame-src": ["https://scribe.firebaseapp.com"],
    })
    expect(rules("abc", { firebase: true, api: true })).toMatchObject({
      "connect-src": ["'self'", ...firebase, "https://api.test"],
      "frame-src": ["'none'"],
    })
  })
  it("shows images from other websites only where notes are shown", () => {
    expect(rules("abc")["img-src"]).toEqual(["'self'", "data:"])
    const images = rules("abc", { images: true })["img-src"]
    expect(images).toEqual(["'self'", "https:", "data:", "blob:"])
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
