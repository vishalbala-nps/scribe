import type { BrowserContext, Page } from "@playwright/test"
import { type FakeApi, test } from "./fake-api"
import { expect } from "./fixtures"
import { signIn } from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const editor = (page: Page) =>
  page.getByRole("textbox", { name: "editable markdown" })
const open = (page: Page, name: RegExp) =>
  page.getByRole("button", { name }).click()
const question = (page: Page) => page.getByRole("alertdialog")
const choose = (page: Page, name: string) =>
  question(page).getByRole("button", { name }).click()
const mine = (page: Page) =>
  question(page).getByRole("region", { name: "Your text" })
const theirs = (page: Page) =>
  question(page).getByRole("region", { name: "The other text" })
const saved = (page: Page) => page.getByText("Saved", { exact: true })
const storedDrafts = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("scribe-draft:"))
  )
const textsOf = (api: FakeApi, owner: string) =>
  api
    .notesOf(owner)
    .map(({ title, content }) => `${title}: ${content}`)
    .sort()

/** Types at the end of the open note. */
async function type(page: Page, text: string) {
  await editor(page).click()
  await page.keyboard.press("ControlOrMeta+End")
  await page.keyboard.type(text)
}

/** Opens a note, changes it on another device, and then types in it here. */
async function makeConflict(page: Page, api: FakeApi, ada: { id: string }) {
  const folder = api.addFolder(ada.id, "Home")
  const note = api.addNote(ada.id, {
    title: "Shopping",
    content: "List",
    folderId: folder.id,
  })
  return {
    note,
    folder,
    start: async (email: string) => {
      await signIn(page, email)
      await open(page, /Shopping/)
      await expect(editor(page)).toHaveText("List")
      api.changeElsewhere(note.id, { content: "Eggs" })
      await type(page, " Milk")
      await expect(question(page)).toContainText(
        "This note was changed on another device"
      )
    },
  }
}

test.describe("a note that was changed here and elsewhere", () => {
  test("asks and shows both texts, and nothing is saved before", async ({
    page,
    api,
    ada,
  }) => {
    const { note, start } = await makeConflict(page, api, ada)
    await start(ada.email)
    await expect(mine(page)).toContainText("List Milk")
    await expect(theirs(page)).toContainText("Eggs")
    await expect(question(page)).toContainText("Home")
    await expect(page.getByText("Not saved", { exact: true })).toBeVisible()
    await page.keyboard.press("Escape")
    await page.waitForTimeout(2500)
    await expect(question(page)).toBeVisible()
    expect(api.saves()).toHaveLength(1)
    expect(api.note(note.id)?.content).toBe("Eggs")
  })

  test("save mine as a copy", async ({ page, api, ada }) => {
    const { folder, start } = await makeConflict(page, api, ada)
    await start(ada.email)
    // If the copy cannot be saved, the question stays, and so does the text.
    api.failNext({ method: "POST" })
    await choose(page, "Save mine as a copy")
    await expect(page.getByText("Failed to create note")).toBeVisible()
    await expect(mine(page)).toContainText("List Milk")

    await choose(page, "Save mine as a copy")
    await expect(question(page)).toBeHidden()
    await expect(editor(page)).toHaveText("List Milk")
    expect(textsOf(api, ada.id)).toEqual([
      "Shopping: Eggs",
      "Shopping: List Milk",
    ])
    expect(api.notesOf(ada.id).map((note) => note.folderId)).toEqual([
      folder.id,
      folder.id,
    ])
    expect(await storedDrafts(page)).toEqual([])
    // The list has both texts too, and typing in either note goes on as usual.
    await open(page, /Shopping.*Eggs/)
    await expect(editor(page)).toHaveText("Eggs")
    await type(page, " Tea")
    await expect(saved(page)).toBeVisible()
    expect(textsOf(api, ada.id)).toContain("Shopping: Eggs Tea")
  })

  test("use the other", async ({ page, api, ada }) => {
    const { note, start } = await makeConflict(page, api, ada)
    await start(ada.email)
    await choose(page, "Use the other")
    await expect(question(page)).toBeHidden()
    await expect(editor(page)).toHaveText("Eggs")
    expect(await storedDrafts(page)).toEqual([])
    await type(page, " Tea")
    await expect(saved(page)).toBeVisible()
    expect(api.note(note.id)?.content).toBe("Eggs Tea")
    await expect(question(page)).toBeHidden()
  })

  test("keep mine", async ({ page, api, ada }) => {
    const { note, start } = await makeConflict(page, api, ada)
    await start(ada.email)
    await choose(page, "Keep mine")
    await expect(question(page)).toBeHidden()
    await expect(saved(page)).toBeVisible()
    expect(api.note(note.id)?.content).toBe("List Milk")
    await type(page, " Tea")
    await expect.poll(() => api.note(note.id)?.content).toBe("List Milk Tea")
    await expect(question(page)).toBeHidden()
  })

  test("asks again if it was changed once more meanwhile", async ({
    page,
    api,
    ada,
  }) => {
    const { note, start } = await makeConflict(page, api, ada)
    await start(ada.email)
    api.changeElsewhere(note.id, { content: "Bread" })
    await choose(page, "Keep mine")
    await expect(theirs(page)).toContainText("Bread")
    expect(api.note(note.id)?.content).toBe("Bread")
    await choose(page, "Keep mine")
    await expect.poll(() => api.note(note.id)?.content).toBe("List Milk")
  })

  test("typing when the question opens decides nothing", async ({
    page,
    api,
    ada,
  }) => {
    const { note, start } = await makeConflict(page, api, ada)
    await start(ada.email)
    await expect(question(page)).toBeFocused()
    for (const key of ["a", "Space", "Enter", "Escape", "Backspace"])
      await page.keyboard.press(key)
    await page.waitForTimeout(300)
    await expect(mine(page)).toHaveText(/List Milk$/)
    expect(api.note(note.id)?.content).toBe("Eggs")
    // But it can be answered with the keyboard.
    await page.keyboard.press("Tab")
    await expect(
      question(page).getByRole("button", { name: "Save mine as a copy" })
    ).toBeFocused()
  })
})

test("a different title and a different text are not mixed", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  api.changeElsewhere(note.id, { content: "theirs" })
  await title(page).fill("Mine")
  await expect(mine(page)).toHaveText(/Mine\s*a$/)
  await expect(theirs(page)).toHaveText(/Alpha\s*theirs$/)
  await choose(page, "Keep mine")
  await expect
    .poll(() => api.note(note.id))
    .toMatchObject({ title: "Mine", content: "a" })
})

test("also asks about a note that is not open any more", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  api.changeElsewhere(note.id, { title: "Theirs" })
  await title(page).fill("Mine")
  await open(page, /Beta/)
  await expect(theirs(page)).toContainText("Theirs")
  await choose(page, "Use the other")
  await expect(title(page)).toHaveValue("Beta")
  await expect(page.getByRole("button", { name: /Theirs/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /Mine/ })).toBeHidden()
})

test("two notes are asked about one after another", async ({
  page,
  api,
  ada,
}) => {
  const a = api.addNote(ada.id, { title: "Alpha", content: "a" })
  const b = api.addNote(ada.id, { title: "Beta", content: "b" })
  await signIn(page, ada.email)
  await open(page, /Beta/)
  await editor(page).waitFor()
  await open(page, /Alpha/)
  await expect(title(page)).toHaveValue("Alpha")
  api.changeElsewhere(a.id, { content: "a2" })
  api.changeElsewhere(b.id, { content: "b2" })
  api.holdNext({ method: "PATCH", id: a.id })
  await title(page).fill("Alpha mine")
  await open(page, /Beta/)
  await title(page).fill("Beta mine")
  await expect.poll(api.held).toBe(1)
  api.release()
  await expect(question(page)).toHaveCount(1)
  await choose(page, "Keep mine")
  await expect(question(page)).toHaveCount(1)
  await choose(page, "Keep mine")
  await expect(question(page)).toBeHidden()
  await expect
    .poll(() => textsOf(api, ada.id))
    .toEqual(["Alpha mine: a", "Beta mine: b"])
})

test("a long note shows its difference, also in a small window", async ({
  page,
  api,
  ada,
}) => {
  const lines = Array.from({ length: 400 }, (_, i) => `Line ${i} of the note`)
  const content = lines.join("\n\n")
  const note = api.addNote(ada.id, { title: "Long", content })
  await page.setViewportSize({ width: 360, height: 480 })
  await signIn(page, ada.email)
  await open(page, /Long/)
  await editor(page).waitFor()
  api.changeElsewhere(note.id, { content: `${content}\n\nEggs` })
  await title(page).fill("Long one")
  await expect(theirs(page)).toContainText("Eggs")
  await expect(mine(page)).toContainText("Line 399")
  await expect(theirs(page)).not.toContainText("Line 397")
  for (const name of ["Save mine as a copy", "Use the other", "Keep mine"]) {
    const button = question(page).getByRole("button", { name })
    await button.scrollIntoViewIfNeeded()
    await expect(button).toBeInViewport({ ratio: 1 })
  }
  const box = (await question(page).boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(360)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(480)
  await choose(page, "Use the other")
  await expect(title(page)).toHaveValue("Long")
})

test.describe("does not ask", () => {
  test("after a star or a move, here or elsewhere", async ({
    page,
    api,
    ada,
  }) => {
    const folder = api.addFolder(ada.id, "Home")
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await editor(page).waitFor()
    api.changeElsewhere(note.id, { pinned: true, folderId: folder.id })
    await title(page).fill("Alpha two")
    await expect(saved(page)).toBeVisible()
    await title(page).fill("Alpha three")
    await page.getByRole("button", { name: /star note/i }).click()
    await title(page).fill("Alpha four")
    await expect.poll(() => api.note(note.id)?.title).toBe("Alpha four")
    await expect(question(page)).toBeHidden()
    expect(api.note(note.id)?.folderId).toBe(folder.id)
  })

  test("if the text did arrive, but its answer got lost", async ({
    page,
    api,
    ada,
  }) => {
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await editor(page).waitFor()
    for (const [how, text] of [
      ["offline", "Alpha two"],
      ["error", "Alpha three"],
    ] as const) {
      api.loseNext({ method: "PATCH", id: note.id }, how)
      await title(page).fill(text)
      await expect.poll(() => api.note(note.id)?.title).toBe(text)
      await expect(saved(page)).toBeVisible()
      await expect(question(page)).toBeHidden()
    }
    expect(api.note(note.id)?.version).toBe(2)
  })

  test("if more was typed after such a lost answer", async ({
    page,
    api,
    ada,
  }) => {
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await editor(page).waitFor()
    api.loseNext({ method: "PATCH", id: note.id }, "error")
    await title(page).fill("Alpha two")
    await expect(page.getByText("Not saved, retrying")).toBeVisible()
    await title(page).fill("Alpha three")
    await expect.poll(() => api.note(note.id)?.title).toBe("Alpha three")
    await expect(saved(page)).toBeVisible()
    await expect(question(page)).toBeHidden()
  })
})

test("a star here does not hide that the text was changed elsewhere", async ({
  page,
  api,
  ada,
}) => {
  const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  api.changeElsewhere(note.id, { content: "theirs" })
  // The new text is loaded after the star, but this answer comes too late.
  api.holdNext({ method: "GET", id: note.id })
  await page.getByRole("button", { name: "Star note", exact: true }).click()
  await expect.poll(api.held).toBe(1)
  await title(page).fill("Mine")
  await expect(theirs(page)).toContainText("theirs")
  expect(api.note(note.id)).toMatchObject({ title: "Alpha", content: "theirs" })
  api.release()
  await choose(page, "Keep mine")
  await expect
    .poll(() => api.note(note.id))
    .toMatchObject({ title: "Mine", content: "a", pinned: true })
})

test("a conflict while its folder is deleted keeps my text", async ({
  page,
  api,
  ada,
}) => {
  const folder = api.addFolder(ada.id, "Home")
  const note = api.addNote(ada.id, {
    title: "Alpha",
    content: "a",
    folderId: folder.id,
  })
  await signIn(page, ada.email)
  await open(page, /Alpha/)
  await editor(page).waitFor()
  await page
    .getByRole("button", { name: /^Home/ })
    .first()
    .click({ button: "right" })
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(question(page)).toBeVisible()
  // As if both had happened just before the click.
  api.changeElsewhere(note.id, { content: "theirs" })
  await page.evaluate(() => {
    const field = document.querySelector<HTMLTextAreaElement>(
      "[placeholder=Untitled]"
    )!
    const { set } = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(field),
      "value"
    )!
    set!.call(field, "Mine")
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })
  await choose(page, "Delete folder")
  await choose(page, "Save as a new note")
  await expect.poll(() => textsOf(api, ada.id)).toEqual(["Mine: a"])
  await expect(question(page)).toBeHidden()
})

test("a conflict in a note that was deleted meanwhile becomes a new note", async ({
  page,
  api,
  ada,
}) => {
  const { note, folder, start } = await makeConflict(page, api, ada)
  await start(ada.email)
  api.deleteFolderElsewhere(folder.id)
  await choose(page, "Keep mine")
  await question(page)
    .getByRole("button", { name: "Save as a new note" })
    .click()
  await expect(question(page)).toBeHidden()
  expect(api.note(note.id)).toBeUndefined()
  expect(textsOf(api, ada.id)).toEqual(["Shopping: List Milk"])
})

test.describe("text from a closed page", () => {
  /** Closes the page with text that was not saved, and opens Scribe again. */
  async function leaveText(
    page: Page,
    context: BrowserContext,
    api: FakeApi,
    ada: { id: string; email: string },
    meanwhile: (id: string) => void
  ) {
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await editor(page).waitFor()
    // Neither of the saves gets through, also not the one of the closing page.
    api.holdNext({ method: "PATCH", id: note.id }, { thenFail: true })
    api.failNext({ method: "PATCH", id: note.id })
    await title(page).fill("Mine")
    await expect.poll(api.held).toBe(1)
    await page.close()
    api.release()
    meanwhile(note.id)
    const next = await context.newPage()
    await next.goto("/dashboard")
    return { note, next }
  }

  test("is restored after a star and a move elsewhere", async ({
    page,
    context,
    api,
    ada,
  }) => {
    const folder = api.addFolder(ada.id, "Home")
    const { note, next } = await leaveText(page, context, api, ada, (id) =>
      api.changeElsewhere(id, { pinned: true, folderId: folder.id })
    )
    await choose(next, "Restore")
    await expect.poll(() => api.note(note.id)?.title).toBe("Mine")
    await expect(question(next)).toBeHidden()
  })

  for (const [button, after] of [
    ["Save mine as a copy", ["Alpha: theirs", "Mine: a"]],
    ["Use the other", ["Alpha: theirs"]],
    ["Keep mine", ["Mine: a"]],
  ] as const) {
    test(`is compared with the changed note: ${button}`, async ({
      page,
      context,
      api,
      ada,
    }) => {
      const { next } = await leaveText(page, context, api, ada, (id) =>
        api.changeElsewhere(id, { content: "theirs" })
      )
      await expect(question(next)).toContainText("Unsaved text found")
      await expect(mine(next)).toHaveText(/Mine\s*a$/)
      await expect(theirs(next)).toHaveText(/Alpha\s*theirs$/)
      await choose(next, button)
      await expect(question(next)).toBeHidden()
      await expect.poll(() => textsOf(api, ada.id)).toEqual(after)
      await expect.poll(() => storedDrafts(next)).toEqual([])
      await next.reload()
      await expect(
        next.getByRole("button", { name: /Alpha|Mine/ }).first()
      ).toBeVisible()
      await next.waitForTimeout(500)
      await expect(question(next)).toBeHidden()
    })
  }

  test("asks again if the note was changed while the question was open", async ({
    page,
    context,
    api,
    ada,
  }) => {
    const { note, next } = await leaveText(page, context, api, ada, (id) =>
      api.changeElsewhere(id, { content: "theirs" })
    )
    await expect(theirs(next)).toContainText("theirs")
    api.changeElsewhere(note.id, { content: "newer" })
    await choose(next, "Keep mine")
    await expect(theirs(next)).toContainText("newer")
    expect(api.note(note.id)?.content).toBe("newer")
    await choose(next, "Keep mine")
    await expect.poll(() => textsOf(api, ada.id)).toEqual(["Mine: a"])
  })

  test("and also if the changed note was loaded behind the question", async ({
    page,
    context,
    api,
    ada,
  }) => {
    const { note, next } = await leaveText(page, context, api, ada, (id) =>
      api.changeElsewhere(id, { content: "theirs" })
    )
    await next.clock.install()
    await next.goto(`/dashboard?note=${note.id}`)
    await expect(theirs(next)).toContainText("theirs")
    api.changeElsewhere(note.id, { content: "newer" })
    // Coming back to the tab after a while loads the list, and then the note.
    await next.clock.fastForward(31_000)
    await next.evaluate(() => {
      window.dispatchEvent(new Event("visibilitychange"))
    })
    await expect(next.locator("article")).toContainText("newer")
    await choose(next, "Keep mine")
    await expect(theirs(next)).toContainText("newer")
    expect(api.note(note.id)?.content).toBe("newer")
  })

  test("a draft without a version, from before this existed, asks", async ({
    page,
    api,
    ada,
  }) => {
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await page.evaluate(
      ([userId, id]) =>
        localStorage.setItem(
          `scribe-draft:${userId}:old:${id}`,
          JSON.stringify({
            text: { title: "Mine", content: "a" },
            changed: ["title"],
            folder: null,
            writtenAt: 1,
          })
        ),
      [ada.id, note.id] as const
    )
    await page.reload()
    await expect(theirs(page)).toContainText("Alpha")
    await choose(page, "Keep mine")
    await expect.poll(() => api.note(note.id)?.title).toBe("Mine")
  })

  test("nothing is lost if the page closes in the middle of a save", async ({
    page,
    context,
    api,
    ada,
  }) => {
    const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
    await signIn(page, ada.email)
    await open(page, /Alpha/)
    await editor(page).waitFor()
    // The API has saved it, but the answer is still on its way.
    api.holdNext({ method: "PATCH", id: note.id })
    await title(page).fill("First")
    await expect.poll(api.held).toBe(1)
    api.changeElsewhere(note.id, { title: "First" })
    await title(page).fill("First and more")
    await page.close()

    const next = await context.newPage()
    await next.goto("/dashboard")
    await expect(mine(next)).toContainText("First and more")
    await expect(theirs(next)).toContainText("First")
    await choose(next, "Keep mine")
    await expect.poll(() => api.note(note.id)?.title).toBe("First and more")
  })
})

test.describe("the last letters are kept", () => {
  for (const way of ["reload", "close", "use here"] as const) {
    test(way, async ({ page, context, api, ada }) => {
      const note = api.addNote(ada.id, { title: "Alpha", content: "a" })
      await signIn(page, ada.email)
      await open(page, /Alpha/)
      await editor(page).waitFor()
      const second = way === "use here" ? await context.newPage() : null
      await second?.goto("/dashboard")
      await second?.getByRole("button", { name: "Use here" }).waitFor()
      for (let i = 0; i < 5; i++) api.failNext({ method: "PATCH", id: note.id })
      page.on("dialog", (dialog) => dialog.accept())
      await title(page).pressSequentially("!!!")
      const text = await title(page).inputValue()

      let next = page
      if (way === "reload") await page.reload()
      else if (way === "close") {
        await page.close()
        next = await context.newPage()
        await next.goto("/dashboard")
      } else {
        next = second!
        await next.getByRole("button", { name: "Use here" }).click()
      }
      await expect(question(next)).toContainText(text, { timeout: 10_000 })
      expect(text).toContain("!!!")
    })
  }
})
