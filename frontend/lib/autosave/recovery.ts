import type { LeftoverDraft, NoteText } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/data/notes"

/**
 * - restore: the note is as it was when the draft began.
 * - copy: the note was changed since, so it must not be overwritten.
 * - new: the note no longer exists.
 */
export type RecoveryKind = "restore" | "copy" | "new"

export interface RecoveryItem {
  /** Where the draft is stored. */
  key: string
  noteId: string
  kind: RecoveryKind
  text: NoteText
  changed: (keyof NoteText)[]
  /** Where the note is, or was when the draft was written. */
  folder: string | null
}

function sameTime(a: string, b: string) {
  return new Date(a).getTime() === new Date(b).getTime()
}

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
  for (const { key, noteId, text, changed, base, folder } of drafts) {
    const note = notes.get(noteId)
    if (note === undefined) continue
    if (note && changed.every((part) => note[part] === text[part])) {
      alreadySaved.push(key)
      continue
    }
    // Two tabs can leave a draft of the same note. Only the newest may replace
    // the note's text, or restoring the second would undo the first.
    const canRestore =
      note &&
      sameTime(note.updatedAt, base) &&
      !seen.has(noteId) &&
      !isEdited(noteId)
    const kind = !note ? "new" : canRestore ? "restore" : "copy"
    seen.add(noteId)
    offer.push({
      key,
      noteId,
      kind,
      text,
      changed,
      folder: note ? note.folderId : folder,
    })
  }
  return { offer, alreadySaved }
}
