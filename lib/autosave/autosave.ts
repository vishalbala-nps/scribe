import type { DraftStore, NoteText } from "@/lib/autosave/drafts"

export type NotePatch = Partial<NoteText>

/**
 * - missing: the note no longer exists.
 * - signed-out: the session ended, so nothing was saved.
 */
export type SaveResult = "saved" | "failed" | "missing" | "signed-out"

export type SaveNote = (id: number, patch: NotePatch, savedAt: string) => Promise<SaveResult>

export type SaveStatus = "idle" | "unsaved" | "saving" | "saved" | Exclude<SaveResult, "saved">

const TYPING_DELAY = 2000
const FIRST_RETRY_DELAY = 2000
const MAX_RETRY_DELAY = 30_000
const DRAFT_DELAY = 250

interface Entry {
  /** The whole text on screen. */
  text: NoteText
  /** The folder the note was in when the edits began. */
  folder: number | null
  /** Edits that are not being sent yet. */
  pending: NotePatch | null
  /** Edits in the save that is under way. */
  sending: NotePatch | null
  /** Settles when the save under way has finished. */
  running: Promise<void> | null
  /** Send the pending edits as soon as the save under way has finished. */
  sendNext: boolean
  timer: ReturnType<typeof setTimeout> | null
  failures: number
  problem: Exclude<SaveResult, "saved"> | null
  /** When the note was last saved, as far as this tab knows. */
  base: string
}

/**
 * Saves note text, without ever dropping or mixing up edits:
 * - Edits are kept per note, so they can never reach another note.
 * - One save per note at a time, so an old save cannot undo a newer one.
 * - A failed save keeps its edits under any newer ones, and is tried again.
 */
export class Autosave {
  private entries = new Map<number, Entry>()
  private savedIds = new Set<number>()
  private listeners = new Set<() => void>()
  private savedListeners = new Set<(id: number, savedAt: string) => void>()
  private failedListeners = new Set<() => void>()
  private draftTimer: ReturnType<typeof setTimeout> | null = null
  private paused = false
  private version = 0

  constructor(
    private saveNote: SaveNote,
    readonly drafts: DraftStore
  ) {}

  /** Records an edit. `current` is the note as it was before it. */
  edit(
    id: number,
    patch: NotePatch,
    current: NoteText & { folder: number | null },
    base: string
  ) {
    let entry = this.entries.get(id)
    if (!entry) {
      entry = {
        text: { title: current.title, content: current.content },
        folder: current.folder,
        pending: null,
        sending: null,
        running: null,
        sendNext: false,
        timer: null,
        failures: 0,
        problem: null,
        base,
      }
      this.entries.set(id, entry)
    }
    entry.text = { ...entry.text, ...patch }
    entry.pending = { ...entry.pending, ...patch }
    this.savedIds.delete(id)
    // After a failure the retry timer is already running and sends this too.
    if (!entry.problem) this.schedule(id, entry, TYPING_DELAY)
    this.writeDraftsSoon()
    this.changed()
  }

  /**
   * Saves now, for one note or for all of them. Gives true when nothing is
   * left unsaved, and false after a failure or after `timeout` milliseconds.
   */
  async flush(id?: number, timeout = 10_000): Promise<boolean> {
    const ids = id === undefined ? [...this.entries.keys()] : [id]
    const all = Promise.all(ids.map((each) => this.flushOne(each)))
    let timer: ReturnType<typeof setTimeout> | undefined
    const tooLong = new Promise<boolean[]>((resolve) => {
      timer = setTimeout(() => resolve([false]), timeout)
    })
    const results = await Promise.race([all, tooLong])
    clearTimeout(timer)
    return results.every(Boolean)
  }

  private async flushOne(id: number): Promise<boolean> {
    for (;;) {
      const entry = this.entries.get(id)
      if (!entry) return true
      const failures = entry.failures
      if (entry.running) await entry.running
      else if (entry.problem === "missing") return false
      else await this.send(id, entry)
      if (this.entries.get(id) === entry && (entry.failures > failures || entry.problem === "missing")) {
        return false
      }
    }
  }

  /** Tries every failed save again now, for example when back online. */
  retryNow() {
    for (const [id, entry] of this.entries) {
      if (entry.problem && entry.problem !== "missing") void this.send(id, entry)
    }
  }

  /**
   * For when the page is going away. Edits made during a save cannot wait for
   * it to finish, so they are sent at once, together with those being saved.
   */
  sendBeforeClose() {
    this.writeDrafts()
    for (const [id, entry] of this.entries) {
      if (entry.problem === "missing" || !entry.pending) continue
      if (entry.sending) {
        const patch = { ...entry.sending, ...entry.pending }
        void this.saveNote(id, patch, new Date().toISOString()).catch(() => {})
      } else {
        void this.send(id, entry)
      }
    }
  }

  private send(id: number, entry: Entry): Promise<void> {
    if (entry.running) {
      entry.sendNext = true
      return entry.running
    }
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = null
    if (!entry.pending) return Promise.resolve()
    entry.sending = entry.pending
    entry.pending = null
    entry.running = this.sendAndSettle(id, entry, entry.sending)
    this.changed()
    return entry.running
  }

  private async sendAndSettle(id: number, entry: Entry, patch: NotePatch) {
    const savedAt = new Date().toISOString()
    let result: SaveResult
    try {
      result = await this.saveNote(id, patch, savedAt)
    } catch {
      result = "failed"
    }
    entry.running = null
    entry.sending = null
    // The note was deleted or its edits were discarded during the save.
    if (this.entries.get(id) !== entry) return

    if (result === "saved") {
      entry.failures = 0
      entry.problem = null
      entry.base = savedAt
      if (!entry.pending) {
        this.entries.delete(id)
        this.savedIds.add(id)
      } else if (entry.sendNext) {
        void this.send(id, entry)
      } else if (!entry.timer) {
        this.schedule(id, entry, TYPING_DELAY)
      }
      this.savedListeners.forEach((listener) => listener(id, savedAt))
    } else {
      entry.pending = { ...patch, ...entry.pending }
      entry.failures++
      entry.problem = result
      if (entry.timer) clearTimeout(entry.timer)
      entry.timer = null
      if (result !== "missing") {
        const delay = FIRST_RETRY_DELAY * 2 ** (entry.failures - 1)
        this.schedule(id, entry, Math.min(delay, MAX_RETRY_DELAY))
      }
      if (result === "failed" && entry.failures === 1) {
        this.failedListeners.forEach((listener) => listener())
      }
    }
    entry.sendNext = false
    this.writeDrafts()
    this.changed()
  }

  private schedule(id: number, entry: Entry, delay: number) {
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = null
    if (this.paused) return
    entry.timer = setTimeout(() => {
      entry.timer = null
      void this.send(id, entry)
    }, delay)
  }

  /** Forgets a note's edits and draft, because it was deleted or discarded. */
  drop(id: number) {
    const entry = this.entries.get(id)
    if (entry?.timer) clearTimeout(entry.timer)
    this.entries.delete(id)
    this.savedIds.delete(id)
    this.drafts.remove(id)
    this.changed()
  }

  /** Forgets everything. Only for when the user chooses to sign out. */
  dropAll() {
    for (const id of [...this.entries.keys()]) this.drop(id)
    this.drafts.clear()
  }

  hasUnsaved() {
    return this.entries.size > 0
  }

  statusOf(id: number): SaveStatus {
    const entry = this.entries.get(id)
    if (!entry) return this.savedIds.has(id) ? "saved" : "idle"
    if (entry.problem) return entry.problem
    return entry.sending ? "saving" : "unsaved"
  }

  /** A failed save of any note, so it is shown while another note is open. */
  anyProblem(): "failed" | "signed-out" | null {
    let failed = false
    for (const { problem } of this.entries.values()) {
      if (problem === "signed-out") return problem
      if (problem === "failed") failed = true
    }
    return failed ? "failed" : null
  }

  /** Notes with unsaved text that no longer exist on the server. */
  missing(): { id: number; text: NoteText; folder: number | null }[] {
    return [...this.entries]
      .filter(([, entry]) => entry.problem === "missing")
      .map(([id, { text, folder }]) => ({ id, text, folder }))
  }

  private writeDraftsSoon() {
    this.draftTimer ??= setTimeout(() => this.writeDrafts(), DRAFT_DELAY)
  }

  /** Makes the stored drafts match what is unsaved. */
  writeDrafts() {
    if (this.draftTimer) clearTimeout(this.draftTimer)
    this.draftTimer = null
    const writtenAt = Date.now()
    for (const [id, { sending, pending, text, folder, base }] of this.entries) {
      const changed = Object.keys({ ...sending, ...pending }) as (keyof NoteText)[]
      this.drafts.write(id, { text, changed, folder, base, writtenAt })
    }
    for (const id of this.savedIds) this.drafts.remove(id)
  }

  /** Stops the timers while no page is using this. Drafts are kept. */
  pause() {
    this.paused = true
    this.writeDrafts()
    // From now on, a new page may offer these drafts.
    this.drafts.close()
    for (const entry of this.entries.values()) {
      if (entry.timer) clearTimeout(entry.timer)
      entry.timer = null
    }
  }

  resume() {
    this.paused = false
    this.drafts.open()
    for (const [id, entry] of this.entries) {
      if (entry.pending && !entry.running && entry.problem !== "missing") {
        this.schedule(id, entry, TYPING_DELAY)
      }
    }
  }

  /** Calls back on every status change. For React's useSyncExternalStore. */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  getVersion = () => this.version

  onSaved(listener: (id: number, savedAt: string) => void) {
    this.savedListeners.add(listener)
    return () => void this.savedListeners.delete(listener)
  }
  /** Calls back when a note's save fails for the first time. */
  onFailed(listener: () => void) {
    this.failedListeners.add(listener)
    return () => void this.failedListeners.delete(listener)
  }

  private changed() {
    this.version++
    this.listeners.forEach((listener) => listener())
  }
}
