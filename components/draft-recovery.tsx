"use client"

import { useEffect, useState } from "react"
import { useAutosaveContext } from "@/components/autosave-provider"
import { RecoveryDialog } from "@/components/recovery-dialog"
import { planRecovery, type RecoveryItem } from "@/lib/autosave/recovery"
import type { Note } from "@/lib/types"

/**
 * Offers text that was left unsaved before a reload. Load this without server
 * rendering, because drafts exist only in the browser.
 */
export default function DraftRecovery({
  loadedNotes,
  onRestore,
  onSaveAsNew,
}: {
  loadedNotes: Note[]
  onRestore: (item: RecoveryItem) => void
  /** Gives false if the note could not be created. */
  onSaveAsNew: (item: RecoveryItem) => Promise<boolean>
}) {
  const autosave = useAutosaveContext()
  const [plan] = useState(() => planRecovery(autosave.drafts.readAll(), loadedNotes))
  const [offer, setOffer] = useState(plan.offer)

  useEffect(() => {
    plan.alreadySaved.forEach((id) => autosave.drafts.remove(id))
  }, [plan, autosave])

  const item = offer[0]
  if (!item) return null
  const next = () => setOffer((rest) => rest.slice(1))

  return (
    <RecoveryDialog
      key={item.noteId}
      item={item}
      onKeep={async () => {
        if (item.kind === "restore") onRestore(item)
        else if (!(await onSaveAsNew(item))) return
        else autosave.drafts.remove(item.noteId)
        next()
      }}
      onDiscard={() => {
        autosave.drafts.remove(item.noteId)
        next()
      }}
    />
  )
}
