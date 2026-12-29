import { afterEach, beforeEach, expect, it, vi } from "vitest"

const auth = vi.hoisted(() => ({
  getToken: vi.fn(async () => "token"),
  signOut: vi.fn(async () => {}),
  currentPerson: vi.fn(async (): Promise<object | null> => ({ id: "ada" })),
}))
vi.mock("@/lib/auth", () => auth)
vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test")

const { deleteNote, listNotes, openNote, saveNote } =
  await import("@/lib/data/notes")

const ID = "3f8a2c1e-0b7d-4a55-9c1e-7d2f6a9b8c10"
const requests: Request[] = []
let answer: (request: Request) => Response | Promise<Response>

const problem = (status: number, code = "x") =>
  Response.json({ status, code, title: "" }, { status })
const saved = () =>
  Response.json({
    id: ID,
    updatedAt: "2026-01-01T00:00:00Z",
    folderId: "f1",
    pinned: true,
    version: 6,
  })

beforeEach(() => {
  requests.length = 0
  answer = saved
  auth.currentPerson.mockResolvedValue({ id: "ada" })
  vi.stubGlobal("navigator", { onLine: true })
  vi.stubGlobal("fetch", async (request: Request) => {
    requests.push(request.clone())
    return answer(request)
  })
})
afterEach(() => vi.useRealTimers())

it("a save sends only what was changed, and gives what the API says about it", async () => {
  expect(await saveNote(ID, { title: "New" }, 5)).toEqual({
    savedAt: "2026-01-01T00:00:00Z",
    folderId: "f1",
    pinned: true,
    version: 6,
  })
  expect(requests[0].method).toBe("PATCH")
  expect(await requests[0].json()).toEqual({ title: "New", version: 5 })
})

it.each([
  [404, "not_found", "missing"],
  [401, "unauthorized", "signed-out"],
  [422, "title_too_long", "too-long"],
  [422, "content_too_long", "too-long"],
  [400, "invalid", "failed"],
  [500, "internal_error", "failed"],
])("a save with the answer %i %s is %s", async (status, code, result) => {
  answer = () => problem(status, code)
  expect(await saveNote(ID, { title: "New" }, 5)).toBe(result)
})

it("a save that is based on an old version gives the note as it is now", async () => {
  const note = { id: ID, title: "Theirs", version: 6 }
  answer = () =>
    Response.json(
      { status: 409, code: "version_conflict", title: "", note },
      { status: 409 }
    )
  expect(await saveNote(ID, { title: "New" }, 5)).toEqual({ theirs: note })
})

it("a save without a sign-in is not the same as one without a connection", async () => {
  answer = () => Promise.reject(new TypeError("Failed to fetch"))
  expect(await saveNote(ID, { title: "New" }, 5)).toBe("failed")
  auth.currentPerson.mockResolvedValue(null)
  expect(await saveNote(ID, { title: "New" }, 5)).toBe("signed-out")
})

it("the browser finishes small saves after the tab is closed", async () => {
  await saveNote(ID, { content: "x".repeat(59_000) }, 5)
  // Three bytes for each letter, so more than the browser allows.
  await saveNote(ID, { content: "€".repeat(21_000) }, 5)
  expect(requests.map((request) => request.keepalive)).toEqual([true, false])
})

it("a small save that the browser refuses is sent as a normal one", async () => {
  answer = (request) =>
    request.keepalive ? Promise.reject(new TypeError()) : saved()
  expect(await saveNote(ID, { title: "New" }, 5)).toHaveProperty("savedAt")
  expect(requests.map((request) => request.keepalive)).toEqual([true, false])
})

it("asks the API only for something that can be an ID", async () => {
  for (const id of ["", "1", "../me", `${ID}/..`, "%2e%2e"]) {
    expect(await openNote(id)).toBeNull()
  }
  expect(requests).toEqual([])
})

it("a note that does not exist is null, and a problem is an error", async () => {
  answer = () => problem(404, "not_found")
  expect(await openNote(ID)).toBeNull()
  await expect(deleteNote(ID)).resolves.toBeUndefined()
  answer = () => problem(500)
  await expect(openNote(ID)).rejects.toMatchObject({ problem: "unknown" })
  await expect(deleteNote(ID)).rejects.toMatchObject({ problem: "unknown" })
  await expect(
    listNotes({ starred: false, folderId: null, search: "", page: 0 })
  ).rejects.toThrow()
})

it("a list says whether it is about all notes or those in no folder", async () => {
  answer = () => Response.json({ items: [], hasMore: false })
  for (const folderId of [null, "root", ID])
    await listNotes({ starred: false, folderId, search: "", page: 0 })
  expect(
    requests.map(({ url }) => new URL(url).searchParams.get("folderId"))
  ).toEqual([null, "root", ID])
  await listNotes({ starred: true, folderId: null, search: "", page: 0 })
  expect(
    requests.map(({ url }) => new URL(url).searchParams.get("pinned"))
  ).toEqual([null, null, null, "true"])
})

it("a request without an answer fails after 30 seconds", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout")
  const abort = new AbortController()
  timeout.mockReturnValue(abort.signal)
  vi.stubGlobal(
    "fetch",
    (_: Request, { signal }: RequestInit) =>
      new Promise((_, reject) =>
        signal!.addEventListener("abort", () => reject(signal!.reason))
      )
  )
  const result = saveNote(ID, { content: "x".repeat(70_000) }, 5)
  await vi.waitFor(() => expect(timeout).toHaveBeenCalledWith(30_000))
  abort.abort()
  expect(await result).toBe("failed")
})
