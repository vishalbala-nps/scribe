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
  email: string
) {
  const opened = page.waitForEvent("popup")
  await button()
  const google = await opened
  await google.getByText("Add new account").click()
  await google.locator("#email-input").fill(email)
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
  await expect(problem(page)).toContainText("Allow pop-ups")
})
