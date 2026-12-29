import { Loader2, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Autosave } from "@/lib/autosave/autosave"
import { goTo } from "@/lib/go-to"

/** Says whether the open note is saved, and if saving any note has failed. */
export function SaveStatus({
  noteId,
  autosave,
}: {
  noteId: string
  autosave: Autosave
}) {
  const status = autosave.statusOf(noteId)
  const problem = autosave.anyProblem()

  if (problem === "signed-out") {
    return (
      <span
        className="flex items-center gap-1 text-xs text-destructive"
        role="status"
      >
        Not saved.
        <button
          className="underline underline-offset-2"
          onClick={() => {
            // The text is offered again after signing in.
            autosave.leaveWithDrafts()
            void goTo("/")
          }}
        >
          Sign in again
        </button>
      </span>
    )
  }
  if (status === "conflict") {
    return (
      <span className="text-xs text-destructive" role="status">
        Not saved
      </span>
    )
  }
  if (status === "too-long") {
    return (
      <span className="text-xs text-destructive" role="status">
        Not saved, the text is too long
      </span>
    )
  }
  if (problem === "failed") {
    return (
      <span className="text-xs text-destructive" role="status">
        Not saved, retrying
      </span>
    )
  }
  if (status === "saving") {
    return (
      <span
        className="flex items-center gap-1 text-xs text-muted-foreground"
        role="status"
      >
        <Loader2 className="size-3 animate-spin" />
        Saving…
      </span>
    )
  }
  if (status === "unsaved") {
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => void autosave.flush()}
        className="h-6 gap-1 px-2 text-xs"
      >
        <Save className="size-3" />
        Save now
      </Button>
    )
  }
  if (status === "saved") {
    return (
      <span className="text-xs text-muted-foreground" role="status">
        Saved
      </span>
    )
  }
  return null
}
