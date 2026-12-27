import { expect, test } from "./fixtures"

const headings = {
  "/": "Your thoughts, organized.",
  "/privacy": "Privacy Policy",
  "/terms": "Terms of Service",
}

for (const [path, name] of Object.entries(headings)) {
  test(`${path} opens without errors`, async ({ page }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text())
    })
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible()
    await page.waitForLoadState("networkidle")
    expect(errors).toEqual([])
  })

  test(`${path} fits on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(path)
    const width = await page.evaluate(() => document.body.scrollWidth)
    expect(width).toBeLessThanOrEqual(360)
  })
}

/** Where the link is, its name, and where it leads. */
const links: [string, "banner" | "main" | "contentinfo", string, string][] = [
  ["/", "contentinfo", "Privacy Policy", "/privacy"],
  ["/", "contentinfo", "Terms of Service", "/terms"],
  ["/privacy", "contentinfo", "Back to Scribe", "/"],
  ["/privacy", "contentinfo", "Terms of Service", "/terms"],
  ["/terms", "contentinfo", "Back to Scribe", "/"],
  ["/terms", "contentinfo", "Privacy Policy", "/privacy"],
  ["/privacy", "banner", "Scribe", "/"],
]

for (const [from, place, name, to] of links) {
  test(`${from}: "${name}" in the ${place} leads to ${to}`, async ({
    page,
  }) => {
    await page.goto(from)
    await page.getByRole(place).getByRole("link", { name, exact: true }).click()
    await expect(page).toHaveURL(to)
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: headings[to as keyof typeof headings],
      })
    ).toBeVisible()
  })
}

test("the source link leads to the repository", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("link", { name: "Source" })).toHaveAttribute(
    "href",
    "https://github.com/vishalbala-nps/scribe"
  )
})

// The landing page has its own theme provider and security policy. If only the
// content was swapped, React would warn about the script of the new provider.
for (const [from, name, to] of [
  ["/", "Privacy Policy", "/privacy"],
  ["/", "Terms of Service", "/terms"],
  ["/privacy", "Back to Scribe", "/"],
  ["/terms", "Scribe", "/"],
]) {
  test(`going from ${from} to ${to} loads the whole page`, async ({ page }) => {
    await page.goto(from)
    await page.evaluate(() => Object.assign(window, { oldPage: true }))
    await page.getByRole("link", { name, exact: true }).click()
    await expect(page).toHaveURL(to)
    expect(await page.evaluate(() => "oldPage" in window)).toBe(false)
  })
}
