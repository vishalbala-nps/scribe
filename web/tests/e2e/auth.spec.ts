import { expect, test } from "./fixtures"

test("a signed-out visitor is sent from the dashboard to the landing page", async ({ page }) => {
  await page.goto("/dashboard")
  await expect(page).toHaveURL("/")
  await expect(page.getByRole("heading", { name: /Your thoughts/ })).toBeVisible()
})

test("a wrong password shows an error and does not sign in", async ({ page, user }) => {
  await page.goto("/")
  await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click()
  const dialog = page.getByRole("dialog", { name: "Sign in" })
  await dialog.getByLabel("Email").fill(user.email)
  await dialog.getByLabel("Password").fill("wrong-password")
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByText("Invalid login credentials")).toBeVisible()
  await expect(page).toHaveURL("/")
})

test("signing in shows my notes, and signing out closes the dashboard", async ({ page, user }) => {
  const folder = await user.addFolder({ name: "Home" })
  await user.addNote({ title: "Shopping", content: "Milk", folder: folder.id })
  await user.signIn(page)
  await expect(page.getByRole("button", { name: /Shopping.*Milk.*Home/ })).toBeVisible()

  await page.getByRole("button", { name: user.email }).click()
  await page.getByRole("menuitem", { name: "Log out" }).click()
  await expect(page).toHaveURL("/")
  await page.goto("/dashboard")
  await expect(page).toHaveURL("/")
})
