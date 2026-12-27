import { Loader2, Plus, Star } from "lucide-react"
import { type ReactNode, useEffect, useRef } from "react"
import { NoteListItem } from "@/components/dashboard/note-list-item"
import { Loading } from "@/components/loading"
import { Button } from "@/components/ui/button"
import type { NoteSummary } from "@/lib/data/notes"
import { groupByDate } from "@/lib/note-dates"
import type { View } from "@/lib/use-address"
import type { Notes } from "@/lib/use-notes"
import { newNoteKeys } from "@/lib/use-shortcut"
import { cn } from "@/lib/utils"

/** The list in the middle. On phones, it takes turns with the open note. */
export function NoteList({
  notes,
  view,
  openId,
  busyId,
  isCreating,
  onCreate,
  onOpen,
  onStar,
  onDelete,
}: {
  notes: Notes
  view: View
  openId: string | null
  busyId: string | null
  isCreating: boolean
  onCreate: () => void
  onOpen: (note: NoteSummary) => void
  onStar: (note: NoteSummary) => void
  onDelete: (note: NoteSummary) => void
}) {
  const others = view === "all" ? notes.others : []
  const hasMore = view === "all" && notes.hasMore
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
          onOpen={onOpen}
          onStar={onStar}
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
      <div className="flex items-center justify-between border-b border-border px-4 pt-4 pb-3">
        <h1 className="truncate text-base font-semibold">
          {view === "all" ? "All Notes" : "Starred"}
        </h1>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground"
          onClick={onCreate}
          disabled={isCreating}
          aria-label="New Note"
          title={`New Note (${newNoteKeys()})`}
        >
          {isCreating ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
        </Button>
      </div>

      {notes.hasFailed ? (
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
      ) : notes.isLoading ? (
        <Loading />
      ) : (
        <>
          <div className="flex-1 overflow-y-auto">
            {count === 0 && !hasMore && (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                {view === "all" ? "No notes yet" : "No starred notes yet"}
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
