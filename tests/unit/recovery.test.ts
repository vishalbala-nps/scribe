import { expect, it } from "vitest"
import type { LeftoverDraft } from "@/lib/autosave/drafts"
import { planRecovery } from "@/lib/autosave/recovery"
import type { Note } from "@/lib/types"

const note: Note = {
  id: 1,
  title: "T",
  content: "C",
  pinned: false,
  folder: 5,
  // The database writes the same moment differently from the browser.
  created_at: "2026-01-01T00:00:00+00:00",
}
const draft: LeftoverDraft = {
  key: "k1",
  noteId: 1,
  text: { title: "Mine", content: "C" },
  changed: ["title"],
  folder: 4,
  base: "2026-01-01T00:00:00.000Z",
  writtenAt: 2,
}
const plan = (drafts: LeftoverDraft[], notes: Note[], edited = false) =>
  planRecovery(drafts, notes, () => edited)

it("offers to restore when the note did not change, and says where it is now", () => {
  expect(plan([draft], [note]).offer).toMatchObject([{ kind: "restore", folder: 5 }])
})
it("offers a copy when the note changed elsewhere or was edited in this tab", () => {
  const changed = { ...note, created_at: "2026-01-02T00:00:00Z" }
  expect(plan([draft], [changed]).offer).toMatchObject([{ kind: "copy" }])
  expect(plan([draft], [note], true).offer).toMatchObject([{ kind: "copy" }])
})
it("offers a new note when the note is gone, and says where it was", () => {
  expect(plan([draft], []).offer).toMatchObject([{ kind: "new", folder: 4 }])
})
it("lets only the newest draft of a note replace its text", () => {
  const older = { ...draft, key: "k0", text: { title: "Older", content: "C" }, writtenAt: 1 }
  expect(plan([draft, older], [note]).offer).toMatchObject([
    { key: "k1", kind: "restore" },
    { key: "k0", kind: "copy" },
  ])
})
it("does not offer text that is already saved", () => {
  const saved = { ...note, title: "Mine", created_at: "2026-01-02T00:00:00Z" }
  expect(plan([draft], [saved])).toEqual({ offer: [], alreadySaved: ["k1"] })
})
