"use client"

import { type RefObject, useEffect, useState } from "react"
import { useAutosaveContext } from "@/components/autosave-provider"
import { RecoveryDialog } from "@/components/recovery-dialog"
import { planRecovery, type RecoveryItem } from "@/lib/autosave/recovery"
import type { Note } from "@/lib/types"

/** Offers text that a closed or reloaded page left unsaved, one at a time. */
export function DraftRecovery({
  latestNotes,
  locationOf,
  onRestore,
  onSaveAsNew,
}: {
  latestNotes: RefObject<Note[]>
  locationOf: (folder: number | null) => string
  onRestore: (item: RecoveryItem) => void
  /** Gives false if the note could not be created. */
  onSaveAsNew: (item: RecoveryItem) => Promise<boolean>
}) {
  const autosave = useAutosaveContext()
  const [offer, setOffer] = useState<RecoveryItem[]>([])
  const [index, setIndex] = useState(0)

  useEffect(() => {
    const claim = autosave.drafts.claimLeftovers()
    let unmounted = false
    void claim.then(({ drafts }) => {
      if (unmounted) return
      const isEdited = (id: number) => autosave.statusOf(id) !== "idle"
      const plan = planRecovery(drafts, latestNotes.current, isEdited)
      plan.alreadySaved.forEach((key) => autosave.drafts.removeKey(key))
      setOffer(plan.offer)
    })
    return () => {
      unmounted = true
      void claim.then(({ release }) => release())
    }
  }, [autosave, latestNotes])

  const item = offer[index]
  if (!item) return null

  function done() {
    autosave.drafts.removeKey(item.key)
    setIndex((i) => i + 1)
  }

  return (
    <RecoveryDialog
      key={item.key}
      kind={item.kind}
      text={item.text}
      location={locationOf(item.folder)}
      position={offer.length > 1 ? `${index + 1} of ${offer.length}` : undefined}
      onKeep={async () => {
        if (item.kind === "restore") onRestore(item)
        else if (!(await onSaveAsNew(item))) return
        done()
      }}
      onDiscard={done}
    />
  )
}
