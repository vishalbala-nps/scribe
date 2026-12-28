import type { Page } from "@playwright/test"
import { strToU8, unzipSync, zipSync } from "fflate"
import { readFile } from "node:fs/promises"
import { type FakeApi, test } from "./fake-api"
import { expect } from "./fixtures"
import { dashboard, dialog, problem, signIn } from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const list = (page: Page) => page.getByRole("region", { name: "Notes" })
const titles = (page: Page) =>
  list(page).locator("button p:first-child").allTextContents()
const panel = (page: Page) =>
  page.getByRole("complementary", { name: "Folders" })
const folder = (page: Page, name: string) =>
  panel(page).getByRole("button", { name: new RegExp(`^${name}( ?\\d+)?$`) })
const question = (page: Page) => dialog(page, "Import notes")
const press = (page: Page, name: string) =>
  question(page).getByRole("button", { name, exact: true }).click()

const md = (name: string, content: string) => ({
  name,
  mimeType: "text/markdown",
  buffer: Buffer.from(content),
})
const zip = (files: Record<string, string>) => ({
  name: "notes.zip",
  mimeType: "application/zip",
  buffer: Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, text]) => [name, strToU8(text)])
      )
    )
  ),
})
/** Goes through the button, as people do. */
async function choose(page: Page, ...files: ReturnType<typeof md>[]) {
  const chooser = page.waitForEvent("filechooser")
  await list(page).getByRole("button", { name: "Import" }).click()
  await (await chooser).setFiles(files)
}
/** For example "Work/Trips/Rome: text", sorted. */
const content = (api: FakeApi, owner: string) =>
  api
    .notesOf(owner)
    .map(({ title, content, folderId }) => {
      const path = [title]
      for (let id = folderId; id; id = api.folder(id)!.parentId)
        path.unshift(api.folder(id)!.name)
      return `${path.join("/")}: ${content}`
    })
    .sort()

test("one file goes into the open folder at once, and opens", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  api.addNote(ada.id, { title: "Old", folderId: work.id })
  await signIn(page, ada.email)
  await folder(page, "Work").click()
  await choose(page, md("Plan.md", "# Hello\n\n100% *new*"))
  await expect(title(page)).toHaveValue("Plan")
  await expect(question(page)).toHaveCount(0)
  await expect.poll(() => titles(page)).toEqual(["Plan", "Old"])
  expect(content(api, ada.id)).toEqual([
    "Work/Old: ",
    "Work/Plan: # Hello\n\n100% *new*",
  ])
  // Opening it must not change it.
  await page.waitForTimeout(1500)
  expect(api.saves()).toEqual([])
})

test("several files are asked about first", async ({ page, api, ada }) => {
  api.addFolder(ada.id, "Work")
  await signIn(page, ada.email)
  await folder(page, "Work").click()
  const files = [md("A.md", "1"), md("B.md", "2"), md("photo.png", "x")]
  await choose(page, ...files)
  await expect(question(page)).toContainText("2 notes will be added to “Work”.")
  await expect(question(page)).toContainText("photo.png: not an .md file")
  await press(page, "Cancel")
  await page.waitForTimeout(200)
  expect(api.notesOf(ada.id)).toEqual([])

  // The same files again.
  await choose(page, ...files)
  await press(page, "Import")
  await expect(question(page)).toContainText("2 notes imported.")
  await press(page, "Close")
  await expect.poll(async () => (await titles(page)).sort()).toEqual(["A", "B"])
  await expect(folder(page, "Work")).toHaveText("Work2")
  expect(content(api, ada.id)).toEqual(["Work/A: 1", "Work/B: 2"])
})

test("a zip brings its folders, and uses those that are there", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  api.addFolder(ada.id, "Trips", work.id)
  // Has the name of a folder in the zip, but is somewhere else.
  api.addFolder(ada.id, "Ideas", work.id)
  await signIn(page, ada.email)
  await expect(folder(page, "Work")).toBeVisible()
  await choose(
    page,
    zip({
      "Loose.md": "0",
      "Work/Plan.md": "1",
      "Work/Trips/Rome.md": "2",
      "Ideas/New/Deep.md": "3",
      "../../Up.md": "4",
    })
  )
  await expect(question(page)).toContainText(
    "5 notes in 4 folders will be added."
  )
  await press(page, "Import")
  await expect(question(page)).toContainText("5 notes imported.")
  await press(page, "Close")
  expect(content(api, ada.id)).toEqual([
    "Ideas/New/Deep: 3",
    "Loose: 0",
    "Up: 4",
    "Work/Plan: 1",
    "Work/Trips/Rome: 2",
  ])
  expect(api.foldersOf(ada.id)).toHaveLength(5)
  await expect(panel(page)).toContainText("5 notes · 5 folders")
  await expect.poll(() => titles(page)).toHaveLength(5)
})

test("a zip without notes, or a broken one, says so", async ({
  page,
  api,
  ada,
}) => {
  await signIn(page, ada.email)
  await expect(dashboard(page)).toBeVisible()
  await choose(page, { ...md("notes.zip", "no zip"), mimeType: "" })
  await expect(question(page)).toContainText("notes.zip: cannot be opened")
  await expect(
    question(page).getByRole("button", { name: "Import" })
  ).toHaveCount(0)
  await press(page, "Close")
  await choose(page, zip({ "photo.png": "x" }))
  await expect(question(page)).toContainText("no notes to import")
  await press(page, "Close")
  expect(api.noteRequests.filter(({ method }) => method === "POST")).toEqual([])
})

test("continues where the connection was lost, and adds nothing twice", async ({
  page,
  api,
  ada,
}) => {
  await signIn(page, ada.email)
  await expect(dashboard(page)).toBeVisible()
  await choose(
    page,
    zip({ "A/1.md": "", "A/2.md": "", "B/3.md": "", "B/4.md": "" })
  )
  api.failNext({ method: "POST", on: "folders" })
  await press(page, "Import")
  await expect(question(page)).toContainText("0 of 4 notes imported.")
  await expect(problem(page)).toContainText("Something went wrong")
  api.holdNext({ method: "POST" })
  await press(page, "Try again")
  await expect.poll(api.held).toBe(1)
  await expect(question(page)).toContainText("0 of 4")
  api.failNext({ method: "POST", on: "folders" })
  // "A" was created a moment ago, so this is for "B".
  api.release()
  await expect(question(page)).toContainText("2 of 4 notes imported.")
  await press(page, "Try again")
  await expect(question(page)).toContainText("4 notes imported.")
  expect(content(api, ada.id)).toEqual(["A/1: ", "A/2: ", "B/3: ", "B/4: "])
  expect(api.foldersOf(ada.id)).toHaveLength(2)
})

test("can be stopped and continued, and warns before leaving", async ({
  page,
  api,
  ada,
}) => {
  await signIn(page, ada.email)
  await expect(dashboard(page)).toBeVisible()
  await choose(page, md("1.md", ""), md("2.md", ""), md("3.md", ""))
  api.holdNext({ method: "POST" })
  await press(page, "Import")
  await expect.poll(api.held).toBe(1)
  // While it runs, the window cannot be closed by accident.
  await page.keyboard.press("Escape")
  await expect(question(page)).toContainText("0 of 3")
  const warning = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  await (await warning).dismiss()
  await press(page, "Stop")
  api.release()
  await expect(question(page)).toContainText("1 of 3 notes imported.")
  expect(api.notesOf(ada.id)).toHaveLength(1)
  await press(page, "Continue")
  await expect(question(page)).toContainText("3 notes imported.")
  expect(api.notesOf(ada.id)).toHaveLength(3)
})

test("into a folder that is gone is an error, and nothing is added elsewhere", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  await signIn(page, ada.email)
  await folder(page, "Work").click()
  await choose(page, md("1.md", ""), md("2.md", ""))
  await expect(question(page)).toBeVisible()
  api.deleteFolderElsewhere(work.id)
  await press(page, "Import")
  await expect(problem(page).first()).toContainText("does not exist any more")
  expect(api.notesOf(ada.id)).toEqual([])
})

test("ends a search, so that the new note is seen", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha" })
  await signIn(page, ada.email)
  await page.getByRole("searchbox").fill("alpha")
  await expect(page.getByRole("heading", { name: "Search" })).toBeVisible()
  await choose(page, md("New.md", "x"))
  await expect(title(page)).toHaveValue("New")
  await expect.poll(() => titles(page)).toEqual(["New", "Alpha"])
})

test("a note can be downloaded, with text that is not saved yet", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Closed", content: "# text\n\nof a note" })
  api.addNote(ada.id, { title: "Open", content: "old" })
  await signIn(page, ada.email)
  await list(page).getByRole("button", { name: /Open/ }).click()
  api.broken = "offline"
  await title(page).fill("What? 1/2")
  const get = async (name: RegExp) => {
    await list(page).getByRole("button", { name }).click({ button: "right" })
    const download = page.waitForEvent("download")
    await page.getByRole("menuitem", { name: "Download as .md" }).click()
    const file = await download
    const text = await readFile(await file.path(), "utf8")
    return [file.suggestedFilename(), text]
  }
  expect(await get(/What/)).toEqual(["What_ 1_2.md", "old"])
  api.broken = null
  expect(await get(/Closed/)).toEqual(["Closed.md", "# text\n\nof a note"])
})

test.describe("all notes", () => {
  const start = async (page: Page, email: string) => {
    await page.getByRole("button", { name: email }).click()
    await page.getByRole("menuitem", { name: "Settings" }).click()
    await page.getByRole("button", { name: "Download all notes" }).click()
  }

  test("are downloaded, with what was typed just now", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Plan", content: "1", folderId: work.id })
    api.addNote(ada.id, { title: "Alpha", content: "2" })
    await signIn(page, ada.email)
    await list(page).getByRole("button", { name: /Alpha/ }).click()
    await title(page).fill("Beta")
    const download = page.waitForEvent("download")
    await start(page, ada.email)
    const file = await download
    expect(file.suggestedFilename()).toBe("scribe-notes.zip")
    const files = unzipSync(await readFile(await file.path()))
    expect(Object.keys(files).sort()).toEqual(["Beta.md", "Work/Plan.md"])
  })

  test("that cannot be saved or downloaded are not silently missing", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await list(page).getByRole("button", { name: /Alpha/ }).click()
    api.holdNext({ method: "PATCH", id }, { thenFail: true })
    await title(page).fill("Beta")
    await start(page, ada.email)
    await expect.poll(api.held).toBe(1)
    let downloads = 0
    page.on("download", () => downloads++)
    api.release()
    await expect(problem(page)).toContainText("would be missing")
    expect(downloads).toBe(0)

    api.failNext({ method: "GET", on: "export" })
    await page.getByRole("button", { name: "Download anyway" }).click()
    await expect(page.getByText("The download failed")).toBeVisible()
    expect(downloads).toBe(0)
    await page.getByRole("button", { name: "Download all notes" }).click()
    await expect.poll(() => downloads).toBe(1)
  })
})
