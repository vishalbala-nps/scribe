import type { Locator, Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { dialog, problem, signIn } from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const list = (page: Page) => page.getByRole("region", { name: "Notes" })
const panel = (page: Page) =>
  page.getByRole("complementary", { name: "Folders" })
const item = (page: Page, name: RegExp) =>
  list(page).getByRole("button", { name })
const titles = (page: Page) =>
  list(page).locator("button p:first-child").allTextContents()
/** A row in the panel. Its name can be followed by its number of notes. */
const row = (page: Page, name: string) =>
  panel(page).getByRole("button", { name: new RegExp(`^${name}( ?\\d+)?$`) })
const mine = (page: Page) => row(page, "My Notes")
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true })
const above = (page: Page, name: string) =>
  page.getByRole("article").getByRole("button", { name, exact: true })
const newNote = (page: Page) =>
  list(page).getByRole("button", { name: "New Note" }).click()

async function moveTo(page: Page, note: RegExp, name: string) {
  await item(page, note).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Move to" }).click()
  const question = page.getByRole("dialog")
  await question.getByRole("button", { name, exact: true }).click()
  await question.getByRole("button", { name: "Move", exact: true }).click()
  await expect(question).toHaveCount(0)
}
async function drag(page: Page, from: Locator, to: Locator) {
  const start = (await from.boundingBox())!
  const goal = (await to.boundingBox())!
  await page.mouse.move(start.x + 40, start.y + 10)
  await page.mouse.down()
  await page.mouse.move(goal.x + 40, goal.y + 10, { steps: 5 })
  await page.mouse.move(goal.x + 42, goal.y + 11)
  await page.mouse.up()
}

test("has the notes in no folder, and stays open after a reload", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  api.addNote(ada.id, { title: "Star", pinned: true })
  api.addNote(ada.id, { title: "Loose" })
  api.addNote(ada.id, { title: "Plan", folderId: work.id })
  api.addNote(ada.id, { title: "Goal", folderId: work.id, pinned: true })
  await signIn(page, ada.email)
  await expect(mine(page)).toHaveText("My Notes2")
  await mine(page).click()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect.poll(() => titles(page)).toEqual(["Loose", "Star"])
  await expect(mine(page)).toHaveAttribute("aria-current", "true")
  await expect(row(page, "All Notes")).not.toHaveAttribute("aria-current")
  // Next to the list, its first note is opened.
  await expect(title(page)).toHaveValue("Loose")
  await expect(above(page, "My Notes")).toBeVisible()

  await expect(page).toHaveURL(/\?folder=root&note=/)
  await page.reload()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect.poll(() => titles(page)).toEqual(["Loose", "Star"])
  await row(page, "Work").click()
  await expect(heading(page, "Work")).toBeVisible()
  await expect(mine(page)).not.toHaveAttribute("aria-current")
  await expect.poll(() => titles(page)).toEqual(["Goal", "Plan"])
  await page.goBack()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect.poll(() => titles(page)).toEqual(["Loose", "Star"])
})

test("is there without folders and notes, and while folders fail", async ({
  page,
  api,
  ada,
}) => {
  api.failNext({ method: "GET", on: "folders" })
  await signIn(page, ada.email)
  await expect(problem(page)).toContainText("folders could not be loaded")
  // No number, because nobody knows it.
  await expect(mine(page)).toHaveText("My Notes")
  await mine(page).click()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(list(page)).toContainText("No notes here yet")
  await panel(page).getByRole("button", { name: "Try again" }).click()
  await expect(panel(page)).toContainText("0 notes · 0 folders")
  await expect(mine(page)).toHaveText("My Notes")
})

test("a list that cannot be loaded is an error, not an empty list", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Loose" })
  await signIn(page, ada.email)
  await expect(item(page, /Loose/)).toBeVisible()
  api.failNext({ method: "GET", list: "folderId=root" })
  await mine(page).click()
  await expect(problem(page)).toContainText("Your notes could not be loaded")
  await expect(list(page)).not.toContainText("No notes")
  await list(page).getByRole("button", { name: "Try again" }).click()
  await expect.poll(() => titles(page)).toEqual(["Loose"])
})

test("shows more notes than fit on one page", async ({ page, api, ada }) => {
  const { id: folderId } = api.addFolder(ada.id, "Work")
  const names = Array.from({ length: 130 }, (_, i) => `Note ${i} end`)
  for (const title of names) {
    api.addNote(ada.id, { title })
    api.addNote(ada.id, { title: `Elsewhere ${title}`, folderId })
  }
  await signIn(page, ada.email)
  await expect(mine(page)).toHaveText("My Notes130")
  await mine(page).click()
  await expect(async () => {
    await list(page).evaluate((element) => {
      const scroller = element.querySelector(".overflow-y-auto")!
      scroller.scrollTop = scroller.scrollHeight
    })
    await expect(list(page)).toContainText("130 notes", { timeout: 100 })
  }).toPass()
  expect(await titles(page)).toEqual(names.reverse())
})

test("gets new notes from everywhere but a folder", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  await signIn(page, ada.email)

  // All Notes stays open, and the note says where it is.
  await newNote(page)
  await expect(title(page)).toBeFocused()
  await expect(heading(page, "All Notes")).toBeVisible()
  await expect(above(page, "My Notes")).toBeVisible()
  await expect(mine(page)).toHaveText("My Notes1")
  await title(page).fill("From all")

  await mine(page).click()
  await expect.poll(() => titles(page)).toEqual(["From all"])
  await newNote(page)
  await expect(title(page)).toBeFocused()
  await expect(heading(page, "My Notes")).toBeVisible()
  await title(page).fill("From here")
  await expect.poll(() => titles(page)).toEqual(["From here", "From all"])

  // It has no star, so it would not be seen in that list.
  await row(page, "Starred").click()
  await expect(heading(page, "Starred")).toBeVisible()
  await newNote(page)
  await expect(title(page)).toBeFocused()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(mine(page)).toHaveText("My Notes3")

  await row(page, "Work").click()
  await newNote(page)
  await expect(heading(page, "Work")).toBeVisible()
  await expect(above(page, "Work")).toBeVisible()
  await expect(row(page, "Work")).toHaveText("Work1")
  await expect(mine(page)).toHaveText("My Notes3")
  const folders = api.notesOf(ada.id).map(({ folderId }) => folderId)
  expect(folders).toEqual([null, null, null, work.id])
})

test("has a menu to create something, and nothing else", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  await signIn(page, ada.email)
  await row(page, "Work").click()
  await mine(page).click({ button: "right" })
  await expect(page.getByRole("menuitem")).toHaveText([
    "New Note",
    "New Folder",
  ])
  await page.getByRole("menuitem", { name: "New Note" }).click()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(title(page)).toBeFocused()

  await mine(page).click({ button: "right" })
  await page.getByRole("menuitem", { name: "New Folder" }).click()
  await page.getByLabel("Name", { exact: true }).fill("Home")
  await page.keyboard.press("Enter")
  await expect(row(page, "Home")).toBeVisible()
  expect(api.foldersOf(ada.id)).toMatchObject([
    { id: work.id },
    { name: "Home", parentId: null },
  ])
  expect(api.notesOf(ada.id)).toMatchObject([{ folderId: null }])
})

test("notes go in and out, and both lists know it", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  const { id } = api.addNote(ada.id, { title: "Alpha" })
  api.addNote(ada.id, { title: "Beta" })
  api.addNote(ada.id, { title: "Plan", folderId: work.id })
  await signIn(page, ada.email)
  // Both lists are loaded now.
  await row(page, "Work").click()
  await expect.poll(() => titles(page)).toEqual(["Plan"])
  await mine(page).click()
  await expect.poll(() => titles(page)).toEqual(["Beta", "Alpha"])

  await moveTo(page, /Alpha/, "Work")
  await expect.poll(() => titles(page)).toEqual(["Beta"])
  await expect(mine(page)).toHaveText("My Notes1")
  await expect(row(page, "Work")).toHaveText("Work2")
  await row(page, "Work").click()
  await expect.poll(() => titles(page)).toEqual(["Plan", "Alpha"])

  await drag(page, item(page, /Alpha/), mine(page))
  await expect.poll(() => titles(page)).toEqual(["Plan"])
  expect(api.note(id)?.folderId).toBe(null)
  await expect(mine(page)).toHaveText("My Notes2")
  await mine(page).click()
  await expect.poll(() => titles(page)).toEqual(["Beta", "Alpha"])

  // Without waiting for the API, which would hide a mistake.
  await row(page, "Work").click()
  await expect.poll(() => titles(page)).toEqual(["Plan"])
  for (let i = 0; i < 8; i++) {
    api.holdNext({ method: "GET", list: "folderId=" })
  }
  await moveTo(page, /Plan/, "My Notes")
  await expect.poll(() => titles(page)).toEqual([])
  await mine(page).click()
  await expect.poll(() => titles(page)).toEqual(["Plan", "Beta", "Alpha"])
  api.release()
})

test("a folder that is dropped on it goes to the top level", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  const trips = api.addFolder(ada.id, "Trips", work.id)
  await signIn(page, ada.email)
  await panel(page).getByRole("button", { name: "Subfolders of Work" }).click()
  await drag(page, row(page, "Trips"), row(page, "All Notes"))
  await page.waitForTimeout(300)
  expect(api.folder(trips.id)?.parentId).toBe(work.id)
  await drag(page, row(page, "Trips"), mine(page))
  await expect.poll(() => api.folder(trips.id)?.parentId).toBe(null)
  await expect(
    panel(page).getByRole("button", { name: "Subfolders of Work" })
  ).toBeHidden()
})

test("stays as it is when a folder is deleted", async ({ page, api, ada }) => {
  const work = api.addFolder(ada.id, "Work")
  api.addNote(ada.id, { title: "Loose" })
  for (const title of ["A", "B", "C"])
    api.addNote(ada.id, { title, folderId: work.id })
  await signIn(page, ada.email)
  await mine(page).click()
  await expect(title(page)).toHaveValue("Loose")
  await title(page).fill("Loose end")
  await row(page, "Work").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(page.getByRole("alertdialog")).toContainText("3 notes")
  // The question itself asks for the numbers.
  await expect.poll(() => api.noteRequests.at(-1)?.answer).toBeTruthy()
  // The number must be right before the API has sent the new ones.
  for (let i = 0; i < 3; i++) api.holdNext({ method: "GET", on: "folders" })
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete folder" })
    .click()
  await expect(row(page, "Work")).toHaveCount(0)
  await expect(mine(page)).toHaveText("My Notes1")
  await expect(panel(page)).toContainText("1 note · 0 folders")
  api.release()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(title(page)).toHaveValue("Loose end")
  await expect
    .poll(() => api.notesOf(ada.id))
    .toMatchObject([{ title: "Loose end" }])
})

test("a folder can have the same name", async ({ page, api, ada }) => {
  const own = api.addFolder(ada.id, "My Notes")
  api.addNote(ada.id, { title: "Inside", folderId: own.id })
  api.addNote(ada.id, { title: "Loose" })
  await signIn(page, ada.email)
  await expect(mine(page)).toHaveText(["My Notes1", "My Notes1"])
  await mine(page).first().click()
  await expect.poll(() => titles(page)).toEqual(["Loose"])
  await mine(page).last().click()
  await expect.poll(() => titles(page)).toEqual(["Inside"])
})

test("gets what is imported", async ({ page, api, ada }) => {
  api.addFolder(ada.id, "Work")
  await signIn(page, ada.email)
  const files = (...names: string[]) =>
    names.map((name) => ({
      name,
      mimeType: "text/markdown",
      buffer: Buffer.from("text"),
    }))
  const choose = (...names: string[]) =>
    page.getByLabel("Files to import").setInputFiles(files(...names))
  const question = dialog(page, "Import notes")

  for (const [place, names] of [
    ["All Notes", ["A.md", "B.md"]],
    ["My Notes", ["C.md", "D.md"]],
  ] as const) {
    await row(page, place).click()
    await expect(heading(page, place)).toBeVisible()
    await choose(...names)
    await expect(question).toContainText("2 notes will be added to “My Notes”.")
    await question.getByRole("button", { name: "Import" }).click()
    await question.getByRole("button", { name: "Close", exact: true }).click()
  }
  await expect
    .poll(async () => (await titles(page)).sort())
    .toEqual(["A", "B", "C", "D"])

  await choose("E.md")
  await expect(title(page)).toHaveValue("E")
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(mine(page)).toHaveText("My Notes5")
  expect(api.notesOf(ada.id).every((note) => note.folderId === null)).toBe(true)
})

test("opens on a phone", async ({ page, api, ada }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const work = api.addFolder(ada.id, "Work")
  api.addNote(ada.id, { title: "Loose" })
  api.addNote(ada.id, { title: "Plan", folderId: work.id })
  await signIn(page, ada.email)
  await expect(item(page, /Plan/)).toBeVisible()
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Folders" })
    .click()
  await mine(page).click()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(panel(page)).not.toBeInViewport()
  await expect.poll(() => titles(page)).toEqual(["Loose"])
  await item(page, /Loose/).click()
  await page.getByRole("button", { name: "Back to the list" }).click()
  await expect(heading(page, "My Notes")).toBeVisible()
})
