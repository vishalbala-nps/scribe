import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"

export const PASSWORD = "correct-horse"
export const NEW_PASSWORD = "another-horse"
const EMULATOR = "http://localhost:9198"
const ACCOUNTS = `${EMULATOR}/identitytoolkit.googleapis.com/v1`

export const newEmail = () => `ada-${randomUUID()}@example.test`

async function firebase(path: string, body: object) {
  const answer = await fetch(`${ACCOUNTS}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // How the emulator knows an administrator.
      Authorization: "Bearer owner",
    },
    body: JSON.stringify(body),
  })
  if (!answer.ok) throw new Error(await answer.text())
  return answer.json()
}

/** Creates an account without the website. */
export async function createPerson({ confirmed = true } = {}) {
  const email = newEmail()
  const { localId: id } = await firebase("projects/demo-scribe/accounts", {
    email,
    password: PASSWORD,
    emailVerified: confirmed,
  })
  return { id: id as string, email }
}

export const changePerson = (id: string, change: object) =>
  firebase("projects/demo-scribe/accounts:update", { localId: id, ...change })

export const deletePerson = (id: string) =>
  firebase("projects/demo-scribe/accounts:delete", { localId: id })

/** The links in the emails that this address would have got, the newest last. */
export async function linksFor(email: string): Promise<string[]> {
  const answer = await fetch(
    `${EMULATOR}/emulator/v1/projects/demo-scribe/oobCodes`
  )
  const { oobCodes } = (await answer.json()) as {
    oobCodes: { email: string; oobLink: string }[]
  }
  return (
    oobCodes
      .filter((code) => code.email === email)
      // The emulator has its own page. Ours gets the same values.
      .map(({ oobLink }) => `/auth/action${new URL(oobLink).search}`)
  )
}

export const dialog = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true })

/** An error of Scribe. Next.js has an invisible element of the same kind. */
export const problem = (page: Page) =>
  page.locator("[role=alert]:not(#__next-route-announcer__)")

export async function openDialog(page: Page, button: string) {
  await page.goto("/")
  await page.getByRole("banner").getByRole("button", { name: button }).click()
}

/** Fills in the dialog and sends it, without waiting for what happens. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  await openDialog(page, "Sign in")
  const form = dialog(page, "Sign in")
  await form.getByLabel("Email").fill(email)
  await form.getByLabel("Password", { exact: true }).fill(password)
  await form.getByRole("button", { name: "Sign in", exact: true }).click()
}

export async function signUp(
  page: Page,
  email: string,
  password = PASSWORD,
  again = password
) {
  await openDialog(page, "Get started")
  const form = dialog(page, "Create an account")
  await form.getByLabel("Name").fill("Ada Lovelace")
  await form.getByLabel("Email").fill(email)
  await form.getByLabel("Password", { exact: true }).fill(password)
  await form.getByLabel("Confirm password").fill(again)
  await form.getByRole("button", { name: "Create account" }).click()
}

/** The dashboard, which only appears once the API has let the person in. */
export const dashboard = (page: Page) =>
  page.getByRole("heading", { name: "All Notes" })

export async function logOut(page: Page, email: string) {
  await page.getByRole("button", { name: email }).click()
  await page.getByRole("menuitem", { name: "Log out" }).click()
}
