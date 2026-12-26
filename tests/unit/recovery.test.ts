import { expect, it } from "vitest"
import type { Draft } from "@/lib/autosave/drafts"
import { planRecovery } from "@/lib/autosave/recovery"
import type { Note } from "@/lib/types"

const note: Note = {
  id: 1,
  title: "T",
  content: "C",
  pinned: false,
  folder: null,
  // The database writes the same moment differently from the browser.
  created_at: "2026-01-01T00:00:00+00:00",
}
const draft: Draft = {
  text: { title: "Mine", content: "C" },
  changed: ["title"],
  base: "2026-01-01T00:00:00.000Z",
}
const kindOf = (d: Draft, notes: Note[]) => planRecovery(new Map([[1, d]]), notes).offer[0]?.kind

it("offers to restore when the note did not change", () => {
  expect(kindOf(draft, [note])).toBe("restore")
})
it("offers a copy when the note changed elsewhere", () => {
  expect(kindOf(draft, [{ ...note, created_at: "2026-01-02T00:00:00Z" }])).toBe("copy")
})
it("offers a new note when the note is gone", () => {
  expect(kindOf(draft, [])).toBe("new")
})
it("does not offer text that is already saved", () => {
  const plan = planRecovery(new Map([[1, draft]]), [
    { ...note, title: "Mine", created_at: "2026-01-02T00:00:00Z" },
  ])
  expect(plan).toEqual({ offer: [], alreadySaved: [1] })
})
