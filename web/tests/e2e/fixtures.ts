import { randomUUID } from "node:crypto"
import { test as base, expect, type Page } from "@playwright/test"
import type { Folder, Note } from "../../lib/types"
import { FAKE_SUPABASE_URL, isLocal } from "./env.mjs"

/** The database also allows null in some columns. */
type Values<T> = { [K in keyof T]?: T[K] | null }

interface LoggedRequest {
  method: string
  table: string
  id: number | null
  body: Record<string, unknown> | null
  status: number | null
}

interface State {
  notes: Note[]
  folders: Folder[]
  requests: LoggedRequest[]
  /** How many requests are waiting for release(). */
  held: number
  password: string
  /** The code in the newest link sent by email. */
  code: string | null
}

interface RequestMatch {
  method: "GET" | "POST" | "PATCH" | "DELETE"
  table: "Notes" | "Folders"
  /** Leave out to match any row. */
  id?: number
}

async function control<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${FAKE_SUPABASE_URL}/__test__/${path}`, {
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`Test control ${path}: ${response.status} ${await response.text()}`)
  }
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** One signed-up person in the fake Supabase, with their own data. */
export class TestUser {
  readonly email = `${randomUUID()}@example.test`
  readonly password = "correct-horse-battery"

  private at(path: string) {
    return `${path}?email=${encodeURIComponent(this.email)}`
  }

  /** Signs up. A Google user gets a password only so that the test can sign in. */
  create({ providers = ["email"] } = {}) {
    return control("users", { email: this.email, password: this.password, providers })
  }
  async addNote(values: Values<Note>) {
    return (await this.addNotes([values]))[0]
  }
  addNotes(rows: Values<Note>[]) {
    return control<Note[]>(this.at("rows"), { table: "Notes", rows })
  }
  async addFolder(values: Values<Folder>) {
    const rows = await control<Folder[]>(this.at("rows"), { table: "Folders", rows: [values] })
    return rows[0]
  }
  /** Same as deleting the note on another device. */
  deleteNoteElsewhere(id: number) {
    return control(this.at("delete-note"), { id })
  }
  /** The server no longer accepts this user's session. */
  endSession() {
    return control(this.at("end-session"), {})
  }
  state() {
    return control<State>(this.at("state"))
  }
  /** The next matching request gets a 500. */
  failNext(match: RequestMatch) {
    return control(this.at("rules"), { ...match, fail: true })
  }
  /** The next matching request waits until release() is called, and can then fail. */
  holdNext(match: RequestMatch, { thenFail = false } = {}) {
    return control(this.at("rules"), { ...match, hold: true, fail: thenFail })
  }
  release() {
    return control(this.at("release"), {})
  }

  async signIn(page: Page) {
    await page.goto("/")
    await this.fillSignIn(page)
  }
  /** Signs in from the landing page, without loading it again. */
  async fillSignIn(page: Page) {
    await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click()
    const dialog = page.getByRole("dialog", { name: "Sign in" })
    await dialog.getByLabel("Email").fill(this.email)
    await dialog.getByLabel("Password").fill(this.password)
    await dialog.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(page).toHaveURL("/dashboard")
  }
  /** Asks for a password reset email and returns the address of its link. */
  async requestResetLink(page: Page, next = "/reset-password") {
    await page.goto("/")
    await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click()
    await page.getByRole("button", { name: "Forgot password?" }).click()
    const dialog = page.getByRole("dialog", { name: "Reset password" })
    await dialog.getByLabel("Email").fill(this.email)
    await dialog.getByRole("button", { name: "Send reset link" }).click()
    await expect(page.getByText("we've sent a password reset link")).toBeVisible()
    const { code } = await this.state()
    return `/auth/callback?code=${code}&next=${encodeURIComponent(next)}`
  }
  async openSettings(page: Page) {
    await page.getByRole("button", { name: this.email }).click()
    await page.getByRole("menuitem", { name: "Settings" }).click()
    return page.getByRole("dialog", { name: "Settings" })
  }
}

export const test = base.extend<{ user: TestUser; onlyLocal: void; cspViolations: string[] }>({
  // Runs for every test: a page that breaks its own security policy fails the
  // test. A test that breaks it on purpose empties the list.
  cspViolations: [
    async ({ context }, runTest) => {
      const violations: string[] = []
      context.on("console", (message) => {
        if (/Content Security Policy/i.test(message.text())) violations.push(message.text())
      })
      await runTest(violations)
      expect(violations, "blocked by the Content Security Policy").toEqual([])
    },
    { auto: true },
  ],
  // Runs for every test: the browser cannot reach anything outside this
  // computer, and a request the fake does not know fails the test.
  onlyLocal: [
    async ({ context }, runTest) => {
      const blocked: string[] = []
      await context.route(
        (url) => !isLocal(url.href),
        (route) => {
          blocked.push(route.request().url())
          return route.abort()
        }
      )
      await runTest()
      expect(blocked, "requests to other computers").toEqual([])
      expect(await control("unsupported"), "requests the fake does not support").toEqual([])
    },
    { auto: true },
  ],
  user: async ({}, runTest) => {
    const user = new TestUser()
    await user.create()
    await runTest(user)
  },
})

export { expect }
