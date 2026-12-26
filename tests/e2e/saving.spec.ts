import type { Page } from "@playwright/test"
import { expect, test, type TestUser } from "./fixtures"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const editor = (page: Page) => page.getByRole("textbox", { name: "editable markdown" })
const open = (page: Page, name: RegExp) => page.getByRole("button", { name }).click()

async function saves(user: TestUser) {
  return (await user.state()).requests.filter((r) => r.method === "PATCH")
}
async function savedNote(user: TestUser, id: number) {
  return (await user.state()).notes.find((note) => note.id === id)
}

test("text from a failed save never ends up in another note", async ({ page, user }) => {
  const a = await user.addNote({ title: "Alpha", content: "a" })
  const b = await user.addNote({ title: "Beta", content: "b" })
  await user.signIn(page)

  await open(page, /Alpha/)
  await editor(page).click()
  await page.keyboard.press("ControlOrMeta+End")
  await user.holdNext({ method: "PATCH", table: "Notes", id: a.id }, { thenFail: true })
  await page.keyboard.type(" text of A")
  await expect.poll(async () => (await user.state()).held).toBe(1)

  await open(page, /Beta/)
  await user.release()
  await expect(page.getByText("Failed to save note")).toBeVisible()
  await title(page).fill("Beta two")

  await expect.poll(async () => (await savedNote(user, b.id))?.title).toBe("Beta two")
  await expect
    .poll(async () => (await savedNote(user, a.id))?.content, { timeout: 10_000 })
    .toBe("a text of A")
  expect((await savedNote(user, b.id))?.content).toBe("b")
})

test("a save that fails while switching notes is tried again", async ({ page, user }) => {
  const a = await user.addNote({ title: "Alpha", content: "a" })
  await user.addNote({ title: "Beta", content: "b" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await user.failNext({ method: "PATCH", table: "Notes", id: a.id })
  await title(page).fill("Alpha two")
  await open(page, /Beta/)

  await expect
    .poll(async () => (await savedNote(user, a.id))?.title, { timeout: 10_000 })
    .toBe("Alpha two")
})

test("a failed save keeps the text and is tried again without typing", async ({ page, user }) => {
  const note = await user.addNote({ title: "Draft", content: "Old" })
  await user.signIn(page)
  await open(page, /Draft/)
  await user.failNext({ method: "PATCH", table: "Notes", id: note.id })
  await title(page).fill("Draft two")

  await expect(page.getByText("Not saved, retrying")).toBeVisible()
  await expect(title(page)).toHaveValue("Draft two")
  await expect.poll(async () => (await savedNote(user, note.id))?.title).toBe("Draft two")
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()
})

test("text typed offline is saved when the connection returns", async ({ page, context, user }) => {
  const a = await user.addNote({ title: "Alpha", content: "a" })
  const b = await user.addNote({ title: "Beta", content: "b" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  await context.setOffline(true)
  await title(page).fill("Alpha offline")
  await expect(page.getByText("Not saved, retrying")).toBeVisible()
  await open(page, /Beta/)
  await title(page).fill("Beta offline")
  await context.setOffline(false)

  await expect.poll(async () => (await savedNote(user, a.id))?.title).toBe("Alpha offline")
  await expect.poll(async () => (await savedNote(user, b.id))?.title).toBe("Beta offline")
})

test("saves of one note never overlap, and the newest text wins", async ({ page, user }) => {
  const note = await user.addNote({ title: "One", content: "Text" })
  await user.signIn(page)
  await open(page, /One/)
  await user.holdNext({ method: "PATCH", table: "Notes", id: note.id })
  await title(page).fill("Two")
  await expect.poll(async () => (await user.state()).held).toBe(1)

  await title(page).fill("Three")
  // Longer than the typing delay: the second save must be waiting by now.
  await page.waitForTimeout(2500)
  expect(await saves(user)).toHaveLength(1)

  await user.release()
  await expect.poll(async () => (await savedNote(user, note.id))?.title).toBe("Three")
  await page.waitForTimeout(300)
  expect((await savedNote(user, note.id))?.title).toBe("Three")
})

test("text typed just before a reload is not lost", async ({ page, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  // The save sent while leaving fails, so only the draft has the text.
  await user.failNext({ method: "PATCH", table: "Notes", id: note.id })
  await title(page).fill("Alpha two")
  page.once("dialog", (dialog) => dialog.accept())
  await page.reload()

  const dialog = page.getByRole("alertdialog")
  await expect(dialog.getByText("Alpha two")).toBeVisible()
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await savedNote(user, note.id))?.title).toBe("Alpha two")

  await page.reload()
  await expect(page.getByRole("button", { name: /Alpha two/ })).toBeVisible()
  await expect(dialog).toBeHidden()
})

test("closing the tab warns about unsaved text and still saves it", async ({ page, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await title(page).fill("Alpha closed")
  const warning = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  const dialog = await warning
  expect(dialog.type()).toBe("beforeunload")
  await dialog.accept()

  await expect.poll(async () => (await savedNote(user, note.id))?.title).toBe("Alpha closed")
})

test("a draft ends with its tab and is not offered in a new one", async ({ page, context, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await user.failNext({ method: "PATCH", table: "Notes", id: note.id })
  await title(page).fill("Alpha two")
  await expect(page.getByText("Not saved, retrying")).toBeVisible()

  const other = await context.newPage()
  await other.goto("/dashboard")
  await expect(other.getByRole("button", { name: /Alpha/ })).toBeVisible()
  await expect(other.getByRole("alertdialog")).toBeHidden()
})

test("a draft never overwrites a note that changed elsewhere", async ({ page, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  await page.evaluate(
    ([userId, id]) => {
      sessionStorage.setItem(
        `scribe-draft:${userId}:${id}`,
        JSON.stringify({
          text: { title: "Mine", content: "my text" },
          changed: ["title", "content"],
          base: "2020-01-01T00:00:00.000Z",
        })
      )
    },
    [(note as unknown as { user_id: string }).user_id, note.id] as const
  )
  await page.reload()

  const dialog = page.getByRole("alertdialog")
  await expect(dialog.getByRole("button", { name: "Restore" })).toBeHidden()
  await dialog.getByRole("button", { name: "Save as a copy" }).click()
  await expect(dialog).toBeHidden()
  expect((await user.state()).notes).toMatchObject([
    { title: "Alpha", content: "a" },
    { title: "Mine", content: "my text" },
  ])
})

test("text in a note that was deleted elsewhere can be kept", async ({ page, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "body" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  await editor(page).click()
  await page.keyboard.press("ControlOrMeta+End")
  await page.keyboard.type(" and more")
  await expect.poll(async () => (await savedNote(user, note.id))?.content).toBe("body and more")
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()
  await user.deleteNoteElsewhere(note.id)
  await title(page).fill("Alpha two")

  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: "Save as a new note" }).click()
  await expect(dialog).toBeHidden()
  await expect
    .poll(async () => (await user.state()).notes)
    .toMatchObject([{ title: "Alpha two", content: "body and more" }])
})

for (const how of ["refused", "missing"] as const) {
  test(`a session that is ${how} keeps the text until I sign in again`, async ({
    page,
    context,
    user,
  }) => {
    const note = await user.addNote({ title: "Alpha", content: "a" })
    await user.signIn(page)
    await open(page, /Alpha/)
    await editor(page).waitFor()
    if (how === "refused") await user.endSession()
    else await context.clearCookies()
    await title(page).fill("Alpha two")

    await page.getByRole("button", { name: "Sign in again" }).click()
    await expect(page).toHaveURL("/")
    await user.fillSignIn(page)
    await page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()
    await expect.poll(async () => (await savedNote(user, note.id))?.title).toBe("Alpha two")
  })
}

test("signing out saves first", async ({ page, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await title(page).fill("Alpha two")
  await page.getByRole("button", { name: user.email }).click()
  await page.getByRole("menuitem", { name: "Log out" }).click()
  await expect(page).toHaveURL("/")
  expect((await savedNote(user, note.id))?.title).toBe("Alpha two")
})

test("signing out asks before it discards text, and then clears the draft", async ({ page, user }) => {
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  for (let i = 0; i < 3; i++) {
    await user.failNext({ method: "PATCH", table: "Notes", id: note.id })
  }
  await title(page).fill("Alpha two")
  const logOut = async () => {
    await page.getByRole("button", { name: user.email }).click()
    await page.getByRole("menuitem", { name: "Log out" }).click()
  }
  await logOut()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(title(page)).toHaveValue("Alpha two")

  await logOut()
  await dialog.getByRole("button", { name: "Sign out anyway" }).click()
  await expect(page).toHaveURL("/")
  expect(
    await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("scribe-")))
  ).toEqual([])
})

test("deleting a folder keeps unsaved text in other notes", async ({ page, user }) => {
  const folder = await user.addFolder({ name: "Old stuff" })
  await user.addNote({ title: "Inside", content: "x", folder: folder.id })
  const note = await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await open(page, /Alpha/)
  await user.holdNext({ method: "PATCH", table: "Notes", id: note.id })
  await title(page).fill("Alpha two")
  await expect.poll(async () => (await user.state()).held).toBe(1)

  await page.getByRole("complementary").getByText("Old stuff").click({ button: "right" })
  await page.getByRole("menuitem", { name: /Delete/ }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: /Delete/ }).click()
  await expect(page.getByRole("button", { name: /Inside/ })).toBeHidden()
  await expect(page.getByRole("button", { name: /Alpha two/ })).toBeVisible()
  await user.release()
  await expect.poll(async () => (await savedNote(user, note.id))?.title).toBe("Alpha two")
})
