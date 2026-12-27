"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { Autosave, type SaveNote } from "@/lib/autosave/autosave"
import { DraftStore } from "@/lib/autosave/drafts"

/**
 * One Autosave for as long as the component is on screen, connected to the
 * browser. `userId` and `saveNote` are read once: use a React key per user.
 */
export function useAutosave(userId: string, saveNote: SaveNote): Autosave {
  const [autosave] = useState(
    () => new Autosave(saveNote, new DraftStore(userId))
  )

  useEffect(() => {
    const onOnline = () => autosave.retryNow()
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        autosave.writeDrafts()
        void autosave.flush()
      } else {
        autosave.retryNow()
      }
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!autosave.shouldWarn()) return
      event.preventDefault()
      autosave.writeDrafts()
      // Starts now, so it can finish while the warning is on screen.
      void autosave.flush()
    }
    const onPageHide = () => autosave.sendBeforeClose()

    autosave.resume()
    window.addEventListener("online", onOnline)
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("beforeunload", onBeforeUnload)
    window.addEventListener("pagehide", onPageHide)
    return () => {
      window.removeEventListener("online", onOnline)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("beforeunload", onBeforeUnload)
      window.removeEventListener("pagehide", onPageHide)
      autosave.pause()
    }
  }, [autosave])

  return autosave
}

/** Renders the component again whenever a save status changes. */
export function useAutosaveStatus(autosave: Autosave) {
  useSyncExternalStore(
    autosave.subscribe,
    autosave.getVersion,
    autosave.getVersion
  )
}
