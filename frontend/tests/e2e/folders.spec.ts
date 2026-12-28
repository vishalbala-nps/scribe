import type { Locator, Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { createPerson, dialog, logOut, problem, signIn } from "./people"

const PHONE = { width: 390, height: 844 }
const title = (page: Page) => page.getByPlaceholder("Untitled")
const list = (page: Page) => page.getByRole("region", { name: "Notes" })
const panel = (page: Page) =>
  page.getByRole("complementary", { name: "Folders" })
const item = (page: Page, name: string | RegExp) =>
  list(page).getByRole("button", { name })
const titles = (page: Page) =>
  list(page).locator("button p:first-child").allTextContents()
/** A folder in the panel. Its name can be followed by its number of notes. */
const folder = (page: Page, name: string) =>
  panel(page).getByRole("button", { name: new RegExp(`^${name}( ?\\d+)?$`) })
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true })
const nextTo = (page: Page, name: string) =>
  page.getByRole("article").getByRole("button", { name })
const unfold = (page: Page, name: string) =>
  panel(page)
    .getByRole("button", { name: `Subfolders of ${name}` })
    .click()

async function choose(page: Page, target: Locator, action: string) {
  await target.click({ button: "right" })
  await page.getByRole("menuitem", { name: action }).click()
}
async function moveTo(page: Page, name: string, button = "Move") {
  const question = page.getByRole("dialog")
  await question.getByRole("button", { name, exact: true }).click()
  await question.getByRole("button", { name: button, exact: true }).click()
}
const nameField = (page: Page) => page.getByLabel("Name", { exact: true })
const confirmDelete = (page: Page) =>
  page.getByRole("alertdialog").getByRole("button", { name: "Delete folder" })

test.describe("the tree", () => {
  test("shows folders inside each other, with their numbers of notes", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips", work.id)
    api.addFolder(ada.id, "Home")
    api.addNote(ada.id, { title: "Plan", folderId: work.id })
    api.addNote(ada.id, { title: "Rome", folderId: trips.id, pinned: true })
    api.addNote(ada.id, { title: "Oslo", folderId: trips.id })
    api.addNote(ada.id, { title: "Loose" })
    await signIn(page, ada.email)
    await expect(folder(page, "Work")).toHaveText("Work1")
    await expect(panel(page)).toContainText("4 notes · 3 folders")
    await expect(folder(page, "Trips")).toHaveCount(0)
    await unfold(page, "Work")
    await expect(folder(page, "Trips")).toHaveText("Trips2")

    // All notes say where they are.
    await expect(item(page, /Rome/)).toContainText("Trips")
    await folder(page, "Trips").click()
    await expect(heading(page, "Trips")).toBeVisible()
    await expect.poll(() => titles(page)).toEqual(["Oslo", "Rome"])
    await expect(item(page, /Rome/)).not.toContainText("Trips")
    // Next to the list, its first note is opened.
    await expect(title(page)).toHaveValue("Oslo")
    // Notes in subfolders are not shown.
    await folder(page, "Work").click()
    await expect.poll(() => titles(page)).toEqual(["Plan"])
    await folder(page, "Home").click()
    await expect(page.getByText("No notes in this folder yet")).toBeVisible()
  })

  test("that cannot be loaded is an error, and the notes still work", async ({
    page,
    api,
    ada,
  }) => {
    api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Alpha" })
    api.failNext({ method: "GET", on: "folders" })
    await signIn(page, ada.email)
    await expect(problem(page)).toContainText("folders could not be loaded")
    await expect(panel(page)).not.toContainText("0 folders")
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    await panel(page).getByRole("button", { name: "Try again" }).click()
    await expect(folder(page, "Work")).toBeVisible()
  })

  test("a folder with many notes shows all of them, also after moving one out", async ({
    page,
    api,
    ada,
  }) => {
    const { id: folderId } = api.addFolder(ada.id, "Work")
    const names = Array.from({ length: 250 }, (_, i) => `Note ${i} end`)
    for (const title of names) {
      api.addNote(ada.id, { title, folderId })
      api.addNote(ada.id, { title: `Elsewhere ${title}` })
    }
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await expect(item(page, "Note 249 end")).toBeVisible()
    await choose(page, item(page, "Note 240 end"), "Move to")
    await moveTo(page, "My Notes")
    await expect(item(page, "Note 240 end")).toHaveCount(0)
    await expect(async () => {
      await list(page).evaluate((element) => {
        const scroller = element.querySelector(".overflow-y-auto")!
        scroller.scrollTop = scroller.scrollHeight
      })
      await expect(list(page)).toContainText("249 notes", { timeout: 100 })
    }).toPass()
    expect(await titles(page)).toEqual(
      names.filter((_, i) => i !== 240).reverse()
    )
  })
})

test("on a wide screen, menus open with a right click only", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  api.addNote(ada.id, { title: "Alpha", folderId: work.id })
  await signIn(page, ada.email)
  await folder(page, "Work").click()
  await expect(nextTo(page, "Delete note")).toBeVisible()
  await expect(nextTo(page, "Move note")).toBeHidden()
  await expect(
    list(page).getByRole("button", { name: "Folder menu" })
  ).toBeHidden()
})

test.describe("the open note", () => {
  const path = (page: Page, name: string) => nextTo(page, name)

  test("says which folder it is in, and opens that folder", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips", work.id)
    api.addNote(ada.id, { title: "Loose" })
    api.addNote(ada.id, { title: "Oslo", folderId: trips.id })
    api.addNote(ada.id, { title: "Rome", folderId: trips.id })
    await signIn(page, ada.email)
    await item(page, /Oslo/).click()
    await title(page).fill("Oslo in May")
    await path(page, "Work › Trips").click()
    await expect(heading(page, "Trips")).toBeVisible()
    await expect(folder(page, "Trips")).toBeVisible()
    // Not the first note of the folder, but the one that was open.
    await expect(title(page)).toHaveValue("Oslo in May")
    await expect(item(page, /Oslo in May/)).toHaveAttribute(
      "aria-current",
      "true"
    )

    await choose(page, item(page, /Oslo/), "Move to")
    await moveTo(page, "Work")
    await expect(path(page, "Work")).toHaveText("Work")

    await panel(page)
      .getByRole("button", { name: "Starred", exact: true })
      .click()
    await panel(page).getByRole("button", { name: "All Notes" }).click()
    await item(page, /Loose/).click()
    await expect(path(page, "My Notes")).toBeVisible()
  })

  test("shows the name of its folder also if the path is too long", async ({
    page,
    api,
    ada,
  }) => {
    const outer = api.addFolder(ada.id, "Advanced programming ".repeat(8))
    const inner = api.addFolder(ada.id, "Lab exercises", outer.id)
    api.addNote(ada.id, { title: "Lab 1", folderId: inner.id })
    await signIn(page, ada.email)
    await item(page, /Lab 1/).click()
    const name = page.getByRole("article").getByText("Lab exercises")
    for (const width of [1280, 800]) {
      await page.setViewportSize({ width, height: 720 })
      await expect(name).toBeInViewport({ ratio: 1 })
      expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
        true
      )
      await expect(nextTo(page, "Delete note")).toBeInViewport({ ratio: 1 })
    }
    // On a phone, the date is there instead.
    await page.setViewportSize(PHONE)
    await expect(title(page)).toBeVisible()
    await expect(name).toBeHidden()
  })
})

test.describe("creating a folder", () => {
  test("at the top, and inside another one", async ({ page, api, ada }) => {
    await signIn(page, ada.email)
    await panel(page).getByRole("button", { name: "New Folder" }).click()
    // The name can be typed at once.
    await expect(nameField(page)).toBeFocused()
    await page.keyboard.type("  Work ")
    await page.keyboard.press("Enter")
    await expect(folder(page, "Work")).toBeVisible()
    await expect(page.getByRole("dialog")).toHaveCount(0)

    await choose(page, folder(page, "Work"), "New Folder")
    await expect(dialog(page, "New Folder")).toContainText("inside “Work”")
    await expect(nameField(page)).toBeFocused()
    await page.keyboard.type("Trips")
    await page.keyboard.press("Enter")
    // Its parent is unfolded, so it can be seen.
    await expect(folder(page, "Trips")).toBeVisible()
    const [work, trips] = api.foldersOf(ada.id)
    expect(work).toMatchObject({ name: "Work", parentId: null })
    expect(trips).toMatchObject({ name: "Trips", parentId: work.id })
  })

  test("needs a name of at most 255 characters", async ({ page, api, ada }) => {
    await signIn(page, ada.email)
    await panel(page).getByRole("button", { name: "New Folder" }).click()
    const form = dialog(page, "New Folder")
    const create = form.getByRole("button", { name: "Create" })
    for (const name of ["", "   "]) {
      await nameField(page).fill(name)
      await create.click()
      await expect(problem(page)).toHaveText("Enter a name.")
    }
    await nameField(page).fill("x".repeat(256))
    await create.click()
    await expect(problem(page)).toContainText("at most 255 characters")
    await expect(nameField(page)).toHaveValue("x".repeat(256))
    expect(api.foldersOf(ada.id)).toEqual([])
    await nameField(page).fill("x".repeat(255))
    await create.click()
    await expect(form).toBeHidden()
    expect(api.foldersOf(ada.id)).toHaveLength(1)
  })

  test("that fails keeps the name, and so does a parent that is gone", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addFolder(ada.id, "Work")
    await signIn(page, ada.email)
    await choose(page, folder(page, "Work"), "New Folder")
    api.failNext({ method: "POST", on: "folders" })
    await nameField(page).fill("Trips")
    await page.keyboard.press("Enter")
    await expect(problem(page)).toContainText("Something went wrong")
    await expect(nameField(page)).toHaveValue("Trips")
    api.deleteFolderElsewhere(id)
    await page.keyboard.press("Enter")
    await expect(problem(page)).toContainText("does not exist any more")
    await page.keyboard.press("Escape")
    await expect(folder(page, "Work")).toHaveCount(0)
  })
})

test.describe("renaming a folder", () => {
  test("changes its name everywhere", async ({ page, api, ada }) => {
    const { id } = api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Alpha", folderId: id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await choose(page, folder(page, "Work"), "Rename")
    await expect(nameField(page)).toHaveValue("Work")
    // The old name is selected, so typing replaces it.
    await expect(nameField(page)).toBeFocused()
    await page.keyboard.type("Job")
    await page.keyboard.press("Enter")
    await expect(heading(page, "Job")).toBeVisible()
    await expect(folder(page, "Job")).toBeVisible()
    expect(api.folder(id)?.name).toBe("Job")
  })

  test("that fails keeps the old name, and says why", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addFolder(ada.id, "Work")
    await signIn(page, ada.email)
    await choose(page, folder(page, "Work"), "Rename")
    api.failNext({ method: "PATCH", id, on: "folders" })
    await nameField(page).fill("Job")
    await page.keyboard.press("Enter")
    await expect(problem(page)).toContainText("Something went wrong")
    // The question hides everything behind it from screen readers and from "panel".
    const behind = page.locator("aside")
    await expect(behind).toContainText("Work")
    api.deleteFolderElsewhere(id)
    await page.keyboard.press("Enter")
    await expect(problem(page)).toContainText("does not exist any more")
    await expect(behind).not.toContainText("Work")
  })
})

test.describe("moving a folder", () => {
  test("from the menu, into another one and back to the top", async ({
    page,
    api,
    ada,
  }) => {
    api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips")
    const [work] = api.foldersOf(ada.id)
    await signIn(page, ada.email)
    await choose(page, folder(page, "Trips"), "Move to")
    await moveTo(page, "Work")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => api.folder(trips.id)?.parentId).toBe(work.id)
    // Its new place is unfolded.
    await expect(folder(page, "Trips")).toBeVisible()
    await choose(page, folder(page, "Trips"), "Move to")
    await moveTo(page, "Top level")
    await expect.poll(() => api.folder(trips.id)?.parentId).toBe(null)
  })

  test("into itself or its own subfolder is not offered", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addFolder(ada.id, "Trips", work.id)
    api.addFolder(ada.id, "Home")
    await signIn(page, ada.email)
    await choose(page, folder(page, "Work"), "Move to")
    const question = page.getByRole("dialog")
    await expect(question.getByRole("button", { name: "Home" })).toBeVisible()
    for (const name of ["Work", "Trips"]) {
      await expect(
        question.getByRole("button", { name, exact: true })
      ).toHaveCount(0)
    }
    await page.keyboard.press("Escape")
    // A note can go into all of them.
    api.addNote(ada.id, { title: "Alpha" })
    await page.reload()
    await choose(page, item(page, /Alpha/), "Move to")
    await question.getByRole("button", { name: "Subfolders of Work" }).click()
    await moveTo(page, "Trips")
    await expect(question).toHaveCount(0)
  })

  test("that another device has made impossible says so", async ({
    page,
    api,
    ada,
  }) => {
    const a = api.addFolder(ada.id, "Aaa")
    const b = api.addFolder(ada.id, "Bbb")
    await signIn(page, ada.email)
    await expect(folder(page, "Bbb")).toBeVisible()
    api.moveFolderElsewhere(b.id, a.id)
    await choose(page, folder(page, "Aaa"), "Move to")
    await moveTo(page, "Bbb")
    await expect(problem(page)).toContainText("changed on another device")
    expect(api.folder(a.id)?.parentId).toBe(null)
    // The tree is loaded again, and there it is not offered any more.
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Bbb" })
    ).toHaveCount(0)
  })

  test("that fails changes nothing", async ({ page, api, ada }) => {
    api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips")
    await signIn(page, ada.email)
    await choose(page, folder(page, "Trips"), "Move to")
    api.failNext({ method: "PUT", id: trips.id, on: "folders" })
    await moveTo(page, "Work")
    await expect(problem(page)).toContainText("Something went wrong")
    expect(api.folder(trips.id)?.parentId).toBe(null)
  })
})

test.describe("moving a note", () => {
  test("from its menu into another folder, and into no folder", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const home = api.addFolder(ada.id, "Home")
    const { id } = api.addNote(ada.id, { title: "Alpha", folderId: work.id })
    const { updatedAt } = api.note(id)!
    api.addNote(ada.id, { title: "Beta", folderId: work.id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")

    await choose(page, item(page, /Alpha/), "Move to")
    // The list is right at once, not only after it was loaded again.
    api.holdNext({ method: "GET", list: "page=0" })
    await moveTo(page, "Home")
    await expect.poll(api.held).toBe(1)
    await expect.poll(() => titles(page)).toEqual(["Beta"])
    api.release()
    await expect(folder(page, "Work")).toHaveText("Work1")
    await expect(folder(page, "Home")).toHaveText("Home1")
    // It stays open, and its date does not change.
    await expect(title(page)).toHaveValue("Alpha")
    expect(api.note(id)).toMatchObject({ folderId: home.id, updatedAt })

    await folder(page, "Home").click()
    await choose(page, item(page, /Alpha/), "Move to")
    await moveTo(page, "My Notes")
    await expect(page.getByText("No notes in this folder yet")).toBeVisible()
    await expect.poll(() => api.note(id)?.folderId).toBe(null)
    await panel(page).getByRole("button", { name: "All Notes" }).click()
    await expect.poll(() => titles(page)).toEqual(["Beta", "Alpha"])
  })

  test("while it has unsaved text keeps the text and the move", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    // The save is still on its way when the note is moved.
    api.holdNext({ method: "PATCH", id })
    await title(page).fill("Alpha two")
    await expect.poll(api.held).toBe(1)
    await title(page).fill("Alpha three")
    await choose(page, item(page, /Alpha/), "Move to")
    await moveTo(page, "Work")
    await expect(folder(page, "Work")).toHaveText("Work1")
    api.release()
    await expect.poll(() => api.note(id)?.title).toBe("Alpha three")
    expect(api.note(id)?.folderId).toBe(work.id)
    await folder(page, "Work").click()
    await expect.poll(() => titles(page)).toEqual(["Alpha three"])
    await expect(title(page)).toHaveValue("Alpha three")
  })

  test("that fails says why: no answer, no folder, no note", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addFolder(ada.id, "Home")
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await choose(page, item(page, /Alpha/), "Move to")
    api.failNext({ method: "PUT", id })
    await moveTo(page, "Work")
    await expect(problem(page)).toContainText("Something went wrong")
    api.deleteFolderElsewhere(work.id)
    await moveTo(page, "Work")
    await expect(problem(page)).toContainText("This folder does not exist")
    await expect(folder(page, "Work")).toHaveCount(0)
    api.deleteElsewhere(id)
    await moveTo(page, "Home")
    await expect(
      page.getByRole("dialog").getByText("This note does not exist any more")
    ).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(item(page, /Alpha/)).toHaveCount(0)
  })

  test("on another device is noticed when it is saved", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const home = api.addFolder(ada.id, "Home")
    const { id } = api.addNote(ada.id, { title: "Alpha", folderId: work.id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await expect(title(page)).toHaveValue("Alpha")
    Object.assign(api.note(id)!, { folderId: home.id })
    api.holdNext({ method: "GET", list: "page=0" })
    await title(page).fill("Alpha two")
    await expect.poll(api.held).toBe(1)
    await expect(page.getByText("No notes in this folder yet")).toBeVisible()
    api.release()
    await expect(folder(page, "Home")).toHaveText("Home1")
    await expect(title(page)).toHaveValue("Alpha two")
  })
})

test.describe("with the mouse", () => {
  /** Holds something over a target, without letting go. */
  async function dragOver(page: Page, from: Locator, to: Locator) {
    const start = (await from.boundingBox())!
    await page.mouse.move(start.x + 30, start.y + 10)
    await page.mouse.down()
    await page.mouse.move(start.x + 45, start.y + 20, { steps: 3 })
    const goal = (await to.boundingBox())!
    await page.mouse.move(goal.x + 40, goal.y + 10, { steps: 5 })
    // A browser says again and again what the mouse is over, also when it rests. Here
    // that only happens when it moves inside the target.
    await page.mouse.move(goal.x + 42, goal.y + 11)
  }

  test("a note goes into a folder, and out of it on My Notes", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const { id } = api.addNote(ada.id, { title: "Alpha", content: "text" })
    await signIn(page, ada.email)
    await dragOver(page, item(page, /Alpha/), folder(page, "Work"))
    await page.mouse.up()
    await expect.poll(() => api.note(id)?.folderId).toBe(work.id)
    await expect(folder(page, "Work")).toHaveText("Work1")
    await expect(item(page, /Alpha/)).toContainText("Work")

    // All Notes is no place where a note can be.
    const all = panel(page).getByRole("button", { name: "All Notes" })
    await dragOver(page, item(page, /Alpha/), all)
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(api.note(id)?.folderId).toBe(work.id)
    await dragOver(page, item(page, /Alpha/), folder(page, "My Notes"))
    await page.mouse.up()
    await expect.poll(() => api.note(id)?.folderId).toBe(null)

    // Dropping it on its own title or text changes nothing.
    await item(page, /Alpha/).click()
    const editor = page.getByRole("textbox", { name: "editable markdown" })
    for (const field of [title(page), editor]) {
      await expect(field).toBeVisible()
      await dragOver(page, item(page, /Alpha/), field)
      await page.mouse.up()
    }
    await page.waitForTimeout(300)
    await expect(title(page)).toHaveValue("Alpha")
    await expect(editor).toHaveText("text")
    // Escape ends it.
    await dragOver(page, item(page, /Alpha/), folder(page, "Work"))
    await page.keyboard.press("Escape")
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(api.note(id)).toMatchObject({ folderId: null, content: "text" })
  })

  test("a folder goes into another, but not into its own subfolder", async ({
    page,
    api,
    ada,
  }) => {
    const home = api.addFolder(ada.id, "Home")
    const work = api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips", work.id)
    await signIn(page, ada.email)
    await unfold(page, "Work")
    for (const goal of ["Work", "Trips"]) {
      const from = folder(page, "Work")
      await dragOver(page, from, folder(page, goal))
      await page.mouse.up()
    }
    // Nothing happens, and nothing is said.
    await page.waitForTimeout(300)
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0)
    expect(api.noteRequests.filter(({ method }) => method === "PUT")).toEqual(
      []
    )
    expect(api.folder(work.id)?.parentId).toBe(null)
    await dragOver(page, folder(page, "Trips"), folder(page, "Home"))
    await page.mouse.up()
    await expect.poll(() => api.folder(trips.id)?.parentId).toBe(home.id)
  })

  test("waiting over a folder shows what is in it", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips", work.id)
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await dragOver(page, item(page, /Alpha/), folder(page, "Work"))
    const goal = folder(page, "Trips")
    await expect(goal).toBeVisible()
    const { x, y } = (await goal.boundingBox())!
    await page.mouse.move(x + 40, y + 10, { steps: 3 })
    await page.mouse.up()
    await expect.poll(() => api.note(id)?.folderId).toBe(trips.id)
  })

  test("a move that fails says so", async ({ page, api, ada }) => {
    api.addFolder(ada.id, "Work")
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    api.failNext({ method: "PUT", id })
    await dragOver(page, item(page, /Alpha/), folder(page, "Work"))
    await page.mouse.up()
    await expect(page.getByText("Something went wrong")).toBeVisible()
    await expect(folder(page, "Work")).toHaveText("Work")
    expect(api.note(id)?.folderId).toBe(null)
  })
})

test("a new note goes into the open folder", async ({ page, api, ada }) => {
  const work = api.addFolder(ada.id, "Work")
  api.addFolder(ada.id, "Home")
  await signIn(page, ada.email)
  await folder(page, "Work").click()
  await page.getByRole("button", { name: "New Note" }).click()
  await expect(title(page)).toBeFocused()
  await expect(heading(page, "Work")).toBeVisible()
  await expect(folder(page, "Work")).toHaveText("Work1")
  await page.keyboard.press("ControlOrMeta+Alt+KeyN")
  await expect(folder(page, "Work")).toHaveText("Work2")
  await choose(page, folder(page, "Home"), "New Note")
  await expect(heading(page, "Home")).toBeVisible()
  await expect(folder(page, "Home")).toHaveText("Home1")
  await expect(title(page)).toBeFocused()

  // If the folder is gone, the note is still created.
  await folder(page, "Work").click()
  await expect(heading(page, "Work")).toBeVisible()
  api.deleteFolderElsewhere(work.id)
  await page.getByRole("button", { name: "New Note" }).click()
  await expect(page.getByText("The note is in My Notes")).toBeVisible()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(title(page)).toBeFocused()
  expect(api.notesOf(ada.id).map((note) => note.folderId)).toContain(null)
})

test.describe("deleting a folder", () => {
  test("says what is in it, and takes all of it", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips", work.id)
    api.addNote(ada.id, { title: "Loose" })
    api.addNote(ada.id, { title: "Plan", folderId: work.id })
    api.addNote(ada.id, { title: "Rome", folderId: trips.id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await expect(title(page)).toHaveValue("Plan")
    // Another device adds one, and the question knows it.
    api.addNote(ada.id, { title: "Oslo", folderId: trips.id })
    await choose(page, folder(page, "Work"), "Delete")
    await expect(page.getByRole("alertdialog")).toContainText(
      "“Work”, 1 subfolder and 3 notes will be deleted for good"
    )
    await page.keyboard.press("Escape")
    expect(api.foldersOf(ada.id)).toHaveLength(2)

    await choose(page, folder(page, "Work"), "Delete")
    await confirmDelete(page).click()
    await expect(heading(page, "All Notes")).toBeVisible()
    await expect.poll(() => titles(page)).toEqual(["Loose"])
    await expect(title(page)).toHaveValue("Loose")
    await expect(panel(page)).toContainText("1 note · 0 folders")
    await expect(page).not.toHaveURL(/folder=/)
    expect(api.foldersOf(ada.id)).toEqual([])
  })

  test("closes its open note, also in the list of all notes", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Loose" })
    api.addNote(ada.id, { title: "Plan", folderId: work.id })
    await signIn(page, ada.email)
    await item(page, /Plan/).click()
    await expect(title(page)).toHaveValue("Plan")
    await choose(page, folder(page, "Work"), "Delete")
    await confirmDelete(page).click()
    await expect(title(page)).toHaveValue("Loose")
    await expect(item(page, /Plan/)).toHaveCount(0)
  })

  test("that fails keeps everything", async ({ page, api, ada }) => {
    const { id } = api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Plan", folderId: id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await choose(page, folder(page, "Work"), "Delete")
    api.failNext({ method: "DELETE", id, on: "folders" })
    await confirmDelete(page).click()
    await expect(page.getByText("Something went wrong")).toBeVisible()
    await expect(heading(page, "Work")).toBeVisible()
    await expect(title(page)).toHaveValue("Plan")
    await expect(folder(page, "Work")).toHaveText("Work1")
  })

  test("keeps unsaved text in other notes", async ({ page, api, ada }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Inside", folderId: work.id })
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    api.holdNext({ method: "PATCH", id })
    await title(page).fill("Alpha two")
    await expect.poll(api.held).toBe(1)
    await choose(page, folder(page, "Work"), "Delete")
    await confirmDelete(page).click()
    await expect(item(page, /Inside/)).toHaveCount(0)
    await expect(item(page, /Alpha two/)).toBeVisible()
    api.release()
    await expect.poll(() => api.note(id)?.title).toBe("Alpha two")
  })

  test("asks nothing about text that was typed before", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const { id } = api.addNote(ada.id, { title: "Plan", folderId: work.id })
    api.addNote(ada.id, { title: "Loose" })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await title(page).fill("Plan two")
    await choose(page, folder(page, "Work"), "Delete")
    await confirmDelete(page).click()
    await expect(title(page)).toHaveValue("Loose")
    await page.waitForTimeout(300)
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    expect(api.note(id)).toBeUndefined()
  })

  test("offers text that was typed while it was being deleted", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addNote(ada.id, { title: "Plan", folderId: work.id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await expect(title(page)).toHaveValue("Plan")
    api.holdNext({ method: "DELETE", id: work.id, on: "folders" })
    await choose(page, folder(page, "Work"), "Delete")
    await confirmDelete(page).click()
    await expect.poll(api.held).toBe(1)
    await title(page).fill("Last words")
    api.release()
    const question = page.getByRole("alertdialog")
    await expect(question).toContainText("Last words")
    await expect(question).toContainText("In a deleted folder")
    await question.getByRole("button", { name: "Save as a new note" }).click()
    await expect(item(page, /Last words/)).toBeVisible()
    expect(api.notesOf(ada.id)).toMatchObject([
      { title: "Last words", folderId: null },
    ])
  })
})

test.describe("an answer that comes late", () => {
  test.beforeEach(({ page }) => page.clock.install())

  test("does not undo a move or bring back a folder", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    api.addFolder(ada.id, "Home")
    api.addNote(ada.id, { title: "Alpha", folderId: work.id })
    await signIn(page, ada.email)
    await folder(page, "Work").click()
    await expect(title(page)).toHaveValue("Alpha")
    /** Asks for everything again, and stops the answers. */
    async function refresh() {
      api.holdNext({ method: "GET", on: "folders" })
      api.holdNext({ method: "GET", list: "page=0" })
      await page.clock.fastForward(60_000)
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
      )
      await expect.poll(api.held).toBe(2)
    }
    await refresh()
    await choose(page, item(page, /Alpha/), "Move to")
    await moveTo(page, "Home")
    await expect(folder(page, "Home")).toHaveText("Home1")
    api.release()
    await page.waitForTimeout(300)
    await expect(page.getByText("No notes in this folder yet")).toBeVisible()
    await expect(folder(page, "Home")).toHaveText("Home1")

    await refresh()
    await choose(page, folder(page, "Home"), "Delete")
    await confirmDelete(page).click()
    await expect(folder(page, "Home")).toHaveCount(0)
    api.release()
    await page.waitForTimeout(300)
    await expect(folder(page, "Home")).toHaveCount(0)
  })
})

test.describe("the address", () => {
  test("of a folder far down in the tree scrolls to it", async ({
    page,
    api,
    ada,
  }) => {
    for (let i = 10; i < 60; i++) api.addFolder(ada.id, `Folder ${i}`)
    const last = api.addFolder(ada.id, "Zoo")
    api.addNote(ada.id, { title: "Lion", folderId: last.id })
    await signIn(page, ada.email)
    await expect(folder(page, "Folder 10")).toBeInViewport()
    await expect(folder(page, "Zoo")).not.toBeInViewport()
    await page.goto(`/dashboard?folder=${last.id}`)
    await expect(folder(page, "Zoo")).toBeInViewport()
    await item(page, /Lion/).click()
    await choose(page, item(page, /Lion/), "Move to")
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Zoo", exact: true })
    ).toBeInViewport()
  })

  test("keeps the folder open after a reload, back and forward", async ({
    page,
    api,
    ada,
  }) => {
    const work = api.addFolder(ada.id, "Work")
    const trips = api.addFolder(ada.id, "Trips", work.id)
    const note = api.addNote(ada.id, { title: "Rome", folderId: trips.id })
    await signIn(page, ada.email)
    await unfold(page, "Work")
    await folder(page, "Trips").click()
    await expect(page).toHaveURL(
      `/dashboard?folder=${trips.id}&note=${note.id}`
    )
    await page.reload()
    await expect(heading(page, "Trips")).toBeVisible()
    await expect(title(page)).toHaveValue("Rome")
    // The tree is unfolded down to it.
    await expect(folder(page, "Trips")).toHaveAttribute("aria-current", "true")
    await page.goBack()
    await expect(heading(page, "All Notes")).toBeVisible()
    await page.goForward()
    await expect(heading(page, "Trips")).toBeVisible()
  })

  test("of a folder that is not mine or does not exist shows nothing of it", async ({
    page,
    api,
    ada,
  }) => {
    const other = await createPerson()
    const foreign = api.addFolder(other.id, "Foreign")
    api.addNote(other.id, { title: "Foreign note", folderId: foreign.id })
    api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await expect(item(page, /Alpha/)).toBeVisible()
    for (const id of [foreign.id, crypto.randomUUID(), "..%2Fme", "%00"]) {
      await page.goto(`/dashboard?folder=${id}`)
      await expect(problem(page)).toHaveText(
        "This folder does not exist any more."
      )
      await expect(page.getByText("Foreign")).toHaveCount(0)
    }
    await list(page).getByRole("button", { name: "All Notes" }).click()
    await expect(item(page, /Alpha/)).toBeVisible()
  })
})

test("everything works on a phone, without a right click", async ({
  page,
  api,
  ada,
}) => {
  await page.setViewportSize(PHONE)
  api.addNote(ada.id, { title: "Alpha" })
  await signIn(page, ada.email)
  await expect(item(page, /Alpha/)).toBeVisible()
  const openPanel = () =>
    page.getByRole("banner").getByRole("button", { name: "Folders" }).click()
  await openPanel()
  await panel(page).getByRole("button", { name: "New Folder" }).click()
  await nameField(page).fill("Work")
  await page.keyboard.press("Enter")
  await folder(page, "Work").click()
  await expect(heading(page, "Work")).toBeVisible()
  await expect(panel(page)).not.toBeInViewport()

  const menu = async (action: string) => {
    await list(page).getByRole("button", { name: "Folder menu" }).click()
    await page.getByRole("menuitem", { name: action }).click()
  }
  await menu("New Folder")
  await nameField(page).fill("Trips")
  await page.keyboard.press("Enter")
  await menu("Rename")
  await nameField(page).fill("Job")
  await page.keyboard.press("Enter")
  await expect(heading(page, "Job")).toBeVisible()
  await openPanel()
  await folder(page, "Trips").click()

  // Above the name is the way back.
  await expect(list(page)).toContainText("All Notes›Job")
  await menu("Move to")
  await moveTo(page, "Top level")
  await expect(list(page)).not.toContainText("Job")
  await menu("New Note")
  await expect(title(page)).toBeFocused()
  await nextTo(page, "Move note").click()
  await moveTo(page, "Job")
  await nextTo(page, "Back to the list").click()
  await expect(heading(page, "Trips")).toBeVisible()
  await expect(page.getByText("No notes in this folder yet")).toBeVisible()
  await menu("Delete")
  await confirmDelete(page).click()
  await expect(heading(page, "All Notes")).toBeVisible()
  await expect(title(page)).toBeHidden()
  expect(api.foldersOf(ada.id).map(({ name }) => name)).toEqual(["Job"])
})

test("unsaved text says which folder its note is in", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  const trips = api.addFolder(ada.id, "Trips", work.id)
  const { id } = api.addNote(ada.id, { title: "Rome", folderId: trips.id })
  await signIn(page, ada.email)
  await expect(item(page, /Rome/)).toBeVisible()
  await page.evaluate(
    ([person, id]) =>
      localStorage.setItem(
        `scribe-draft:${person}:closed-tab:${id}`,
        JSON.stringify({
          text: { title: "Rome two", content: "" },
          changed: ["title"],
          folder: null,
          writtenAt: 1,
        })
      ),
    [ada.id, id] as const
  )
  await page.reload()
  await expect(page.getByRole("alertdialog")).toContainText("Work › Trips")
  await expect(page.getByRole("alertdialog")).not.toContainText("All Notes")
})

test("names of folders stay private", async ({ page, api, ada }) => {
  const seen: string[] = []
  page.on("request", (request) => seen.push(request.url()))
  page.on("console", (message) => seen.push(message.text()))
  const eve = await createPerson()
  api.addFolder(eve.id, "Garden")
  const { id } = api.addFolder(ada.id, "Topsecret")
  await signIn(page, ada.email)
  await folder(page, "Topsecret").click()
  await choose(page, folder(page, "Topsecret"), "Rename")
  await nameField(page).fill("Topsecret two")
  await page.keyboard.press("Enter")
  await expect(heading(page, "Topsecret two")).toBeVisible()
  await logOut(page, ada.email)
  await expect(page).toHaveURL("/")
  expect(seen.filter((text) => /topsecret/i.test(text))).toEqual([])
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }))
  expect(stored).not.toMatch(/Topsecret/)

  await signIn(page, eve.email)
  await expect(folder(page, "Garden")).toBeVisible()
  await expect(page.getByText("Topsecret")).toHaveCount(0)
  await page.goto(`/dashboard?folder=${id}`)
  await expect(problem(page)).toContainText("This folder does not exist")
  await expect(page.getByText("Topsecret")).toHaveCount(0)
})
