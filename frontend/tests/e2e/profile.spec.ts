import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { logOut, problem, signIn } from "./people"

/** The button at the top right, with the picture or initials and the name. */
const menu = (page: Page) => page.getByRole("banner").getByRole("button").last()
const field = (page: Page) =>
  page.getByRole("dialog", { name: "Settings" }).getByLabel("Name")
const save = (page: Page) =>
  page
    .getByRole("dialog", { name: "Settings" })
    .getByRole("button", { name: "Save" })

async function openSettings(page: Page) {
  await menu(page).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
}

test("without a name, the email is shown", async ({ page, ada }) => {
  await signIn(page, ada.email)
  await expect(menu(page)).toHaveText(`A${ada.email}`)
  await menu(page).click()
  // Not twice.
  await expect(page.getByRole("menu").getByText(ada.email)).toHaveCount(1)
})

test("a name is shown at once, and stays until it is removed", async ({
  page,
  ada,
}) => {
  await signIn(page, ada.email)
  await openSettings(page)
  await expect(field(page)).toHaveValue("")
  await expect(save(page)).toBeDisabled()
  // A stray key must not change the name, nor a phone open its keyboard.
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeFocused()
  await field(page).fill("  Ada Lovelace ")
  await save(page).click()
  await expect(page.getByText("Your name is saved")).toBeVisible()
  await expect(field(page)).toHaveValue("Ada Lovelace")
  await expect(save(page)).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(menu(page)).toHaveText("ALAda Lovelace")

  await page.reload()
  await expect(menu(page)).toHaveText("ALAda Lovelace")
  await menu(page).click()
  await expect(page.getByRole("menu")).toContainText(ada.email)
  await page.keyboard.press("Escape")
  await logOut(page, "Ada Lovelace")
  await expect(page).toHaveURL("/")
  await signIn(page, ada.email)
  await expect(menu(page)).toHaveText("ALAda Lovelace")

  await openSettings(page)
  await field(page).fill("")
  await field(page).press("Enter")
  await expect(save(page)).toBeDisabled()
  await page.reload()
  await expect(menu(page)).toHaveText(`A${ada.email}`)
})

test("the open note and its unsaved text stay", async ({ page, api, ada }) => {
  const { id } = api.addNote(ada.id, { title: "Alpha" })
  await signIn(page, ada.email)
  await page.getByRole("searchbox").fill("alp")
  await page
    .getByRole("region", { name: "Notes" })
    .getByRole("button", { name: /Alpha/ })
    .click()
  const title = page.getByPlaceholder("Untitled")
  await expect(title).toHaveValue("Alpha")
  api.holdNext({ method: "PATCH", id }, { thenFail: true })
  await title.fill("Beta")
  await expect.poll(api.held).toBe(1)
  await openSettings(page)
  await field(page).fill("Ada")
  await save(page).click()
  await expect(save(page)).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(menu(page)).toHaveText("AAda")
  await expect(title).toHaveValue("Beta")
  await expect(page.getByRole("searchbox")).toHaveValue("alp")
  api.release()
  await expect.poll(() => api.note(id)?.title).toBe("Beta")
})

test("if it cannot be saved, the reason is shown and the text stays", async ({
  page,
  context,
  ada,
}) => {
  await signIn(page, ada.email)
  await openSettings(page)
  await context.route(/accounts:update/, (route) => route.abort())
  await field(page).fill("Ada")
  await save(page).click()
  await expect(problem(page)).toContainText("No connection")
  await expect(field(page)).toHaveValue("Ada")
  await context.unroute(/accounts:update/)
  await save(page).click()
  await expect(problem(page)).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(menu(page)).toHaveText("AAda")
})

test("a long name is cut off, and HTML is only text", async ({ page, ada }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, ada.email)
  await openSettings(page)
  const name = `<img src=x onerror=alert(1)> ${"Lovelace ".repeat(20)}`
  await field(page).fill(name)
  await save(page).click()
  await expect(save(page)).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(menu(page)).toContainText("<img src=x")
  await expect(menu(page).locator("img")).toHaveCount(0)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  expect((await menu(page).boundingBox())!.height).toBeLessThan(50)
  expect((await menu(page).innerText()).length).toBeLessThanOrEqual(110)
})
