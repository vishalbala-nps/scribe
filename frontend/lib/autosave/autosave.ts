import type { DraftStore, NoteText } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/data/notes"

export type NotePatch = Partial<NoteText>

/**
 * - missing: the note no longer exists.
 * - signed-out: nobody is signed in any more, so nothing was saved.
 * - too-long: the API does not accept this text, however often it is sent.
 */
export type SaveProblem = "failed" | "missing" | "signed-out" | "too-long"

/** What the API answered about the note after this save. */
export interface Saved {
  savedAt: string
  folderId: string | null
  pinned: boolean
  /** The version that the text has now. The next save is based on it. */
  version: number
}
/** Nothing was saved, because the text has another version by now. */
export interface Refused {
  /** The note as it is now. */
  theirs: Note
}
export type SaveResult = Saved | Refused | SaveProblem

export type SaveNote = (
  id: string,
  patch: NotePatch,
  version: number
) => Promise<SaveResult>

/** conflict: another device changed the text, and only the person can decide. */
type Problem = SaveProblem | "conflict"

export type SaveStatus = "idle" | "unsaved" | "saving" | "saved" | Problem

/** A note with two texts: the one on screen here, and the one of another device. */
export interface Conflict {
  id: string
  text: NoteText
  theirs: Note
}

/** Trying again by itself can help. */
const canRetry = (problem: Problem | null) =>
  problem === "failed" || problem === "signed-out"

/** Nothing is sent before the person has decided. */
const mustAsk = (problem: Problem | null) =>
  problem === "missing" || problem === "conflict"

const isSame = (a: NoteText, b: NoteText) =>
  a.title === b.title && a.content === b.content

type SavedListener = (id: string, patch: NotePatch, saved: Saved) => void
type FailedListener = (problem: "failed" | "too-long") => void

const TYPING_DELAY = 2000
const FIRST_RETRY_DELAY = 2000
const MAX_RETRY_DELAY = 30_000
const DRAFT_DELAY = 250
/** How many texts without a confirmed save are remembered. */
const MAX_SENT = 5

interface Entry {
  /** The whole text on screen. */
  text: NoteText
  /** The folder the note was in when the edits began. */
  folder: string | null
  /** The version that the text is based on. Only comes from the API with a text. */
  version: number
  /**
   * The texts sent since the last confirmed save, the newest last. If the answer to
   * one of them got lost, its text shows that the new version is from here.
   */
  sent: NoteText[]
  /** The note of another device, while the problem is "conflict". */
  theirs: Note | null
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
  problem: Problem | null
}

/**
 * Saves note text, without ever dropping or mixing up edits:
 * - Edits are kept per note, so they can never reach another note.
 * - One save per note at a time, so an old save cannot undo a newer one.
 * - A failed save keeps its edits under any newer ones, and is tried again.
 * - Text of another device is never replaced without asking.
 */
export class Autosave {
  private entries = new Map<string, Entry>()
  private savedIds = new Set<string>()
  private listeners = new Set<() => void>()
  private savedListeners = new Set<SavedListener>()
  private failedListeners = new Set<FailedListener>()
  private draftTimer: ReturnType<typeof setTimeout> | null = null
  private paused = false
  private leaving = false
  private version = 0

  constructor(
    private saveNote: SaveNote,
    readonly drafts: DraftStore
  ) {}

  /** Records an edit. `current` is the note as it was before it. */
  edit(
    id: string,
    patch: NotePatch,
    current: NoteText & { folder: string | null; version: number }
  ) {
    let entry = this.entries.get(id)
    if (!entry) {
      entry = {
        text: { title: current.title, content: current.content },
        folder: current.folder,
        version: current.version,
        sent: [],
        theirs: null,
        pending: null,
        sending: null,
        running: null,
        sendNext: false,
        timer: null,
        failures: 0,
        problem: null,
      }
      this.entries.set(id, entry)
    }
    entry.text = { ...entry.text, ...patch }
    entry.pending = { ...entry.pending, ...patch }
    this.savedIds.delete(id)
    // After a failure the retry timer is already running and sends this too.
    if (!entry.problem || entry.problem === "too-long") {
      this.schedule(id, entry, TYPING_DELAY)
    }
    this.writeDraftsSoon()
    this.changed()
  }

  /**
   * Saves now, for one note or for all of them. Gives true when nothing is
   * left unsaved, and false after a failure or after `timeout` milliseconds.
   */
  async flush(id?: string, timeout = 10_000): Promise<boolean> {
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

  private async flushOne(id: string): Promise<boolean> {
    for (;;) {
      const entry = this.entries.get(id)
      if (!entry) return true
      const failures = entry.failures
      if (entry.running) await entry.running
      else if (mustAsk(entry.problem)) return false
      else await this.send(id, entry)
      if (
        this.entries.get(id) === entry &&
        (entry.failures > failures || mustAsk(entry.problem))
      ) {
        return false
      }
    }
  }

  /** Tries every failed save again now, for example when back online. */
  retryNow() {
    for (const [id, entry] of this.entries) {
      if (canRetry(entry.problem)) void this.send(id, entry)
    }
  }

  /**
   * For when the page is going away. Edits made during a save cannot wait for
   * it to finish, so they are sent at once, together with those being saved. If
   * the API has already finished that save, it refuses them because of their old
   * version. The draft still has them.
   */
  sendBeforeClose() {
    this.writeDrafts()
    for (const [id, entry] of this.entries) {
      if (mustAsk(entry.problem) || !entry.pending) continue
      if (entry.sending) {
        const patch = { ...entry.sending, ...entry.pending }
        this.remember(entry)
        void this.saveNote(id, patch, entry.version).catch(() => {})
      } else {
        void this.send(id, entry)
      }
    }
  }

  private send(id: string, entry: Entry): Promise<void> {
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

  private remember({ sent, text }: Entry) {
    sent.push(text)
    if (sent.length > MAX_SENT) sent.shift()
  }

  private async sendAndSettle(id: string, entry: Entry, patch: NotePatch) {
    const { text, version } = entry
    this.remember(entry)
    let answer: SaveResult
    try {
      answer = await this.saveNote(id, patch, version)
    } catch {
      answer = "failed"
    }
    entry.running = null
    entry.sending = null
    // The note was deleted or its edits were discarded during the save.
    if (this.entries.get(id) !== entry) return

    let result: Saved | Problem
    if (typeof answer === "object" && "theirs" in answer) {
      const { theirs } = answer
      if (isSame(theirs, text)) {
        // It was saved before, and only the answer got lost.
        result = {
          savedAt: theirs.updatedAt,
          folderId: theirs.folderId,
          pinned: theirs.pinned,
          version: theirs.version,
        }
      } else if ([...entry.sent, entry.text].some((t) => isSame(theirs, t))) {
        // The same, and more was typed since. That is based on this version.
        if (theirs.version !== version) {
          entry.version = theirs.version
          entry.problem = null
          entry.pending = { ...patch, ...entry.pending }
          entry.sendNext = false
          this.writeDrafts()
          void this.send(id, entry)
          return
        }
        result = "failed"
      } else {
        entry.theirs = theirs
        result = "conflict"
      }
    } else {
      result = answer
    }

    if (typeof result === "object") {
      entry.version = result.version
      entry.sent = []
      entry.failures = 0
      entry.problem = null
      if (!entry.pending) {
        this.entries.delete(id)
        this.savedIds.add(id)
      } else if (entry.sendNext) {
        void this.send(id, entry)
      } else if (!entry.timer) {
        this.schedule(id, entry, TYPING_DELAY)
      }
      for (const listener of this.savedListeners) {
        listener(id, patch, result)
      }
    } else {
      const problem = result
      const isNew = entry.problem !== problem
      const editedMeanwhile = entry.pending !== null
      entry.pending = { ...patch, ...entry.pending }
      entry.failures++
      entry.problem = result
      if (entry.timer) clearTimeout(entry.timer)
      entry.timer = null
      if (canRetry(result)) {
        const delay = FIRST_RETRY_DELAY * 2 ** (entry.failures - 1)
        this.schedule(id, entry, Math.min(delay, MAX_RETRY_DELAY))
      } else if (result === "too-long" && editedMeanwhile) {
        this.schedule(id, entry, TYPING_DELAY)
      }
      if (
        (problem === "failed" && entry.failures === 1) ||
        (problem === "too-long" && isNew)
      ) {
        this.failedListeners.forEach((listener) => listener(problem))
      }
    }
    entry.sendNext = false
    this.writeDrafts()
    this.changed()
  }

  /**
   * The person wants the text on screen instead of the one of the other device. If
   * that was changed once more, the API refuses this too, and they are asked again.
   */
  keepMine(id: string) {
    const entry = this.entries.get(id)
    if (!entry?.theirs) return
    entry.version = entry.theirs.version
    entry.theirs = null
    entry.sent = []
    entry.failures = 0
    entry.problem = null
    entry.pending = entry.text
    this.writeDrafts()
    void this.send(id, entry)
  }

  private schedule(id: string, entry: Entry, delay: number) {
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = null
    if (this.paused) return
    entry.timer = setTimeout(() => {
      entry.timer = null
      void this.send(id, entry)
    }, delay)
  }

  /** Forgets a note's edits and draft, because it was deleted or discarded. */
  drop(id: string) {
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

  /** The person chose to leave, so the browser need not warn about unsaved text. */
  leaveWithDrafts() {
    this.leaving = true
    this.writeDrafts()
  }

  shouldWarn() {
    return this.hasUnsaved() && !this.leaving
  }

  hasUnsaved() {
    return this.entries.size > 0
  }

  /** The text on screen of a note with unsaved edits. */
  textOf(id: string): NoteText | undefined {
    return this.entries.get(id)?.text
  }

  statusOf(id: string): SaveStatus {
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
  missing(): { id: string; text: NoteText; folder: string | null }[] {
    return [...this.entries]
      .filter(([, entry]) => entry.problem === "missing")
      .map(([id, { text, folder }]) => ({ id, text, folder }))
  }

  /** Notes whose text was changed here and on another device. */
  conflicts(): Conflict[] {
    return [...this.entries].flatMap(([id, { text, theirs }]) =>
      theirs ? [{ id, text, theirs }] : []
    )
  }

  private writeDraftsSoon() {
    this.draftTimer ??= setTimeout(() => this.writeDrafts(), DRAFT_DELAY)
  }

  /** Makes the stored drafts match what is unsaved. */
  writeDrafts() {
    if (this.draftTimer) clearTimeout(this.draftTimer)
    this.draftTimer = null
    const writtenAt = Date.now()
    for (const [id, entry] of this.entries) {
      const { sending, pending, text, folder, version } = entry
      const changed = Object.keys({
        ...sending,
        ...pending,
      }) as (keyof NoteText)[]
      this.drafts.write(id, { text, changed, folder, version, writtenAt })
    }
    for (const id of this.savedIds) this.drafts.remove(id)
  }

  /** Stops the timers while no page is using this. Drafts are kept. */
  pause() {
    this.paused = true
    this.writeDrafts()
    for (const entry of this.entries.values()) {
      if (entry.timer) clearTimeout(entry.timer)
      entry.timer = null
    }
  }

  resume() {
    this.paused = false
    for (const [id, entry] of this.entries) {
      if (entry.pending && !entry.running && !mustAsk(entry.problem)) {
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

  /** Calls back after each save, with what was saved. */
  onSaved(listener: SavedListener) {
    this.savedListeners.add(listener)
    return () => void this.savedListeners.delete(listener)
  }
  /** Calls back when a note's save fails for the first time. */
  onFailed(listener: FailedListener) {
    this.failedListeners.add(listener)
    return () => void this.failedListeners.delete(listener)
  }

  private changed() {
    this.version++
    this.listeners.forEach((listener) => listener())
  }
}
