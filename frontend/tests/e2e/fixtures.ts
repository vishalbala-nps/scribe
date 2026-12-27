import { test as base, expect } from "@playwright/test"

export const test = base.extend<{ onlyLocal: void; cspViolations: string[] }>({
  // Runs for every test: a page that breaks its own security policy fails the
  // test. A test that breaks it on purpose empties the list.
  cspViolations: [
    async ({ context }, runTest) => {
      const violations: string[] = []
      context.on("console", (message) => {
        if (/Content Security Policy/i.test(message.text()))
          violations.push(message.text())
      })
      await runTest(violations)
      expect(violations, "blocked by the Content Security Policy").toEqual([])
    },
    { auto: true },
  ],
  // Runs for every test: the browser cannot reach anything outside this computer.
  onlyLocal: [
    async ({ context }, runTest) => {
      const blocked: string[] = []
      await context.route(
        (url) => url.hostname !== "localhost",
        (route) => {
          blocked.push(route.request().url())
          return route.abort()
        }
      )
      await runTest()
      expect(blocked, "requests to other computers").toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
