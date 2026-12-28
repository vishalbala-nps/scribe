import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { FakeApi } from "./fake-api"
import {
  createPerson,
  dialog,
  logOut,
  newEmail,
  openDialog,
  problem,
} from "./people"

// Google's window needs scripts from Google, also with the emulator.
test.use({ allowedHosts: /^(localhost|.*\.google\.com|.*\.gstatic\.com)$/ })

/** The emulator's copy of Google's window. */
async function chooseAccount(
  page: Page,
  button: () => Promise<void>,
  email: string,
  { name = "", picture = "" } = {}
) {
  const opened = page.waitForEvent("popup")
  await button()
  const google = await opened
  await google.getByText("Add new account").click()
  await google.locator("#email-input").fill(email)
  await google.locator("#display-name-input").fill(name)
  await google.locator("#profile-photo-input").fill(picture)
  await google.locator("#sign-in").click()
}

for (const [opener, title] of [
  ["Sign in", "Sign in"],
  ["Get started", "Create an account"],
]) {
  test(`Google works in "${title}", for old and new accounts`, async ({
    page,
    context,
  }) => {
    await new FakeApi().on(context)
    const email = newEmail()
    for (let time = 0; time < 2; time++) {
      await openDialog(page, opener)
      const google = dialog(page, title).getByRole("button", {
        name: "Continue with Google",
      })
      await chooseAccount(page, () => google.click(), email)
      await expect(page.getByText(email)).toBeVisible()
      await logOut(page, email)
      await expect(page).toHaveURL("/")
    }
  })
}

test("closing Google's window is not an error", async ({ page, context }) => {
  await new FakeApi().on(context)
  const { email } = await createPerson()
  await openDialog(page, "Sign in")
  const form = dialog(page, "Sign in")
  const opened = page.waitForEvent("popup")
  await form.getByRole("button", { name: "Continue with Google" }).click()
  await (await opened).close()

  // The form can be used at once.
  await form.getByLabel("Email").fill(email)
  await expect(
    form.getByRole("button", { name: "Sign in", exact: true })
  ).toBeEnabled()
  // Firebase only notices after some seconds.
  await page.waitForTimeout(11_000)
  await expect(form.getByRole("alert")).toHaveCount(0)
})

test("a blocked window is explained", async ({ page }) => {
  await page.addInitScript(() => {
    window.open = () => null
  })
  await openDialog(page, "Sign in")
  await page.getByRole("button", { name: "Continue with Google" }).click()
  await expect(problem(page)).toContainText("allow pop-ups")
})

test("whoever only has Google confirms with it before deleting the account", async ({
  page,
  context,
}) => {
  const api = new FakeApi()
  await api.on(context)
  const scripts: string[] = []
  page.on("request", (request) => {
    if (/google\.com|gstatic\.com/.test(request.url()))
      scripts.push(request.url())
  })
  const email = newEmail()
  await openDialog(page, "Sign in")
  const button = dialog(page, "Sign in").getByRole("button", {
    name: "Continue with Google",
  })
  await chooseAccount(page, () => button.click(), email)
  await expect(page.getByText(email)).toBeVisible()

  // The dashboard asks Google for nothing until it is needed.
  scripts.length = 0
  await page.reload()
  await page.getByRole("button", { name: email }).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  await expect(page.getByText("no Scribe password to change")).toBeVisible()
  await page.getByRole("button", { name: "Delete account" }).click()
  const form = dialog(page, "Delete your account?")
  await expect(form.getByLabel("Password")).toHaveCount(0)
  expect(scripts).toEqual([])

  const remove = () =>
    form.getByRole("button", { name: "Delete account" }).click()
  // Another Google account is refused.
  await chooseAccount(page, remove, newEmail())
  await expect(problem(page)).toContainText("another Google account")
  expect(api.requests).not.toContain("DELETE /account")

  const opened = page.waitForEvent("popup")
  await remove()
  await (await opened).getByText(email).first().click()
  await expect(page).toHaveURL("/")
  expect(api.requests).toContain("DELETE /account")
})

test("shows name and picture from Google, and keeps a changed name", async ({
  page,
  context,
}) => {
  await new FakeApi().on(context)
  const picture = "https://pictures.example.test/ada.png"
  const referrers: (string | null)[] = []
  await context.route(picture, async (route) => {
    const request = route.request()
    // Google's window loads it too.
    if (request.frame().page() === page)
      referrers.push(await request.headerValue("referer"))
    await route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>`,
    })
  })
  const email = newEmail()
  const google = () =>
    dialog(page, "Sign in")
      .getByRole("button", { name: "Continue with Google" })
      .click()
  await openDialog(page, "Sign in")
  await chooseAccount(page, google, email, { name: "Ada Google", picture })
  const menu = page.getByRole("banner").getByRole("button", { name: "Ada" })
  await expect(menu).toHaveText("Ada Google")
  await expect(menu.locator("img")).toHaveAttribute("src", picture)
  expect(new Set(referrers)).toEqual(new Set([null]))

  await menu.click()
  await expect(page.getByRole("menu")).toContainText(email)
  await page.getByRole("menuitem", { name: "Settings" }).click()
  await page.getByLabel("Name").fill("Ada Lovelace")
  await page.getByRole("button", { name: "Save" }).click()
  await page.keyboard.press("Escape")
  await expect(menu).toHaveText("Ada Lovelace")

  await logOut(page, "Ada Lovelace")
  await expect(page).toHaveURL("/")
  await openDialog(page, "Sign in")
  const opened = page.waitForEvent("popup")
  await google()
  await (await opened).getByText(email).first().click()
  await expect(menu).toHaveText("Ada Lovelace")
  // Without a name of their own, it is the one from Google again.
  await menu.click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  await page.getByLabel("Name").fill("")
  await page.getByLabel("Name").press("Enter")
  await page.keyboard.press("Escape")
  await expect(menu).toHaveText("Ada Google")
})

test("shows the initials if the picture cannot be loaded", async ({
  page,
  context,
}) => {
  await new FakeApi().on(context)
  const picture = "https://pictures.example.test/gone.png"
  let asked = 0
  await context.route(picture, (route) => {
    asked++
    return route.fulfill({ status: 404 })
  })
  await openDialog(page, "Sign in")
  await chooseAccount(
    page,
    () =>
      dialog(page, "Sign in")
        .getByRole("button", { name: "Continue with Google" })
        .click(),
    newEmail(),
    { name: "Ada Lovelace", picture }
  )
  const menu = page.getByRole("banner").getByRole("button", { name: "Ada" })
  await expect(menu).toHaveText("ALAda Lovelace")
  await expect.poll(() => asked).toBeGreaterThan(0)
  await page.waitForTimeout(200)
  await expect(menu).toHaveText("ALAda Lovelace")
  await expect(menu.locator("img")).toHaveCount(0)
})
