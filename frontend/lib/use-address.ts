import { useCallback, useSyncExternalStore } from "react"

/** Which notes the list shows. */
export type View = "all" | "starred"

/** One of the lists. */
export interface ListPlace {
  view: View
  /**
   * Shows only the notes in this folder, or in none if it is ROOT. Null shows those of
   * all folders. Always null for starred notes.
   */
  folderId: string | null
}

export const ALL_NOTES: ListPlace = { view: "all", folderId: null }

export interface Place extends ListPlace {
  /** The open note, or null for only the list. */
  noteId: string | null
}

const addressOf = ({ view, folderId, noteId }: Place) => {
  const query = new URLSearchParams()
  if (view === "starred") query.set("view", view)
  else if (folderId !== null) query.set("folder", folderId)
  if (noteId !== null) query.set("note", noteId)
  return query.size > 0 ? `/dashboard?${query}` : "/dashboard"
}

function placeOf(search: string): Place {
  const query = new URLSearchParams(search)
  const noteId = query.get("note")
  return query.get("view") === "starred"
    ? { view: "starred", folderId: null, noteId }
    : { view: "all", folderId: query.get("folder"), noteId }
}

/** The place right now, for something that began in an earlier one. */
export const currentPlace = () => placeOf(window.location.search)

export const isSameList = (a: ListPlace, b: ListPlace) =>
  a.view === b.view && a.folderId === b.folderId

const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  // The back and forward buttons of the browser.
  window.addEventListener("popstate", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("popstate", listener)
  }
}

function change(how: "push" | "replace", address: string, state?: object) {
  if (how === "push") window.history.pushState(state, "", address)
  else window.history.replaceState(state, "", address)
  listeners.forEach((listener) => listener())
}

/**
 * Keeps the open folder and note in the address, so that a reload and the back button of
 * the browser work. Changing it asks no server.
 *
 * Next.js's useSearchParams would show the change a moment later. Until then,
 * fast typing would still go into the note that was open before.
 */
export function useAddress() {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => ""
  )
  const { view, folderId, noteId } = placeOf(search)

  /** "replace" leaves the place before out of the history. */
  const goToPlace = useCallback((place: Place, { replace = false } = {}) => {
    const { pathname, search } = window.location
    const address = addressOf(place)
    if (address === pathname + search) return
    if (replace) change("replace", address)
    else {
      const fromList = placeOf(search).noteId === null
      change("push", address, { fromList })
    }
  }, [])

  /** Closes the note, for phones, where the list and the note take turns. */
  const backToList = useCallback(() => {
    // The browser's own back button then does not lead to the list twice.
    if (window.history.state?.fromList) window.history.back()
    else change("replace", addressOf({ view, folderId, noteId: null }))
  }, [view, folderId])

  return { view, folderId, noteId, goToPlace, backToList }
}
