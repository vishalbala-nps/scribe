import { beforeEach, expect, it, vi } from "vitest"

const auth = vi.hoisted(() => ({
  getToken: async () => "token",
  signOut: vi.fn(),
  currentPerson: async () => ({ id: "ada" }),
}))
vi.mock("@/lib/auth", () => auth)
vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test")
const { deleteAccount, exportNotes } = await import("@/lib/data/account")

let answer: () => Response
beforeEach(() => vi.stubGlobal("fetch", async () => answer()))

/** Sends these parts, and then ends or breaks off. */
const zip = (parts: string[], { breaksOff = false } = {}) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const part of parts)
          controller.enqueue(new TextEncoder().encode(part))
        if (breaksOff) controller.error(new TypeError("network error"))
        else controller.close()
      },
    }),
    { headers: { "Content-Type": "application/zip" } }
  )

it("gives the whole zip", async () => {
  answer = () => zip(["PK", "123"])
  expect(await (await exportNotes()).text()).toBe("PK123")
})

it("a download that breaks off is an error, not half a zip", async () => {
  answer = () => zip(["PK"], { breaksOff: true })
  await expect(exportNotes()).rejects.toMatchObject({ problem: "offline" })
})

it("has more time than other requests", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout")
  answer = () => zip(["PK"])
  await exportNotes()
  answer = () => new Response(null, { status: 204 })
  await deleteAccount()
  expect(timeout.mock.calls).toEqual([[600_000], [30_000]])
})

it("an account that was not deleted is an error", async () => {
  answer = () => Response.json({ code: "internal_error" }, { status: 500 })
  await expect(deleteAccount()).rejects.toMatchObject({ problem: "unknown" })
})
