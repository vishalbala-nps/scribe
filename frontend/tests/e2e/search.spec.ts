import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import { dashboard, problem, signIn } from "./people"

const PHONE = { width: 390, height: 844 }
const title = (page: Page) => page.getByPlaceholder("Untitled")
const list = (page: Page) => page.getByRole("region", { name: "Notes" })
const field = (page: Page) => page.getByRole("searchbox", { name: "Search" })
const item = (page: Page, name: string | RegExp) =>
  list(page).getByRole("button", { name })
const titles = (page: Page) =>
  list(page).locator("button p:first-child").allTextContents()
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true })
const folder = (page: Page, name: string) =>
  page
    .getByRole("complementary", { name: "Folders" })
    .getByRole("button", { name: new RegExp(`^${name}( ?\\d+)?$`) })
const NOTHING = "No notes match your search"

test("finds titles and texts in all folders, whatever is open", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  const home = api.addFolder(ada.id, "Home")
  api.addNote(ada.id, { title: "Plan", content: "buy Milk", folderId: work.id })
  api.addNote(ada.id, { title: "MILKSHAKE", pinned: true })
  api.addNote(ada.id, { title: "Other", content: "tea" })
  await signIn(page, ada.email)
  for (const place of ["Home", "Starred"]) {
    await folder(page, place).click()
    await field(page).fill("  milk ")
    await expect(heading(page, "Search")).toBeVisible()
    await expect.poll(() => titles(page)).toEqual(["MILKSHAKE", "Plan"])
    await expect(item(page, /Plan/)).toContainText("Work")
    // No folder looks open, because none is shown.
    await expect(
      page.getByRole("complementary").locator("[aria-current]")
    ).toHaveCount(0)
  }
  await field(page).fill("nothing like this")
  await expect(page.getByText(NOTHING)).toBeVisible()
  expect(api.folder(home.id)).toBeTruthy()
})

test("takes special characters literally", async ({ page, api, ada }) => {
  for (const title of ["100% sure", "1000 things", "a_b", "axb", "c&d=e#f"])
    api.addNote(ada.id, { title })
  await signIn(page, ada.email)
  for (const [text, found] of [
    ["100%", "100% sure"],
    ["a_b", "a_b"],
    ["c&d=e#f", "c&d=e#f"],
  ]) {
    await field(page).fill(text)
    await expect.poll(() => titles(page)).toEqual([found])
  }
})

test("shows more than one page of results", async ({ page, api, ada }) => {
  for (let i = 0; i < 230; i++) {
    api.addNote(ada.id, { title: `Match ${i}` })
    api.addNote(ada.id, { title: `Other ${i}` })
  }
  await signIn(page, ada.email)
  await field(page).fill("match")
  await expect(list(page)).toContainText("100+ notes")
  await expect(async () => {
    await item(page, /Match/).last().scrollIntoViewIfNeeded()
    await expect(list(page)).toContainText("230 notes", { timeout: 300 })
  }).toPass()
  expect(new Set(await titles(page)).size).toBe(230)
})

test("a late answer to an old search is never shown", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Java" })
  api.addNote(ada.id, { title: "January" })
  await signIn(page, ada.email)
  await expect(item(page, /January/)).toBeVisible()
  api.holdNext({ method: "GET", list: "q=jan" })
  api.holdNext({ method: "GET", list: "q=jan" })
  await field(page).fill("jan")
  await expect.poll(api.held).toBe(2)
  // Meanwhile, nothing says that there are no results.
  await expect(page.getByText(NOTHING)).toHaveCount(0)
  await field(page).fill("java")
  await expect.poll(() => titles(page)).toEqual(["Java"])
  api.release()
  await page.waitForTimeout(300)
  expect(await titles(page)).toEqual(["Java"])
})

test('"nothing found" is never said before the answer is there', async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Java" })
  await signIn(page, ada.email)
  await field(page).fill("nothing like this")
  await expect(page.getByText(NOTHING)).toBeVisible()
  api.holdNext({ method: "GET", list: "q=java" })
  api.holdNext({ method: "GET", list: "q=java" })
  await field(page).fill("java")
  await expect.poll(api.held).toBe(2)
  await expect(page.getByText(NOTHING)).toHaveCount(0)
  api.release()
  await expect.poll(() => titles(page)).toEqual(["Java"])
})

test("without an answer it is an error, not an empty result", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha" })
  await signIn(page, ada.email)
  await expect(item(page, /Alpha/)).toBeVisible()
  for (const broken of ["offline", 500] as const) {
    api.broken = broken
    await field(page).fill(`alph${broken === 500 ? "a" : ""}`)
    await expect(problem(page)).toContainText("could not be loaded")
    await expect(page.getByText(NOTHING)).toHaveCount(0)
    api.broken = null
    await page.getByRole("button", { name: "Try again" }).click()
    await expect.poll(() => titles(page)).toEqual(["Alpha"])
  }
})

test("ends with the X, Escape, a folder and a new note", async ({
  page,
  api,
  ada,
}) => {
  const work = api.addFolder(ada.id, "Work")
  api.addNote(ada.id, { title: "Alpha", folderId: work.id })
  api.addNote(ada.id, { title: "Beta" })
  await signIn(page, ada.email)
  await folder(page, "Work").click()
  const search = async () => {
    await field(page).fill("beta")
    await expect.poll(() => titles(page)).toEqual(["Beta"])
  }
  await search()
  await page.getByRole("button", { name: "End search" }).click()
  await expect(heading(page, "Work")).toBeVisible()
  await expect(field(page)).toBeFocused()
  await search()
  await field(page).press("Escape")
  await expect.poll(() => titles(page)).toEqual(["Alpha"])
  // The folder that was open before counts too.
  await search()
  await folder(page, "Work").click()
  await expect(field(page)).toHaveValue("")
  await expect.poll(() => titles(page)).toEqual(["Alpha"])

  await search()
  await page.getByRole("button", { name: "New Note" }).click()
  await expect(title(page)).toBeFocused()
  await expect(heading(page, "Work")).toBeVisible()
  await expect.poll(() => titles(page)).toEqual(["No Title", "Alpha"])

  // The folder above the text of a result.
  await search()
  await item(page, /Beta/).click()
  await page
    .getByRole("article")
    .getByRole("button", { name: "My Notes" })
    .click()
  await expect(heading(page, "My Notes")).toBeVisible()
  await expect(title(page)).toHaveValue("Beta")
})

test("what is typed in a result stays, and is found right after", async ({
  page,
  api,
  ada,
}) => {
  api.addNote(ada.id, { title: "Alpha", content: "one" })
  api.addNote(ada.id, { title: "Alpine" })
  await signIn(page, ada.email)
  await field(page).fill("alp")
  await item(page, /Alpha/).click()
  await title(page).fill("Zebra")
  await expect.poll(() => api.saves().length).toBeGreaterThan(0)
  await page.waitForTimeout(500)
  expect(await titles(page)).toEqual(["Zebra", "Alpine"])
  await expect(title(page)).toHaveValue("Zebra")
  // Not saved yet when the search begins.
  await title(page).fill("Yellow")
  await field(page).fill("yell")
  await expect.poll(() => titles(page)).toEqual(["Yellow"])
})

test("starring, moving and deleting works in the results", async ({
  page,
  api,
  ada,
}) => {
  api.addFolder(ada.id, "Work")
  for (const title of ["Alpha 1", "Alpha 2", "Alpha 3", "Beta"])
    api.addNote(ada.id, { title })
  await signIn(page, ada.email)
  await folder(page, "Starred").click()
  await field(page).fill("alpha")
  await expect
    .poll(() => titles(page))
    .toEqual(["Alpha 3", "Alpha 2", "Alpha 1"])
  const choose = async (name: string, action: string) => {
    await item(page, new RegExp(name)).click({ button: "right" })
    await page.getByRole("menuitem", { name: action }).click()
  }
  await choose("Alpha 1", "Star")
  await expect
    .poll(() => titles(page))
    .toEqual(["Alpha 1", "Alpha 3", "Alpha 2"])
  await choose("Alpha 3", "Move to")
  const question = page.getByRole("dialog")
  await question.getByRole("button", { name: "Work" }).click()
  await question.getByRole("button", { name: "Move", exact: true }).click()
  await expect(item(page, /Alpha 3/)).toContainText("Work")
  await item(page, /Alpha 3/).click()
  await expect(title(page)).toHaveValue("Alpha 3")
  await choose("Alpha 3", "Delete")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click()
  await expect.poll(() => titles(page)).toEqual(["Alpha 1", "Alpha 2"])
  // The next result is opened, not a note from elsewhere.
  await expect(title(page)).toHaveValue("Alpha 2")
})

test("has a shortcut, also from inside a text", async ({ page, api, ada }) => {
  api.addNote(ada.id, { title: "Alpha", content: "text" })
  await signIn(page, ada.email)
  await item(page, /Alpha/).click()
  await page.getByRole("textbox", { name: "editable markdown" }).click()
  const isMac = await page.evaluate(() => /Mac/.test(navigator.platform))
  await page.keyboard.press(isMac ? "Meta+Alt+KeyF" : "Control+Alt+KeyF")
  await expect(field(page)).toBeFocused()
  await page.keyboard.type("alp")
  await expect(heading(page, "Search")).toBeVisible()
  expect(api.saves()).toEqual([])
})

test("on a phone, the way back from a note leads to the results", async ({
  page,
  api,
  ada,
}) => {
  await page.setViewportSize(PHONE)
  api.addNote(ada.id, { title: "Alpha" })
  api.addNote(ada.id, { title: "Beta" })
  await signIn(page, ada.email)
  await field(page).fill("alpha")
  await expect.poll(() => titles(page)).toEqual(["Alpha"])
  await item(page, /Alpha/).click()
  await page.getByRole("button", { name: "Back to the list" }).click()
  await expect(field(page)).toHaveValue("alpha")
  await expect.poll(() => titles(page)).toEqual(["Alpha"])
})

test("nothing of a search is in the address, the console or the browser", async ({
  page,
  api,
  ada,
}) => {
  const seen: string[] = []
  page.on("framenavigated", (frame) => seen.push(frame.url()))
  page.on("console", (message) => seen.push(message.text()))
  page.on("request", (request) => {
    if (new URL(request.url()).port === "3200") seen.push(request.url())
  })
  api.addNote(ada.id, { title: "Topsecret" })
  await signIn(page, ada.email)
  await field(page).fill("topsecret")
  await expect(heading(page, "Search")).toBeVisible()
  await item(page, /Topsecret/).click()
  await expect(title(page)).toHaveValue("Topsecret")
  seen.push(page.url())
  seen.push(await page.evaluate(() => JSON.stringify({ ...localStorage })))
  expect(seen.filter((text) => /topsecret/i.test(text))).toEqual([])
  await page.reload()
  await expect(dashboard(page)).toBeVisible()
  await expect(field(page)).toHaveValue("")
})
