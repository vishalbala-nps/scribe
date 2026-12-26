import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

const editor = (page: Page) => page.getByRole("textbox", { name: "editable markdown" })

// The editor rewrites this as soon as it opens it ("*" bullets, spacing).
const UNUSUAL = "- one\n- two\n\n\n\nEnd   "

test("opening a note does not save it", async ({ page, user }) => {
  await user.addNote({ title: "List", content: UNUSUAL })
  await user.signIn(page)
  await page.getByRole("button", { name: /List/ }).click()
  await expect(editor(page)).toContainText("End")
  await page.waitForTimeout(2500)
  const { requests, notes } = await user.state()
  expect(requests.filter((r) => r.method === "PATCH")).toEqual([])
  expect(notes[0].content).toBe(UNUSUAL)
})

test("a single paste into a blank note is saved", async ({ page, context, user }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await user.addNote({ title: "Blank", content: null })
  await user.signIn(page)
  await page.getByRole("button", { name: /Blank/ }).click()
  await editor(page).click()
  await page.evaluate(() => navigator.clipboard.writeText("pasted once"))
  await page.keyboard.press("ControlOrMeta+v")
  await expect.poll(async () => (await user.state()).notes[0].content).toBe("pasted once")
})

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
]) {
  test(`text the editor cannot show can be edited in source mode at ${viewport.width}px`, async ({
    page,
    user,
  }) => {
    await user.addNote({ title: "Code", content: "a vector<int> here" })
    await page.setViewportSize(viewport)
    await user.signIn(page)
    await page.getByRole("button", { name: /Code/ }).click()
    await expect(page.getByText("You can fix the errors in source mode")).toBeVisible()
    await page.getByRole("radio", { name: "Source mode" }).click()
    await page.locator(".cm-sourceView .cm-content").click()
    await page.keyboard.press("ControlOrMeta+End")
    await page.keyboard.type("!")
    await expect
      .poll(async () => (await user.state()).notes[0].content)
      .toBe("a vector<int> here!")
  })
}

test("searching works when a note is blank", async ({ page, user }) => {
  await user.addNote({ title: "Blank", content: null })
  await user.addNote({ title: null, content: "findme" })
  await user.signIn(page)
  await page.getByRole("button", { name: "New Note" }).click()
  await page.getByPlaceholder("Search").fill("findme")
  await expect(page.getByRole("button", { name: /No Title.*findme/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /Blank/ })).toBeHidden()
})
