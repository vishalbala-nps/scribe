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
import { fromDifference } from "@/lib/autosave/difference"
import type { NoteText } from "@/lib/autosave/drafts"
import type { Note } from "@/lib/data/notes"
import { longTime } from "@/lib/note-dates"

/**
 * A note was changed here and on another device. Shows both texts, and closes only
 * when the person chooses one.
 */
export function ConflictDialog({
  isDraft = false,
  mine,
  theirs,
  location,
  position,
  onCopy,
  onUseTheirs,
  onKeepMine,
}: {
  /** Whether my text is from a page that was closed. */
  isDraft?: boolean
  mine: NoteText
  theirs: Note
  /** Where the note is, for example "Work › Trips". */
  location?: string
  /** For example "1 of 3", when there is more than one. */
  position?: string
  /** This stays open if the copy could not be saved. */
  onCopy: () => Promise<void>
  onUseTheirs: () => void
  onKeepMine: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [myContent, theirContent] = fromDifference(mine.content, theirs.content)

  return (
    <AlertDialog open>
      <AlertDialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-[size=default]:max-w-[calc(100vw-2rem)] data-[size=default]:sm:max-w-2xl"
        onEscapeKeyDown={(event) => event.preventDefault()}
        // Not a button: somebody who is typing would press it by accident.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement)
            event.currentTarget.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isDraft
              ? "Unsaved text found"
              : "This note was changed on another device"}
            {position && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {position}
              </span>
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isDraft
              ? "Your text was not saved before the page closed, and the note has another text now. Which one do you want to keep?"
              : "Your text is not saved yet. Which one do you want to keep?"}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {location && (
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Folder className="size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{location}</span>
          </p>
        )}
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Text label="Your text" title={mine.title} content={myContent} />
          <Text
            label="The other text"
            time={longTime(theirs.updatedAt)}
            title={theirs.title}
            content={theirContent}
          />
        </div>
        <AlertDialogFooter className="flex-col">
          {/* The first one loses nothing. */}
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await onCopy()
              setBusy(false)
            }}
          >
            Save mine as a copy
          </Button>
          <Button variant="outline" disabled={busy} onClick={onUseTheirs}>
            Use the other
          </Button>
          <Button variant="outline" disabled={busy} onClick={onKeepMine}>
            Keep mine
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Text({
  label,
  time,
  title,
  content,
}: {
  label: string
  time?: string
  title: string
  content: string
}) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-1">
      <h3 className="text-xs font-medium">
        {label}{" "}
        {time && (
          <span className="ml-1 font-normal text-muted-foreground">{time}</span>
        )}
      </h3>
      <div className="max-h-32 flex-1 overflow-y-auto rounded-md border border-border p-3 text-sm sm:max-h-64">
        <p className="font-medium break-words">{title || "No Title"}</p>
        <p className="mt-1 break-words whitespace-pre-wrap text-muted-foreground">
          {content}
        </p>
      </div>
    </section>
  )
}
