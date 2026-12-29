import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { logOut, PASSWORD, signIn } from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const editor = (page: Page) =>
  page.getByRole("textbox", { name: "editable markdown" })
const open = (page: Page, name: RegExp) =>
  page.getByRole("button", { name }).click()

const storedDrafts = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("scribe-draft:"))
  )

test("text from a failed save never ends up in another note", async ({
  page,
  api,
  ada,
}) => {
  const a = api.addNote(ada.id, { title: "Alpha", content: "a" })
  const b = api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)

  await open(page, /Alpha/)
  await editor(page).click()
  await page.keyboard.press("ControlOrMeta+End")
  api.holdNext({ method: "PATCH", id: a.id }, { thenFail: true })
  await page.keyboard.type(" text of A")
  await expect.poll(api.held).toBe(1)

  await open(page, /Beta/)
  api.release()
  await expect(page.getByText("Failed to save note")).toBeVisible()
  await title(page).fill("Beta two")

  await expect.poll(() => api.note(b.id)?.title).toBe("Beta two")
  await expect
    .poll(() => api.note(a.id)?.content, { timeout: 10_000 })
    .toBe("a text of A")
  expect(api.note(b.id)?.content).toBe("b")
})

test("a note is saved as soon as another one is opened", async ({
  page,
  api,
  ada,
}) => {
  await page.clock.install()
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await expect(title(page)).toHaveValue("Alpha")
  // From here on, the two seconds after the last key never pass.
  await page.clock.pauseAt(Date.now() + 60_000)
  await title(page).fill("Alpha two")
  await page.getByRole("button", { name: /Beta/ }).click()
  await expect.poll(() => api.note(note.id)?.title).toBe("Alpha two")
})

test("a save that fails while switching notes is tried again", async ({
  page,
  api,
  ada,
}) => {
  const a = api.addNote(ada.id, { title: "Alpha", content: "a" })
  api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  api.failNext({ method: "PATCH", id: a.id })
  await title(page).fill("Alpha two")
  await open(page, /Beta/)

  await expect
    .poll(() => api.note(a.id)?.title, { timeout: 10_000 })
    .toBe("Alpha two")
})

test("a failed save keeps the text and is tried again without typing", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Draft", content: "Old" })
  await signIn(page, ada.email)
  await open(page, /Draft/)
  api.failNext({ method: "PATCH", id: note.id })
  await title(page).fill("Draft two")

  await expect(page.getByText("Not saved, retrying")).toBeVisible()
  await expect(title(page)).toHaveValue("Draft two")
  await expect.poll(() => api.note(note.id)?.title).toBe("Draft two")
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()
})

test("text typed offline is saved when the connection returns", async ({
  page,
  context,
  api,
  ada,
}) => {
  const a = api.addNote(ada.id, { title: "Alpha", content: "a" })
  const b = api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  await open(page, /Beta/)
  await expect(title(page)).toHaveValue("Beta")
  await open(page, /Alpha/)
  await expect(title(page)).toHaveValue("Alpha")
  // The fake API answers without a network, so it has to be out of reach too.
  api.broken = "offline"
  await context.setOffline(true)
  await title(page).fill("Alpha offline")
  await expect(page.getByText("Not saved, retrying")).toBeVisible()
  await open(page, /Beta/)
  await title(page).fill("Beta offline")
  api.broken = null
  await context.setOffline(false)

  await expect.poll(() => api.note(a.id)?.title).toBe("Alpha offline")
  await expect.poll(() => api.note(b.id)?.title).toBe("Beta offline")
})

test("saves of one note never overlap, and the newest text wins", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "One", content: "Text" })
  await signIn(page, ada.email)
  await open(page, /One/)
  api.holdNext({ method: "PATCH", id: note.id })
  await title(page).fill("Two")
  await expect.poll(api.held).toBe(1)

  await title(page).fill("Three")
  // Longer than the typing delay: the second save must be waiting by now.
  await page.waitForTimeout(2500)
  expect(api.saves()).toHaveLength(1)

  api.release()
  await expect.poll(() => api.note(note.id)?.title).toBe("Three")
  await page.waitForTimeout(300)
  expect(api.note(note.id)?.title).toBe("Three")
})

test("text typed just before a reload is not lost", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  // The save sent while leaving fails, so only the draft has the text.
  api.failNext({ method: "PATCH", id: note.id })
  await title(page).fill("Alpha two")
  page.once("dialog", (dialog) => dialog.accept())
  await page.reload()

  const dialog = page.getByRole("alertdialog")
  await expect(dialog.getByText("Alpha two")).toBeVisible()
  // Behind the question, the editor already shows the old text.
  await expect(title(page)).toHaveValue("Alpha")
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect(dialog).toBeHidden()
  // The note is open, so its editor shows the text too.
  await expect(title(page)).toHaveValue("Alpha two")
  await expect.poll(() => api.note(note.id)?.title).toBe("Alpha two")

  await page.reload()
  await expect(page.getByRole("button", { name: /Alpha two/ })).toBeVisible()
  await expect(dialog).toBeHidden()
})

test("closing the tab warns about unsaved text and still saves it", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await title(page).fill("Alpha closed")
  const warning = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  const dialog = await warning
  expect(dialog.type()).toBe("beforeunload")
  await dialog.accept()

  await expect.poll(() => api.note(note.id)?.title).toBe("Alpha closed")
})

test("a draft is offered after its tab was closed", async ({
  page,
  context,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, {
    title: "Alpha",
    content: "a",
  })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  // This save never gets an answer, so only the draft has the text.
  api.holdNext({ method: "PATCH", id: note.id })
  await title(page).fill("Alpha two")
  await expect.poll(api.held).toBe(1)

  await page.close()
  const other = await context.newPage()
  await other.goto("/dashboard")
  const dialog = other.getByRole("alertdialog")
  await expect(dialog.getByText("Alpha two")).toBeVisible()
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect.poll(() => api.note(note.id)?.title).toBe("Alpha two")
  await expect.poll(() => storedDrafts(other)).toEqual([])
})

test("several unsaved notes are offered one after another", async ({
  page,
  context,
  api,
  ada,
}) => {
  const a = api.addNote(ada.id, { title: "Alpha", content: "a" })
  const b = api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  // Neither save ever gets an answer, so only the drafts have the text.
  api.holdNext({ method: "PATCH", id: a.id })
  api.holdNext({ method: "PATCH", id: b.id })
  await open(page, /Alpha/)
  await title(page).fill("Alpha two")
  await open(page, /Beta/)
  await title(page).fill("Beta two")
  await expect.poll(api.held).toBe(2)
  await page.close()

  const reopened = await context.newPage()
  await reopened.goto("/dashboard")
  const dialog = reopened.getByRole("alertdialog")
  await expect(dialog.getByText("1 of 2")).toBeVisible()
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect(dialog.getByText("2 of 2")).toBeVisible()
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(() => api.note(a.id)?.title).toBe("Alpha two")
  await expect.poll(() => api.note(b.id)?.title).toBe("Beta two")
})

test("of two drafts of a note, only the newest can replace its text", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  await page.evaluate(
    ([userId, id]) => {
      for (const [tab, title, writtenAt] of [
        ["tab-1", "Older", 1],
        ["tab-2", "Newest", 2],
      ] as const) {
        localStorage.setItem(
          `scribe-draft:${userId}:${tab}:${id}`,
          JSON.stringify({
            text: { title, content: "a" },
            changed: ["title"],
            folder: null,
            version: 0,
            writtenAt,
          })
        )
      }
    },
    [ada.id, note.id] as const
  )
  await page.reload()

  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("Newest")
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect(dialog).toContainText("Older")
  await expect(dialog.getByRole("button", { name: "Restore" })).toBeHidden()
  await dialog.getByRole("button", { name: "Save as a copy" }).click()
  await expect(dialog).toBeHidden()
  await expect
    .poll(() => api.notesOf(ada.id).map((note) => note.title))
    .toEqual(["Newest", "Older"])
})

test("text in a note that was deleted elsewhere can be kept", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "body" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  await editor(page).click()
  await page.keyboard.press("ControlOrMeta+End")
  await page.keyboard.type(" and more")
  await expect.poll(() => api.note(note.id)?.content).toBe("body and more")
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()
  api.deleteElsewhere(note.id)
  await title(page).fill("Alpha two")

  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: "Save as a new note" }).click()
  await expect(dialog).toBeHidden()
  await expect
    .poll(() => api.notesOf(ada.id))
    .toMatchObject([{ title: "Alpha two", content: "body and more" }])
})

test("signed out while typing: the text stays, and is offered after signing in", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  // A sign-in lasts from a whole second on.
  await page.waitForTimeout(1100)
  api.signOutEverywhere(ada.id)
  await title(page).fill("Alpha two")

  await expect(page.getByText("Not saved.")).toBeVisible()
  await expect(title(page)).toHaveValue("Alpha two")
  await expect(page).toHaveURL(/\/dashboard/)
  await page.getByRole("button", { name: "Sign in again" }).click()
  await expect(page).toHaveURL("/")
  await signIn(page, ada.email, PASSWORD)
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Restore" })
    .click()
  await expect.poll(() => api.note(note.id)?.title).toBe("Alpha two")
})

test("signing out saves first", async ({ page, api, ada }) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await title(page).fill("Alpha two")
  await logOut(page, ada.email)
  await expect(page).toHaveURL("/")
  expect(api.note(note.id)?.title).toBe("Alpha two")
})

test("signing out asks before it discards text, and then clears the draft", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  for (let i = 0; i < 3; i++) {
    api.failNext({ method: "PATCH", id: note.id })
  }
  await title(page).fill("Alpha two")
  await logOut(page, ada.email)
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(title(page)).toHaveValue("Alpha two")

  await logOut(page, ada.email)
  await dialog.getByRole("button", { name: "Log out anyway" }).click()
  await expect(page).toHaveURL("/")
  expect(await storedDrafts(page)).toEqual([])
})
