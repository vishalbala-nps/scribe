import {
  FolderPlus,
  Loader2,
  NotebookText,
  Star,
  StickyNote,
} from "lucide-react"
import { useEffect } from "react"
import {
  type FolderAction,
  FolderContextMenu,
} from "@/components/dashboard/folder-menu"
import { FolderTree } from "@/components/dashboard/folder-tree"
import { Loading } from "@/components/loading"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import type { Folder as FolderType } from "@/lib/data/folders"
import { idsWithin } from "@/lib/folder-tree"
import { MY_NOTES, ROOT } from "@/lib/my-notes"
import type { ListPlace } from "@/lib/use-address"
import { type Dragged, dragProps, useDropTargets } from "@/lib/use-drag"
import type { Folders } from "@/lib/use-folders"
import { cn, countOf } from "@/lib/utils"

/** How long something has to be held over a folder to show what is in it. */
const UNFOLD_DELAY = 700

const viewClass = (isOpen: boolean) =>
  cn(
    "flex w-full items-center rounded-lg text-sm transition-colors",
    isOpen
      ? "bg-selected font-semibold text-selected-foreground"
      : "font-medium hover:bg-muted"
  )
const targetClass = (isTarget: boolean) =>
  cn("rounded-lg", isTarget && "ring-2 ring-primary/60 ring-inset")

const MENU_OPEN =
  "data-[state=open]:bg-muted/80 data-[state=open]:ring-1 data-[state=open]:ring-primary/30 data-[state=open]:ring-inset"

/** Nothing for 0, or while it is not known. */
const NoteCount = ({ count = 0 }: { count?: number }) =>
  count > 0 && (
    <span className="shrink-0 text-xs tabular-nums opacity-80">{count}</span>
  )

/** The panel on the left. On phones, it slides over the list. */
export function FolderPanel({
  open,
  place,
  folders,
  busyId,
  onSelect,
  onNewFolder,
  onAction,
  onDrop,
  onClose,
}: {
  open: boolean
  /** Null while there is a search, because then no folder is shown. */
  place: ListPlace | null
  folders: Folders
  /** The folder that is being deleted. */
  busyId: string | null
  onSelect: (place: ListPlace) => void
  onNewFolder: () => void
  /** Without a folder, it is about My Notes. */
  onAction: (action: FolderAction, folder: FolderType | null) => void
  /** Something was dropped on a folder, or on My Notes (null). */
  onDrop: (what: Dragged, folderId: string | null) => void
  onClose: () => void
}) {
  const { over, dropProps } = useDropTargets(
    onDrop,
    // Not a folder into itself or its own subfolder.
    (what, to) =>
      what.kind === "note" ||
      to === null ||
      !idsWithin(folders.list ?? [], what.folder.id).has(to)
  )
  const { unfolded, toggle } = folders

  const waitingId = over && !unfolded.has(over) ? over : null
  useEffect(() => {
    if (waitingId === null) return
    const timer = setTimeout(() => toggle(waitingId), UNFOLD_DELAY)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "toggle" is new each time, but does the same
  }, [waitingId])

  const isAll = place?.view === "all" && place.folderId === null
  const isMyNotes = place?.folderId === ROOT
  const isStarred = place?.view === "starred"
  return (
    <>
      {open && (
        <div
          className="absolute inset-0 z-40 bg-black/30 md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        aria-label="Folders"
        // A closed panel is still there for its animation, but cannot be used.
        inert={!open}
        className={cn(
          "absolute inset-y-0 left-0 z-50 flex w-52 shrink-0 flex-col overflow-hidden border-r border-border bg-background",
          "transition-transform duration-200 ease-in-out md:relative md:inset-auto md:z-auto md:bg-muted/30 md:transition-[width]",
          !open && "-translate-x-full md:w-0 md:translate-x-0 md:border-r-0"
        )}
      >
        <nav className="flex flex-1 flex-col overflow-y-auto p-2 pt-3">
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div className={viewClass(isAll)}>
                <button
                  aria-current={isAll ? "true" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left"
                  onClick={() => onSelect({ view: "all", folderId: null })}
                >
                  <NotebookText className="size-4 shrink-0" />
                  <span className="truncate">All Notes</span>
                </button>
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-44">
              <ContextMenuItem onSelect={onNewFolder} className="gap-2">
                <FolderPlus className="size-4" />
                New Folder
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
          <button
            aria-current={isStarred ? "true" : undefined}
            className={cn(
              viewClass(isStarred),
              "mt-1 gap-2 px-3 py-2 text-left"
            )}
            onClick={() => onSelect({ view: "starred", folderId: null })}
          >
            <Star className="size-4 shrink-0" />
            <span className="truncate">Starred</span>
          </button>

          <div className="mt-4 flex items-center justify-between pl-3">
            <h2 className="text-xs font-semibold text-muted-foreground">
              Folders
            </h2>
            <Button
              variant="ghost"
              size="icon-sm"
              className="mr-1 text-muted-foreground"
              aria-label="New Folder"
              title="New Folder"
              onClick={onNewFolder}
            >
              <FolderPlus className="size-4" />
            </Button>
          </div>
          <FolderContextMenu
            isMyNotes
            onAction={(action) => onAction(action, null)}
          >
            <div
              {...dropProps(null)}
              className={cn(targetClass(over === null), MENU_OPEN, "mt-1")}
            >
              <button
                aria-current={isMyNotes ? "true" : undefined}
                className={cn(
                  viewClass(isMyNotes),
                  // As far to the right as the folders below, which have an arrow.
                  "gap-2 py-2 pr-2 pl-[30px] text-left md:py-1.5 md:pl-6",
                  !isMyNotes && "font-normal"
                )}
                onClick={() => onSelect({ view: "all", folderId: ROOT })}
              >
                <StickyNote className="size-4 shrink-0" />
                <span className="flex-1 truncate">{MY_NOTES}</span>
                <NoteCount count={folders.myNoteCount} />
              </button>
            </div>
          </FolderContextMenu>
          {folders.hasFailed ? (
            <div className="space-y-2 p-4 text-center">
              <p role="alert" className="text-xs text-muted-foreground">
                Your folders could not be loaded.
              </p>
              <Button variant="outline" size="sm" onClick={folders.tryAgain}>
                Try again
              </Button>
            </div>
          ) : !folders.list ? (
            <Loading />
          ) : (
            <div>
              <FolderTree
                nodes={folders.tree}
                selectedId={place?.folderId ?? null}
                unfolded={unfolded}
                onToggle={toggle}
                onSelect={(folderId) => onSelect({ view: "all", folderId })}
                detail={(node) =>
                  node.id === busyId ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                  ) : (
                    <NoteCount count={node.noteCount} />
                  )
                }
                wrap={(node, row) => (
                  <FolderContextMenu
                    onAction={(action) => onAction(action, node)}
                  >
                    <div
                      {...dragProps({ kind: "folder", folder: node })}
                      {...dropProps(node.id)}
                      className={cn(
                        targetClass(over === node.id),
                        node.id === busyId && "pointer-events-none opacity-60",
                        MENU_OPEN
                      )}
                    >
                      {row}
                    </div>
                  </FolderContextMenu>
                )}
              />
            </div>
          )}
        </nav>
        {folders.list && folders.noteCount !== undefined && (
          <p className="border-t border-border px-4 py-2 text-center text-[11px] text-muted-foreground">
            {countOf(folders.noteCount, "note")} ·{" "}
            {countOf(folders.list.length, "folder")}
          </p>
        )}
      </aside>
    </>
  )
}
