import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { signIn } from "./people"

const editor = (page: Page) =>
  page.getByRole("textbox", { name: "editable markdown" })

// The editor rewrites this as soon as it opens it ("*" bullets, spacing).
const UNUSUAL = "- one\n- two\n\n\n\nEnd   "

test("opening a note does not save it", async ({ page, api, ada }) => {
  api.addNote(ada.id, { title: "List", content: UNUSUAL })
  await signIn(page, ada.email)
  await page.getByRole("button", { name: /List/ }).click()
  await expect(editor(page)).toContainText("End")
  await page.waitForTimeout(2500)
  expect(api.saves()).toEqual([])
  expect(api.notesOf(ada.id)[0].content).toBe(UNUSUAL)
})

test("a single paste into a blank note is saved", async ({
  page,
  context,
  api,
  ada,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  api.addNote(ada.id, { title: "Blank", content: "" })
  await signIn(page, ada.email)
  await page.getByRole("button", { name: /Blank/ }).click()
  await editor(page).click()
  await page.evaluate(() => navigator.clipboard.writeText("pasted once"))
  await page.keyboard.press("ControlOrMeta+v")
  await expect.poll(() => api.notesOf(ada.id)[0].content).toBe("pasted once")
})

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
]) {
  test(`text the editor cannot show can be edited in source mode at ${viewport.width}px`, async ({
    page,
    api,
    ada,
  }) => {
    api.addNote(ada.id, { title: "Code", content: "a vector<int> here" })
    await page.setViewportSize(viewport)
    await signIn(page, ada.email)
    await page.getByRole("button", { name: /Code/ }).click()
    await expect(
      page.getByText("You can fix the errors in source mode")
    ).toBeVisible()
    await page.getByRole("radio", { name: "Source mode" }).click()
    await page.locator(".cm-sourceView .cm-content").click()
    await page.keyboard.press("ControlOrMeta+End")
    await page.keyboard.type("!")
    await expect
      .poll(() => api.notesOf(ada.id)[0].content)
      .toBe("a vector<int> here!")
  })
}
