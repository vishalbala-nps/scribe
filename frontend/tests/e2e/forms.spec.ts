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
    buttons: ["Sign in", "Forgot password?", "Continue with Google"],
  },
  {
    title: SIGN_UP,
    opener: "Get started",
    password: "new-password",
    fields: {
      Name: "Ada Lovelace",
      Email: "ada@example.test",
      Password: "correct-horse",
      "Confirm password": "correct-horse",
    },
    buttons: ["Create account"],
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
  test(`"${title}" has all fields and buttons`, async ({ page }) => {
    await open(page, opener)
    const form = dialog(page, title)
    for (const [label, value] of Object.entries(fields)) {
      await form.getByLabel(label, { exact: true }).fill(value)
    }
    await expect(form.getByRole("textbox")).toHaveCount(
      Object.keys(fields).length
    )
    for (const name of buttons) {
      await expect(
        form.getByRole("button", { name, exact: true })
      ).toBeVisible()
    }
    // Even if the browser sent the form by itself, no password would reach the
    // address.
    await expect(form.locator("form")).toHaveAttribute("method", "post")
  })

  test(`"${title}" sends nothing while a field is empty`, async ({ page }) => {
    await open(page, opener)
    await page.waitForLoadState("networkidle")
    const sent: string[] = []
    page.on("request", (request) => sent.push(request.url()))
    const form = dialog(page, title)
    await form.getByLabel("Email").fill("ada@example.test")
    await form.getByRole("button", { name: buttons[0], exact: true }).click()
    await page.waitForTimeout(300)
    expect(sent).toEqual([])
    await expect(page).toHaveURL("/")
  })

  test(`"${title}" hides passwords and helps password managers`, async ({
    page,
  }) => {
    await open(page, opener)
    const field = page.getByLabel("Password", { exact: true })
    await expect(field).toHaveAttribute("type", "password")
    await expect(field).toHaveAttribute("autocomplete", password)
    await expect(page.getByLabel("Email")).toHaveAttribute(
      "autocomplete",
      "email"
    )
  })

  test(`"${title}" can show the password`, async ({ page }) => {
    await open(page, opener)
    await page.getByLabel("Email").fill("ada@example.test")
    const field = page.getByLabel("Password", { exact: true })
    await field.fill("correct-horse")
    await page.getByRole("button", { name: "Show password" }).click()
    await expect(field).toHaveAttribute("type", "text")
    await page.getByRole("button", { name: "Hide password" }).click()
    await expect(field).toHaveAttribute("type", "password")
    await expect(field).toHaveValue("correct-horse")
  })

  // With Google, signing in and creating an account are the same step.
  test(`"${title}" offers Google below the email form`, async ({ page }) => {
    await open(page, opener)
    const google = await dialog(page, title)
      .getByRole("button", { name: "Continue with Google" })
      .boundingBox()
    const send = await dialog(page, title)
      .getByRole("button", { name: buttons[0], exact: true })
      .boundingBox()
    expect(google!.y).toBeGreaterThan(send!.y + send!.height)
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

test.describe("creating an account", () => {
  const parts = (page: Page) => {
    const form = dialog(page, SIGN_UP)
    return {
      name: form.getByRole("textbox", { name: "Name" }),
      email: form.getByRole("textbox", { name: "Email" }),
      password: form.getByLabel("Password", { exact: true }),
      confirm: form.getByRole("textbox", { name: "Confirm password" }),
      create: form.getByRole("button", { name: "Create account" }),
      google: form.getByRole("button", { name: "Continue with Google" }),
      signIn: form.getByRole("button", { name: "Sign in" }),
    }
  }

  test("the passwords replace Google and Sign in once the email is complete", async ({
    page,
  }) => {
    await open(page, "Get started")
    const { email, password, confirm, google, signIn } = parts(page)
    // The dialog zooms in when it opens.
    await dialog(page, SIGN_UP).evaluate((element) =>
      Promise.all(element.getAnimations().map(({ finished }) => finished))
    )
    const before = await email.boundingBox()
    // The browser would already accept "ada@example", in the middle of typing.
    await email.pressSequentially("ada@example.")
    await page.waitForTimeout(400)
    await expect(password).toBeHidden()
    await expect(confirm).toBeHidden()
    await expect(google).toBeVisible()
    await expect(signIn).toBeVisible()

    await email.pressSequentially("t")
    await expect(password).toBeVisible()
    await expect(confirm).toBeVisible()
    await expect(google).toBeHidden()
    await expect(signIn).toBeHidden()
    await expect(email).toBeFocused()
    expect(await email.boundingBox()).toEqual(before)
  })

  test("they stay while the email is corrected, and keep their text", async ({
    page,
  }) => {
    await open(page, "Get started")
    const { email, password, confirm, google } = parts(page)
    await email.fill("ada@exampel.test")
    await password.fill("correct-horse")
    await email.fill("ada@")
    await page.waitForTimeout(400)
    await expect(password).toBeVisible()
    await expect(google).toBeHidden()

    // Without an email, Google is offered again.
    await email.fill("")
    await expect(password).toBeHidden()
    await expect(confirm).toBeHidden()
    await expect(google).toBeVisible()
    await email.fill("ada@example.test")
    await expect(password).toBeVisible()
    await expect(password).toHaveValue("correct-horse")
  })

  test("the Tab key skips what is hidden", async ({ page }) => {
    await open(page, "Get started")
    const { name, email, password, confirm, create } = parts(page)
    await expect(name).toBeFocused()
    for (const next of [email, create]) {
      await page.keyboard.press("Tab")
      await expect(next).toBeFocused()
    }
    await email.fill("ada@example.test")
    await expect(password).toBeVisible()
    const show = page.getByRole("button", { name: "Show password" })
    for (const next of [password, show, confirm, create]) {
      await page.keyboard.press("Tab")
      await expect(next).toBeFocused()
    }
    await page.keyboard.press("Tab")
    await expect(page.getByRole("button", { name: "Close" })).toBeFocused()
  })

  test("with all fields, it fits on a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await open(page, "Get started")
    const { email, confirm, google } = parts(page)
    await email.fill("ada@example.test")
    await expect(google).toBeHidden()
    // Until everything has moved to its place.
    await expect(async () => {
      const box = (await dialog(page, SIGN_UP).boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(640)
      await expect(confirm).toBeInViewport({ ratio: 1, timeout: 100 })
    }).toPass()
  })

  // The browser itself says what is missing. It cannot do so for a hidden field,
  // and the button would then seem to do nothing.
  test("the button always leads to the first field that is missing or wrong", async ({
    page,
  }) => {
    await open(page, "Get started")
    const { name, email, password, confirm, create, google } = parts(page)
    await create.click()
    await expect(name).toBeFocused()
    await name.fill("Ada")
    for (const wrong of ["", "ada", "ada@localhost"]) {
      await email.fill(wrong)
      await create.click()
      await expect(email).toBeFocused()
    }
    await email.fill("ada@example.test")
    // Nobody can press the button while it is still moving.
    await expect(google).toBeHidden()
    await create.click()
    await expect(password).toBeFocused()
    await password.fill("correct-horse")
    await create.click()
    await expect(confirm).toBeFocused()
    await expect(page).toHaveURL("/")
  })

  test("closing the dialog forgets what was typed", async ({ page }) => {
    await open(page, "Get started")
    await parts(page).email.fill("ada@example.test")
    await parts(page).password.fill("correct-horse")
    await page.keyboard.press("Escape")
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Get started" })
      .click()
    await expect(parts(page).email).toHaveValue("")
    await expect(parts(page).password).toBeHidden()
    await expect(parts(page).password).toHaveValue("")
    await expect(parts(page).google).toBeVisible()
  })
})
