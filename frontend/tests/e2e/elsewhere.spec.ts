import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { signIn } from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const article = (page: Page) => page.getByRole("article")
const unstar = (page: Page) =>
  article(page).getByRole("button", { name: "Unstar note" })
const open = (page: Page, name: RegExp) =>
  page.getByRole("button", { name }).click()

/** Coming back to the tab after a while loads the list again. */
async function comeBack(page: Page) {
  await page.clock.fastForward(31_000)
  await page.evaluate(() => {
    window.dispatchEvent(new Event("visibilitychange"))
  })
}

test("a save shows a star from another device, and that it was removed", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await expect(title(page)).toHaveValue("Alpha")
  api.changeElsewhere(note.id, { pinned: true })
  await title(page).fill("Alpha two")
  await expect(unstar(page)).toBeVisible()
  await page
    .getByRole("complementary", { name: "Folders" })
    .getByRole("button", { name: "Starred" })
    .click()
  await expect(page.getByRole("button", { name: /Alpha two/ })).toBeVisible()

  await open(page, /Alpha two/)
  api.changeElsewhere(note.id, { pinned: false })
  await title(page).fill("Alpha three")
  await expect(unstar(page)).toBeHidden()
  await expect(page.getByRole("button", { name: /Alpha three/ })).toBeHidden()
})

for (const what of ["star", "move"] as const) {
  test(`a ${what} elsewhere is shown when the list is loaded again`, async ({
    page,
    api,
    ada,
  }) => {
    await page.clock.install()
    const { id: folderId } = api.addFolder(ada.id, "Trips")
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await expect(title(page)).toHaveValue("Alpha")
    const isStar = what === "star"
    api.changeElsewhere(note.id, isStar ? { pinned: true } : { folderId })
    await comeBack(page)
    await expect(
      isStar ? unstar(page) : article(page).getByText("Trips")
    ).toBeVisible()
    expect(api.saves()).toHaveLength(0)
  })
}

test("a new text elsewhere is loaded, also if the list had an old star", async ({
  page,
  api,
  ada,
}) => {
  await page.clock.install()
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  await open(page, /Beta/)
  await expect(title(page)).toHaveValue("Beta")
  // The list was loaded before this, and the note is loaded after it.
  api.changeElsewhere(note.id, { pinned: true })
  await open(page, /Alpha/)
  await expect(unstar(page)).toBeVisible()
  api.changeElsewhere(note.id, { content: "from elsewhere" })
  await comeBack(page)
  await expect(article(page)).toContainText("from elsewhere")
})
