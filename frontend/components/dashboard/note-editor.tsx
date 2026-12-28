import {
  ChevronLeft,
  FileText,
  FolderInput,
  Loader2,
  Star,
  Trash2,
} from "lucide-react"
import dynamic from "next/dynamic"
import type { ReactNode } from "react"
import { NoteLocation } from "@/components/dashboard/note-location"
import { SaveStatus } from "@/components/dashboard/save-status"
import { Loading } from "@/components/loading"
import { Button } from "@/components/ui/button"
import type { Autosave, NotePatch } from "@/lib/autosave/autosave"
import type { Folder } from "@/lib/data/folders"
import type { NoteToMove } from "@/lib/use-move"
import { longTime } from "@/lib/note-dates"
import { type Notes, useOpenNote } from "@/lib/use-notes"
import { cn } from "@/lib/utils"

// The editor is large and only works in the browser.
const MdxEditor = dynamic(() => import("@/components/dashboard/mdx-editor"), {
  ssr: false,
  loading: () => <Loading />,
})

/** The open note, or why there is none. */
export function NoteEditor({
  noteId,
  notes,
  autosave,
  busy,
  isNew,
  folders,
  onOpenFolder,
  onBack,
  onStar,
  onMove,
  onDelete,
}: {
  noteId: string | null
  notes: Notes
  autosave: Autosave
  /** The note is being starred, moved or deleted. */
  busy: boolean
  /** Just created, so its title is typed next. */
  isNew: boolean
  /** Undefined while they are not loaded. */
  folders: Folder[] | undefined
  onOpenFolder: (folderId: string | null) => void
  onBack: () => void
  onStar: (note: { id: string; pinned: boolean }) => void
  onMove: (note: NoteToMove) => void
  onDelete: (note: { id: string; title: string }) => void
}) {
  const {
    data: note,
    isError,
    isFetching,
    refetch,
  } = useOpenNote(noteId, notes, autosave)

  if (noteId === null) {
    return (
      <Message className="hidden md:flex">
        <FileText className="size-10 opacity-30" />
        <p>Select a note or create a new one</p>
      </Message>
    )
  }
  if (note === null) {
    return (
      <Message>
        <p role="alert">This note does not exist any more.</p>
        <Button variant="outline" size="sm" onClick={onBack}>
          Close
        </Button>
      </Message>
    )
  }
  if (note === undefined) {
    if (!isError || isFetching) return <Loading />
    return (
      <Message>
        <p role="alert">
          This note could not be loaded. Check your connection and try again.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
          <Button variant="ghost" size="sm" onClick={onBack}>
            Close
          </Button>
        </div>
      </Message>
    )
  }

  const text = autosave.textOf(note.id) ?? note
  const change = (patch: NotePatch) => notes.edit(note.id, patch)
  return (
    <article className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2 md:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 md:hidden"
            aria-label="Back to the list"
            onClick={onBack}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <NoteLocation
            folders={folders}
            folderId={note.folderId}
            onOpen={() => onOpenFolder(note.folderId)}
          />
          {/* In a narrow window, the folder needs the room. The list has the time. */}
          <p className="shrink-0 text-xs text-muted-foreground md:max-lg:hidden">
            {longTime(note.updatedAt)}
          </p>
          <SaveStatus noteId={note.id} autosave={autosave} />
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={note.pinned ? "Unstar note" : "Star note"}
            onClick={() => onStar(note)}
            disabled={busy}
            className={cn(note.pinned && "text-yellow-500")}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Star
                className={cn("size-4", note.pinned && "fill-yellow-500")}
              />
            )}
          </Button>
          {/* On wide screens, the note's menu in the list and the mouse do this. */}
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            aria-label="Move note"
            title="Move to…"
            onClick={() => onMove({ ...note, title: text.title })}
            disabled={busy}
          >
            <FolderInput className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete note"
            className="text-destructive hover:text-destructive"
            onClick={() => onDelete({ id: note.id, title: text.title })}
            disabled={busy}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
      {/* The editor keeps its own text. It starts again for another note, and
          when this one was loaded again. */}
      <div
        key={`${note.id} ${note.loaded}`}
        className="flex flex-1 flex-col overflow-y-auto"
      >
        <MdxEditor
          title={text.title}
          markdown={text.content}
          focusTitle={isNew}
          onChangeTitle={(title) => change({ title })}
          onChange={(content) => change({ content })}
        />
      </div>
    </article>
  )
}

function Message({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted-foreground",
        className
      )}
    >
      {children}
    </div>
  )
}
