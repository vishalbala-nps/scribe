import type { Page } from "@playwright/test"
import { expect, test, TestUser } from "./fixtures"

const SHORT = "ninechars"
const GOOD = "a-new-long-password"

/** Collects the password requests a page sends to Supabase. */
function passwordRequests(page: Page) {
  const sent: string[] = []
  page.on("request", (request) => {
    const { pathname } = new URL(request.url())
    if (request.method() === "PUT" || pathname.endsWith("/signup")) sent.push(pathname)
  })
  return sent
}

async function openChangePassword(page: Page, user: TestUser) {
  const settings = await user.openSettings(page)
  await settings.getByRole("button", { name: "Change password" }).click()
  return page.getByRole("dialog", { name: "Change password" })
}

test("signing up needs a password of 10 characters", async ({ page }) => {
  const user = new TestUser()
  const sent = passwordRequests(page)
  await page.goto("/")
  await page.getByRole("banner").getByRole("button", { name: "Get started" }).click()
  const dialog = page.getByRole("dialog", { name: "Create an account" })
  await dialog.getByLabel("Name").fill("Test Person")
  await dialog.getByLabel("Email").fill(user.email)
  await dialog.getByLabel("Password", { exact: true }).fill(SHORT)
  await dialog.getByLabel("Confirm password").fill(SHORT)
  await dialog.getByRole("button", { name: "Create account" }).click()
  await expect(page.getByText("at least 10 characters")).toBeVisible()
  expect(sent).toEqual([])

  await dialog.getByLabel("Password", { exact: true }).fill(user.password)
  await dialog.getByLabel("Confirm password").fill(user.password)
  await dialog.getByRole("button", { name: "Create account" }).click()
  await expect(page.getByText("we've sent a verification link")).toBeVisible()
  await page.goto(`/auth/callback?code=${(await user.state()).code}`)
  await expect(page).toHaveURL("/dashboard")
})

test("a reset link sets a new password without the current one", async ({ page, user }) => {
  const sent = passwordRequests(page)
  await page.goto(await user.requestResetLink(page))
  await expect(page).toHaveURL("/reset-password")
  await page.getByLabel("New password").fill(SHORT)
  await page.getByLabel("Confirm password").fill(SHORT)
  await page.getByRole("button", { name: "Update password" }).click()
  await expect(page.getByText("at least 10 characters")).toBeVisible()
  expect(sent).toEqual([])

  await page.getByLabel("New password").fill(GOOD)
  await page.getByLabel("Confirm password").fill(GOOD)
  await page.getByRole("button", { name: "Update password" }).click()
  await expect(page).toHaveURL("/dashboard")
  expect((await user.state()).password).toBe(GOOD)
})

test("changing the password needs the current one", async ({ page, user }) => {
  const sent = passwordRequests(page)
  await user.signIn(page)
  const dialog = await openChangePassword(page, user)
  const fill = async (current: string, next: string) => {
    await dialog.getByLabel("Current password").fill(current)
    await dialog.getByLabel("New password", { exact: true }).fill(next)
    await dialog.getByLabel("Confirm new password").fill(next)
    await dialog.getByRole("button", { name: "Update password" }).click()
  }

  await fill(user.password, SHORT)
  await expect(page.getByText("at least 10 characters")).toBeVisible()
  expect(sent).toEqual([])

  await fill("not-my-password", GOOD)
  await expect(page.getByText("Your current password is not correct")).toBeVisible()
  expect((await user.state()).password).toBe(user.password)

  await fill(user.password, GOOD)
  await expect(page.getByText("Password updated")).toBeVisible()
  await expect(dialog).toBeHidden()
  expect((await user.state()).password).toBe(GOOD)
})

test("a Google user cannot set a password", async ({ page }) => {
  const user = new TestUser()
  await user.create({ providers: ["google"] })
  await user.signIn(page)
  const settings = await user.openSettings(page)
  await expect(settings.getByText("You sign in with Google")).toBeVisible()
  await expect(settings.getByRole("button", { name: "Change password" })).toBeHidden()

  await page.context().clearCookies()
  await page.goto(await user.requestResetLink(page))
  await expect(page).toHaveURL("/reset-password")
  await expect(page.getByText("You sign in with Google")).toBeVisible()
  await expect(page.getByLabel("New password")).toBeHidden()
  await page.getByRole("link", { name: "Go to my notes" }).click()
  await expect(page).toHaveURL("/dashboard")
})

test("a user with a password and Google keeps the password", async ({ page }) => {
  const user = new TestUser()
  await user.create({ providers: ["email", "google"] })
  await user.signIn(page)
  await expect((await openChangePassword(page, user)).getByLabel("Current password")).toBeVisible()
})
