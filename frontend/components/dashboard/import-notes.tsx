import { Loader2, Upload } from "lucide-react"
import { useRef } from "react"
import { FormError } from "@/components/form-error"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { ImportProblem, NoteToImport } from "@/lib/import/read-files"
import { MY_NOTES } from "@/lib/my-notes"
import { type Import, useImport } from "@/lib/use-import"
import { countOf } from "@/lib/utils"

/** More would only make the window slow. */
const SHOWN_PROBLEMS = 100

/** The button to import .md files and zips, with everything that it asks and says. */
export function ImportNotes({
  into,
  nameOf,
  onOne,
  onImported,
}: {
  /** The folder that the notes go into. Null means My Notes. */
  into: string | null
  nameOf: (folderId: string | null) => string | undefined
  onOne: (note: NoteToImport, into: string | null) => Promise<unknown>
  onImported: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const job = useImport({ onOne, onImported })
  const { current } = job

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-foreground"
        aria-label="Import"
        title="Import .md files or a zip"
        disabled={job.isReading}
        onClick={() => input.current?.click()}
      >
        {job.isReading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Upload className="size-4" />
        )}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".md,.zip"
        multiple
        hidden
        aria-label="Files to import"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          // Otherwise, choosing the same file again would do nothing.
          event.target.value = ""
          if (files.length > 0) void job.choose(files, into)
        }}
      />
      {current && (
        <ImportDialog
          current={current}
          folderName={nameOf(current.into)}
          onRun={() => void job.run(current)}
          onStop={job.stop}
          onClose={job.close}
        />
      )}
    </>
  )
}

function ImportDialog({
  current,
  folderName,
  onRun,
  onStop,
  onClose,
}: {
  current: Import
  folderName: string | undefined
  onRun: () => void
  onStop: () => void
  onClose: () => void
}) {
  const { step, notes, handled, imported, problems, error } = current
  const isRunning = step === "running"
  return (
    <Dialog open onOpenChange={(open) => !open && !isRunning && onClose()}>
      <DialogContent
        showCloseButton={false}
        // A click next to the window would throw the rest away.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Import notes</DialogTitle>
          <DialogDescription className="break-words" role="status">
            {step === "asking"
              ? whatIsAdded(current, folderName)
              : isRunning
                ? `${handled} of ${notes.length}`
                : step === "done" && imported === notes.length
                  ? `${countOf(imported, "note")} imported.`
                  : `${imported} of ${countOf(notes.length, "note")} imported.`}
          </DialogDescription>
        </DialogHeader>
        {isRunning && (
          <progress
            aria-label="Import"
            className="h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-selected-bar [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-selected-bar"
            value={handled}
            max={notes.length}
          />
        )}
        <Problems problems={problems} />
        <FormError>{error}</FormError>
        <DialogFooter>
          {isRunning ? (
            <Button variant="outline" onClick={onStop}>
              Stop
            </Button>
          ) : step === "done" || notes.length === 0 ? (
            <Button onClick={onClose}>Close</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                {step === "asking" ? "Cancel" : "Close"}
              </Button>
              <Button onClick={onRun}>
                {step === "asking"
                  ? "Import"
                  : error
                    ? "Try again"
                    : "Continue"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** For example "12 notes in 3 folders will be added to “Work”." */
function whatIsAdded({ notes, into }: Import, folderName: string | undefined) {
  if (notes.length === 0) return "There are no notes to import."
  const folders = new Set<string>()
  for (const { folders: path } of notes) {
    path.forEach((_, i) => folders.add(path.slice(0, i + 1).join("/")))
  }
  // The folders of a zip are put next to My Notes, not into it.
  const goal = into === null && folders.size === 0 ? MY_NOTES : folderName
  const what =
    countOf(notes.length, "note") +
    (folders.size > 0 ? ` in ${countOf(folders.size, "folder")}` : "")
  return goal === undefined
    ? `${what} will be added.`
    : `${what} will be added to “${goal}”.`
}

function Problems({ problems }: { problems: ImportProblem[] }) {
  if (problems.length === 0) return null
  const more = problems.length - SHOWN_PROBLEMS
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm font-medium">
        {countOf(problems.length, "file")} left out
      </p>
      <ul className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border p-3 text-xs text-muted-foreground">
        {problems.slice(0, SHOWN_PROBLEMS).map(({ file, reason }, index) => (
          <li key={index} className="break-words">
            {file}: {reason}
          </li>
        ))}
        {more > 0 && <li>and {more} more</li>}
      </ul>
    </div>
  )
}
