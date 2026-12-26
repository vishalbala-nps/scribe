import type { LeftoverDraft, NoteText } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/types"

/**
 * - restore: the note is as it was when the draft began.
 * - copy: the note was changed since, so it must not be overwritten.
 * - new: the note no longer exists.
 */
export type RecoveryKind = "restore" | "copy" | "new"

export interface RecoveryItem {
  /** Where the draft is stored. */
  key: string
  noteId: number
  kind: RecoveryKind
  text: NoteText
  changed: (keyof NoteText)[]
  /** Where the note is, or was when the draft was written. */
  folder: number | null
}

function sameTime(a: string, b: string) {
  return new Date(a).getTime() === new Date(b).getTime()
}

/**
 * Sorts leftover drafts (newest first) into those to offer and those already
 * saved. `isEdited` tells whether a note has been edited in this tab.
 */
export function planRecovery(
  drafts: LeftoverDraft[],
  notes: Note[],
  isEdited: (noteId: number) => boolean
) {
  const offer: RecoveryItem[] = []
  const alreadySaved: string[] = []
  const seen = new Set<number>()
  for (const { key, noteId, text, changed, base, folder } of drafts) {
    const note = notes.find((n) => n.id === noteId)
    if (note && changed.every((part) => note[part] === text[part])) {
      alreadySaved.push(key)
      continue
    }
    // Two tabs can leave a draft of the same note. Only the newest may replace
    // the note's text, or restoring the second would undo the first.
    const canRestore =
      note && sameTime(note.created_at, base) && !seen.has(noteId) && !isEdited(noteId)
    const kind = !note ? "new" : canRestore ? "restore" : "copy"
    seen.add(noteId)
    offer.push({ key, noteId, kind, text, changed, folder: note ? note.folder : folder })
  }
  return { offer, alreadySaved }
}
