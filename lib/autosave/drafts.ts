export interface NoteText {
  title: string
  content: string
}

/** Unsaved text of one note. */
export interface Draft {
  /** The whole text, so it can become a new note if the old one is gone. */
  text: NoteText
  /** Which parts the user changed. */
  changed: (keyof NoteText)[]
  /** The note's saved time when these edits began. */
  base: string
}

function isDraft(value: unknown): value is Draft {
  const draft = value as Draft | null
  return (
    typeof draft?.text?.title === "string" &&
    typeof draft.text.content === "string" &&
    Array.isArray(draft.changed) &&
    typeof draft.base === "string"
  )
}

/**
 * Drafts of one user, kept in this tab only: they survive a reload and end
 * with the tab. Storage can be full or blocked, so nothing here ever throws.
 */
export class DraftStore {
  private prefix: string

  constructor(userId: string) {
    this.prefix = `scribe-draft:${userId}:`
  }

  write(noteId: number, draft: Draft) {
    try {
      sessionStorage.setItem(this.prefix + noteId, JSON.stringify(draft))
    } catch {
      // Autosave still holds the text in memory.
    }
  }

  remove(noteId: number) {
    try {
      sessionStorage.removeItem(this.prefix + noteId)
    } catch {}
  }

  readAll(): Map<number, Draft> {
    const drafts = new Map<number, Draft>()
    for (const key of this.keys()) {
      try {
        const draft: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null")
        if (isDraft(draft)) drafts.set(Number(key.slice(this.prefix.length)), draft)
      } catch {}
    }
    return drafts
  }

  clear() {
    for (const key of this.keys()) {
      try {
        sessionStorage.removeItem(key)
      } catch {}
    }
  }

  private keys(): string[] {
    try {
      return Object.keys(sessionStorage).filter((key) => key.startsWith(this.prefix))
    } catch {
      return []
    }
  }
}
