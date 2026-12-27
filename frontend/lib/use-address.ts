import { useCallback, useSyncExternalStore } from "react"

/** Which notes the list shows. */
export type View = "all" | "starred"

export interface Place {
  view: View
  /** The open note, or null for only the list. */
  noteId: string | null
}

const addressOf = ({ view, noteId }: Place) => {
  const query = new URLSearchParams()
  if (view === "starred") query.set("view", view)
  if (noteId !== null) query.set("note", noteId)
  return query.size > 0 ? `/dashboard?${query}` : "/dashboard"
}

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
 * Keeps the open note in the address, so that a reload and the back button of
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
  const query = new URLSearchParams(search)
  const view: View = query.get("view") === "starred" ? "starred" : "all"
  const noteId = query.get("note")

  /** "replace" leaves the place before out of the history. */
  const goToPlace = useCallback((place: Place, { replace = false } = {}) => {
    const { pathname, search } = window.location
    const address = addressOf(place)
    if (address === pathname + search) return
    if (replace) change("replace", address)
    else {
      const fromList = !new URLSearchParams(search).has("note")
      change("push", address, { fromList })
    }
  }, [])

  /** Closes the note, for phones, where the list and the note take turns. */
  const backToList = useCallback(() => {
    // The browser's own back button then does not lead to the list twice.
    if (window.history.state?.fromList) window.history.back()
    else change("replace", addressOf({ view, noteId: null }))
  }, [view])

  return { view, noteId, goToPlace, backToList }
}
