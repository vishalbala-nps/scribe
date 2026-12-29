// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  Autosave,
  type NotePatch,
  type SaveResult,
} from "@/lib/autosave/autosave"
import { DraftStore } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/data/notes"

const SAVED = {
  savedAt: "2026-01-02T00:00:00Z",
  folderId: null,
  pinned: false,
  version: 4,
}
/** The answer to an old version: the note as it is now. */
const changed = (values: Partial<Note>) => ({
  theirs: {
    id: "n1",
    title: "T",
    content: "C",
    folderId: "f8",
    pinned: false,
    version: 9,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-03T00:00:00Z",
    ...values,
  },
})

/** A save function whose answers the test decides, one call at a time. */
function setup() {
  const calls: {
    id: string
    patch: NotePatch
    version: number
    finish: (r: SaveResult | Error) => Promise<void>
  }[] = []
  const drafts = new DraftStore("user")
  const autosave = new Autosave(
    (id, patch, version) =>
      new Promise((resolve, reject) => {
        calls.push({
          id,
          patch,
          version,
          finish: async (r) => {
            if (r instanceof Error) reject(r)
            else resolve(r)
            await vi.advanceTimersByTimeAsync(0)
          },
        })
      }),
    drafts
  )
  /** What a new tab would find after this one is gone. */
  const leftovers = () => new DraftStore("user").leftovers()
  const type = (id: string, patch: NotePatch) =>
    autosave.edit(id, patch, {
      title: "T",
      content: "C",
      folder: "f7",
      version: 3,
    })
  return { autosave, calls, leftovers, type }
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("saving", () => {
  it("saves once, 2 seconds after the last key", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { title: "a" })
    await wait(1500)
    type("n1", { title: "ab" })
    type("n1", { content: "x" })
    await wait(1999)
    expect(calls).toHaveLength(0)
    expect(autosave.statusOf("n1")).toBe("unsaved")
    await wait(1)
    expect(calls.map((c) => c.patch)).toEqual([{ title: "ab", content: "x" }])
    expect(autosave.statusOf("n1")).toBe("saving")
    await calls[0].finish(SAVED)
    expect(autosave.statusOf("n1")).toBe("saved")
    expect(autosave.hasUnsaved()).toBe(false)
  })

  it("keeps the edits of each note apart, also after a failure", async () => {
    const { calls, type } = setup()
    type("n1", { content: "A" })
    await wait(2000)
    type("n2", { title: "B" })
    await calls[0].finish("failed")
    await wait(2000)
    expect(calls.slice(1).map(({ id, patch }) => ({ id, patch }))).toEqual(
      expect.arrayContaining([
        { id: "n1", patch: { content: "A" } },
        { id: "n2", patch: { title: "B" } },
      ])
    )
  })

  it("never runs two saves of a note at once, and sends the rest afterwards", async () => {
    const { calls, type } = setup()
    type("n1", { title: "one" })
    await wait(2000)
    type("n1", { title: "two" })
    await wait(10_000)
    expect(calls).toHaveLength(1)
    await calls[0].finish(SAVED)
    expect(calls[1].patch).toEqual({ title: "two" })
  })

  it("keeps waiting for a pause in typing after a save finishes", async () => {
    const { calls, type } = setup()
    type("n1", { title: "one" })
    await wait(2000)
    type("n1", { title: "two" })
    await calls[0].finish(SAVED)
    await wait(1999)
    expect(calls).toHaveLength(1)
    await wait(1)
    expect(calls).toHaveLength(2)
  })

  it("puts newer edits over the ones that failed", async () => {
    const { calls, type } = setup()
    type("n1", { title: "old", content: "kept" })
    await wait(2000)
    type("n1", { title: "new" })
    await calls[0].finish(new Error("network"))
    await wait(2000)
    expect(calls[1].patch).toEqual({ title: "new", content: "kept" })
  })

  it("retries after 2, 4, 8, 16, 30 and 30 seconds", async () => {
    const { calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    for (const [i, delay] of [
      2000, 4000, 8000, 16_000, 30_000, 30_000,
    ].entries()) {
      await calls[i].finish("failed")
      await wait(delay - 1)
      expect(calls).toHaveLength(i + 1)
      await wait(1)
      expect(calls).toHaveLength(i + 2)
    }
  })

  it("does not retry sooner because the user keeps typing", async () => {
    const { calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("failed")
    await wait(1000)
    type("n1", { title: "ab" })
    await wait(1000)
    expect(calls[1].patch).toEqual({ title: "ab" })
  })

  it("retries at once when asked, and reports only the first failure", async () => {
    const { autosave, calls, type } = setup()
    const failed = vi.fn()
    autosave.onFailed(failed)
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("failed")
    expect(autosave.statusOf("n1")).toBe("failed")
    expect(autosave.anyProblem()).toBe("failed")
    autosave.retryNow()
    expect(calls).toHaveLength(2)
    await calls[1].finish("failed")
    expect(failed).toHaveBeenCalledOnce()
    autosave.retryNow()
    await calls[2].finish(SAVED)
    expect(autosave.anyProblem()).toBeNull()
  })

  it("stops when the note is gone, and keeps its text", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("missing")
    type("n1", { title: "ab" })
    autosave.retryNow()
    await wait(60_000)
    expect(calls).toHaveLength(1)
    expect(autosave.missing()).toEqual([
      { id: "n1", text: { title: "ab", content: "C" }, folder: "f7" },
    ])
  })
})

describe("text that is too long", () => {
  it("is not sent again until it is changed, and is kept", async () => {
    const { autosave, calls, leftovers, type } = setup()
    const failed = vi.fn()
    autosave.onFailed(failed)
    type("n1", { content: "long" })
    await wait(2000)
    await calls[0].finish("too-long")
    expect(autosave.statusOf("n1")).toBe("too-long")
    expect(failed).toHaveBeenCalledExactlyOnceWith("too-long")
    autosave.retryNow()
    await wait(60_000)
    expect(calls).toHaveLength(1)
    expect(leftovers()).toMatchObject([{ text: { content: "long" } }])

    type("n1", { content: "short" })
    await wait(2000)
    expect(calls[1].patch).toEqual({ content: "short" })
    await calls[1].finish(SAVED)
    expect(autosave.statusOf("n1")).toBe("saved")
    expect(leftovers()).toEqual([])
  })
})

describe("what others can see", () => {
  it("gives the text on screen until it is saved", async () => {
    const { autosave, calls, type } = setup()
    expect(autosave.textOf("n1")).toBeUndefined()
    type("n1", { title: "a" })
    expect(autosave.textOf("n1")).toEqual({ title: "a", content: "C" })
    await wait(2000)
    expect(autosave.textOf("n1")).toEqual({ title: "a", content: "C" })
    await calls[0].finish(SAVED)
    expect(autosave.textOf("n1")).toBeUndefined()
  })

  it("tells what was saved, and at what time by the API", async () => {
    const { autosave, calls, type } = setup()
    const saved = vi.fn()
    autosave.onSaved(saved)
    type("n1", { title: "a" })
    await wait(2000)
    type("n1", { title: "ab" })
    await calls[0].finish(SAVED)
    expect(saved).toHaveBeenCalledExactlyOnceWith("n1", { title: "a" }, SAVED)
  })
})

describe("versions", () => {
  it("sends the version that the text is based on, and then the one of each answer", async () => {
    const { calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    type("n1", { title: "ab" })
    await calls[0].finish(SAVED)
    await wait(2000)
    expect(calls.map((call) => call.version)).toEqual([3, 4])
  })

  it("keeps the version while a save fails", async () => {
    const { calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("failed")
    await wait(2000)
    expect(calls.map((call) => call.version)).toEqual([3, 3])
  })

  it("does not ask if only the answer to a save got lost", async () => {
    const { autosave, calls, type } = setup()
    const saved = vi.fn()
    autosave.onSaved(saved)
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("failed")
    await wait(2000)
    await calls[1].finish(changed({ title: "a" }))
    expect(autosave.statusOf("n1")).toBe("saved")
    expect(autosave.conflicts()).toEqual([])
    expect(calls).toHaveLength(2)
    expect(saved).toHaveBeenCalledExactlyOnceWith(
      "n1",
      { title: "a" },
      {
        savedAt: "2026-01-03T00:00:00Z",
        folderId: "f8",
        pinned: false,
        version: 9,
      }
    )
  })

  it("does not ask if text was typed after a save whose answer got lost", async () => {
    const { autosave, calls, leftovers, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("failed")
    type("n1", { title: "ab" })
    await wait(2000)
    await calls[1].finish("failed")
    type("n1", { title: "abc" })
    await wait(4000)
    await calls[2].finish(changed({ title: "a" }))
    expect(calls[3]).toMatchObject({ patch: { title: "abc" }, version: 9 })
    expect(leftovers()).toMatchObject([{ version: 9 }])
    await calls[3].finish(SAVED)
    expect(autosave.statusOf("n1")).toBe("saved")
  })

  it("asks if the note has a text that was never sent from here", async () => {
    const { autosave, calls, type } = setup()
    const failed = vi.fn()
    autosave.onFailed(failed)
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish(changed({ title: "theirs" }))
    expect(autosave.statusOf("n1")).toBe("conflict")
    expect(autosave.conflicts()).toEqual([
      {
        id: "n1",
        text: { title: "a", content: "C" },
        theirs: changed({ title: "theirs" }).theirs,
      },
    ])

    // Nothing is sent until somebody decides, whatever happens.
    type("n1", { title: "ab" })
    autosave.retryNow()
    autosave.sendBeforeClose()
    expect(await autosave.flush()).toBe(false)
    autosave.pause()
    autosave.resume()
    await wait(60_000)
    expect(calls).toHaveLength(1)
    expect(autosave.conflicts()[0].text.title).toBe("ab")
    expect(autosave.hasUnsaved()).toBe(true)
    expect(failed).not.toHaveBeenCalled()
  })

  it("asks if only the text is another one", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { content: "mine" })
    await wait(2000)
    await calls[0].finish(changed({ content: "theirs" }))
    expect(autosave.conflicts()).toHaveLength(1)
  })

  it("does not ask if the other device has the same text", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    type("n1", { title: "ab" })
    await calls[0].finish(changed({ title: "ab" }))
    expect(autosave.conflicts()).toEqual([])
    await calls[1].finish(SAVED)
    expect(autosave.statusOf("n1")).toBe("saved")
  })

  it("asks if the old text came back with another title", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { content: "mine" })
    await wait(2000)
    await calls[0].finish(changed({ title: "theirs", content: "mine" }))
    expect(autosave.conflicts()).toHaveLength(1)
  })

  it("keeping mine sends the whole text for the new version", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish(changed({ content: "theirs" }))
    autosave.keepMine("n1")
    expect(autosave.conflicts()).toEqual([])
    expect(calls[1]).toMatchObject({
      patch: { title: "a", content: "C" },
      version: 9,
    })
    // Meanwhile, it was changed once more.
    await calls[1].finish(changed({ content: "newer", version: 10 }))
    expect(autosave.conflicts()[0].theirs.content).toBe("newer")
    autosave.keepMine("n1")
    expect(calls[2].version).toBe(10)
    await calls[2].finish(SAVED)
    expect(autosave.statusOf("n1")).toBe("saved")
  })

  it("does not ask the API in circles", async () => {
    const { calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("failed")
    type("n1", { title: "ab" })
    await wait(2000)
    await calls[1].finish(changed({ title: "a", version: 3 }))
    expect(calls).toHaveLength(2)
    await wait(4000)
    expect(calls).toHaveLength(3)
  })

  it("does not ask about text that was sent while the page was closing", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { content: "body" })
    await wait(2000)
    type("n1", { title: "last words" })
    autosave.sendBeforeClose()
    expect(calls[1].version).toBe(3)
    // The second one was faster, and the page came back.
    type("n1", { title: "last words, and more" })
    await calls[0].finish(changed({ title: "last words", content: "body" }))
    expect(autosave.conflicts()).toEqual([])
  })

  it("keeps a conflict in the draft, with the version of the text", async () => {
    const { autosave, calls, leftovers, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish(changed({ title: "theirs" }))
    autosave.pause()
    expect(leftovers()).toMatchObject([{ text: { title: "a" }, version: 3 }])
  })
})

describe("flush", () => {
  it("waits until everything is saved, including edits made meanwhile", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { title: "one" })
    const done = autosave.flush()
    type("n1", { title: "two" })
    await calls[0].finish(SAVED)
    await calls[1].finish(SAVED)
    expect(await done).toBe(true)
    expect(calls[1].patch).toEqual({ title: "two" })
  })

  it("gives false after a failure or when it takes too long", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { title: "a" })
    const failing = autosave.flush()
    await calls[0].finish("failed")
    expect(await failing).toBe(false)
    const slow = autosave.flush(undefined, 5000)
    await wait(5000)
    expect(await slow).toBe(false)
  })

  it("gives true when there is nothing to save", async () => {
    expect(await setup().autosave.flush()).toBe(true)
  })

  it("sends edits at once when the page closes during a save", async () => {
    const { autosave, calls, type } = setup()
    type("n1", { content: "body" })
    await wait(2000)
    type("n1", { title: "last words" })
    autosave.sendBeforeClose()
    expect(calls[1].patch).toEqual({ content: "body", title: "last words" })
  })
})

describe("drafts", () => {
  it("stores unsaved text soon after typing and removes it once saved", async () => {
    const { calls, leftovers, type } = setup()
    type("n1", { title: "a" })
    await wait(250)
    expect(leftovers()).toMatchObject([
      {
        noteId: "n1",
        text: { title: "a", content: "C" },
        changed: ["title"],
        folder: "f7",
        version: 3,
      },
    ])
    await wait(2000)
    await calls[0].finish(SAVED)
    expect(leftovers()).toEqual([])
  })

  it("keeps the draft when the session has ended", async () => {
    const { autosave, calls, leftovers, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    await calls[0].finish("signed-out")
    autosave.pause()
    expect(leftovers()).toHaveLength(1)
  })

  it("forgets dropped notes, even if their save is still under way", async () => {
    const { autosave, calls, leftovers, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    autosave.drop("n1")
    await calls[0].finish("failed")
    await wait(60_000)
    expect(calls).toHaveLength(1)
    expect(autosave.hasUnsaved()).toBe(false)
    expect(leftovers()).toEqual([])
  })

  it("clears only this user's drafts", async () => {
    const { autosave, leftovers, type } = setup()
    const other = new DraftStore("other")
    other.write("n9", {
      text: { title: "", content: "" },
      changed: [],
      folder: null,
      version: 0,
      writtenAt: 0,
    })
    type("n1", { title: "a" })
    autosave.writeDrafts()
    autosave.dropAll()
    expect(leftovers()).toEqual([])
    expect(new DraftStore("other").leftovers()).toHaveLength(1)
  })

  it("still saves when storage is full or blocked", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    const { calls, type } = setup()
    type("n1", { title: "a" })
    await wait(2000)
    expect(calls).toHaveLength(1)
  })

  it("writes them at once when the page closes or another tab continues", () => {
    for (const leave of ["sendBeforeClose", "pause"] as const) {
      localStorage.clear()
      const { autosave, leftovers, type } = setup()
      type("n1", { title: "last letters" })
      expect(leftovers()).toEqual([])
      autosave[leave]()
      expect(leftovers()).toMatchObject([{ text: { title: "last letters" } }])
    }
  })

  it("does not offer a page its own drafts", () => {
    const { autosave, type } = setup()
    type("n1", { title: "a" })
    autosave.writeDrafts()
    expect(autosave.drafts.leftovers()).toEqual([])
    expect(new DraftStore("user").leftovers()).toHaveLength(1)
  })

  it("ignores stored values it does not understand", async () => {
    localStorage.setItem("scribe-draft:user:old:n1", "{broken")
    localStorage.setItem("scribe-draft:user:old:n2", '{"text":1}')
    expect(await setup().leftovers()).toEqual([])
  })
})
