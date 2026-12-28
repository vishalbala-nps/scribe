import { Folder, StickyNote } from "lucide-react"
import { useMemo, useState } from "react"
import { FolderTree } from "@/components/dashboard/folder-tree"
import { FormError } from "@/components/form-error"
import { SubmitButton } from "@/components/submit-button"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { buildTree, idsWithin, pathTo } from "@/lib/folder-tree"
import { useAction } from "@/lib/use-action"
import type { Folders } from "@/lib/use-folders"
import { cn } from "@/lib/utils"

/** Asks for the folder that a note or a folder is moved into. */
export function MoveDialog({
  title,
  name,
  none,
  from,
  moving,
  folders,
  onMove,
  onClose,
}: {
  title: string
  /** What is moved. */
  name: string
  /** What it is called to be in no folder. */
  none: string
  /** The folder that it is in now. */
  from: string | null
  /** The folder that is moved. It and its subfolders are no goal, so they are left out. */
  moving?: string
  folders: Folders
  /** Gives a message if it did not work. */
  onMove: (to: string | null) => Promise<string | null>
  onClose: () => void
}) {
  const [chosenId, setChosenId] = useState(from)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(
    () => new Set(pathTo(folders.list ?? [], from).map(({ id }) => id))
  )
  const { busy, error, setError, run } = useAction()
  const { list, tree } = folders
  const NoneIcon = moving === undefined ? StickyNote : Folder
  const goals = useMemo(() => {
    if (!list || moving === undefined) return tree
    const inside = idsWithin(list, moving)
    return buildTree(list.filter(({ id }) => !inside.has(id)))
  }, [list, tree, moving])

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="line-clamp-3 break-words">
            Choose where “{name}” should go.
          </DialogDescription>
        </DialogHeader>
        <form
          className="min-w-0 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              const message = chosenId === from ? null : await onMove(chosenId)
              if (message) setError(message)
              else onClose()
            })
          }}
        >
          <div className="max-h-64 overflow-y-auto">
            <button
              type="button"
              aria-current={chosenId === null ? "true" : undefined}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                // My Notes is next to the folders. The top level is around them.
                moving === undefined && "pl-[30px] md:pl-6",
                chosenId === null
                  ? "bg-selected font-semibold text-selected-foreground"
                  : "hover:bg-muted"
              )}
              onClick={() => setChosenId(null)}
            >
              <NoneIcon className="size-4 shrink-0" />
              {none}
            </button>
            <FolderTree
              nodes={goals}
              selectedId={chosenId}
              unfolded={unfolded}
              onToggle={(id) =>
                setUnfolded((before) => {
                  const after = new Set(before)
                  if (!after.delete(id)) after.add(id)
                  return after
                })
              }
              onSelect={setChosenId}
            />
          </div>
          {folders.hasFailed && (
            <div className="flex items-center justify-between gap-2">
              <FormError>Your folders could not be loaded.</FormError>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={folders.tryAgain}
              >
                Try again
              </Button>
            </div>
          )}
          <FormError>{error}</FormError>
          <SubmitButton busy={busy}>Move</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  )
}
