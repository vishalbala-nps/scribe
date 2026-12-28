import {
  Download,
  Folder,
  FolderInput,
  Loader2,
  Star,
  Trash2,
} from "lucide-react"
import { memo } from "react"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import type { NoteSummary } from "@/lib/data/notes"
import { shortTime } from "@/lib/note-dates"
import { dragProps } from "@/lib/use-drag"
import { cn } from "@/lib/utils"

/**
 * One note in the list. A right click opens its menu.
 *
 * "memo" draws it again only if something of it changed. Without that, each typed
 * letter would draw the whole list again, which is slow with many notes.
 */
export const NoteListItem = memo(function NoteListItem({
  note,
  active,
  busy,
  folderName,
  onOpen,
  onStar,
  onMove,
  onDownload,
  onDelete,
}: {
  note: NoteSummary
  active: boolean
  /** It is being starred, moved or deleted. */
  busy: boolean
  /** Its folder, where the list does not say it already. */
  folderName?: string
  // These must stay the same functions, or "memo" has no effect.
  onOpen: (note: NoteSummary) => void
  onStar: (note: NoteSummary) => void
  onMove: (note: NoteSummary) => void
  onDownload: (note: NoteSummary) => void
  onDelete: (note: NoteSummary) => void
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          {...dragProps({ kind: "note", note })}
          onClick={() => onOpen(note)}
          disabled={busy}
          aria-current={active ? "true" : undefined}
          className={cn(
            "relative w-full border-b border-border/50 px-4 py-3 text-left transition-colors",
            active
              ? "bg-selected-note before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-selected-bar"
              : "hover:bg-muted/60",
            busy && "cursor-not-allowed opacity-60",
            "data-[state=open]:bg-muted data-[state=open]:ring-1 data-[state=open]:ring-primary/30 data-[state=open]:ring-inset"
          )}
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-sm leading-snug font-medium">
              {note.title || "No Title"}
            </p>
            {busy ? (
              <Loader2 className="size-3 shrink-0 animate-spin self-center" />
            ) : (
              <p className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                {note.pinned && (
                  <Star
                    role="img"
                    aria-label="Starred"
                    className="size-3 fill-yellow-500 text-yellow-500"
                  />
                )}
                {shortTime(note.updatedAt)}
              </p>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {note.preview || "No additional text"}
          </p>
          {folderName !== undefined && (
            <p className="mt-1.5 flex items-center gap-1 text-[10px] text-muted-foreground/80">
              <Folder className="size-2.5 shrink-0" />
              <span className="truncate">{folderName}</span>
            </p>
          )}
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onSelect={() => onStar(note)} className="gap-2">
          <Star
            className={cn(
              "size-4",
              note.pinned && "fill-yellow-500 text-yellow-500"
            )}
          />
          {note.pinned ? "Unstar" : "Star"}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onMove(note)} className="gap-2">
          <FolderInput className="size-4" />
          Move to…
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onDownload(note)} className="gap-2">
          <Download className="size-4" />
          Download as .md
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          onSelect={() => onDelete(note)}
          className="gap-2 text-destructive focus:text-destructive"
        >
          <Trash2 className="size-4" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
})
