import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { createPerson, dashboard, logOut, problem, signIn } from "./people"

const PHONE = { width: 390, height: 844 }
const title = (page: Page) => page.getByPlaceholder("Untitled")
const list = (page: Page) => page.getByRole("region", { name: "Notes" })
const item = (page: Page, name: string | RegExp) =>
  list(page).getByRole("button", { name })
/** The titles in the list, from top to bottom. */
const titles = (page: Page) =>
  list(page).locator("button p:first-child").allTextContents()
const confirmDelete = (page: Page) =>
  page.getByRole("alertdialog").getByRole("button", { name: "Delete note" })
const nextTo = (page: Page, name: string) =>
  page.getByRole("article").getByRole("button", { name })
const day = 86_400_000
const daysAgo = (days: number) =>
  new Date(Date.now() - days * day).toISOString()

test.describe("the list", () => {
  test("shows the newest edit first, and marks starred notes", async ({
    page,
    api,
    ada,
  }) => {
    for (const [name, days, pinned] of [
      ["Old star", 90, true],
      ["Older", 60, false],
      ["Now", 0, false],
      ["Last week", 5, false],
    ] as const) {
      api.addNote(ada.id, { title: name, pinned, updatedAt: daysAgo(days) })
    }
    await signIn(page, ada.email)
    await expect(item(page, /Now/)).toBeVisible()
    expect(await titles(page)).toEqual([
      "Now",
      "Last week",
      "Older",
      "Old star",
    ])
    const stars = list(page).getByRole("img", { name: "Starred" })
    await expect(stars).toHaveCount(1)
    await expect(item(page, /Old star/).getByRole("img")).toBeVisible()
    await expect(list(page)).toContainText("4 notes")

    await page.getByRole("button", { name: "Starred", exact: true }).click()
    await expect(page).toHaveURL(/view=starred/)
    await expect.poll(() => titles(page)).toEqual(["Old star"])
    // Next to the list, its first note is opened.
    await expect(title(page)).toHaveValue("Old star")
  })

  test("loads more while scrolling, without the texts, and none is missing", async ({
    page,
    api,
    ada,
  }) => {
    const names = Array.from({ length: 1050 }, (_, i) => `Note ${i} end`)
    const ids = names.map(
      (title) =>
        api.addNote(ada.id, { title, content: `${"x".repeat(300)}secret end` })
          .id
    )
    await signIn(page, ada.email)
    await expect(item(page, "Note 1049 end")).toBeVisible()
    expect(api.lists().length).toBeLessThan(5)
    for (const { answer } of api.lists()) {
      expect(answer).not.toContain("secret end")
    }

    const scroll = () =>
      list(page).evaluate((element) => {
        const scroller = element.querySelector(".overflow-y-auto")!
        scroller.scrollTop = scroller.scrollHeight
      })
    await scroll()
    await expect(list(page)).toContainText("200+ notes")
    // In the middle of what is loaded: all later notes move up by one.
    await item(page, "Note 900 end").click({ button: "right" })
    await page.getByRole("menuitem", { name: "Delete" }).click()
    await confirmDelete(page).click()
    await expect(item(page, "Note 900 end")).toHaveCount(0)
    // Deleted on another device, so nothing tells this list.
    api.deleteElsewhere(ids[5])

    await expect(async () => {
      await scroll()
      await expect(list(page)).toContainText("1048 notes", { timeout: 100 })
    }).toPass()
    const expected = names.filter((_, i) => i !== 900 && i !== 5).reverse()
    expect(await titles(page)).toEqual(expected)
  })

  test("a failed load is an error, not an empty list", async ({
    page,
    api,
    ada,
  }) => {
    api.addNote(ada.id, { title: "Alpha" })
    api.failNext({ method: "GET", list: "page=0" })
    await signIn(page, ada.email)
    await expect(problem(page)).toContainText("could not be loaded")
    await expect(page.getByText("No notes yet")).toBeHidden()
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(item(page, /Alpha/)).toBeVisible()
  })

  test("a failed next page keeps the notes and can be tried again", async ({
    page,
    api,
    ada,
  }) => {
    for (let i = 0; i < 150; i++) api.addNote(ada.id, { title: `N${i} end` })
    api.failNext({ method: "GET", list: "page=1" })
    await signIn(page, ada.email)
    await item(page, "N50 end").scrollIntoViewIfNeeded()
    await expect(problem(page)).toContainText("Some notes could not be loaded")
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(list(page)).toContainText("150 notes")
  })

  test("shows what another device changed after coming back to the tab", async ({
    page,
    api,
    ada,
  }) => {
    await page.clock.install()
    const { id } = api.addNote(ada.id, { title: "Alpha", content: "old text" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    const editor = page.getByRole("textbox", { name: "editable markdown" })
    await expect(editor).toHaveText("old text")
    api.changeElsewhere(id, { title: "Beta", content: "new text" })
    api.addNote(ada.id, { title: "Gamma" })

    await page.clock.fastForward(60_000)
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    )
    await expect(item(page, /Gamma/)).toBeVisible()
    await expect(title(page)).toHaveValue("Beta")
    await expect(editor).toHaveText("new text")
    expect(api.saves()).toEqual([])
  })
})

test.describe("an answer that comes late", () => {
  test.beforeEach(({ page }) => page.clock.install())
  /** Asks for the lists again, and stops the answer. */
  async function refresh(page: Page, api: { held: () => number }) {
    await page.clock.fastForward(60_000)
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    )
    await expect.poll(api.held).toBe(1)
  }

  test("does not undo a save", async ({ page, api, ada }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    api.holdNext({ method: "GET", list: "page=0" })
    await refresh(page, api)
    await title(page).fill("Alpha two")
    await page.clock.fastForward(2500)
    await expect.poll(() => api.note(id)?.title).toBe("Alpha two")
    await expect(page.getByText("Saved", { exact: true })).toBeVisible()
    api.release()
    await page.waitForTimeout(300)
    await expect(item(page, /Alpha two/)).toBeVisible()
  })

  test("does not bring back a star or a deleted note", async ({
    page,
    api,
    ada,
  }) => {
    api.addNote(ada.id, { title: "Alpha" })
    api.addNote(ada.id, { title: "Beta" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")

    api.holdNext({ method: "GET", list: "page=0" })
    await refresh(page, api)
    await nextTo(page, "Star note").click()
    await expect(nextTo(page, "Unstar note")).toBeVisible()
    api.release()
    await page.waitForTimeout(300)
    await expect(item(page, /Alpha/).getByRole("img")).toBeVisible()

    api.holdNext({ method: "GET", list: "page=0" })
    await refresh(page, api)
    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(title(page)).toHaveValue("Beta")
    api.release()
    await page.waitForTimeout(300)
    expect(await titles(page)).toEqual(["Beta"])
  })
})

test("a note created before the list has loaded is in it", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha" })
  api.holdNext({ method: "GET", list: "page=0" })
  await signIn(page, ada.email)
  await expect.poll(api.held).toBe(1)
  await page.keyboard.press("ControlOrMeta+Alt+KeyN")
  await expect(title(page)).toBeFocused()
  api.release()
  await expect(item(page, /Alpha/)).toBeVisible()
  await expect(list(page)).toContainText("2 notes")
})

test.describe("creating a note", () => {
  test("with the button, the title is typed next", async ({
    page,
    api,
    ada,
  }) => {
    api.addNote(ada.id, { title: "Alpha", pinned: true })
    await signIn(page, ada.email)
    await page.getByRole("button", { name: "Starred", exact: true }).click()
    await page.getByRole("button", { name: "New Note" }).click()
    await expect(title(page)).toBeFocused()
    await page.keyboard.type("Shopping")
    await expect(item(page, /Shopping/)).toBeVisible()
    await expect
      .poll(() => api.notesOf(ada.id).map((note) => note.title))
      .toEqual(["Alpha", "Shopping"])
  })

  test("with the keyboard, also from inside the text, but not in a dialog", async ({
    page,
    api,
    ada,
  }) => {
    api.addNote(ada.id, { title: "Alpha", content: "text" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await page.getByRole("textbox", { name: "editable markdown" }).click()
    await page.keyboard.press("ControlOrMeta+Alt+KeyN")
    await expect(title(page)).toHaveValue("")
    await expect.poll(() => api.notesOf(ada.id)).toHaveLength(2)

    await nextTo(page, "Delete note").click()
    await expect(confirmDelete(page)).toBeVisible()
    await page.keyboard.press("ControlOrMeta+Alt+KeyN")
    await page.waitForTimeout(300)
    expect(api.notesOf(ada.id)).toHaveLength(2)
    expect(api.note(api.notesOf(ada.id)[0].id)?.content).toBe("text")
  })

  test("that fails says so, and only one is created at a time", async ({
    page,
    api,
    ada,
  }) => {
    await signIn(page, ada.email)
    await expect(page.getByText("No notes yet")).toBeVisible()
    api.failNext({ method: "POST" })
    await page.getByRole("button", { name: "New Note" }).click()
    await expect(page.getByText("Failed to create note")).toBeVisible()
    await expect(page.getByText("No notes yet")).toBeVisible()

    api.holdNext({ method: "POST" })
    await page.getByRole("button", { name: "New Note" }).click()
    await page.keyboard.press("ControlOrMeta+Alt+KeyN")
    await expect.poll(api.held).toBe(1)
    api.release()
    await expect(title(page)).toBeVisible()
    expect(api.notesOf(ada.id)).toHaveLength(1)
  })
})

test.describe("starring", () => {
  test("marks a note where it is, and puts it into the starred list", async ({
    page,
    api,
    ada,
  }) => {
    const old = daysAgo(60)
    const { id } = api.addNote(ada.id, { title: "Alpha", updatedAt: old })
    api.addNote(ada.id, { title: "Beta" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click({ button: "right" })
    await page.getByRole("menuitem", { name: "Star" }).click()
    const star = item(page, /Alpha/).getByRole("img", { name: "Starred" })
    await expect(star).toBeVisible()
    expect(await titles(page)).toEqual(["Beta", "Alpha"])
    expect(api.note(id)).toMatchObject({ pinned: true, updatedAt: old })
    const starred = page.getByRole("button", { name: "Starred", exact: true })
    await starred.click()
    await expect.poll(() => titles(page)).toEqual(["Alpha"])
    await item(page, /Alpha/).click({ button: "right" })
    // Without waiting for the new list, which would hide a mistake.
    api.holdNext({ method: "GET", list: "pinned=true" })
    await page.getByRole("menuitem", { name: "Unstar" }).click()
    await expect(list(page)).toContainText("No starred notes yet")
    api.release()
    await page.getByRole("button", { name: "All Notes" }).click()
    await expect.poll(() => titles(page)).toEqual(["Beta", "Alpha"])
    await expect(star).toHaveCount(0)
  })

  test("many notes shows all of them", async ({ page, api, ada }) => {
    const names = Array.from({ length: 130 }, (_, i) => `Note ${i} end`)
    for (const title of names) {
      api.addNote(ada.id, { title, pinned: true })
      api.addNote(ada.id, { title: "Other" })
    }
    await signIn(page, ada.email)
    await page.getByRole("button", { name: "Starred", exact: true }).click()
    await expect(async () => {
      await list(page).evaluate((element) => {
        const scroller = element.querySelector(".overflow-y-auto")!
        scroller.scrollTop = scroller.scrollHeight
      })
      await expect(list(page)).toContainText("130 notes", { timeout: 100 })
    }).toPass()
    expect(await titles(page)).toEqual(names.reverse())
  })

  test("that fails changes nothing and says so", async ({ page, api, ada }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    api.failNext({ method: "PATCH", id })
    await nextTo(page, "Star note").click()
    await expect(page.getByText("Failed to change the star")).toBeVisible()
    await expect(nextTo(page, "Star note")).toBeEnabled()
  })

  test("a note that was deleted on another device says so", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    api.deleteElsewhere(id)
    await nextTo(page, "Star note").click()
    await expect(
      page.getByText("This note does not exist any more").first()
    ).toBeVisible()
    await expect(item(page, /Alpha/)).toHaveCount(0)
  })
})

test.describe("deleting", () => {
  test("asks first, then opens the next note of the same list", async ({
    page,
    api,
    ada,
  }) => {
    for (const name of ["Third", "Second", "First"])
      api.addNote(ada.id, { title: name })
    await signIn(page, ada.email)
    await item(page, /Second/).click()
    await nextTo(page, "Delete note").click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel" })
      .click()
    expect(api.notesOf(ada.id)).toHaveLength(3)

    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(title(page)).toHaveValue("Third")
    expect(await titles(page)).toEqual(["First", "Third"])
    // The last one: the note before it.
    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(title(page)).toHaveValue("First")
    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(page.getByText("No notes yet")).toBeVisible()
    expect(api.notesOf(ada.id)).toEqual([])
  })

  test("that fails keeps the note", async ({ page, api, ada }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    api.failNext({ method: "DELETE", id })
    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(page.getByText("Failed to delete note")).toBeVisible()
    await expect(title(page)).toHaveValue("Alpha")
    await expect(item(page, /Alpha/)).toBeEnabled()
  })

  test("a note that is already gone just disappears", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    api.deleteElsewhere(id)
    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(page.getByText("No notes yet")).toBeVisible()
  })
})

test.describe("the address", () => {
  test("keeps the note open after a reload, back and forward", async ({
    page,
    api,
    ada,
  }) => {
    const a = api.addNote(ada.id, { title: "Alpha" })
    const b = api.addNote(ada.id, { title: "Beta" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(page).toHaveURL(`/dashboard?note=${a.id}`)
    await item(page, /Beta/).click()
    await expect(page).toHaveURL(`/dashboard?note=${b.id}`)
    await page.reload()
    await expect(title(page)).toHaveValue("Beta")
    await page.goBack()
    await expect(title(page)).toHaveValue("Alpha")
    await page.goForward()
    await expect(title(page)).toHaveValue("Beta")
  })

  test("of a note that is not mine or does not exist shows no note", async ({
    page,
    api,
    ada,
  }) => {
    const other = await createPerson()
    const foreign = api.addNote(other.id, { title: "Foreign", content: "x" })
    api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await expect(dashboard(page)).toBeVisible()
    for (const id of [foreign.id, crypto.randomUUID(), "..%2Fme", "%00"]) {
      await page.goto(`/dashboard?note=${id}`)
      await expect(page.getByText("This note does not exist")).toBeVisible()
      await expect(page.getByText("Foreign")).toHaveCount(0)
    }
    await page.getByRole("button", { name: "Close" }).click()
    await expect(page).toHaveURL("/dashboard")
  })

  test("a note that another device deleted leaves the list", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await expect(item(page, /Alpha/)).toBeVisible()
    api.deleteElsewhere(id)
    await item(page, /Alpha/).click()
    await expect(page.getByText("This note does not exist")).toBeVisible()
    await expect(item(page, /Alpha/)).toHaveCount(0)
  })

  test("a note that cannot be loaded can be tried again", async ({
    page,
    api,
    ada,
  }) => {
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    api.failNext({ method: "GET", id })
    await item(page, /Alpha/).click()
    await expect(problem(page)).toContainText("could not be loaded")
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(title(page)).toHaveValue("Alpha")
  })

  test("on a phone, back leads from the note to the list", async ({
    page,
    api,
    ada,
  }) => {
    await page.setViewportSize(PHONE)
    api.addNote(ada.id, { title: "Alpha" })
    api.addNote(ada.id, { title: "Beta" })
    await signIn(page, ada.email)
    for (const back of [
      () => page.goBack(),
      () => page.getByRole("button", { name: "Back to the list" }).click(),
    ]) {
      await item(page, /Alpha/).click()
      await expect(title(page)).toBeVisible()
      await expect(list(page)).toBeHidden()
      await back()
      await expect(list(page)).toBeVisible()
      await expect(title(page)).toBeHidden()
    }
    // The arrow really went back, instead of adding the list once more.
    await page.goForward()
    await expect(title(page)).toHaveValue("Alpha")
    // Opened from a bookmark, there is no list to go back to.
    await page.goto(`/dashboard?note=${api.notesOf(ada.id)[0].id}`)
    await page.getByRole("button", { name: "Back to the list" }).click()
    await expect(item(page, /Beta/)).toBeVisible()

    await item(page, /Beta/).click()
    await nextTo(page, "Delete note").click()
    await confirmDelete(page).click()
    await expect(list(page)).toBeVisible()
    expect(await titles(page)).toEqual(["Alpha"])
  })
})

test.describe("tokens", () => {
  test("typing in a tab that was open for hours still saves", async ({
    page,
    api,
    ada,
  }) => {
    await page.clock.install()
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    const before = new Set(api.tokens)
    await page.clock.fastForward("03:00:00")
    await title(page).fill("Alpha two")
    const renewed = page.waitForRequest("**/securetoken.googleapis.com/**")
    await page.clock.fastForward(2500)
    await renewed
    await expect.poll(() => api.note(id)?.title).toBe("Alpha two")
    expect(before).not.toContain(api.tokens.at(-1))
  })

  test("closing the tab with an old token keeps the text", async ({
    page,
    context,
    api,
    ada,
  }) => {
    await page.clock.install()
    const { id } = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await item(page, /Alpha/).click()
    await expect(title(page)).toHaveValue("Alpha")
    await page.clock.fastForward("03:00:00")
    // The new token never arrives.
    await context.route("**/securetoken.googleapis.com/**", () => {})
    await title(page).fill("Alpha two")
    await page.clock.fastForward(300)
    await page.close()
    await context.unroute("**/securetoken.googleapis.com/**")

    const next = await context.newPage()
    await next.goto("/dashboard")
    const dialog = next.getByRole("alertdialog")
    await expect(dialog.getByText("Alpha two")).toBeVisible()
    await dialog.getByRole("button", { name: "Restore" }).click()
    await expect.poll(() => api.note(id)?.title).toBe("Alpha two")
  })
})

test.describe("unsaved text", () => {
  /** Leaves a draft behind, as a tab does that was closed too early. */
  const leaveDraft = (page: Page, person: string, note: { id: string }) =>
    page.evaluate(
      ([person, id]) =>
        localStorage.setItem(
          `scribe-draft:${person}:closed-tab:${id}`,
          JSON.stringify({
            text: { title: "Mine", content: "my text" },
            changed: ["title", "content"],
            folder: null,
            writtenAt: 1,
          })
        ),
      [person, note.id] as const
    )
  const drafts = (page: Page) =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith("scribe-draft"))
    )

  test("stays if its note cannot be checked, and is offered later", async ({
    page,
    api,
    ada,
  }) => {
    const note = api.addNote(ada.id, { title: "Alpha" })
    await signIn(page, ada.email)
    await expect(item(page, /Alpha/)).toBeVisible()
    await leaveDraft(page, ada.id, note)
    api.failNext({ method: "GET", id: note.id })
    await page.reload()
    await expect(page.getByText("could not be checked")).toBeVisible()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    expect(await drafts(page)).toHaveLength(1)
    await page.reload()
    await expect(page.getByRole("alertdialog")).toContainText("my text")
  })

  test("of one person is never shown to another", async ({
    page,
    api,
    ada,
  }) => {
    const note = api.addNote(ada.id, { title: "Alpha" })
    const eve = await createPerson()
    await signIn(page, eve.email)
    await expect(page.getByText("No notes yet")).toBeVisible()
    await leaveDraft(page, ada.id, note)
    await page.reload()
    await expect(page.getByText("No notes yet")).toBeVisible()
    await page.waitForTimeout(500)
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await logOut(page, eve.email)
    await expect(page).toHaveURL("/")
    expect(await drafts(page)).toHaveLength(1)

    await signIn(page, ada.email)
    await expect(page.getByRole("alertdialog")).toContainText("my text")
  })

  test("that is too long is kept, and saved once it is shorter", async ({
    page,
    api,
    ada,
  }) => {
    const long = "word ".repeat(200_100)
    const { id } = api.addNote(ada.id, { title: "Alpha", content: long })
    api.addNote(ada.id, { title: "Beta" })
    await signIn(page, ada.email)
    await item(page, /Beta/).click()
    await expect(title(page)).toHaveAttribute("maxlength", "500")
    await page.evaluate(
      ([person, id, content]) =>
        localStorage.setItem(
          `scribe-draft:${person}:closed-tab:${id}`,
          JSON.stringify({
            text: { title: "Alpha", content },
            changed: ["content"],
            folder: null,
            version: 0,
            writtenAt: 1,
          })
        ),
      [ada.id, api.notesOf(ada.id)[1].id, `${long}!`] as const
    )
    await page.reload()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Restore" })
      .click()
    await expect(
      page.getByText("Not saved, the text is too long")
    ).toBeVisible()
    await page.waitForTimeout(2500)
    expect(api.saves()).toHaveLength(1)

    await page.getByRole("textbox", { name: "editable markdown" }).click()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("short")
    await expect(page.getByText("Saved", { exact: true })).toBeVisible()
    expect(api.notesOf(ada.id)[1].content).toBe("short")
    expect(api.note(id)?.content).toBe(long)
  })
})

test("titles and texts are in no address and not in the console", async ({
  page,
  api,
  ada,
}) => {
  const seen: string[] = []
  page.on("request", (request) => seen.push(request.url()))
  page.on("console", (message) => seen.push(message.text()))
  api.addNote(ada.id, { title: "Topsecret", content: "Topsecret text" })
  await signIn(page, ada.email)
  await item(page, /Topsecret/).click()
  await title(page).fill("Topsecret two")
  await expect(page.getByText("Saved", { exact: true })).toBeVisible()
  await page.reload()
  await expect(title(page)).toHaveValue("Topsecret two")
  expect(seen.filter((text) => /topsecret/i.test(text))).toEqual([])
})

test("the next person in this browser sees nothing of the one before", async ({
  page,
  api,
  ada,
}) => {
  const eve = await createPerson()
  const { id } = api.addNote(ada.id, { title: "Alpha", content: "Ada's text" })
  api.addNote(eve.id, { title: "Eve's note" })
  await signIn(page, ada.email)
  await item(page, /Alpha/).click()
  await title(page).fill("Alpha two")
  await logOut(page, ada.email)
  await expect(page).toHaveURL("/")
  expect(api.note(id)?.title).toBe("Alpha two")
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }))
  expect(stored).not.toMatch(/Alpha|Ada's text/)

  await signIn(page, eve.email)
  await expect(item(page, /Eve's note/)).toBeVisible()
  await expect(page.getByText(/Alpha/)).toHaveCount(0)
  await page.goto(`/dashboard?note=${id}`)
  await expect(page.getByText("This note does not exist")).toBeVisible()
  await expect(page.getByText(/Alpha/)).toHaveCount(0)
})
