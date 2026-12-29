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
  /** The folder the note was in. */
  folder: string | null
  /** The version of the note that the text is based on. Old drafts have none. */
  version?: number
  writtenAt: number
}

/** A draft from a tab that is no longer open. `key` is where it is stored. */
export interface LeftoverDraft extends Draft {
  key: string
  noteId: string
}

function isDraft(value: unknown): value is Draft {
  const draft = value as Draft | null
  return (
    typeof draft?.text?.title === "string" &&
    typeof draft.text.content === "string" &&
    Array.isArray(draft.changed) &&
    (draft.folder === null || typeof draft.folder === "string") &&
    ["number", "undefined"].includes(typeof draft.version) &&
    typeof draft.writtenAt === "number"
  )
}

/**
 * Drafts of one user, kept in this browser until the text is saved. They
 * survive closing the tab or the browser. Only one tab is used at a time, and it
 * writes its drafts before another one continues (see use-single-tab.ts). Each page
 * has drafts of its own, so that it does not replace those that were left behind.
 * Storage can be full or blocked, so nothing here ever throws.
 */
export class DraftStore {
  private readonly prefix: string
  private readonly tabId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`

  constructor(userId: string) {
    this.prefix = `scribe-draft:${userId}:`
  }

  write(noteId: string, draft: Draft) {
    try {
      localStorage.setItem(this.ownKey(noteId), JSON.stringify(draft))
    } catch {
      // Autosave still holds the text in memory.
    }
  }

  remove(noteId: string) {
    this.removeKey(this.ownKey(noteId))
  }

  removeKey(key: string) {
    try {
      localStorage.removeItem(key)
    } catch {}
  }

  /** Removes this user's drafts of every tab. */
  clear() {
    for (const key of this.keys()) this.removeKey(key)
  }

  /** What earlier pages left unsaved, newest first. */
  leftovers(): LeftoverDraft[] {
    const drafts: LeftoverDraft[] = []
    for (const key of this.keys()) {
      const { tabId, noteId } = this.parse(key)
      if (tabId === this.tabId) continue
      try {
        const draft: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
        if (isDraft(draft)) drafts.push({ ...draft, key, noteId })
      } catch {}
    }
    return drafts.sort((a, b) => b.writtenAt - a.writtenAt)
  }

  private ownKey(noteId: string) {
    return `${this.prefix}${this.tabId}:${noteId}`
  }

  private parse(key: string) {
    const [tabId, noteId] = key.slice(this.prefix.length).split(":")
    return { tabId, noteId }
  }

  private keys(): string[] {
    try {
      return Object.keys(localStorage).filter((key) =>
        key.startsWith(this.prefix)
      )
    } catch {
      return []
    }
  }
}
