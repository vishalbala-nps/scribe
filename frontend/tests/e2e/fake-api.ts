import { randomUUID } from "node:crypto"
import type { BrowserContext, Route } from "@playwright/test"
import { test as base } from "./fixtures"
import type { Note } from "../../lib/data/notes"
import { createPerson } from "./people"

const API = "http://localhost:3299/api/v1"
const MAX_BYTES = 1_000_000

type Ada = Awaited<ReturnType<typeof createPerson>>
type Token = { sub: string; email_verified: boolean; auth_time: number }
type Owned = Note & { owner: string }
/** Which request to stop. Without "id", any note matches. */
interface Match {
  method: "GET" | "POST" | "PATCH" | "DELETE"
  id?: string
  /** Only requests for a list, with this in the address. */
  list?: string
}
interface Rule extends Match {
  hold: boolean
  fail: boolean
}

/** Behaves like the API in ../server, for signing in and for notes. */
export class FakeApi {
  /** Answers every request with this status, or not at all with "offline". */
  broken: number | "offline" | null = null
  /** One entry per request about the account: the address. */
  readonly requests: string[] = []
  /** The same for notes, with what was sent and what was answered. */
  readonly noteRequests: {
    method: string
    path: string
    body?: Record<string, unknown>
    answer?: string
  }[] = []
  readonly tokens: string[] = []
  private readonly signedOutAt = new Map<string, number>()
  private readonly notes = new Map<string, Owned>()
  private rules: Rule[] = []
  private waiting: (() => void)[] = []
  private lastTime = 0

  async on(context: BrowserContext) {
    await context.route(`${API}/**`, (route) => this.handle(route))
  }

  // What tests use.

  /** Notes that are added later were changed later. */
  addNote(owner: string, values: Partial<Note> = {}): Note {
    const time = this.now()
    const note = {
      id: randomUUID(),
      title: "",
      content: "",
      folderId: null,
      pinned: false,
      createdAt: time,
      updatedAt: time,
      ...values,
      owner,
    }
    this.notes.set(note.id, note)
    return note
  }
  /** The note as it is saved, or undefined if it was deleted. */
  note = (id: string): Note | undefined => this.notes.get(id)
  notesOf = (owner: string): Note[] =>
    [...this.notes.values()].filter((note) => note.owner === owner)
  /** What another device does. */
  changeElsewhere(id: string, values: Partial<Note>) {
    Object.assign(this.notes.get(id)!, values, { updatedAt: this.now() })
  }
  deleteElsewhere = (id: string) => this.notes.delete(id)

  saves = () => this.noteRequests.filter(({ method }) => method === "PATCH")
  lists = () => this.noteRequests.filter(({ path }) => path.includes("?"))

  failNext(match: Match) {
    this.rules.push({ ...match, hold: false, fail: true })
  }
  /** The next such request waits until release(), and can then fail. */
  holdNext(match: Match, { thenFail = false } = {}) {
    this.rules.push({ ...match, hold: true, fail: thenFail })
  }
  held = () => this.waiting.length
  release() {
    this.waiting.splice(0).forEach((go) => go())
  }

  signOutEverywhere(id: string) {
    this.signedOutAt.set(id, Math.floor(Date.now() / 1000))
  }

  // How it answers.

  /** Later than every time before, like a clock that never stands still. */
  private now() {
    this.lastTime = Math.max(Date.now(), this.lastTime + 1)
    return new Date(this.lastTime).toISOString()
  }

  private async handle(route: Route) {
    const request = route.request()
    const method = request.method()
    const answer = (status: number, body?: object) =>
      route
        .fulfill({
          status,
          headers: { "Access-Control-Allow-Origin": "http://localhost:3200" },
          contentType:
            status < 400 ? "application/json" : "application/problem+json",
          body: body && JSON.stringify(body),
        })
        // The tab can be gone by now. What was saved stays saved.
        .catch(() => {})
    const refuse = (status: number, code: string) =>
      answer(status, { status, code, title: "" })

    if (this.broken === "offline") return route.abort("connectionrefused")
    const token = request.headers()["authorization"]?.replace("Bearer ", "")
    const path = request.url().replace(API, "")
    const isNote = path.startsWith("/notes")
    if (!isNote) this.requests.push(`${method} ${path}`)
    if (this.broken) return refuse(this.broken, "internal_error")
    if (!token) return refuse(401, "unauthorized")
    this.tokens.push(token)

    const person = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString()
    ) as Token
    if (!person.email_verified) return refuse(403, "email_not_verified")
    if (person.auth_time < (this.signedOutAt.get(person.sub) ?? 0))
      return refuse(401, "unauthorized")
    if (path === "/account/sign-out-everywhere") {
      this.signOutEverywhere(person.sub)
      return answer(204)
    }
    if (!isNote) return answer(200, { id: person.sub })

    const body = request.postDataJSON() as Partial<Note> | null
    const logged: FakeApi["noteRequests"][number] = {
      method,
      path,
      body: body ?? undefined,
    }
    this.noteRequests.push(logged)
    const send = (status: number, content?: object) => {
      logged.answer = content && JSON.stringify(content)
      return answer(status, content)
    }

    const [address, query] = path.split("?")
    const id = address.split("/")[2]
    const index = this.rules.findIndex(
      (rule) =>
        rule.method === method &&
        (rule.id === undefined || rule.id === id) &&
        (rule.list === undefined || (!id && query?.includes(rule.list)))
    )
    const [rule] = index < 0 ? [] : this.rules.splice(index, 1)

    // A list is answered as it was when it was asked for, even if that takes long.
    if (!id && method === "GET") {
      const page = this.page(person.sub, new URLSearchParams(query))
      if (rule?.hold) await new Promise<void>((go) => this.waiting.push(go))
      return rule?.fail ? refuse(500, "internal_error") : send(200, page)
    }
    if (rule?.hold) await new Promise<void>((go) => this.waiting.push(go))
    if (rule?.fail) return refuse(500, "internal_error")

    if (
      (body?.title?.length ?? 0) > 500 ||
      Buffer.byteLength(body?.content ?? "") > MAX_BYTES
    )
      return refuse(422, "content_too_long")
    if (method === "POST") {
      const { title, content, folderId } = body ?? {}
      // There are no folders in these tests.
      if (folderId) return refuse(404, "not_found")
      return send(
        201,
        full(this.addNote(person.sub, defined({ title, content })))
      )
    }
    const note = this.notes.get(id)
    if (!note || note.owner !== person.sub) return refuse(404, "not_found")
    if (method === "DELETE") {
      this.notes.delete(id)
      return send(204)
    }
    if (method === "PATCH") {
      const { title, content, pinned } = body ?? {}
      const text = defined({ title, content })
      if (Object.keys(text).length > 0) text.updatedAt = this.now()
      Object.assign(note, text, defined({ pinned }))
      return send(200, summary(note))
    }
    return send(200, full(note))
  }

  private page(owner: string, query: URLSearchParams) {
    const pinned = query.get("pinned") === "true"
    const start = Number(query.get("page")) * Number(query.get("limit"))
    const end = start + Number(query.get("limit"))
    const found = [...this.notes.values()]
      .filter((note) => note.owner === owner && note.pinned === pinned)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    return {
      items: found.slice(start, end).map(summary),
      hasMore: found.length > end,
    }
  }
}

const defined = (values: Partial<Note>): Partial<Note> =>
  Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  )
const full = (note: Note & { owner?: string }) => ({
  ...note,
  owner: undefined,
})
const summary = (note: Note) => ({
  ...full(note),
  content: undefined,
  preview: note.content.slice(0, 200),
})

/** Every test gets a new fake API. "ada" is a person who can sign in. */
export const test = base.extend<{ api: FakeApi; ada: Ada }>({
  api: [
    async ({ context }, runTest) => {
      const api = new FakeApi()
      await api.on(context)
      await runTest(api)
    },
    { auto: true },
  ],
  ada: async ({}, runTest) => runTest(await createPerson()),
})
