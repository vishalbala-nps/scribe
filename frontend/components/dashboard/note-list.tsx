import { Loader2, Plus, Star } from "lucide-react"
import { Fragment, type ReactNode, useEffect, useRef } from "react"
import {
  type FolderAction,
  FolderMenuButton,
} from "@/components/dashboard/folder-menu"
import { NoteListItem } from "@/components/dashboard/note-list-item"
import { Loading } from "@/components/loading"
import { Button } from "@/components/ui/button"
import type { Folder } from "@/lib/data/folders"
import type { NoteSummary } from "@/lib/data/notes"
import { pathTo } from "@/lib/folder-tree"
import { FOLDER_GONE } from "@/lib/folder-messages"
import { MY_NOTES, ROOT } from "@/lib/my-notes"
import { groupByDate } from "@/lib/note-dates"
import { ALL_NOTES, type ListPlace } from "@/lib/use-address"
import type { Folders } from "@/lib/use-folders"
import type { Notes } from "@/lib/use-notes"
import type { Search } from "@/lib/use-search"
import { keysOf } from "@/lib/use-shortcut"
import { cn } from "@/lib/utils"

/** The list in the middle. On phones, it takes turns with the open note. */
export function NoteList({
  notes,
  folders,
  place,
  search,
  searchField,
  importButton,
  openId,
  busyId,
  isCreating,
  onCreate,
  onOpen,
  onStar,
  onMove,
  onDownload,
  onDelete,
  onOpenList,
  onFolderAction,
}: {
  notes: Notes
  folders: Folders
  place: ListPlace
  search: Search
  searchField: ReactNode
  importButton: ReactNode
  openId: string | null
  busyId: string | null
  isCreating: boolean
  onCreate: () => void
  onOpen: (note: NoteSummary) => void
  onStar: (note: NoteSummary) => void
  onMove: (note: NoteSummary) => void
  onDownload: (note: NoteSummary) => void
  onDelete: (note: NoteSummary) => void
  onOpenList: (place: ListPlace) => void
  onFolderAction: (action: FolderAction, folder: Folder) => void
}) {
  const isSearch = search.term !== ""
  // A search looks in all notes, no matter what was open before.
  const { view, folderId } = isSearch ? ALL_NOTES : place
  const others = view === "all" ? notes.others : []
  const hasMore = view === "all" && notes.hasMore
  const path = pathTo(folders.list ?? [], folderId)
  const folder = path.at(-1)
  // Also if it belongs to somebody else. The API does not tell the difference.
  const isUnknown =
    folderId !== null && folderId !== ROOT && !!folders.list && !folder
  const count = notes.starred.length + others.length

  const group = (label: ReactNode, items: NoteSummary[]) => (
    <>
      <p className="flex items-center gap-1 px-4 pt-3 pb-1 text-[11px] font-semibold text-muted-foreground">
        {label}
      </p>
      {items.map((note) => (
        <NoteListItem
          key={note.id}
          note={note}
          active={note.id === openId}
          busy={note.id === busyId}
          folderName={
            folderId === null ? folders.nameOf(note.folderId) : undefined
          }
          onOpen={onOpen}
          onStar={onStar}
          onMove={onMove}
          onDownload={onDownload}
          onDelete={onDelete}
        />
      ))}
    </>
  )

  return (
    <section
      aria-label="Notes"
      className={cn(
        "h-full w-full shrink-0 flex-col border-r border-border bg-background md:w-52",
        openId ? "hidden md:flex" : "flex"
      )}
    >
      <div className="space-y-3 border-b border-border px-4 pt-4 pb-3">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            {folder && (
              // On wide screens, the panel next to it shows the same.
              <nav
                aria-label="Where this folder is"
                className="mb-0.5 flex min-w-0 items-center gap-0.5 text-xs text-muted-foreground md:hidden"
              >
                {[{ id: null, name: "All Notes" }, ...path.slice(0, -1)].map(
                  ({ id, name }) => (
                    <Fragment key={id}>
                      {id !== null && <span aria-hidden>›</span>}
                      <button
                        className="truncate hover:text-foreground"
                        onClick={() =>
                          onOpenList({ view: "all", folderId: id })
                        }
                      >
                        {name}
                      </button>
                    </Fragment>
                  )
                )}
              </nav>
            )}
            <h1 className="truncate text-base font-semibold">
              {isSearch
                ? "Search"
                : view === "starred"
                  ? "Starred"
                  : folderId === null
                    ? "All Notes"
                    : folderId === ROOT
                      ? MY_NOTES
                      : (folder?.name ?? "Folder")}
            </h1>
          </div>
          {!isUnknown && (
            <div className="flex shrink-0 items-center">
              {folder && (
                <FolderMenuButton
                  onAction={(action) => onFolderAction(action, folder)}
                />
              )}
              {importButton}
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground"
                onClick={onCreate}
                disabled={isCreating}
                aria-label="New Note"
                title={`New Note (${keysOf("N")})`}
              >
                {isCreating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
              </Button>
            </div>
          )}
        </div>
        {searchField}
      </div>

      {isUnknown ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
          <p role="alert" className="text-sm">
            {FOLDER_GONE}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenList({ view: "all", folderId: null })}
          >
            All Notes
          </Button>
        </div>
      ) : notes.hasFailed ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
          <div role="alert">
            <p className="text-sm font-medium">
              Your notes could not be loaded
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              They have not been deleted. Check your connection and try again.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={notes.tryAgain}>
            Try again
          </Button>
        </div>
      ) : notes.isLoading || (count === 0 && notes.isOld) ? (
        <Loading />
      ) : (
        <>
          <div className="flex-1 overflow-y-auto">
            {count === 0 && !hasMore && (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                {isSearch
                  ? "No notes match your search"
                  : view === "starred"
                    ? "No starred notes yet"
                    : folderId === null
                      ? "No notes yet"
                      : folderId === ROOT
                        ? "No notes here yet"
                        : "No notes in this folder yet"}
              </p>
            )}
            {notes.starred.length > 0 &&
              group(
                <>
                  <Star className="size-3 fill-yellow-500 text-yellow-500" />
                  Starred
                </>,
                notes.starred
              )}
            {groupByDate(others).map(({ label, notes }) => (
              <div key={label}>{group(label, notes)}</div>
            ))}
            {notes.isIncomplete ? (
              <div className="space-y-2 p-4 text-center">
                <p role="alert" className="text-xs text-muted-foreground">
                  Some notes could not be loaded.
                </p>
                <Button variant="outline" size="sm" onClick={notes.tryAgain}>
                  Try again
                </Button>
              </div>
            ) : (
              hasMore && (
                <LoadMore busy={notes.isFetching} onVisible={notes.loadMore} />
              )
            )}
          </div>
          <div className="border-t border-border px-4 py-2 text-center text-[11px] text-muted-foreground">
            {count}
            {hasMore && "+"} {count === 1 ? "note" : "notes"}
          </div>
        </>
      )}
    </section>
  )
}

/** Loads the next page shortly before the end of the list comes into view. */
function LoadMore({
  busy,
  onVisible,
}: {
  busy: boolean
  onVisible: () => void
}) {
  const element = useRef<HTMLDivElement>(null)
  const callback = useRef(onVisible)
  useEffect(() => {
    callback.current = onVisible
  })

  useEffect(() => {
    if (busy || !element.current) return
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && callback.current(),
      { root: element.current.parentElement, rootMargin: "600px" }
    )
    // Also reports at once, so a list that is still too short loads another page.
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [busy])

  return (
    <div ref={element}>
      <Loading />
    </div>
  )
}
