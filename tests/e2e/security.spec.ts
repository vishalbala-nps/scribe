import type { APIResponse, Page } from "@playwright/test"
import { APP_URL, FAKE_SUPABASE_URL } from "./env.mjs"
import { expect, test, type TestUser } from "./fixtures"

const editor = (page: Page) => page.getByRole("textbox", { name: "editable markdown" })
const policy = (response: APIResponse) => response.headers()["content-security-policy"] ?? ""

/** Signs in without a browser and returns the cookie the website would have set. */
async function sessionCookie(user: TestUser, change: Record<string, unknown> = {}) {
  const response = await fetch(`${FAKE_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    body: JSON.stringify({ email: user.email, password: user.password }),
  })
  const session = { ...(await response.json()), ...change }
  return {
    name: "sb-127-auth-token",
    value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
    url: APP_URL,
  }
}

function expectSafeHeaders(response: APIResponse) {
  const headers = response.headers()
  expect(headers["x-content-type-options"]).toBe("nosniff")
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin")
  expect(headers["permissions-policy"]).toContain("camera=()")
  expect(policy(response)).toContain("frame-ancestors 'none'")
  expect(policy(response)).toContain(`connect-src 'self' ${FAKE_SUPABASE_URL}`)
}

test("public pages and redirects carry the security headers", async ({ page }) => {
  for (const path of ["/", "/privacy", "/terms"]) {
    const response = await page.request.get(path)
    expect(response.status(), path).toBe(200)
    expectSafeHeaders(response)
  }
  const redirect = await page.request.get("/dashboard", { maxRedirects: 0 })
  expect(redirect.status()).toBe(307)
  expectSafeHeaders(redirect)
})

test("the dashboard carries the headers, with a new nonce each time", async ({ page, user }) => {
  await user.signIn(page)
  const nonces = new Set<string | undefined>()
  for (let i = 0; i < 2; i++) {
    const response = await page.request.get("/dashboard")
    expectSafeHeaders(response)
    expect(policy(response)).not.toMatch(/script-src[^;]*'unsafe-inline'/)
    nonces.add(policy(response).match(/'nonce-([^']+)'/)?.[1])
  }
  expect(nonces).not.toContain(undefined)
  expect(nonces.size).toBe(2)
})

test("injected scripts do not run on the dashboard right after signing in", async ({
  page,
  user,
  cspViolations,
}) => {
  await user.signIn(page)
  await expect(page.getByText("No notes yet").first()).toBeVisible()
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<img src="data:image/png,x" onerror="document.title = 'injected'">`
    )
  })
  await page.waitForTimeout(500)
  await expect(page).not.toHaveTitle("injected")
  expect(cspViolations).toHaveLength(1)
  cspViolations.length = 0
})

for (const path of ["/", "/dashboard"]) {
  test(`dark mode is set before the scripts of ${path} load`, async ({ page, context, user }) => {
    if (path === "/dashboard") await context.addCookies([await sessionCookie(user)])
    await page.emulateMedia({ colorScheme: "dark" })
    await page.route("**/_next/static/**/*.js", (route) => route.abort())
    await page.goto(path)
    await expect(page).toHaveURL(path)
    await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  })
}

test("every part of the editor works under the policy", async ({ page, user }) => {
  // A page route wins over the fixture that blocks other computers.
  const image = "https://images.example.test/cat.svg"
  await page.route(image, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40"/></svg>`,
    })
  )
  const content = [
    "# Title",
    "**bold** and [link](https://example.test)",
    "- [ ] todo",
    "| a | b |\n| --- | --- |\n| 1 | 2 |",
    "```js\nconst answer = 42\n```",
    `![cat](${image})`,
  ].join("\n\n")
  await user.addNote({ title: "Everything", content })
  await user.signIn(page)
  await page.getByRole("button", { name: /Everything/ }).click()
  await expect(page.locator(".cm-content")).toContainText("const answer = 42")
  const picture = editor(page).locator(`img[src="${image}"]`)
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)

  const settings = await user.openSettings(page)
  await settings.getByRole("button", { name: "Dark" }).click()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await page.keyboard.press("Escape")
  await page.reload()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)

  await page.getByRole("button", { name: /Everything/ }).click()
  await page.getByRole("radio", { name: "Source mode" }).click()
  await expect(page.locator(".cm-sourceView .cm-content")).toContainText("# Title")

  await page.locator('input[type="file"]').setInputFiles({
    name: "Imported.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("from a file"),
  })
  await expect(page.getByRole("button", { name: /Imported.*from a file/ })).toBeVisible()
})

test("a sign-in link cannot lead to another website", async ({ page, user }) => {
  const link = await user.requestResetLink(page, "@evil.example")
  const response = await page.request.get(link, { maxRedirects: 0 })
  expect(response.headers().location).toBe(`${APP_URL}/dashboard`)
})

test("a session refreshed during a redirect is kept", async ({ page, context, user }) => {
  await context.addCookies([await sessionCookie(user, { expires_at: 1, expires_in: 0 })])
  const redirect = await page.request.get("/", { maxRedirects: 0 })
  expect(redirect.headers().location).toMatch(/\/dashboard$/)
  expect(redirect.headers()["set-cookie"]).toContain("sb-127-auth-token")
  expect(redirect.headers()["cache-control"]).toContain("no-store")
  // The old refresh token is used up, so this only works with the new cookie.
  await page.goto("/")
  await expect(page).toHaveURL("/dashboard")
  await expect(page.getByText("No notes yet").first()).toBeVisible()
})

test("a session with a forged signature is refused", async ({ page, context, user }) => {
  const cookie = await sessionCookie(user)
  const session = JSON.parse(Buffer.from(cookie.value.slice(7), "base64url").toString())
  const [header, , signature] = session.access_token.split(".")
  const claims = Buffer.from(
    JSON.stringify({ sub: "someone-else", exp: session.expires_at, role: "authenticated" })
  ).toString("base64url")
  session.access_token = [header, claims, signature].join(".")
  cookie.value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`
  await context.addCookies([cookie])
  const response = await page.request.get("/dashboard", { maxRedirects: 0 })
  expect(response.headers().location).toMatch(/^(http:\/\/localhost:3100)?\/$/)
})

for (const path of ["/", "/dashboard"]) {
  test(`after signing out on another device, ${path} leads to the landing page`, async ({
    page,
    user,
  }) => {
    await user.signIn(page)
    await user.endSession()
    await page.goto(path)
    // Waits until the page has loaded, so that its buttons work.
    await page.waitForURL("/")
    await expect(page.getByRole("heading", { name: /Your thoughts/ })).toBeVisible()
    await user.fillSignIn(page)
    await expect(page.getByText("No notes yet").first()).toBeVisible()
  })
}
