import { beforeEach, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({
  getToken: async () => "token",
  signOut: async () => {},
  currentPerson: async () => ({ id: "ada" }),
}))
vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test")

const { createFolder, deleteFolder, moveFolder, renameFolder } =
  await import("@/lib/data/folders")
const { folderMessage } = await import("@/lib/folder-messages")
const { moveNote } = await import("@/lib/data/notes")

const requests: Request[] = []
let answer: Response

const problem = (status: number, code: string) =>
  Response.json({ status, code, title: "" }, { status })

beforeEach(() => {
  requests.length = 0
  answer = Response.json({ id: "f1" })
  vi.stubGlobal("fetch", async (request: Request) => {
    requests.push(request.clone())
    return answer.clone()
  })
})

it("always says where something goes, also to the top level", async () => {
  await createFolder("Work", null)
  await moveFolder("f1", null)
  await moveNote("n1", null)
  expect(await Promise.all(requests.map((r) => r.json()))).toEqual([
    { name: "Work", parentId: null },
    { parentId: null },
    { folderId: null },
  ])
  expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
    "POST http://api.test/api/v1/folders",
    "PUT http://api.test/api/v1/folders/f1/parent",
    "PUT http://api.test/api/v1/notes/n1/folder",
  ])
})

it("a folder that is already gone counts as deleted, but not as renamed", async () => {
  answer = problem(404, "not_found")
  await expect(deleteFolder("f1")).resolves.toBeUndefined()
  await expect(renameFolder("f1", "New")).rejects.toMatchObject({
    problem: "not-found",
  })
  answer = problem(500, "internal_error")
  await expect(deleteFolder("f1")).rejects.toMatchObject({ problem: "unknown" })
})

it.each([
  [422, "folder_cycle", /cannot be moved into itself/],
  [422, "name_required", /Enter a name/],
  [422, "name_too_long", /at most 255 characters/],
  [404, "not_found", /does not exist any more/],
  [500, "internal_error", /Something went wrong/],
])("the answer %i %s has a message for people", async (status, code, text) => {
  answer = problem(status, code)
  const error = await renameFolder("f1", "New").catch((error) => error)
  expect(folderMessage(error)).toMatch(text)
})
