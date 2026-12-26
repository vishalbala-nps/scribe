import { createClient } from "@supabase/supabase-js"
import { describe, expect, it, vi } from "vitest"
import { fetchAllRows, saveNote, toNote } from "@/lib/notes"

function clientWith(answer: (url: URL) => Response) {
  const requests: URL[] = []
  const supabase = createClient("http://supabase.test", "key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input))
        requests.push(url)
        return answer(url)
      },
    },
  })
  return { supabase, requests }
}

describe("fetchAllRows", () => {
  const all = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1 }))
  /** `max` is the server's own limit, which can be lower than we ask for. */
  const server = (max: number) => (url: URL) => {
    const after = Number(url.searchParams.get("id")?.replace("gt.", ""))
    const rest = all.filter((row) => row.id > after)
    const page = rest.slice(0, Math.min(max, Number(url.searchParams.get("limit"))))
    return Response.json(page, { headers: { "Content-Range": `0-${page.length - 1}/${rest.length}` } })
  }

  it.each([1000, 400])("reads every row when the server returns %i at a time", async (max) => {
    const { supabase, requests } = clientWith(server(max))
    expect(await fetchAllRows(supabase, "Notes")).toEqual(all)
    expect(requests).toHaveLength(Math.ceil(2500 / max))
  })

  it("throws when a later page fails, instead of returning part of the rows", async () => {
    let calls = 0
    const { supabase } = clientWith((url) =>
      ++calls === 1 ? server(1000)(url) : Response.json({ message: "no" }, { status: 400 })
    )
    await expect(fetchAllRows(supabase, "Notes")).rejects.toThrow("Could not load Notes")
  })
})

describe("saveNote", () => {
  const save = (answer: () => Response) =>
    saveNote(clientWith(answer).supabase, "me", 1, { title: "a" }, "2026-01-01T00:00:00Z")
  const signedInAs = (id: string) => {
    const { supabase } = clientWith(() => Response.json([]))
    vi.spyOn(supabase.auth, "getUser").mockResolvedValue({ data: { user: { id } }, error: null } as never)
    return saveNote(supabase, "me", 1, { title: "a" }, "2026-01-01T00:00:00Z")
  }

  it("reports a saved note", async () => {
    expect(await save(() => Response.json([{ id: 1 }]))).toBe("saved")
  })
  it("reports a server error and an ended session", async () => {
    expect(await save(() => Response.json({ message: "x" }, { status: 500 }))).toBe("failed")
    expect(await save(() => Response.json({ message: "x" }, { status: 401 }))).toBe("signed-out")
  })
  it("tells a deleted note from another or no session", async () => {
    expect(await signedInAs("me")).toBe("missing")
    expect(await signedInAs("someone else")).toBe("signed-out")
    expect(await save(() => Response.json([]))).toBe("signed-out")
  })
})

it("turns empty database values into empty text", () => {
  const row = { id: 1, title: null, content: null, pinned: false, created_at: "", folder: null }
  expect(toNote(row)).toMatchObject({ title: "", content: "" })
})
