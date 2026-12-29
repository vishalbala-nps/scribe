import { randomUUID } from "node:crypto"
import type { BrowserContext, Route } from "@playwright/test"
import { strToU8, zipSync } from "fflate"
import { test as base } from "./fixtures"
import type { Folder } from "../../lib/data/folders"
import type { Note } from "../../lib/data/notes"
import { createPerson, deletePerson } from "./people"

const API = "http://localhost:3299/api/v1"
const MAX_BYTES = 1_000_000

type Ada = Awaited<ReturnType<typeof createPerson>>
type Token = { sub: string; email_verified: boolean; auth_time: number }
type Owned = Note & { owner: string }
type OwnedFolder = Omit<Folder, "noteCount"> & { owner: string }
type Body = Partial<Note> & { name?: string; parentId?: string | null }
/** Which request to stop. Without "id", any note matches, or any folder. */
interface Match {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"
  on?: "notes" | "folders" | "account" | "export"
  id?: string
  /** Only requests for a list, with this in the address. */
  list?: string
}
interface Rule extends Match {
  hold: boolean
  fail: boolean
  /** Does what was asked, but the answer never arrives. */
  lose?: "error" | "offline"
}

/** Behaves like the API in ../server. */
export class FakeApi {
  /** Answers every request with this status, or not at all with "offline". */
  broken: number | "offline" | null = null
  /** One entry per request about the account: the address. */
  readonly requests: string[] = []
  /** The same for notes and folders, with what was sent and what was answered. */
  readonly noteRequests: {
    method: string
    path: string
    body?: Record<string, unknown>
    answer?: string
  }[] = []
  readonly tokens: string[] = []
  private readonly signedOutAt = new Map<string, number>()
  private readonly notes = new Map<string, Owned>()
  private readonly folders = new Map<string, OwnedFolder>()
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
      version: 0,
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
    this.change(this.notes.get(id)!, values)
  }
  /** Only a new title or text changes the time and the version. */
  private change(note: Note, values: Partial<Note>) {
    const { title = note.title, content = note.content } = values
    if (title !== note.title || content !== note.content) {
      note.updatedAt = this.now()
      note.version++
    }
    Object.assign(note, values)
  }
  deleteElsewhere = (id: string) => this.notes.delete(id)

  addFolder(owner: string, name: string, parentId: string | null = null) {
    const folder = { id: randomUUID(), name, parentId, owner }
    this.folders.set(folder.id, folder)
    return folder
  }
  folder = (id: string) => this.folders.get(id)
  foldersOf = (owner: string) =>
    [...this.folders.values()].filter((folder) => folder.owner === owner)
  moveFolderElsewhere(id: string, parentId: string | null) {
    this.folders.get(id)!.parentId = parentId
  }
  /** With everything in it. */
  deleteFolderElsewhere(id: string) {
    for (const folder of [...this.folders.values()]) {
      if (folder.parentId === id) this.deleteFolderElsewhere(folder.id)
    }
    for (const note of [...this.notes.values()]) {
      if (note.folderId === id) this.notes.delete(note.id)
    }
    this.folders.delete(id)
  }

  saves = () =>
    this.noteRequests.filter(
      ({ method, path }) => method === "PATCH" && path.startsWith("/notes")
    )
  lists = () => this.noteRequests.filter(({ path }) => path.includes("?"))

  failNext(match: Match) {
    this.rules.push({ ...match, hold: false, fail: true })
  }
  /** The next such request works, but the website is not told. */
  loseNext(match: Match, lose: Rule["lose"]) {
    this.rules.push({ ...match, hold: false, fail: false, lose })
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
    const refuse = (status: number, code: string, details?: object) =>
      answer(status, { status, code, title: "", ...details })

    if (this.broken === "offline") return route.abort("connectionrefused")
    const token = request.headers()["authorization"]?.replace("Bearer ", "")
    const path = request.url().replace(API, "")
    const isData = /^\/(notes|folders)/.test(path)
    if (!isData) this.requests.push(`${method} ${path}`)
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
    if (path === "/account") {
      if (this.failsNext(method, "account"))
        return refuse(500, "internal_error")
      await deletePerson(person.sub)
      for (const { id } of this.notesOf(person.sub)) this.notes.delete(id)
      for (const { id } of this.foldersOf(person.sub)) this.folders.delete(id)
      return answer(204)
    }
    if (path === "/export") {
      if (this.failsNext(method, "export")) return refuse(500, "internal_error")
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "http://localhost:3200" },
        contentType: "application/zip",
        body: this.zipOf(person.sub),
      })
    }
    if (!isData) return answer(200, { id: person.sub })

    const body = request.postDataJSON() as Body | null
    const logged: FakeApi["noteRequests"][number] = {
      method,
      path,
      body: body ?? undefined,
    }
    this.noteRequests.push(logged)
    const send = (status: number, content?: object) => {
      if (lose === "offline") return route.abort("connectionreset")
      if (lose === "error") return refuse(500, "internal_error")
      logged.answer = content && JSON.stringify(content)
      return answer(status, content)
    }

    const [address, query] = path.split("?")
    const [, on, id] = address.split("/")
    const index = this.rules.findIndex(
      (rule) =>
        rule.method === method &&
        (rule.on ?? "notes") === on &&
        (rule.id === undefined || rule.id === id) &&
        (rule.list === undefined || (!id && query?.includes(rule.list)))
    )
    const [rule] = index < 0 ? [] : this.rules.splice(index, 1)
    const lose = rule?.lose

    // A list is answered as it was when it was asked for, even if that takes long.
    if (!id && method === "GET") {
      const page =
        on === "folders"
          ? this.folderList(person.sub)
          : this.page(person.sub, new URLSearchParams(query))
      if (rule?.hold) await new Promise<void>((go) => this.waiting.push(go))
      return rule?.fail ? refuse(500, "internal_error") : send(200, page)
    }
    if (rule?.hold) await new Promise<void>((go) => this.waiting.push(go))
    if (rule?.fail) return refuse(500, "internal_error")

    const mine = (folderId?: string | null) =>
      !folderId || this.folders.get(folderId)?.owner === person.sub
    if (on === "folders") {
      const [status, content] = this.changeFolder(person.sub, method, id, body)
      return typeof content === "string"
        ? refuse(status, content)
        : send(status, content)
    }

    if (
      (body?.title?.length ?? 0) > 500 ||
      Buffer.byteLength(body?.content ?? "") > MAX_BYTES
    )
      return refuse(422, "content_too_long")
    if (method === "POST") {
      const { title, content, folderId } = body ?? {}
      if (!mine(folderId)) return refuse(404, "not_found")
      return send(
        201,
        full(this.addNote(person.sub, defined({ title, content, folderId })))
      )
    }
    const note = this.notes.get(id)
    if (!note || note.owner !== person.sub) return refuse(404, "not_found")
    if (method === "DELETE") {
      this.notes.delete(id)
      return send(204)
    }
    if (method === "PATCH") {
      const { title, content, pinned, version } = body ?? {}
      const text = defined({ title, content })
      if (Object.keys(text).length > 0) {
        if (version === undefined) return refuse(400, "bad_request")
        if (version !== note.version)
          return refuse(409, "version_conflict", { note: full(note) })
      }
      this.change(note, { ...text, ...defined({ pinned }) })
      return send(200, summary(note))
    }
    if (method === "PUT") {
      if (body?.folderId === undefined) return refuse(400, "bad_request")
      if (!mine(body?.folderId)) return refuse(404, "not_found")
      note.folderId = body.folderId
      return send(200, summary(note))
    }
    return send(200, full(note))
  }

  private failsNext(method: string, on: Match["on"]): boolean {
    const index = this.rules.findIndex(
      (rule) => rule.method === method && rule.on === on
    )
    return index >= 0 && this.rules.splice(index, 1)[0].fail
  }

  /** Unlike the real one, it does not care about equal names. */
  private zipOf(owner: string): Buffer {
    const files: Record<string, Uint8Array> = {}
    for (const { title, content, folderId } of this.notesOf(owner)) {
      let path = `${title}.md`
      for (let id = folderId; id;) {
        const folder = this.folders.get(id)!
        path = `${folder.name}/${path}`
        id = folder.parentId
      }
      files[path] = strToU8(content)
    }
    return Buffer.from(zipSync(files))
  }

  /** Gives a status with the answer, or with the code of an error. */
  private changeFolder(
    owner: string,
    method: string,
    id: string | undefined,
    body: Body | null
  ): [number, object | string | undefined] {
    const isMine = (id: string) => this.folders.get(id)?.owner === owner
    const parentId = body?.parentId ?? null
    if ((id && !isMine(id)) || (parentId && !isMine(parentId)))
      return [404, "not_found"]
    if (method === "DELETE") {
      this.deleteFolderElsewhere(id!)
      return [204, undefined]
    }
    if (method === "PUT") {
      if (body?.parentId === undefined) return [400, "bad_request"]
      for (let above = parentId; above;) {
        if (above === id) return [422, "folder_cycle"]
        above = this.folders.get(above)!.parentId
      }
      this.moveFolderElsewhere(id!, parentId)
      return [200, this.counted(this.folders.get(id!)!)]
    }
    const name = body?.name?.trim()
    if (!name) return [422, "name_required"]
    if (name.length > 255) return [422, "name_too_long"]
    if (method === "POST")
      return [201, this.counted(this.addFolder(owner, name, parentId))]
    const folder = this.folders.get(id!)!
    folder.name = name
    return [200, this.counted(folder)]
  }

  private counted = ({ id, name, parentId }: OwnedFolder): Folder => ({
    id,
    name,
    parentId,
    noteCount: [...this.notes.values()].filter((note) => note.folderId === id)
      .length,
  })
  private folderList = (owner: string) => ({
    folders: this.foldersOf(owner)
      .map(this.counted)
      .sort((a, b) => a.name.localeCompare(b.name)),
    noteCount: this.notesOf(owner).length,
  })

  private page(owner: string, query: URLSearchParams) {
    const pinned = query.get("pinned")
    const folderId = query.get("folderId")
    const wanted = folderId === "root" ? null : folderId
    const search = (query.get("q") ?? "").trim().toLowerCase()
    const start = Number(query.get("page")) * Number(query.get("limit"))
    const end = start + Number(query.get("limit"))
    const found = [...this.notes.values()]
      .filter((note) => note.owner === owner)
      .filter((note) => pinned === null || String(note.pinned) === pinned)
      .filter((note) => folderId === null || note.folderId === wanted)
      .filter(({ title, content }) =>
        [title, content].some((text) => text.toLowerCase().includes(search))
      )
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
