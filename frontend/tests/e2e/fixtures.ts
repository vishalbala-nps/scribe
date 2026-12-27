import { test as base, expect } from "@playwright/test"

export const test = base.extend<{
  allowedHosts: RegExp
  onlyLocal: void
  noSecrets: void
  cspViolations: string[]
}>({
  // The window of "Continue with Google" needs scripts from Google. Only its tests
  // change this.
  allowedHosts: [/^localhost$/, { option: true }],
  // Runs for every test: a page that breaks its own security policy fails the
  // test. A test that breaks it on purpose empties the list.
  cspViolations: [
    async ({ context }, runTest) => {
      const violations: string[] = []
      context.on("console", (message) => {
        const text = message.text()
        // Google's script counts how it is used and reports it now and then.
        // Signing in works without that, so Scribe does not allow it.
        if (text.includes("'https://apis.google.com/js/gen_204?")) return
        if (text.includes(" https://apis.google.com/js/gen_204?")) return
        if (/Content Security Policy/i.test(text)) violations.push(text)
      })
      await runTest(violations)
      expect(violations, "blocked by the Content Security Policy").toEqual([])
    },
    { auto: true },
  ],
  // Runs for every test: the browser cannot reach anything outside this computer.
  onlyLocal: [
    async ({ context, allowedHosts }, runTest) => {
      const blocked: string[] = []
      await context.route(
        (url) => !allowedHosts.test(url.hostname),
        (route) => {
          // The emulator's copy of Google's window wants to load fonts and styles.
          const from = route.request().frame().url()
          if (!from.startsWith("http://localhost:9198/"))
            blocked.push(route.request().url())
          return route.abort()
        }
      )
      await runTest()
      expect(blocked, "requests to other computers").toEqual([])
    },
    { auto: true },
  ],
  // Runs for every test: passwords and tokens are never in an address of Scribe or
  // of its API, nor in the console.
  noSecrets: [
    async ({ context }, runTest) => {
      const found: string[] = []
      const look = (text: string) => {
        if (/correct-horse|another-horse|eyJ[\w-]+\.eyJ/.test(text))
          found.push(text)
      }
      context.on("request", (request) => {
        look(request.url())
      })
      context.on("console", (message) => look(message.text()))
      await runTest()
      expect(found, "passwords or tokens").toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
