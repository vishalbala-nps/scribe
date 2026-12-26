"use client"

import { createContext, useContext } from "react"
import { useAutosave } from "@/hooks/use-autosave"
import type { Autosave } from "@/lib/autosave/autosave"
import { saveNote } from "@/lib/notes"
import { createClient } from "@/lib/supabase/client"

const AutosaveContext = createContext<Autosave | null>(null)

/**
 * Shares one autosave between the dashboard and the title bar, because export
 * and sign-out have to save first. Give it the user ID as its React key.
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
  return <AutosaveContext.Provider value={autosave}>{children}</AutosaveContext.Provider>
}

export function useAutosaveContext(): Autosave {
  const autosave = useContext(AutosaveContext)
  if (!autosave) throw new Error("useAutosaveContext needs an AutosaveProvider above it")
  return autosave
}
