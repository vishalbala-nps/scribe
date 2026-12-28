import type { BrowserContext, Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { dashboard, logOut, signIn } from "./people"

const title = (page: Page) => page.getByPlaceholder("Untitled")
const elsewhere = (page: Page) =>
  page.getByText("Scribe is open in another tab")
const note = (page: Page, name: RegExp) => page.getByRole("button", { name })
const useHere = (page: Page) =>
  page.getByRole("button", { name: "Use here" }).click()

async function openTab(context: BrowserContext) {
  const tab = await context.newPage()
  await tab.goto("/dashboard")
  return tab
}

test("a second tab can take over, with the text just typed in the first", async ({
  page,
  context,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await note(page, /Alpha/).click()

  const second = await openTab(context)
  await expect(elsewhere(second)).toBeVisible()
  await expect(note(second, /Alpha/)).toBeHidden()
  await expect(elsewhere(page)).toBeHidden()

  await title(page).fill("Alpha two")
  await useHere(second)
  await expect(note(second, /Alpha two/)).toBeVisible()
  await expect(second.getByRole("alertdialog")).toBeHidden()
  await expect(elsewhere(page)).toBeVisible()
  await expect(title(page)).toBeHidden()

  // And back again, with the newest text.
  await note(second, /Alpha two/).click()
  await title(second).fill("Alpha three")
  await useHere(page)
  await expect(note(page, /Alpha three/)).toBeVisible()
  await expect(elsewhere(second)).toBeVisible()
})

test("the second tab waits until the first one has saved", async ({
  page,
  context,
  api,
  ada,
}) => {
  const { id } = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await note(page, /Alpha/).click()
  const second = await openTab(context)
  await expect(elsewhere(second)).toBeVisible()
  api.holdNext({ method: "PATCH", id })
  await title(page).fill("Alpha two")
  await useHere(second)
  await expect.poll(api.held).toBe(1)
  await second.waitForTimeout(500)
  await expect(note(second, /Alpha/)).toBeHidden()
  api.release()
  await expect(note(second, /Alpha two/)).toBeVisible()
  await expect(second.getByRole("alertdialog")).toBeHidden()
})

test("text the first tab cannot save is offered in the second", async ({
  page,
  context,
  api,
  ada,
}) => {
  const { id } = api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await note(page, /Alpha/).click()
  api.holdNext({ method: "PATCH", id })
  await title(page).fill("Alpha two")

  const second = await openTab(context)
  await useHere(second)
  const dialog = second.getByRole("alertdialog")
  await expect(dialog.getByText("Alpha two")).toBeVisible({ timeout: 10_000 })
  await dialog.getByRole("button", { name: "Restore" }).click()
  await expect.poll(() => api.notesOf(ada.id)[0].title).toBe("Alpha two")
})

test("a waiting tab continues when the other one is closed", async ({
  page,
  context,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  // Before that, the second tab could be the first one to be ready.
  await expect(dashboard(page)).toBeVisible()
  const second = await openTab(context)
  await expect(elsewhere(second)).toBeVisible()
  api.addNote(ada.id, { title: "Added later", content: "b" })
  await page.close()
  await expect(note(second, /Added later/)).toBeVisible()
})

test("with three tabs, the one I choose is used", async ({
  page,
  context,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  // Before that, the second tab could be the first one to be ready.
  await expect(dashboard(page)).toBeVisible()
  const second = await openTab(context)
  await expect(elsewhere(second)).toBeVisible()
  const third = await openTab(context)
  await expect(elsewhere(third)).toBeVisible()

  await useHere(third)
  await expect(note(third, /Alpha/)).toBeVisible()
  await expect(elsewhere(page)).toBeVisible()
  await expect(elsewhere(second)).toBeVisible()
})

test("a tab that does not respond cannot keep the others out", async ({
  page,
  context,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await expect(note(page, /Alpha/)).toBeVisible()
  // Takes the place of a tab that hangs: it holds the lock and never answers.
  await page.evaluate(async () => {
    const held = (await navigator.locks.query()).held ?? []
    const name = held
      .map((lock) => lock.name ?? "")
      .find((n) => n.startsWith("scribe-active:"))
    void navigator.locks
      .request(name!, { steal: true }, () => new Promise(() => {}))
      .catch(() => {})
  })
  await expect(elsewhere(page)).toBeVisible()
  const second = await openTab(context)
  await useHere(second)
  await expect(note(second, /Alpha/)).toBeVisible({ timeout: 12_000 })
})

test("reloading does not show the message", async ({ page, api, ada }) => {
  api.addNote(ada.id, { title: "Alpha", content: "a" })
  await signIn(page, ada.email)
  await expect(note(page, /Alpha/)).toBeVisible()
  for (let i = 0; i < 5; i++) {
    await page.reload()
    await expect(note(page, /Alpha/).or(elsewhere(page))).toBeVisible()
    await expect(elsewhere(page)).toBeHidden()
  }
})

test("signing out in one tab signs the waiting tab out too", async ({
  page,
  context,
  ada,
}) => {
  await signIn(page, ada.email)
  // Before that, the second tab could be the first one to be ready.
  await expect(dashboard(page)).toBeVisible()
  const second = await openTab(context)
  await expect(elsewhere(second)).toBeVisible()
  await logOut(page, ada.email)
  await expect(page).toHaveURL("/")
  await expect(second).toHaveURL("/")
})
