import { useEffect, useEffectEvent, useState } from "react"
import { toast } from "sonner"
import { ConflictDialog } from "@/components/dashboard/conflict-dialog"
import { RecoveryDialog } from "@/components/dashboard/recovery-dialog"
import type { Autosave } from "@/lib/autosave/autosave"
import { planRecovery, type RecoveryItem } from "@/lib/autosave/recovery"
import type { Note } from "@/lib/data/notes"

/** Offers text that a closed or reloaded page left unsaved, one at a time. */
export function DraftRecovery({
  autosave,
  load,
  locationOf,
  onRestore,
  onSaveAsNew,
}: {
  autosave: Autosave
  /** Gives the full note, or null if it no longer exists. */
  load: (id: string) => Promise<Note | null>
  /** Says where a folder is, for people. */
  locationOf: (folderId: string | null) => string | undefined
  onRestore: (item: RecoveryItem) => void
  /** Gives false if the note could not be created. */
  onSaveAsNew: (item: RecoveryItem) => Promise<boolean>
}) {
  const [offer, setOffer] = useState<RecoveryItem[]>([])
  const [index, setIndex] = useState(0)
  const loadNote = useEffectEvent(load)

  useEffect(() => {
    let unmounted = false
    async function look() {
      const drafts = autosave.drafts.leftovers()
      const notes = new Map<string, Note | null>()
      const ids = new Set(drafts.map((draft) => draft.noteId))
      await Promise.all(
        [...ids].map((id) =>
          loadNote(id).then(
            (note) => notes.set(id, note),
            () => {}
          )
        )
      )
      if (unmounted) return
      if (notes.size < ids.size) {
        toast.error(
          "Some unsaved text could not be checked. It is kept in this browser and offered the next time you open Scribe."
        )
      }
      const isEdited = (id: string) => autosave.statusOf(id) !== "idle"
      const plan = planRecovery(drafts, notes, isEdited)
      plan.alreadySaved.forEach((key) => autosave.drafts.removeKey(key))
      setOffer(plan.offer)
    }
    void look()
    return () => {
      unmounted = true
    }
  }, [autosave])

  const item = offer[index]
  if (!item) return null

  function done() {
    autosave.drafts.removeKey(item.key)
    setIndex((i) => i + 1)
  }

  const position =
    offer.length > 1 ? `${index + 1} of ${offer.length}` : undefined
  if (item.kind === "conflict") {
    return (
      <ConflictDialog
        key={item.key}
        isDraft
        mine={item.text}
        theirs={item.theirs}
        location={locationOf(item.folder)}
        position={position}
        onCopy={async () => {
          if (await onSaveAsNew(item)) done()
        }}
        onUseTheirs={done}
        onKeepMine={() => {
          onRestore(item)
          done()
        }}
      />
    )
  }
  return (
    <RecoveryDialog
      key={item.key}
      kind={item.kind}
      text={item.text}
      location={locationOf(item.folder)}
      position={position}
      onKeep={async () => {
        if (item.kind === "restore") onRestore(item)
        else if (!(await onSaveAsNew(item))) return
        done()
      }}
      onDiscard={done}
    />
  )
}
