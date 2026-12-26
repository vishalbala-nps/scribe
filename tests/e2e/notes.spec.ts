import { expect, test } from "./fixtures"

test("a new note is saved while typing and is there after a reload", async ({ page, user }) => {
  await user.signIn(page)
  await page.getByRole("button", { name: "New Note" }).click()
  await page.getByPlaceholder("Untitled").fill("Trip")
  await page.getByRole("textbox", { name: "editable markdown" }).click()
  await page.keyboard.type("Pack the tent")

  await expect
    .poll(async () => (await user.state()).notes)
    .toMatchObject([{ title: "Trip", content: "Pack the tent" }])

  await page.reload()
  await page.getByRole("button", { name: /Trip.*Pack the tent/ }).click()
  await expect(page.getByPlaceholder("Untitled")).toHaveValue("Trip")
  await expect(page.getByRole("textbox", { name: "editable markdown" })).toHaveText(
    "Pack the tent"
  )
})

test("a new folder appears in the folder panel", async ({ page, user }) => {
  await user.signIn(page)
  await page.getByRole("button", { name: "All Notes" }).click({ button: "right" })
  await page.getByRole("menuitem", { name: "New Folder" }).click()
  await page.getByPlaceholder("Folder name").fill("Work")
  await page.keyboard.press("Enter")

  await expect(page.getByRole("complementary").getByText("Work")).toBeVisible()
  expect((await user.state()).folders).toMatchObject([{ name: "Work", parent_id: null }])
})

test("a failed save shows an error and keeps the text on screen", async ({ page, user }) => {
  const note = await user.addNote({ title: "Draft", content: "Old" })
  await user.signIn(page)
  await page.getByRole("button", { name: /Draft/ }).click()
  await user.failNext({ method: "PATCH", table: "Notes", id: note.id })
  await page.getByPlaceholder("Untitled").fill("Draft two")

  await expect(page.getByText("Failed to save note")).toBeVisible()
  await expect(page.getByPlaceholder("Untitled")).toHaveValue("Draft two")
  expect((await user.state()).notes[0].title).toBe("Draft")
})

test("a slow save shows Saving until it finishes", async ({ page, user }) => {
  const note = await user.addNote({ title: "Slow", content: "Text" })
  await user.signIn(page)
  await page.getByRole("button", { name: /Slow/ }).click()
  await user.holdNext({ method: "PATCH", table: "Notes", id: note.id })
  await page.getByPlaceholder("Untitled").fill("Slow two")

  await expect(page.getByText("Saving…")).toBeVisible()
  expect((await user.state()).notes[0].title).toBe("Slow")

  await user.release()
  await expect(page.getByText("Saving…")).toBeHidden()
  expect((await user.state()).notes[0].title).toBe("Slow two")
})
