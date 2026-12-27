/** Notes in the API. No other file asks the API for notes. */
import { api, ApiError, send } from "@/lib/api"
import type { components } from "@/lib/api/schema"
import type { NotePatch, SaveResult } from "@/lib/autosave/autosave"

/** A note with its whole text. */
export type Note = components["schemas"]["FullNote"]
/** A note in a list, with only the start of its text. */
export type NoteSummary = components["schemas"]["NoteSummary"]
export type NotePage = components["schemas"]["NotePage"]
export type NewNote = components["schemas"]["NewNote"]

/** The most characters of a title. The API refuses more. */
export const MAX_TITLE_LENGTH = 500
const PREVIEW_LENGTH = 200
/** The most notes that the API gives at once. */
const PAGE_SIZE = 100
/** Browsers refuse more than 64 KB of keepalive requests at the same time. */
const KEEPALIVE_LIMIT = 60_000

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

/** For requests that always have an answer with something in it. */
function required<T>(answer: T | undefined): T {
  if (answer === undefined) throw new ApiError("unknown")
  return answer
}

/** Whether the API said that this note does not exist (any more). */
export const isMissing = (error: unknown) =>
  error instanceof ApiError && error.problem === "not-found"

export const previewOf = (content: string) => content.slice(0, PREVIEW_LENGTH)

export const summaryOf = (note: Note): NoteSummary => ({
  id: note.id,
  title: note.title,
  preview: previewOf(note.content),
  folderId: note.folderId,
  pinned: note.pinned,
  createdAt: note.createdAt,
  updatedAt: note.updatedAt,
})

/** The newest edit first. The first page is 0. */
export async function listNotes(
  { pinned, page }: { pinned: boolean; page: number },
  signal?: AbortSignal
): Promise<NotePage> {
  const query = { pinned, page, limit: PAGE_SIZE }
  return required(
    await send(api.GET("/api/v1/notes", { params: { query }, signal }))
  )
}

/** Null if there is no such note. */
export async function openNote(
  id: string,
  signal?: AbortSignal
): Promise<Note | null> {
  // The ID can come from the address, where anything can be typed.
  if (!UUID.test(id)) return null
  try {
    return required(
      await send(
        api.GET("/api/v1/notes/{id}", { params: { path: { id } }, signal })
      )
    )
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

export async function createNote(note: NewNote): Promise<Note> {
  return required(await send(api.POST("/api/v1/notes", { body: note })))
}

export async function setPinned(
  id: string,
  pinned: boolean
): Promise<NoteSummary> {
  return required(
    await send(
      api.PATCH("/api/v1/notes/{id}", {
        params: { path: { id } },
        body: { pinned },
      })
    )
  )
}

export async function deleteNote(id: string): Promise<void> {
  try {
    await send(api.DELETE("/api/v1/notes/{id}", { params: { path: { id } } }))
  } catch (error) {
    // Already deleted, for example on another device.
    if (!isMissing(error)) throw error
  }
}

/** Saves what was changed of a note. Never fails: the answer says what happened. */
export async function saveNote(
  id: string,
  patch: NotePatch
): Promise<SaveResult> {
  const save = async (keepalive: boolean) =>
    required(
      await send(
        api.PATCH("/api/v1/notes/{id}", {
          params: { path: { id } },
          body: patch,
          keepalive,
        })
      )
    )
  // "keepalive" lets a small save finish even if the tab is closed meanwhile.
  const small = new Blob([JSON.stringify(patch)]).size <= KEEPALIVE_LIMIT
  try {
    const note = await save(small).catch((error) => {
      // Several small saves together can also be more than browsers allow.
      if (small && problemOf(error) === "offline" && navigator.onLine)
        return save(false)
      throw error
    })
    return { savedAt: note.updatedAt }
  } catch (error) {
    switch (problemOf(error)) {
      case "not-found":
        return "missing"
      case "unauthorized":
        return "signed-out"
      case "too-long":
        return "too-long"
      default:
        return "failed"
    }
  }
}

const problemOf = (error: unknown) =>
  error instanceof ApiError ? error.problem : "unknown"
