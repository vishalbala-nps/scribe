import { readFileSync } from "node:fs"
import type { Page } from "@playwright/test"
import AdmZip from "adm-zip"
import { expect, test, type TestUser } from "./fixtures"

async function exportZip(page: Page, user: TestUser) {
  await page.getByRole("button", { name: user.email }).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  const download = page.waitForEvent("download")
  await page.getByText("Download all notes").click()
  const file = await download
  expect(file.suggestedFilename()).toBe("scribe-notes.zip")
  const zip = new AdmZip(readFileSync(await file.path()))
  return new Map(zip.getEntries().map((e) => [e.entryName, e.getData().toString("utf8")]))
}

test("more than 1,000 notes are all shown and exported", async ({ page, user }) => {
  await user.addNotes(
    Array.from({ length: 2001 }, (_, i) => ({ title: `Note ${i}`, content: `text ${i}` }))
  )
  await user.signIn(page)
  await expect(page.getByText("2001 notes · 0 folders")).toBeVisible()
  const files = await exportZip(page, user)
  expect(files.size).toBe(2001)
  expect(files.get("Note 2000.md")).toBe("text 2000")
})

test("the export keeps notes whose names clash", async ({ page, user }) => {
  const one = await user.addFolder({ name: "Work" })
  const two = await user.addFolder({ name: "work" })
  await user.addNotes([
    { title: "A", content: "1", folder: one.id },
    { title: "A", content: "2", folder: two.id },
    { title: "B", content: "3" },
    { title: "b", content: "4" },
    { title: "B (2)", content: "5" },
    { title: "..", content: "6" },
  ])
  await user.signIn(page)
  const files = await exportZip(page, user)
  expect([...files.values()].sort()).toEqual(["1", "2", "3", "4", "5", "6"])
  const names = [...files.keys()].map((name) => name.toLowerCase())
  expect(new Set(names).size).toBe(6)
})

test("unsaved text is saved before the export", async ({ page, user }) => {
  await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await page.getByRole("button", { name: /Alpha/ }).click()
  await page.getByPlaceholder("Untitled").fill("Alpha two")
  const files = await exportZip(page, user)
  expect([...files.keys()]).toEqual(["Alpha two.md"])
})

test("a failed load shows an error with a retry, not an empty list", async ({ page, user }) => {
  await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await user.failNext({ method: "GET", table: "Notes" })
  await page.reload()
  await expect(page.getByText("Your notes could not be loaded")).toBeVisible()
  await expect(page.getByText("No notes yet")).toBeHidden()
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("button", { name: /Alpha/ })).toBeVisible()
})

test("a failed export gives an error status and a message", async ({ page, user }) => {
  await user.addNote({ title: "Alpha", content: "a" })
  await user.signIn(page)
  await user.failNext({ method: "GET", table: "Notes" })
  expect((await page.request.get("/notes/export")).status()).toBeGreaterThanOrEqual(500)

  await user.failNext({ method: "GET", table: "Notes" })
  await page.getByRole("button", { name: user.email }).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  await page.getByText("Download all notes").click()
  await expect(page.getByText("The export failed")).toBeVisible()
})
