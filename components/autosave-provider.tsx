"use client"

import { createContext, useCallback, useContext } from "react"
import { useBeforeLeavingTab } from "@/components/single-tab"
import { useAutosave } from "@/hooks/use-autosave"
import type { Autosave } from "@/lib/autosave/autosave"
import { saveNote } from "@/lib/notes"
import { createClient } from "@/lib/supabase/client"

/** Text that takes longer to save is offered as a draft in the next tab. */
const LEAVING_TIMEOUT = 3000

const AutosaveContext = createContext<Autosave | null>(null)

/**
 * Shares one autosave between the dashboard and the title bar, because export
 * and sign-out have to save first. It needs a new React key for another user.
 */
export function AutosaveProvider({
  userId,
  children,
}: {
  userId: string
  children: React.ReactNode
}) {
  const autosave = useAutosave(userId, (id, patch, savedAt) =>
    saveNote(createClient(), userId, id, patch, savedAt)
  )
  useBeforeLeavingTab(useCallback(() => autosave.flush(undefined, LEAVING_TIMEOUT), [autosave]))
  return <AutosaveContext.Provider value={autosave}>{children}</AutosaveContext.Provider>
}

export function useAutosaveContext(): Autosave {
  const autosave = useContext(AutosaveContext)
  if (!autosave) throw new Error("useAutosaveContext needs an AutosaveProvider above it")
  return autosave
}
