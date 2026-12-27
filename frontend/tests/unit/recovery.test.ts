import { expect, it } from "vitest"
import type { LeftoverDraft } from "@/lib/autosave/drafts"
import { planRecovery } from "@/lib/autosave/recovery"
import type { Note } from "@/lib/data/notes"

const note: Note = {
  id: "n1",
  title: "T",
  content: "C",
  pinned: false,
  folderId: "f5",
  // The same moment can be written differently.
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
}
const draft: LeftoverDraft = {
  key: "k1",
  noteId: "n1",
  text: { title: "Mine", content: "C" },
  changed: ["title"],
  folder: "f4",
  base: "2026-01-01T00:00:00.000Z",
  writtenAt: 2,
}
const plan = (drafts: LeftoverDraft[], found: Note | null, edited = false) =>
  planRecovery(drafts, new Map([["n1", found]]), () => edited)

it("offers to restore when the note did not change, and says where it is now", () => {
  expect(plan([draft], note).offer).toMatchObject([
    { kind: "restore", folder: "f5" },
  ])
})
it("offers a copy when the note changed elsewhere or was edited in this tab", () => {
  const changed = { ...note, updatedAt: "2026-01-02T00:00:00Z" }
  expect(plan([draft], changed).offer).toMatchObject([{ kind: "copy" }])
  expect(plan([draft], note, true).offer).toMatchObject([{ kind: "copy" }])
})
it("offers a new note when the note is gone, and says where it was", () => {
  expect(plan([draft], null).offer).toMatchObject([
    { kind: "new", folder: "f4" },
  ])
})
it("lets only the newest draft of a note replace its text", () => {
  const older = {
    ...draft,
    key: "k0",
    text: { title: "Older", content: "C" },
    writtenAt: 1,
  }
  expect(plan([draft, older], note).offer).toMatchObject([
    { key: "k1", kind: "restore" },
    { key: "k0", kind: "copy" },
  ])
})
it("does not decide about a note that could not be loaded", () => {
  expect(planRecovery([draft], new Map(), () => false)).toEqual({
    offer: [],
    alreadySaved: [],
  })
})
it("does not offer text that is already saved", () => {
  const saved = { ...note, title: "Mine", updatedAt: "2026-01-02T00:00:00Z" }
  expect(plan([draft], saved)).toEqual({ offer: [], alreadySaved: ["k1"] })
})
