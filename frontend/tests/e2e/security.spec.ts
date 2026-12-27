import type { APIResponse } from "@playwright/test"
import { expect, test } from "./fixtures"

const policy = (response: APIResponse) =>
  response.headers()["content-security-policy"] ?? ""
const nonceOf = (response: APIResponse) =>
  policy(response).match(/'nonce-([^']+)'/)?.[1]

for (const path of ["/", "/privacy", "/terms", "/x"]) {
  test(`${path} carries the security headers`, async ({ request }) => {
    const response = await request.get(path)
    expect(response.status()).toBe(path === "/x" ? 404 : 200)
    const headers = response.headers()
    expect(headers["x-content-type-options"]).toBe("nosniff")
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin")
    expect(headers["permissions-policy"]).toContain("camera=()")
    expect(policy(response)).toContain("frame-ancestors 'none'")
    expect(policy(response)).toContain("connect-src 'self'")
    expect(policy(response)).not.toContain("unsafe-eval")
  })
}

// The landing page has the forms with the passwords.
test("the landing page gets a new nonce for each visit", async ({
  request,
}) => {
  const first = await request.get("/")
  const second = await request.get("/")
  expect(policy(first)).not.toMatch(/script-src[^;]*'unsafe-inline'/)
  expect(nonceOf(first)).toBeTruthy()
  expect(nonceOf(second)).toBeTruthy()
  expect(nonceOf(first)).not.toBe(nonceOf(second))
  expect(first.headers()["cache-control"]).toContain("no-store")
})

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
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        `<img src="data:image/png,x" onerror="document.title = 'injected'">`
      )
    })
    await expect.poll(() => cspViolations.length).toBe(1)
    await expect(page).not.toHaveTitle("injected")
    cspViolations.length = 0
  })
}

for (const path of ["/", "/privacy", "/terms"]) {
  test(`dark mode is set before the scripts of ${path} load`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" })
    await page.route("**/_next/static/**/*.js", (route) => route.abort())
    await page.goto(path)
    await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  })
}
