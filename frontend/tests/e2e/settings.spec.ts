import type { Browser, Page } from "@playwright/test"
import { type FakeApi, test } from "./fake-api"
import { expect } from "./fixtures"
import {
  dashboard,
  dialog,
  NEW_PASSWORD,
  PASSWORD,
  problem,
  signIn,
} from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const list = (page: Page) => page.getByRole("region", { name: "Notes" })
const drafts = (page: Page) =>
  page.evaluate(() => JSON.stringify({ ...localStorage }))

async function openSettings(page: Page, email: string, button?: string) {
  await page.getByRole("button", { name: email }).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  if (button) await page.getByRole("button", { name: button }).click()
}

/** The same person in another browser, signed in some time ago. */
async function otherDevice(browser: Browser, api: FakeApi, email: string) {
  const context = await browser.newContext({
    baseURL: "http://localhost:3200",
  })
  await api.on(context)
  const page = await context.newPage()
  await signIn(page, email)
  await expect(dashboard(page)).toBeVisible()
  // Sign-ins are compared by the second.
  await page.waitForTimeout(1100)
  return page
}

async function fill(
  page: Page,
  current: string,
  password: string,
  again = password
) {
  const form = dialog(page, "Change password")
  await form.getByLabel("Current password").fill(current)
  await form.getByLabel("New password", { exact: true }).fill(password)
  await form.getByLabel("Confirm new password").fill(again)
  await form.getByRole("button", { name: "Change password" }).click()
}

test("the appearance is changed at once, and kept", async ({ page, ada }) => {
  await signIn(page, ada.email)
  await openSettings(page, ada.email, "Dark")
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await expect(page.getByRole("button", { name: "Dark" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await page.reload()
  await expect(dashboard(page)).toBeVisible()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
})

test.describe("changing the password", () => {
  test("signs out other devices, but not this one", async ({
    page,
    browser,
    api,
    ada,
  }) => {
    api.addNote(ada.id, { title: "Alpha" })
    const other = await otherDevice(browser, api, ada.email)
    await signIn(page, ada.email)
    await list(page).getByRole("button", { name: /Alpha/ }).click()
    await title(page).fill("Beta")
    await openSettings(page, ada.email, "Change password")
    await fill(page, PASSWORD, NEW_PASSWORD)
    await expect(page.getByText("Your password is changed")).toBeVisible()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    // Still signed in, also after a reload, and nothing is lost.
    await title(page).fill("Gamma")
    await expect
      .poll(() => api.notesOf(ada.id).map(({ title }) => title))
      .toEqual(["Gamma"])
    await page.reload()
    await expect(dashboard(page)).toBeVisible()

    await other.reload()
    await expect(other).toHaveURL("/")
    await signIn(other, ada.email, PASSWORD)
    await expect(problem(other)).toContainText("wrong")
    await signIn(other, ada.email, NEW_PASSWORD)
    await expect(dashboard(other)).toBeVisible()
    await other.context().close()
  })

  test("needs the current one, and a good new one", async ({
    page,
    api,
    ada,
  }) => {
    await signIn(page, ada.email)
    await openSettings(page, ada.email, "Change password")
    await fill(page, "not-my-password", NEW_PASSWORD)
    await expect(problem(page)).toHaveText("This password is wrong.")
    await fill(page, PASSWORD, "short")
    await expect(problem(page)).toContainText("at least 10")
    await fill(page, PASSWORD, NEW_PASSWORD, `${NEW_PASSWORD}x`)
    await expect(problem(page)).toContainText("not the same")
    // What was typed is still there.
    await expect(page.getByLabel("Current password")).toHaveValue(PASSWORD)
    expect(api.requests.filter((r) => r.includes("sign-out"))).toEqual([])
    await page.keyboard.press("Escape")
    await page.reload()
    await expect(dashboard(page)).toBeVisible()
  })

  test("says so if the other devices are still signed in", async ({
    page,
    api,
    ada,
  }) => {
    await signIn(page, ada.email)
    await openSettings(page, ada.email, "Change password")
    api.broken = 500
    await fill(page, PASSWORD, NEW_PASSWORD)
    await expect(problem(page)).toContainText("up to an hour")
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(problem(page)).toContainText("up to an hour")
    api.broken = null
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await page.reload()
    await expect(dashboard(page)).toBeVisible()
  })
})

test("signs out on all devices, and asks about text that is not saved", async ({
  page,
  browser,
  api,
  ada,
}) => {
  const { id } = api.addNote(ada.id, { title: "Alpha" })
  const other = await otherDevice(browser, api, ada.email)
  await signIn(page, ada.email)
  await list(page).getByRole("button", { name: /Alpha/ }).click()
  api.failNext({ method: "PATCH", id })
  await title(page).fill("Beta")
  await openSettings(page, ada.email, "Sign out on all devices")
  await expect(page.getByRole("alertdialog")).toContainText("not saved")
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.waitForTimeout(1100)
  await expect.poll(() => api.note(id)?.title).toBe("Beta")
  await page.getByRole("button", { name: "Sign out on all devices" }).click()
  await expect(page).toHaveURL("/")
  await other.reload()
  await expect(other).toHaveURL("/")
  await other.context().close()
})

test.describe("deleting the account", () => {
  const confirm = (page: Page, password: string) => async () => {
    const form = dialog(page, "Delete your account?")
    await form.getByLabel("Password", { exact: true }).fill(password)
    await form.getByRole("button", { name: "Delete account" }).click()
  }

  test("needs the password, and leaves nothing behind", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    api.addFolder(ada.id, "Work")
    await signIn(page, ada.email)
    await list(page).getByRole("button", { name: /Alpha/ }).click()
    await openSettings(page, ada.email, "Delete account")
    await confirm(page, "not-my-password")()
    await expect(problem(page)).toHaveText("This password is wrong.")
    api.failNext({ method: "DELETE", on: "account" })
    await confirm(page, PASSWORD)()
    await expect(problem(page)).toContainText("Something went wrong")
    expect(api.note(id)).toBeTruthy()

    // Text that is not saved is deleted too, instead of keeping the page open.
    await page.keyboard.press("Escape")
    api.holdNext({ method: "PATCH", id }, { thenFail: true })
    await title(page).fill("Topsecret")
    await expect.poll(() => drafts(page)).toContain("Topsecret")
    await openSettings(page, ada.email, "Delete account")
    await confirm(page, PASSWORD)()
    await expect(page).toHaveURL("/")
    api.release()
    expect(await drafts(page)).not.toContain("Topsecret")
    expect(api.notesOf(ada.id)).toEqual([])
    expect(api.foldersOf(ada.id)).toEqual([])
    expect(await page.context().cookies()).toEqual([])
    await signIn(page, ada.email)
    await expect(problem(page)).toContainText("wrong")
  })
})
