import { Loader2, Star, Trash2 } from "lucide-react"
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
  onOpen,
  onStar,
  onDelete,
}: {
  note: NoteSummary
  active: boolean
  /** It is being starred or deleted. */
  busy: boolean
  // These must stay the same functions, or "memo" has no effect.
  onOpen: (note: NoteSummary) => void
  onStar: (note: NoteSummary) => void
  onDelete: (note: NoteSummary) => void
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          onClick={() => onOpen(note)}
          disabled={busy}
          aria-current={active ? "true" : undefined}
          className={cn(
            "w-full border-b border-border/50 px-4 py-3 text-left transition-colors",
            active ? "bg-muted" : "hover:bg-muted/40",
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
              <p className="shrink-0 text-[11px] text-muted-foreground">
                {shortTime(note.updatedAt)}
              </p>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {note.preview || "No additional text"}
          </p>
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
