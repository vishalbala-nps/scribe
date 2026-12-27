import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

const SIGN_IN = "Sign in"
const SIGN_UP = "Create an account"

/** The buttons of the landing page, and the dialog that each one opens. */
const buttons = [
  ["banner", "Sign in", SIGN_IN],
  ["banner", "Get started", SIGN_UP],
  ["main", "Get started", SIGN_UP],
] as const

const forms = [
  {
    title: SIGN_IN,
    opener: "Sign in",
    password: "current-password",
    fields: { Email: "ada@example.test", Password: "correct-horse" },
    buttons: ["Continue with Google", "Sign in", "Forgot password?"],
  },
  {
    title: SIGN_UP,
    opener: "Get started",
    password: "new-password",
    fields: {
      Name: "Ada",
      Email: "ada@example.test",
      Password: "correct-horse",
      "Confirm password": "correct-horse",
    },
    buttons: ["Continue with Google", "Create account"],
  },
]

const dialog = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true })

async function open(page: Page, opener: string) {
  await page.goto("/")
  await page.getByRole("banner").getByRole("button", { name: opener }).click()
}

for (const [place, name, title] of buttons) {
  test(`"${name}" in the ${place} opens "${title}"`, async ({ page }) => {
    await page.goto("/")
    await page.getByRole(place).getByRole("button", { name }).click()
    await expect(dialog(page, title)).toBeVisible()
    await expect(page).toHaveURL("/")

    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
  })
}

test("the landing page has no other buttons", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("button")).toHaveCount(buttons.length)
})

test("the two dialogs lead to each other", async ({ page }) => {
  await open(page, "Sign in")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign up" })
    .click()
  await expect(dialog(page, SIGN_UP)).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(1)

  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign in" })
    .click()
  await expect(dialog(page, SIGN_IN)).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(1)

  await page.getByRole("button", { name: "Close" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

for (const { title, opener, password, fields, buttons } of forms) {
  // Until M10, the forms only show. A password must never reach the address.
  test(`"${title}" has all fields, and sends nothing`, async ({ page }) => {
    await open(page, opener)
    await page.waitForLoadState("networkidle")
    const form = dialog(page, title)
    const sent: string[] = []
    page.on("request", (request) => sent.push(request.url()))

    for (const [label, value] of Object.entries(fields)) {
      const field = form.getByLabel(label, { exact: true })
      await field.fill(value)
      await field.press("Enter")
    }
    for (const name of buttons) {
      await form.getByRole("button", { name, exact: true }).click()
    }
    await page.waitForTimeout(300)

    expect(sent).toEqual([])
    await expect(page).toHaveURL("/")
    for (const [label, value] of Object.entries(fields)) {
      await expect(form.getByLabel(label, { exact: true })).toHaveValue(value)
    }
  })

  test(`"${title}" hides passwords and helps password managers`, async ({
    page,
  }) => {
    await open(page, opener)
    const passwords = page.getByLabel(/password$/i)
    await expect(passwords).toHaveCount(title === SIGN_IN ? 1 : 2)
    for (const field of await passwords.all()) {
      await expect(field).toHaveAttribute("type", "password")
      await expect(field).toHaveAttribute("autocomplete", password)
    }
    await expect(page.getByLabel("Email")).toHaveAttribute(
      "autocomplete",
      "email"
    )
  })

  // With Google, signing in and creating an account are the same step.
  test(`"${title}" offers Google above the fields`, async ({ page }) => {
    await open(page, opener)
    const google = await dialog(page, title)
      .getByRole("button", { name: "Continue with Google" })
      .boundingBox()
    const field = await dialog(page, title)
      .getByRole("textbox")
      .first()
      .boundingBox()
    expect(google!.y + google!.height).toBeLessThan(field!.y)
  })

  test(`"${title}" fits on a small phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await open(page, opener)
    await expect(dialog(page, title)).toBeVisible()
    const box = await dialog(page, title).boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(360)
    expect(box!.y + box!.height).toBeLessThanOrEqual(640)
  })
}
