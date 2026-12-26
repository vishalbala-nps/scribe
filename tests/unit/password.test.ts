import { describe, expect, it } from "vitest"
import { hasPassword, passwordProblem } from "@/lib/password"

describe("passwordProblem", () => {
  it("accepts 10 characters or more", () => {
    expect(passwordProblem("1234567890", "1234567890")).toBeNull()
  })
  it("rejects fewer than 10 characters", () => {
    expect(passwordProblem("123456789", "123456789")).toMatch(/at least 10 characters/)
  })
  it("rejects a confirmation that differs", () => {
    expect(passwordProblem("1234567890", "1234567891")).toMatch(/do not match/)
  })
})

describe("hasPassword", () => {
  it.each([
    [["email"], true],
    [["email", "google"], true],
    [["google"], false],
  ])("%j: %s", (providers, expected) => {
    expect(hasPassword({ identities: providers.map((provider) => ({ provider })) })).toBe(expected)
  })
  it("assumes a password when the sign-in methods are unknown", () => {
    expect(hasPassword({})).toBe(true)
  })
})
