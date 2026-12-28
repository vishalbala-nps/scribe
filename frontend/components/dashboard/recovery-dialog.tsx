import { Folder } from "lucide-react"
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
import type { NoteText } from "@/lib/autosave/drafts"
import type { RecoveryKind } from "@/lib/autosave/recovery"

const WORDING: Record<RecoveryKind, { explanation: string; keep: string }> = {
  restore: {
    explanation: "This text was not saved before the page closed.",
    keep: "Restore",
  },
  copy: {
    explanation:
      "This text may not have been saved, and there is newer text of the same note. You can keep this text as a separate note.",
    keep: "Save as a copy",
  },
  new: {
    explanation: "This text was not saved, and its note has been deleted.",
    keep: "Save as a new note",
  },
}

/** Offers one piece of unsaved text. It closes only when the user chooses. */
export function RecoveryDialog({
  kind,
  text,
  location,
  position,
  onKeep,
  onDiscard,
}: {
  kind: RecoveryKind
  text: NoteText
  /** Where the note is, for example "All Notes › Work". */
  location?: string
  /** For example "1 of 3", when there is more than one. */
  position?: string
  onKeep: () => Promise<void>
  onDiscard: () => void
}) {
  const [busy, setBusy] = useState(false)
  const { explanation, keep } = WORDING[kind]

  return (
    <AlertDialog open>
      <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Unsaved text found
            {position && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {position}
              </span>
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>{explanation}</AlertDialogDescription>
        </AlertDialogHeader>
        {location && (
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Folder className="size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{location}</span>
          </p>
        )}
        <div className="max-h-48 min-w-0 overflow-y-auto rounded-md border border-border p-3 text-sm">
          <p className="font-medium break-words">{text.title || "No Title"}</p>
          <p className="mt-1 break-words whitespace-pre-wrap text-muted-foreground">
            {text.content.slice(0, 2000)}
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
