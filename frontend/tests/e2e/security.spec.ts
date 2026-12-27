import type { APIResponse, Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { FakeApi } from "./fake-api"
import { createPerson, signIn } from "./people"

const policy = (response: APIResponse) =>
  response.headers()["content-security-policy"] ?? ""
const nonceOf = (response: APIResponse) =>
  policy(response).match(/'nonce-([^']+)'/)?.[1]

const inject = (page: Page) =>
  page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<img src="data:image/png,x" onerror="document.title = 'injected'">`
    )
  })

const FIREBASE = "http://localhost:9198"
const API = "http://localhost:3299"

/** What each page may connect to, and show in a frame. */
const pages: Record<string, { connect: string; frame: string }> = {
  "/": { connect: `'self' ${FIREBASE}`, frame: FIREBASE },
  "/dashboard": { connect: `'self' ${FIREBASE} ${API}`, frame: "'none'" },
  "/auth/action": { connect: `'self' ${FIREBASE} ${API}`, frame: "'none'" },
  "/privacy": { connect: "'self'", frame: "'none'" },
  "/terms": { connect: "'self'", frame: "'none'" },
  "/x": { connect: "'self'", frame: "'none'" },
}

for (const [path, { connect, frame }] of Object.entries(pages)) {
  test(`${path} carries the security headers`, async ({ request }) => {
    const response = await request.get(path)
    expect(response.status()).toBe(path === "/x" ? 404 : 200)
    const headers = response.headers()
    expect(headers["x-content-type-options"]).toBe("nosniff")
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin")
    expect(headers["permissions-policy"]).toContain("camera=()")
    expect(policy(response)).toContain("frame-ancestors 'none'")
    expect(policy(response)).toContain(`connect-src ${connect};`)
    expect(policy(response)).toContain(`frame-src ${frame};`)
    // Notes can contain images from any website.
    const images = path === "/dashboard" ? "https: data: blob:" : "data:"
    expect(policy(response)).toContain(`img-src 'self' ${images};`)
    expect(policy(response)).not.toContain("unsafe-eval")
  })
}

// The pages where people type a password or are signed in.
for (const path of ["/", "/dashboard", "/auth/action"]) {
  test(`${path} gets a new nonce for each visit`, async ({ request }) => {
    const first = await request.get(path)
    const second = await request.get(path)
    expect(policy(first)).not.toMatch(/script-src[^;]*'unsafe-inline'/)
    expect(nonceOf(first)).toBeTruthy()
    expect(nonceOf(second)).toBeTruthy()
    expect(nonceOf(first)).not.toBe(nonceOf(second))
    expect(first.headers()["cache-control"]).toContain("no-store")
  })
}

// Coming from another page matters: its policy is weaker, and would stay in
// force if the link did not load the landing page completely.
for (const link of ["Scribe", "Back to Scribe"]) {
  test(`an injected script does not run on the landing page after "${link}"`, async ({
    page,
    cspViolations,
  }) => {
    await page.goto("/privacy")
    await page.getByRole("link", { name: link, exact: true }).click()
    await expect(page).toHaveURL("/")
    // The button only works once the scripts of the new page have run.
    await page.waitForLoadState("networkidle")
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Get started" })
      .click()
    await expect(page.getByRole("dialog").getByLabel("Email")).toBeVisible()
    await inject(page)
    await expect.poll(() => cspViolations.length).toBe(1)
    await expect(page).not.toHaveTitle("injected")
    cspViolations.length = 0
  })
}

// Getting there from the landing page, the way people do.
test("an injected script does not run on the dashboard after signing in", async ({
  page,
  context,
  cspViolations,
}) => {
  await new FakeApi().on(context)
  const { email } = await createPerson()
  await signIn(page, email)
  await expect(page.getByText(email)).toBeVisible()
  await inject(page)
  await expect.poll(() => cspViolations.length).toBe(1)
  await expect(page).not.toHaveTitle("injected")
  cspViolations.length = 0
})

for (const path of ["/", "/dashboard", "/auth/action", "/privacy", "/terms"]) {
  test(`dark mode is set before the scripts of ${path} load`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" })
    await page.route("**/_next/static/**/*.js", (route) => route.abort())
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  })
}
