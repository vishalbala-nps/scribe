"use client"

import { useState } from "react"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import type { RecoveryItem, RecoveryKind } from "@/lib/autosave/recovery"

const WORDING: Record<RecoveryKind, { explanation: string; keep: string }> = {
  restore: {
    explanation: "This text was not saved before the page closed.",
    keep: "Restore",
  },
  copy: {
    explanation:
      "This text was not saved, and the note has been changed somewhere else since. You can keep your text as a separate note.",
    keep: "Save as a copy",
  },
  new: {
    explanation: "This text was not saved, and its note has been deleted.",
    keep: "Save as a new note",
  },
}

/** Offers one piece of unsaved text. It closes only when the user chooses. */
export function RecoveryDialog({
  item,
  onKeep,
  onDiscard,
}: {
  item: RecoveryItem
  onKeep: () => Promise<void>
  onDiscard: () => void
}) {
  const [busy, setBusy] = useState(false)
  const { explanation, keep } = WORDING[item.kind]

  return (
    <AlertDialog open>
      <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved text found</AlertDialogTitle>
          <AlertDialogDescription>{explanation}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="max-h-48 min-w-0 overflow-y-auto rounded-md border border-border p-3 text-sm">
          <p className="font-medium break-words">{item.text.title || "No Title"}</p>
          <p className="mt-1 break-words whitespace-pre-wrap text-muted-foreground">
            {item.text.content.slice(0, 2000)}
          </p>
        </div>
        <AlertDialogFooter>
          <Button variant="outline" onClick={onDiscard} disabled={busy}>
            Discard
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await onKeep()
              setBusy(false)
            }}
          >
            {keep}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
