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
  /** The note's saved time when these edits began. */
  base: string
  writtenAt: number
}

/** A draft from a tab that is no longer open. `key` is where it is stored. */
export interface LeftoverDraft extends Draft {
  key: string
  noteId: string
}

/** How long to wait for a page that is just closing, such as on a reload. */
const CLAIM_TIMEOUT = 1000

const lockName = (tabId: string) => `scribe-tab:${tabId}`

function isDraft(value: unknown): value is Draft {
  const draft = value as Draft | null
  return (
    typeof draft?.text?.title === "string" &&
    typeof draft.text.content === "string" &&
    Array.isArray(draft.changed) &&
    (draft.folder === null || typeof draft.folder === "string") &&
    typeof draft.base === "string" &&
    typeof draft.writtenAt === "number"
  )
}

/**
 * Gets a browser-wide lock and gives a function that releases it, or null if
 * another tab holds it. The browser releases a tab's locks when it closes.
 */
function getLock(name: string, timeout?: number): Promise<(() => void) | null> {
  // Browsers only offer locks on https and localhost.
  if (!navigator.locks) return Promise.resolve(() => {})
  const signal =
    timeout === undefined ? undefined : AbortSignal.timeout(timeout)
  return new Promise((resolve) => {
    navigator.locks
      .request(name, signal ? { signal } : {}, () => {
        // Chrome can still give the lock to a request that was just cancelled.
        if (signal?.aborted) return
        return new Promise<void>((release) => resolve(release))
      })
      .catch(() => resolve(null))
  })
}

/**
 * Drafts of one user, kept in this browser until the text is saved. They
 * survive closing the tab or the browser. Every tab writes its own drafts and
 * holds a lock while it is open, so other tabs can tell which drafts were left
 * behind. Storage can be full or blocked, so nothing here ever throws.
 */
export class DraftStore {
  private readonly prefix: string
  private readonly tabId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  private ownLock: Promise<(() => void) | null> | null = null

  constructor(userId: string) {
    this.prefix = `scribe-draft:${userId}:`
  }

  /** Marks this tab's drafts as in use, until close() or the page is gone. */
  open() {
    this.ownLock ??= getLock(lockName(this.tabId))
  }

  close() {
    void this.ownLock?.then((release) => release?.())
    this.ownLock = null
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

  /**
   * Drafts of tabs that are gone, newest first. No other tab gets the same ones
   * until `release` is called or this page is gone.
   */
  async claimLeftovers(): Promise<{
    drafts: LeftoverDraft[]
    release: () => void
  }> {
    const tabIds = new Set(this.keys().map((key) => this.parse(key).tabId))
    tabIds.delete(this.tabId)
    const claims = await Promise.all(
      [...tabIds].map(async (tabId) => ({
        tabId,
        release: await getLock(lockName(tabId), CLAIM_TIMEOUT),
      }))
    )
    const claimed = new Set(claims.filter((c) => c.release).map((c) => c.tabId))

    const drafts: LeftoverDraft[] = []
    for (const key of this.keys()) {
      const { tabId, noteId } = this.parse(key)
      if (!claimed.has(tabId)) continue
      try {
        const draft: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
        if (isDraft(draft)) drafts.push({ ...draft, key, noteId })
      } catch {}
    }
    drafts.sort((a, b) => b.writtenAt - a.writtenAt)
    return { drafts, release: () => claims.forEach((c) => c.release?.()) }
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
