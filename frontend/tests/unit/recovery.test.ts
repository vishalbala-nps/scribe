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
  version: 3,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
}
const draft: LeftoverDraft = {
  key: "k1",
  noteId: "n1",
  text: { title: "Mine", content: "C" },
  changed: ["title"],
  folder: "f4",
  version: 3,
  writtenAt: 2,
}
const plan = (drafts: LeftoverDraft[], found: Note | null, edited = false) =>
  planRecovery(drafts, new Map([["n1", found]]), () => edited)

it("offers to restore, and says where the note is now", () => {
  expect(plan([draft], note).offer).toMatchObject([
    { kind: "restore", folder: "f5" },
  ])
})
it("asks when the note was changed since the draft was written", () => {
  const theirs = { ...note, title: "Theirs", version: 4 }
  expect(plan([draft], theirs).offer).toEqual([
    {
      key: "k1",
      noteId: "n1",
      kind: "conflict",
      text: draft.text,
      // The other device can have changed the part that was not changed here.
      changed: ["title", "content"],
      folder: "f5",
      version: 4,
      theirs,
    },
  ])
})
it("asks if a draft from an older Scribe has no version", () => {
  const old = { ...draft, version: undefined }
  expect(plan([old], note).offer).toMatchObject([{ kind: "conflict" }])
})
it("offers a copy when the note was edited in this tab", () => {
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
  // Also if the newest one is saved already.
  const saved = { ...note, title: "Mine" }
  expect(plan([draft, older], saved)).toMatchObject({
    offer: [{ key: "k0", kind: "copy" }],
    alreadySaved: ["k1"],
  })
})
it("does not decide about a note that could not be loaded", () => {
  expect(planRecovery([draft], new Map(), () => false)).toEqual({
    offer: [],
    alreadySaved: [],
  })
})
it("does not offer text that is already saved", () => {
  const saved = { ...note, title: "Mine", version: 4 }
  expect(plan([draft], saved)).toEqual({ offer: [], alreadySaved: ["k1"] })
})
