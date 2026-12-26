import type { Draft, NoteText } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/types"

/**
 * - restore: the note is as it was when the draft began.
 * - copy: the note was changed elsewhere since, so it must not be overwritten.
 * - new: the note no longer exists.
 */
export type RecoveryKind = "restore" | "copy" | "new"

export interface RecoveryItem {
  noteId: number
  kind: RecoveryKind
  text: NoteText
  changed: (keyof NoteText)[]
}

function sameTime(a: string, b: string) {
  return new Date(a).getTime() === new Date(b).getTime()
}

/** Sorts leftover drafts into those to offer and those already saved. */
export function planRecovery(drafts: Map<number, Draft>, notes: Note[]) {
  const offer: RecoveryItem[] = []
  const alreadySaved: number[] = []
  for (const [noteId, { text, changed, base }] of drafts) {
    const note = notes.find((n) => n.id === noteId)
    if (note && changed.every((key) => note[key] === text[key])) {
      alreadySaved.push(noteId)
      continue
    }
    const kind = !note ? "new" : sameTime(note.created_at, base) ? "restore" : "copy"
    offer.push({ noteId, kind, text, changed })
  }
  return { offer, alreadySaved }
}
