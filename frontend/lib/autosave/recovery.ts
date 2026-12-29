import type { LeftoverDraft, NoteText } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/data/notes"

/**
 * - restore: the text goes back into its note, which has not changed since.
 * - copy: this browser has newer text of the note, which must not be overwritten.
 * - new: the note no longer exists.
 */
export type RecoveryKind = "restore" | "copy" | "new"

interface Item {
  /** Where the draft is stored. */
  key: string
  noteId: string
  text: NoteText
  changed: (keyof NoteText)[]
  /** Where the note is, or was when the draft was written. */
  folder: string | null
  /** The version of the note that the text may replace. */
  version?: number
}
export type RecoveryItem = Item &
  (
    | { kind: RecoveryKind }
    // The note was changed after the text was typed, so the person has to choose.
    | { kind: "conflict"; theirs: Note }
  )

/**
 * Sorts leftover drafts (newest first) into those to offer and those already
 * saved. `isEdited` tells whether a note has been edited in this tab.
 *
 * `notes` has the full note of each draft, or null if it no longer exists. A draft
 * whose note is not in there is left alone, because the note could not be loaded.
 */
export function planRecovery(
  drafts: LeftoverDraft[],
  notes: Map<string, Note | null>,
  isEdited: (noteId: string) => boolean
) {
  const offer: RecoveryItem[] = []
  const alreadySaved: string[] = []
  const seen = new Set<string>()
  for (const { key, noteId, text, changed, folder, version } of drafts) {
    const note = notes.get(noteId)
    if (note === undefined) continue
    const isNewest = !seen.has(noteId)
    seen.add(noteId)
    if (note && changed.every((part) => note[part] === text[part])) {
      alreadySaved.push(key)
      continue
    }
    // A draft that could not be checked is kept, so the next page can leave a
    // second one of the same note. Only the newest may replace the note's text,
    // or restoring the older one would undo it.
    const canRestore = isNewest && !isEdited(noteId)
    const item = { key, noteId, text, folder: note ? note.folderId : folder }
    if (note && canRestore && note.version !== version) {
      offer.push({
        ...item,
        kind: "conflict",
        // The whole text, because the other device can have changed any part.
        changed: ["title", "content"],
        version: note.version,
        theirs: note,
      })
    } else {
      const kind = !note ? "new" : canRestore ? "restore" : "copy"
      offer.push({ ...item, kind, changed, version })
    }
  }
  return { offer, alreadySaved }
}
